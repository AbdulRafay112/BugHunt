import express from 'express';
import { cors, error, handleError } from './http.js';
import { createMockGame } from './mock-game.js';
import { registerArenaRoutes, registerPublicArenaRoutes } from './routes/arena.js';
import { registerEditorRoutes } from './routes/editor.js';
import { registerSubmissionRoutes } from './routes/submissions.js';
import { authenticate, registerLogin, registerTeamRoutes } from './routes/team.js';

export function createApp({ origins = [], now = Date.now, judgeDelayMs = 1200 } = {}) {
  const app = express();
  const api = express.Router();
  const game = createMockGame({ now, judgeDelayMs });

  app.disable('x-powered-by');
  app.use(cors(origins));
  app.use(express.json({ limit: '640kb' }));

  registerPublicArenaRoutes(api, game);
  registerLogin(api, game);
  api.use(authenticate(game));
  registerTeamRoutes(api);
  registerArenaRoutes(api, game);
  registerEditorRoutes(api);
  registerSubmissionRoutes(api, game);

  app.use('/api', api);
  app.use((_req, res) => error(res, 404, 'not_found', 'Route not found.'));
  app.use(handleError);
  return app;
}
