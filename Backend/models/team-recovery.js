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
      const { rows } = await pool.query(`SELECT ${teamColumns} FROM bughunt_team ORDER BY lower(name), id`);
      return rows;
    },
    async replaceAccessCode(teamId, expectedVersion, reason) {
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
        await client.query('INSERT INTO bughunt_team_code_change (team_id, code_version, reason) VALUES ($1,$2,$3)',
          [teamId, team.codeVersion, reason]);
        return { team, accessCode };
      });
    },
  };
}
