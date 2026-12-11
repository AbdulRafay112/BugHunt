import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { hashCode, tokenHash, verifyCode } from './credentials.js';
import { transaction } from '../postgres.js';

export const validUsername = value => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{2,39}$/.test(value);

export async function prepareOrganizers(client) {
  const { rows: [migration] } = await client.query(
    "SELECT to_regclass('bughunt_worker_status') IS NOT NULL AS applied");
  if (!migration.applied) {
    await client.query(await readFile(new URL('../db/organizer-admin.sql', import.meta.url), 'utf8'));
  }
  const { rows: [ruleBook] } = await client.query(`SELECT EXISTS (
    SELECT FROM pg_constraint WHERE conrelid = 'bughunt_admin_event'::regclass
    AND conname IN ('bughunt_admin_event_rulebook_check', 'bughunt_admin_event_judge_recovery_check',
      'bughunt_admin_event_team_restoration_check')) AS applied`);
  if (!ruleBook.applied) {
    await client.query(await readFile(new URL('../db/manual-disqualification.sql', import.meta.url), 'utf8'));
  }
  const { rows: [judgeRecovery] } = await client.query(`SELECT EXISTS (
    SELECT FROM pg_constraint WHERE conrelid = 'bughunt_admin_event'::regclass
    AND conname IN ('bughunt_admin_event_judge_recovery_check', 'bughunt_admin_event_team_restoration_check')) AS applied`);
  if (!judgeRecovery.applied) {
    await client.query(await readFile(new URL('../db/judge-recovery.sql', import.meta.url), 'utf8'));
  }
}

export async function createOrganizers(pool) {
  const dummyHash = await hashCode(randomBytes(32).toString('hex'));
  return {
    async organizerLogin(username, password) {
      if (!validUsername(username) || typeof password !== 'string' || password.length > 256) return;
      const { rows: [account] } = await pool.query(
        'SELECT password_hash FROM bughunt_organizer WHERE username = $1', [username]);
      if (!await verifyCode(password, account?.password_hash ?? dummyHash) || !account) return;
      const token = randomBytes(32).toString('base64url');
      return transaction(pool, async client => {
        const { rowCount } = await client.query(`
          INSERT INTO bughunt_organizer_session (token_hash, username, expires_at)
          SELECT $1, username, now() + interval '8 hours' FROM bughunt_organizer
          WHERE username = $2 AND password_hash = $3 FOR SHARE`,
        [tokenHash(token), username, account.password_hash]);
        if (rowCount) return { token, username };
      });
    },
    async organizerForSession(token) {
      if (token?.length !== 43) return;
      const { rows: [session] } = await pool.query(`
        SELECT username FROM bughunt_organizer_session WHERE token_hash = $1 AND expires_at > now()`, [tokenHash(token)]);
      return session?.username;
    },
    async organizerLogout(token) {
      if (token?.length === 43) {
        await pool.query('DELETE FROM bughunt_organizer_session WHERE token_hash = $1', [tokenHash(token)]);
      }
    },
  };
}
