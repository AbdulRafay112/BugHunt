# Bug Hunt frontend integration guide

Connect the frontend to this flow first.

```text
Sign in → choose one language → load the round and rooms
    → open Engine → edit or restore a draft → submit → check the verdict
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

## Request and response reference

Paths below are relative to the API base URL. Team requests need the token.

| Method and path | Request | Success response |
|---|---|---|
| `GET /health` | Public | `{"ok":true}`. A database outage returns HTTP 503. |
| `POST /auth/login` | Public JSON body with `teamName`, `accessCode`. | `{token, team: {id, name, language}}`. |
| `GET /me` | Team token. | `{id, name, language}`. |
| `PUT /me/language` | `{language}`. | The updated team object. |
| `GET /rounds/current` | Team token. | `{roundNo, status, startedAt, endsAt, serverTime}`. Timestamps are UTC. Status is `scheduled`, `running`, or `ended`. |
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

Use `serverTime` with `endsAt` to show the countdown. The backend makes the final decision about whether it can accept a submission. Use the challenge list to build the rooms and progress display. The rehearsal uses five sample questions. Keep the room count driven by the API while the organizers decide the final round rules.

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
