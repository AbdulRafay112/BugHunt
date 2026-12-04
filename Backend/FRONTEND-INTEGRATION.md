# Bug Hunt frontend integration guide

For organizer sign-in, team recovery, and monitoring, see the [admin frontend handoff](ADMIN-FRONTEND.md).

Connect the frontend to this flow first.

```text
Sign in → choose one language → wait for organizers → Round 1 (60 min)
    → break (15 min) → wait for Round 2 → Round 2 (60 min) → results

Within either round: pick a room → edit or restore a draft → submit → check the verdict
```

## Connect to the laptop

- Join the same private Wi-Fi as the rehearsal laptop. For the current session, open `http://192.168.0.110:3081/api/health` in a browser on your computer. A healthy API returns `{"ok":true}`. If the laptop's Wi-Fi address changes, ask for the new base URL.
- Set your frontend's API base URL to `http://192.168.0.110:3081/api`. Keep it in one config value so the same frontend build can move to an HTTPS API later.
- Run the frontend locally over HTTP. The rehearsal API allows `http://localhost:5500`, `http://127.0.0.1:5500`, `http://localhost:5173`, and `http://127.0.0.1:5173`. An origin is the scheme, hostname, and port shown in your browser. Share your origin with the backend owner if you use a different port. If Postman can connect but your browser cannot, check the browser's network console and any local-network permission prompt.
- The laptop stays on during the test. Teammates on a different network can use the local mock in their own checkout on port 3000 or wait for the staging deployment.

## Sign in with a rehearsal team

Ask the backend owner for one of the preloaded QA teams and its access code. Keep the codes in the team chat or a private message. Use a different QA team for each tester or language because the backend keeps one language per team.

`POST /auth/login` takes:

```json
{ "teamName": "QA Alpha", "accessCode": "<code from the backend owner>" }
```

On success, it returns a token and the team:

```json
{ "token": "<team token>", "team": { "id": 1, "name": "QA Alpha", "language": null } }
```

Send `Content-Type: application/json` with JSON bodies and `Authorization: Bearer <team token>` on team requests. For an unknown team or wrong code, expect `401` and ask the tester to check their credentials. Registration happens on the main event portal. The backend looks up the team in its database and checks the submitted code against its stored hash. An empty roster means every sign-in is rejected.

If login returns `language: null`, show the language picker. Send `PUT /me/language` with `{"language":"python"}`, `{"language":"cpp"}`, or `{"language":"java"}`. On later sign-ins, use the language already in the team response.

A valid login returns `409` with `error.code: "team_session_active"` if the team already has an active session. Keep the user on the sign-in form and direct them to sign out on the first browser. `POST /auth/logout` revokes the token on the server. Clear the browser’s session after a successful response. Organizer code replacement also revokes any active session. The language, drafts, and submissions are stored against the team and survive sign-out.

## Request and response reference

Paths below are relative to the API base URL. Team requests need the token.

| Method and path | Request | Success response |
|---|---|---|
| `GET /health` | Public | `{"ok":true}`. A database outage returns HTTP 503. |
| `POST /auth/login` | Public JSON body with `teamName`, `accessCode`. | `{token, team: {id, name, language}}`. |
| `POST /auth/logout` | Team bearer token. | `204`, even if that token was already revoked. |
| `GET /me` | Team token. | `{id, name, language}`. |
| `PUT /me/language` | `{language}`. | The updated team object. |
| `GET /rounds/current` | Team token. | `{roundNo, status, startedAt, endsAt, serverTime, pausedAt, intermissionEndsAt}` on the PostgreSQL API. All timestamps are UTC. Before a manual start, `startedAt` and `endsAt` are null. |
| `GET /me/summary` | Team token. | `{assigned, solved, points, wrongSubmissions, tabSwitches, penaltySeconds}`. |
| `GET /challenges` | Team token and chosen language. | Array of `{id, position, room, title, difficulty, points, status, languages}`. A list item's `languages` is an array of strings. |
| `GET /challenges/:id` | Team token and ID from the room list. | The room fields plus `story`, `expectedBehavior`, and `sampleTests` as an array of `{input, expectedOutput}`. In this response, `languages` contains `{language, buggyCode}` objects. |
| `GET /drafts/:id/:language` | Team token and chosen language. | `{code}`. Treat `404` as a missing draft and load the challenge's `buggyCode`. |
| `PUT /drafts/:id/:language` | `{code}`. | `204`, empty body. |
| `DELETE /drafts/:id/:language` | Team token. | `204`, empty body. Restore the starter code in the editor after a reset. |
| `POST /submissions` | `{challengeId, language, code, idempotencyKey}`. | `202` with `{submissionId, status}`. A retry with the original key returns the existing receipt and `200`. |
| `GET /submissions/:id` | Team token and **receipt ID** from Submit. | Verdict object shown below. |
| `GET /submissions?challengeId=12` | Team token and **question ID**. | Array of verdict objects, newest first. |
| `GET /leaderboard` | Team token. | The standings array shown below. |
| `GET /public/leaderboard` | Public. | Same standings array for the projector. |
| `GET /public/progress` | Public. | Array of `{teamId, teamName, cleared, assigned}`. |

| `status` | What teams see |
|---|---|
| `scheduled` | “Waiting for Round 1 to start” or “Waiting for Round 2 to start,” using `roundNo`. |
| `running` | Load `GET /challenges` for this round. Let teams switch freely between rooms and submit. Count down from `endsAt - serverTime`. |
| `paused` | Keep the editor available and disable Submit. Display the time remaining at the pause using `endsAt - pausedAt`. |
| `intermission` | Show the break countdown using `intermissionEndsAt - serverTime`. Round 2 is next. Hide the question list and keep checking for round updates. |
| `ended` | Show that the event is over. Keep verdicts and the leaderboard available. |

Poll `GET /rounds/current` about every five seconds while the tab is visible, and refresh immediately when it regains focus. Re-fetch the challenge list when the round opens or changes. The API decides whether a submission arrived in time. An accepted receipt can still receive a verdict after the timer reaches zero. Keep an editor draft in the browser if its last save fails at the round change.

During the break, this response would show five minutes remaining.

```json
{
  "roundNo": 2,
  "status": "intermission",
  "startedAt": null,
  "endsAt": null,
  "serverTime": "2027-01-15T10:10:00.000Z",
  "pausedAt": null,
  "intermissionEndsAt": "2027-01-15T10:15:00.000Z"
}
```

### Organizer controls

For Postman rehearsal, use `Authorization: Bearer <organizer key>`. Set the backend's `ROUND_ADMIN_KEY` to a random secret of at least 32 characters. For the web admin panel, sign organizers in to a server-side admin session. Have that server check the organizer's role and call these routes with the key. Keep the key in server-side configuration and use HTTPS. The organizer sign-in and this server-side connection still need to be built for the panel.

| Method and path | JSON body | Behavior |
|---|---|---|
| `GET /admin/rounds/current` | None | Reads the round state without a team login. |
| `POST /admin/rounds/1/start` | None | Opens Round 1 for 60 minutes. Repeating it during the same round keeps its original deadline. |
| `POST /admin/rounds/2/start` | None | Opens Round 2 for 60 minutes once the break has elapsed and Round 2 questions are loaded. This control is available for rehearsal while the automatic versus manual rule is pending. |
| `POST /admin/rounds/:roundNo/pause` | None | Pauses the clock and submission intake during an incident. Previously accepted work remains queued. |
| `POST /admin/rounds/:roundNo/resume` | None | Restores the time that was left when organizers paused. |
| `POST /admin/rounds/:roundNo/extend` | `{"minutes":5,"expectedEndsAt":"<current endsAt>"}` | Adds time for all teams in the current round. A stale deadline returns `409`, so retrying the same request cannot extend the round twice. |
| `GET /admin/teams` | None | Lists teams with `id`, `name`, `language`, and `codeVersion`. |
| `POST /admin/teams/:teamId/replace-code` | `{"expectedVersion":1,"reason":"Team reported a lost code"}` | Generates a new code, signs this team out on every device, and returns the new code once. Drafts, submissions, scores, language, and the round clock are preserved. |

On the **Teams** page, let organizers search by team name and confirm which team they are helping. The confirmation step should explain that all of that team's devices will be signed out and ask for a short reason. After the request succeeds, provide a copy button and share the replacement privately with the team.

```json
{
  "team": { "id": 4, "name": "Nova Squad", "language": "cpp", "codeVersion": 2 },
  "accessCode": "<new code shown once>"
}
```

Refresh the roster on `409 code_conflict` before offering to retry. If the response was lost but the version changed, the previous code is already disabled. Confirm a new replacement to issue a fresh code. Keep the code out of logs, analytics, and browser storage. The backend audit records the team, version, reason, and timestamp. The panel needs individual organizer accounts and its own actor audit to attribute actions to a person.

On the **Event** page, show the current state, countdown, and actions available for it. Keep these recovery actions separate in the interface.

| Incident | Organizer action |
|---|---|
| One team lost its code or thinks someone else has it | Verify the team's identity through the registration roster and replace the code. The team signs in again and continues with its existing work. |
| One team lost time because of a confirmed organizer-side issue | Record the incident for a ruling. Individual time compensation and individual restarts require a competition policy before they become panel actions. |
| Most teams are blocked, the API is unhealthy, or judging is backing up | Pause while the API is reachable, restore the affected service, and verify a submission and verdict. Resume the existing round once recovery is confirmed. If the API was unreachable during the incident, extension can compensate while the round is current. |
| A round may need to be rerun for everyone | Preserve the original competition and record an organizer ruling. A fresh run needs its own database and roster setup. The panel has no wipe or full-reset operation. |

For a new organizer-started rehearsal, omit `startsAt` and `endsAt` from the contest input. Assign questions to rounds with `roundNo: 1` or `roundNo: 2` on each question, keeping IDs unique across the contest. The API loads the catalogue at startup. The round clock and organizer action history survive API restarts.

Question counts, balanced team assignments, point values and tie-breaks, the final Round 2 start policy, and event-day capacity are pending. Use the questions returned by the API to build the map and treat current points as rehearsal values.

Example leaderboard row:

```json
{
  "rank": 1,
  "teamId": 1,
  "teamName": "QA Alpha",
  "round1Points": 10,
  "round2Points": 0,
  "totalPoints": 10,
  "challengesSolved": 1,
  "repairTimeSeconds": 120
}
```

## Send a fix and display the result

When the player clicks Submit, create a unique key for that click. Store it together with the submitted code until you get a receipt. If the network drops before you get a reply, resend that same body and key. For this HTTP rehearsal, `crypto.randomUUID()` works on a frontend served from localhost. A frontend framework can also supply its own UUID generator.

```json
{
  "challengeId": 12,
  "language": "python",
  "code": "a, b = map(int, input().split())\nprint(a + b)",
  "idempotencyKey": "58c41a00-9958-4a69-9c93-a4518059b2af"
}
```

1. `POST /submissions` gives a receipt such as `{"submissionId":1,"status":"queued"}`. Show **Queued**.
2. Poll `GET /submissions/1` every 1–2 seconds while the status is `queued` or `running`. The background worker sends the code to Judge0, saves the result, and updates points after a first solve.
3. Stop polling when the result is `accepted`, `wrong_answer`, `compile_error`, `runtime_error`, `time_limit`, or `internal_error`. For `accepted`, mark the room repaired and refresh progress and standings. For `internal_error`, show that judging was temporarily unavailable. That status carries no wrong-attempt penalty.
4. If the browser disconnects, keep the receipt and fetch it again after reconnecting. The receipt route is available after the round ends for attempts submitted on time.

Example final verdict:

```json
{
  "id": 1,
  "challengeId": 12,
  "status": "accepted",
  "passedTests": 2,
  "totalTests": 2,
  "message": null,
  "pointsAwarded": 10,
  "submittedAt": "2027-01-15T04:20:00Z"
}
```

Render status even when `message` is null. Keep hidden inputs, expected outputs, and reference solutions out of the browser. The status and test counts are enough for the verdict panel.

## Handle these responses in the UI

- `401` with `error.code: "unauthorized"` after a team request means sign in again.
- `409` with `language_required` means show the language picker. `language_already_selected` means reload `GET /me`.
- `403` with `round_not_running` means show a waiting or ended state. Check `GET /rounds/current`.
- `429` on Submit means use `error.retryAfterSeconds` for the button countdown. The rehearsal accepts a new attempt every eight seconds per team.
- For `204` draft responses, skip JSON parsing. The body is empty.

Example cooldown error:

```json
{
  "error": {
    "code": "rate_limited",
    "message": "Wait before submitting again.",
    "retryAfterSeconds": 6
  }
}
```

## First test pass

- Use a wrong code, then sign in with the correct code.
- Choose a language and confirm the editor shows the matching starter.
- Type a draft, refresh, and check it restores. Reset and check the starter comes back.
- In Python, open **Engine / Thruster Sum** and submit the original multiplication code. Expect `wrong_answer` after judging. Wait eight seconds, change `a * b` to `a + b`, and submit again. Expect `accepted`, the Engine room repaired, and 10 points for the first solve.
- Retry the same Submit request with its original key. Confirm the receipt ID stays the same. Use another preloaded team to confirm its attempt history and drafts are separate.
