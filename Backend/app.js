import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { cors, error, handleError } from './http.js';
import { createMockGame } from './models/mock-game.js';
import { createApiRouter } from './routes/api.js';

export function createApp({ origins = [], now = Date.now, judgeDelayMs = 1200,
  game = createMockGame({ now, judgeDelayMs }), trustProxy = false, limitLogin = false,
  roundAdminKey, secureOrganizerCookie = false } = {}) {
  const app = express();
  app.set('trust proxy', trustProxy);

  app.disable('x-powered-by');
  app.use(cors(origins));
  app.use(express.json({ limit: '640kb' }));
  if (limitLogin) {
    app.post('/api/auth/login', rateLimit({
      windowMs: 60000,
      limit: 250,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) => error(res, 429, 'rate_limited', 'Try signing in again in a minute.'),
    }));
  }

  app.use('/api', createApiRouter(game, { roundAdminKey, secureOrganizerCookie }));
  app.use((_req, res) => error(res, 404, 'not_found', 'Route not found.'));
  app.use(handleError);
  return app;
}
