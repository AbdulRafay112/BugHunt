import { createApp } from './app.js';
import { createPostgresGame } from './models/postgres-game.js';
import { createPool } from './postgres.js';

const port = Number(process.env.PORT ?? 3000);
const production = process.env.NODE_ENV === 'production';
const { DATABASE_URL } = process.env;
if (production && !DATABASE_URL) throw new Error('Production requires DATABASE_URL.');
const host = process.env.HOST ?? '127.0.0.1';
const origins = (process.env.CORS_ORIGINS ?? (production ? '' : 'http://localhost:5500,http://127.0.0.1:5500'))
  .split(',').map(origin => origin.trim()).filter(Boolean);

const pool = DATABASE_URL && createPool(DATABASE_URL);
const game = pool ? await createPostgresGame(pool) : undefined;
const trustProxy = process.env.TRUST_PROXY === '1' ? 1 : false;
const server = createApp({
  origins, game, trustProxy, limitLogin: production, roundAdminKey: process.env.ROUND_ADMIN_KEY,
  secureOrganizerCookie: production && process.env.ORGANIZER_COOKIE_INSECURE !== '1',
}).listen(port, host, () => {
  console.log(`Bug Hunt ${pool ? 'PostgreSQL' : 'mock'} API listening at ${host}:${port}`);
});
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => server.close(async () => { if (pool) await pool.end(); }));
}
