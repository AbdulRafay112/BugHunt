import { readFile } from 'node:fs/promises';
import { transaction } from '../postgres.js';
import { roundMinutes } from './competition-rules.js';

const minute = 60_000;
const intermission = 15 * minute;

export async function prepareRounds(client) {
  await client.query('SELECT pg_advisory_xact_lock(19701251)');
  const { rows: [migration] } = await client.query(
    "SELECT to_regclass('bughunt_round_action') IS NOT NULL AS applied");
  if (!migration.applied) {
    await client.query(await readFile(new URL('../db/round-controls.sql', import.meta.url), 'utf8'));
  }
  const { rows: [roundEnd] } = await client.query(`
    SELECT EXISTS (SELECT FROM pg_constraint
      WHERE conrelid = 'bughunt_round_action'::regclass
      AND conname IN ('bughunt_round_action_type_check', 'bughunt_round_action_intermission_check')) AS applied`);
  if (!roundEnd.applied) {
    await client.query(await readFile(new URL('../db/round-end.sql', import.meta.url), 'utf8'));
  }
  const { rows: [breakControls] } = await client.query(`
    SELECT EXISTS (SELECT FROM pg_constraint
      WHERE conrelid = 'bughunt_round_action'::regclass AND conname = 'bughunt_round_action_intermission_check') AS applied`);
  if (!breakControls.applied) {
    await client.query(await readFile(new URL('../db/intermission-controls.sql', import.meta.url), 'utf8'));
  }
}

async function roundState(client) {
  const { rows: [first, second] } = await client.query(`
    SELECT id, started_at, ends_at, paused_at, intermission_ends_at, clock.now
    FROM bughunt_round CROSS JOIN (SELECT clock_timestamp() AS now) clock ORDER BY id`);
  if (!first || !second) throw new Error('Run the competition setup command before starting the API.');

  const now = first.now;
  const breakEndsAt = second.intermission_ends_at ??
    (first.ends_at && new Date(first.ends_at.getTime() + intermission));
  const round = first.ends_at && !first.paused_at && now >= first.ends_at ? second : first;
  let status = 'scheduled';
  if (round.id === 2 && !second.started_at && now < breakEndsAt) status = 'intermission';
  else if (round.paused_at) status = 'paused';
  else if (round.started_at && now >= round.started_at) status = now < round.ends_at ? 'running' : 'ended';

  return {
    roundNo: round.id, status, startedAt: round.started_at, endsAt: round.ends_at,
    serverTime: now, pausedAt: round.paused_at,
    intermissionEndsAt: round.id === 2 ? breakEndsAt : null,
  };
}

export function createRoundControls(pool, challenges) {
  return {
    currentRound: (client = pool) => roundState(client),
    changeRound(roundNo, action, { minutes, expectedEndsAt, skipIntermission, organizer }) {
      return transaction(pool, async client => {
        await client.query('SELECT id FROM bughunt_round ORDER BY id FOR UPDATE');
        const state = await roundState(client);
        const { startedAt, endsAt, serverTime, pausedAt, status, intermissionEndsAt } = state;
        if (state.roundNo !== roundNo) return { conflict: 'That round is not current.' };
        let start = startedAt;
        let end = endsAt;
        let paused = pausedAt;
        let breakDeadline = null;
        let auditBefore = endsAt;
        let auditAfter;
        switch (action) {
          case 'start':
            if (status === 'running' || status === 'paused') return { state };
            if (status !== 'scheduled' && !(skipIntermission && status === 'intermission')) {
              return { conflict: 'The round cannot start now.' };
            }
            if (!challenges.some(challenge => challenge.roundId === roundNo)) {
              return { conflict: 'Load this round’s questions before starting it.' };
            }
            start = serverTime;
            end = new Date(serverTime.getTime() + roundMinutes[roundNo] * minute);
            if (status === 'intermission') breakDeadline = serverTime;
            break;
          case 'pause':
            if (status === 'paused') return { state };
            if (status !== 'running') return { conflict: 'Only a running round can be paused.' };
            paused = serverTime;
            break;
          case 'resume':
            if (status !== 'paused') return { conflict: 'Only a paused round can be resumed.' };
            end = new Date(endsAt.getTime() + (serverTime - pausedAt));
            paused = null;
            break;
          case 'end':
            if (status !== 'running' && status !== 'paused') {
              return { conflict: 'Only a running or paused round can be ended.' };
            }
            // The schema requires the deadline to be strictly after the start.
            end = new Date(Math.max(serverTime.getTime(), startedAt.getTime() + 1));
            paused = null;
            break;
          case 'extend':
            if (status !== 'paused' && status !== 'running') {
              return { conflict: 'Start the round before extending it.' };
            }
            if (Date.parse(expectedEndsAt) !== endsAt.getTime()) {
              return { conflict: 'The deadline changed. Refresh the round before extending it.' };
            }
            end = new Date(endsAt.getTime() + minutes * minute);
            break;
          case 'extend-break':
            if (status !== 'intermission') return { conflict: 'Only an active break can be extended.' };
            if (Date.parse(expectedEndsAt) !== intermissionEndsAt.getTime()) {
              return { conflict: 'The break deadline changed. Refresh it before extending the break.' };
            }
            auditBefore = intermissionEndsAt;
            breakDeadline = new Date(intermissionEndsAt.getTime() + minutes * minute);
            auditAfter = breakDeadline;
            break;
        }
        await client.query(`
          UPDATE bughunt_round SET started_at = $2, ends_at = $3, paused_at = $4,
            intermission_ends_at = COALESCE($5, intermission_ends_at) WHERE id = $1`,
          [roundNo, start, end, paused, breakDeadline]);
        await client.query(`
          INSERT INTO bughunt_round_action (round_id, action, performed_at, previous_ends_at, ends_at, organizer)
          VALUES ($1, $2, $3, $4, $5, $6)`, [roundNo, action, serverTime, auditBefore, auditAfter ?? end, organizer]);
        return { state: await roundState(client) };
      });
    },
  };
}
