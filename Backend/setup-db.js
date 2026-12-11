import { readFile } from 'node:fs/promises';
import { createPool, transaction } from './postgres.js';
import { hashCode } from './models/credentials.js';
import { prepareRounds } from './models/rounds.js';
import { validateRuleBookBank } from './models/competition-rules.js';

const { DATABASE_URL, CONTEST_FILE } = process.env;
if (!DATABASE_URL || !CONTEST_FILE) throw new Error('Set DATABASE_URL and CONTEST_FILE.');
const data = JSON.parse(await readFile(CONTEST_FILE, 'utf8'));
const scheduled = data.startsAt !== undefined || data.endsAt !== undefined;
const starts = scheduled ? new Date(data.startsAt) : null;
const ends = scheduled ? new Date(data.endsAt) : null;
const text = value => typeof value === 'string' && value.length > 0;
if ((scheduled && (!text(data.startsAt) || !text(data.endsAt) || !(starts < ends))) ||
    !Array.isArray(data.teams) || !data.teams.length ||
    !Array.isArray(data.challenges) || !data.challenges.some(({ roundNo = 1 }) => roundNo === 1)) {
  throw new Error('Provide a nonempty roster and Round 1 questions. If supplied, use a valid round window.');
}
const teams = [];
for (const team of data.teams) {
  if (!text(team.name?.trim()) || team.name.length > 100 ||
      typeof team.accessCode !== 'string' || team.accessCode.length < 16 || team.accessCode.length > 256) {
    throw new Error('Each team needs a name and an access code of 16–256 characters.');
  }
  teams.push({ name: team.name.trim(), codeHash: await hashCode(team.accessCode) });
}
if (new Set(data.teams.map(team => team.accessCode)).size !== teams.length) {
  throw new Error('Use a different access code for every team.');
}
for (const challenge of data.challenges) {
  const { roundNo = 1 } = challenge;
  if (![1, 2].includes(roundNo) ||
      !Number.isInteger(challenge.id) || challenge.id < 1 || !Number.isInteger(challenge.points) ||
      challenge.points < 1 || !['easy', 'medium', 'hard'].includes(challenge.difficulty) ||
      !['room', 'title', 'story', 'expectedBehavior'].every(key => text(challenge[key])) ||
      !['python', 'cpp', 'java'].every(language => text(challenge.starter?.[language])) ||
      !Array.isArray(challenge.tests) || challenge.tests.length < 2 || challenge.tests.length > 8 ||
      (challenge.sampleCount !== undefined && (!Number.isInteger(challenge.sampleCount) ||
        challenge.sampleCount < 1 || challenge.sampleCount >= challenge.tests.length)) ||
      !challenge.tests.every(test =>
        typeof test.input === 'string' && typeof test.expectedOutput === 'string')) {
    throw new Error('Every challenge needs three language starters, metadata, and 2–8 tests.');
  }
}

const pool = createPool(DATABASE_URL);
try {
  if (data.ruleBook === true) validateRuleBookBank(data.challenges);
  const schema = await readFile(new URL('./db/schema.sql', import.meta.url), 'utf8');
  const initialized = await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(19701251)');
    await client.query(schema);
    const { rowCount } = await client.query('SELECT id FROM bughunt_round WHERE id = 1');
    if (rowCount) {
      if (process.argv.includes('--if-empty')) return false;
      throw new Error('This database already has a competition.');
    }
    await prepareRounds(client);
    await client.query('INSERT INTO bughunt_round (id, started_at, ends_at) VALUES (1,$1,$2)', [starts, ends]);
    for (const team of teams) {
      await client.query('INSERT INTO bughunt_team (name, code_hash) VALUES ($1,$2)', [team.name, team.codeHash]);
    }
    const positions = [0, 0, 0];
    for (const challenge of data.challenges) {
      const { id, tests, room, title, difficulty, points, story, expectedBehavior, starter,
        statement, sampleCount = 1, roundNo = 1 } = challenge;
      const sampleTests = tests.slice(0, sampleCount).map(({ input, expectedOutput }) => ({ input, expectedOutput }));
      positions[roundNo] += 1;
      await client.query('INSERT INTO bughunt_challenge (id, position, content, round_id) VALUES ($1,$2,$3,$4)', [
        id, positions[roundNo], { tests, room, title, difficulty, points, story, expectedBehavior,
          statement, starter, sampleTests }, roundNo,
      ]);
    }
    return true;
  });
  console.log(initialized ? 'Competition database initialized.' : 'Existing competition database kept.');
} finally {
  await pool.end();
}
