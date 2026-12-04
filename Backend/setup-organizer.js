import { readFile } from 'node:fs/promises';
import { createPool, transaction } from './postgres.js';
import { hashCode } from './models/credentials.js';
import { prepareRounds } from './models/rounds.js';
import { prepareTeamRecovery } from './models/team-recovery.js';
import { prepareOrganizers, validUsername } from './models/organizers.js';

const { DATABASE_URL, ORGANIZER_PASSWORD_FILE } = process.env;
const username = process.argv[2];
if (!DATABASE_URL || !ORGANIZER_PASSWORD_FILE || !validUsername(username)) {
  throw new Error('Set DATABASE_URL and ORGANIZER_PASSWORD_FILE, then pass a lowercase organizer username.');
}
const password = (await readFile(ORGANIZER_PASSWORD_FILE, 'utf8')).replace(/\r?\n$/, '');
if (password.length < 16 || password.length > 256) throw new Error('Use a password of 16–256 characters.');
const passwordHash = await hashCode(password);
const pool = createPool(DATABASE_URL);
try {
  await transaction(pool, async client => {
    await prepareRounds(client);
    await prepareTeamRecovery(client);
    await prepareOrganizers(client);
    await client.query(`INSERT INTO bughunt_organizer VALUES ($1, $2)
      ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash`, [username, passwordHash]);
    await client.query('DELETE FROM bughunt_organizer_session WHERE username = $1', [username]);
  });
  console.log('Organizer account saved. Previous sessions were revoked.');
} finally {
  await pool.end();
}
