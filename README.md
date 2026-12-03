# Bug Hunt team login rehearsal

## Run it after cloning

Start Docker Desktop, then run these commands in a terminal. Docker installs the dependencies and starts all services.

```sh
git clone --branch backend/qa-team-login https://github.com/AbdulRafay112/BugHunt.git
cd BugHunt
docker compose -f compose.qa.yml up --build -d --wait
```

Open **http://127.0.0.1:8085/**. For a direct API check, open **http://127.0.0.1:8085/api/health** and expect `{"ok":true}`.

In an existing clone, switch to backend/qa-team-login, pull the latest changes, then run the Compose command above. The first build downloads dependencies and can take several minutes.

The command starts the React frontend, Express API, and an isolated PostgreSQL database. Setup inserts 30 dummy teams and one placeholder code question. It keeps the rehearsal database across restarts. The login rehearsal needs no Judge0 worker or organizer key.

| Team name | Access code |
| --- | --- |
| QA Team 01 | `BugHunt-QA-Team-01-Only` |
| QA Team 02 | `BugHunt-QA-Team-02-Only` |
| QA Team 30 | `BugHunt-QA-Team-30-Only` |

The same pattern works for `01` through `30`. Use a different team to try a different language. These public test credentials are for the local rehearsal database.

## What the lead should see

```text
Login form
  |  Enter QA Team 01 + BugHunt-QA-Team-01-Only
  |  POST /api/auth/login
  v
Team lobby: "QA Team 01" + Choose a language
  |  Select Python and click Confirm Python
  |  PUT /api/me/language
  v
Round status: "Checking round status... -> Waiting for Round 1 to start"
  |  GET /api/rounds/current every 5 seconds
  |  Refresh -> GET /api/me -> same team and saved language
  v
Same team and saved language
```

| Step | Request and sample response | What appears |
| --- | --- | --- |
| Try a wrong code | `POST /api/auth/login` with `{"teamName":"QA Team 01","accessCode":"wrong"}` returns `401 {"error":{"code":"unauthorized","message":"Check your team name and access code."}}`. | The login form stays open with the error. |
| Sign in | `POST /api/auth/login` with `{"teamName":"QA Team 01","accessCode":"BugHunt-QA-Team-01-Only"}` returns `200 {"token":"<team token>","team":{"id":1,"name":"QA Team 01","language":null}}` on a fresh database. | The team lobby greets QA Team 01 and asks for a language. |
| Confirm Python | `PUT /api/me/language` with `{"language":"python"}` and `Authorization: Bearer <team token>` returns `200 {"id":1,"name":"QA Team 01","language":"python"}`. | The picker closes and the lobby loads the round. |
| Read the round | `GET /api/rounds/current` with the team token returns `200`. Key fields are `{"roundNo":1,"status":"scheduled","startedAt":null,"endsAt":null}`; the response also includes server time and pause/break fields. | The team sees the Round 1 waiting message. |
| Refresh | `GET /api/me` returns `200 {"id":1,"name":"QA Team 01","language":"python"}` with the existing token. | The browser restores the lobby and skips the language picker. |

PostgreSQL stores a hash of each team code. A team can have one active session. To test, sign in normally, then try the same credentials in a private window. The second sign-in should be rejected. Use **Sign out** in the first browser, then retry in the private window. The team keeps its language and progress. Closing a tab leaves the session active. Sessions expire after 12 hours, and an organizer can replace the team code to revoke a lost session.

Stop the stack with `docker compose -f compose.qa.yml down`. The local database is kept so the lead can return to an existing team. Judge0 and the organizer panel are outside the login rehearsal. If port 8085 is already in use, set the QA_WEB_PORT environment variable to another port before starting the stack. If a service fails, run `docker compose -f compose.qa.yml logs seed api web`.

## Planned event flow after the lobby

```text
Main registration portal -> Bug Hunt team roster -> Sign in -> Pick language
  -> Wait for organizer -> Round 1 (60 min)
  -> 15-minute break -> Round 2 (60 min) -> Leaderboard
```

- **Round 1 direction.** A bank of 75 questions and 15 shuffled questions per team. Confirm how options, scoring and the difficulty mix work before building assignment and grading. Keep each team's assignment fixed after refresh so the questions and answers stay together.
- **Round 2 direction.** Ship repairs are agreed. Start with two required repairs that fit 60 minutes. Add a third only if a timed playtest supports it. The existing Drift Rescue demo uses fictional tasks for visual testing.
- **Round 2 code flow.** Fetch a room, edit or restore a draft, send code to `POST /api/submissions`, and receive a queued receipt such as `{"submissionId":42,"status":"queued"}`. Poll `GET /api/submissions/42`. A real `accepted` verdict repairs the room and updates progress. The login rehearsal stops at the lobby.
- **Event capacity.** Plan for at most 30 real teams. Use the QA roster only for rehearsals.
