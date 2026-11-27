import express from 'express';
import { cors, error, handleError } from './http.js';
import { createMockGame } from './models/mock-game.js';
import { createApiRouter } from './routes/api.js';

export function createApp({ origins = [], now = Date.now, judgeDelayMs = 1200 } = {}) {
  const app = express();
  const game = createMockGame({ now, judgeDelayMs });

  app.disable('x-powered-by');
  app.use(cors(origins));
  app.use(express.json({ limit: '640kb' }));

  app.use('/api', createApiRouter(game));
  app.use((_req, res) => error(res, 404, 'not_found', 'Route not found.'));
  app.use(handleError);
  return app;
}
