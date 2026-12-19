import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { transaction } from '../postgres.js';
import { hashCode } from './credentials.js';

const teamColumns = 'id, name, language, code_version AS "codeVersion"';

export async function prepareTeamRecovery(client) {
  const { rows: [migration] } = await client.query(
    "SELECT to_regclass('bughunt_team_code_change') IS NOT NULL AS applied");
  if (migration.applied) return;
  await client.query(await readFile(new URL('../db/team-recovery.sql', import.meta.url), 'utf8'));
}

export function createTeamRecovery(pool) {
  return {
    async organizerTeams() {
      const { rows } = await pool.query(`
        SELECT ${teamColumns}, s.session_id AS "sessionId", s.expires_at AS "sessionExpiresAt",
          disqualified_at AS "disqualifiedAt", disqualified_round_id AS "disqualifiedRoundNo",
          (SELECT count(*)::int FROM bughunt_tab_switch ts
            WHERE ts.team_id = bughunt_team.id AND ts.cleared_at IS NULL) AS "tabSwitches",
          disqualified_at IS NOT NULL AND EXISTS (SELECT 1 FROM bughunt_tab_switch ts
            WHERE ts.team_id = bughunt_team.id AND ts.strike = 2 AND ts.cleared_at IS NULL) AS "canRestore"
        FROM bughunt_team LEFT JOIN bughunt_session s ON s.team_id = bughunt_team.id AND s.expires_at > now()
        ORDER BY lower(name), id`);
      return rows;
    },
    async replaceAccessCode(teamId, expectedVersion, reason, organizer) {
      const accessCode = randomBytes(18).toString('base64url');
      const codeHash = await hashCode(accessCode);
      return transaction(pool, async client => {
        const { rows: [team] } = await client.query(`
          UPDATE bughunt_team SET code_hash = $3, code_version = code_version + 1
          WHERE id = $1 AND code_version = $2 RETURNING ${teamColumns}`, [teamId, expectedVersion, codeHash]);
        if (!team) {
          const { rowCount } = await client.query('SELECT id FROM bughunt_team WHERE id = $1', [teamId]);
          return rowCount ? { conflict: true } : { missing: true };
        }
        await client.query('DELETE FROM bughunt_session WHERE team_id = $1', [teamId]);
        await client.query(`
          INSERT INTO bughunt_team_code_change (team_id, code_version, reason, organizer) VALUES ($1,$2,$3,$4)`,
        [teamId, team.codeVersion, reason, organizer]);
        return { team, accessCode };
      });
    },
  };
}
