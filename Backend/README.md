# Bug Hunt mock API

Frontend teammates can start with the [frontend integration and laptop rehearsal guide](FRONTEND-INTEGRATION.md).

The commands below start the in-memory demo. For the persistent API and Judge0 worker, see [deployment](deploy/README.md). Set `TEST_DATABASE_URL` to run the PostgreSQL integration test in a disposable schema alongside the regular mock test.

Run these commands from the Backend directory with Node.js 20 or newer.

```sh
npm ci
npm test
npm start
```

The mock listens on `http://127.0.0.1:3000`. Use a local HTTP server for the frontend. The API allows `http://localhost:5500` and `http://127.0.0.1:5500` by default. Set `CORS_ORIGINS` to a comma-separated list for other local preview origins.

## Try the player flow

1. `POST /api/auth/login` with `{"teamName":"Nova Squad","accessCode":"NOVA-1234"}`. For a second team use Orbit Breakers and ORBIT-5678. These are mock roster entries for teams registered outside Bug Hunt.
2. Use the returned token as `Authorization: Bearer <token>` on each team request. The login response and `GET /api/me` include the team's current `language`, initially null.
3. `PUT /api/me/language` with `{"language":"python"}`. The options are `python`, `cpp`, and `java`. The mock saves one language per team across both browsers and subsequent sign-ins until the server restarts. Confirming the same selection again succeeds. Trying a different language returns 409.
4. `GET /api/rounds/current` supplies the server clock and deadline. `GET /api/challenges` returns five open rooms after language selection. `GET /api/challenges/12` returns the Engine question and just the chosen starter.
5. `POST /api/submissions` returns a receipt for the editor's code. For an accepted Python mock attempt, send:

   ```json
   {
     "challengeId": 12,
     "language": "python",
     "code": "a, b = map(int, input().split())\nprint(a + b)",
     "idempotencyKey": "demo-click-1"
   }
   ```

6. Poll `GET /api/submissions/101` using the receipt ID returned by the POST. After about 1.2 seconds the mock checks for the expected arithmetic expression as plain text. It runs no submitted programs. For a wrong answer, submit the original starter after the eight-second cooldown using a fresh key. Reuse a key only when retrying the same click.

Also available:

- `GET /api/health`
- `GET /api/me/summary`
- `GET /api/submissions?challengeId=12`
- `GET`, `PUT`, and `DELETE /api/drafts/12/python`. PUT takes `{"code":"..."}`.
- `GET /api/leaderboard` for teams
- `GET /api/public/leaderboard` and `GET /api/public/progress` for the projector

## Where to start reading the code

Follow a request from `routes/api.js` to a controller, then to the model and JSON view.

- `server.js` starts the server. `app.js` connects the middleware and API router.
- `controllers/` handles HTTP requests for teams, the arena, the editor, and submissions.
- `models/mock-game.js` owns the in-memory team state, round clock, mock judging, and scores.
- `views/api-view.js` builds the JSON responses for team identities, questions, and submission receipts and verdicts.
- `http.js` holds shared request checks and error responses. `fixtures.js` holds the demo questions.

## Mock scope

The 60-minute round starts when the server starts. Restarting clears team language selections, attempts, scores, drafts, and sessions. All teams get the same demo challenges. Staff controls, roster import, tab-switch reporting, Socket.IO, durable storage, and Judge0 are future integrations. Use this server only for local development. The codes and in-memory tokens are demo credentials.
