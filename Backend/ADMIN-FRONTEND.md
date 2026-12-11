# Bug Hunt organizer panel API

Open `/admin` for the React organizer panel. It uses relative `/api` URLs so browser requests go through the Next.js proxy. See the [QA walkthrough](../README.md) to start a local rehearsal and sign in.

## Organizer session

Call `GET /api/admin/me` when the page opens. A 200 response contains `{"username":"event-lead"}`. A 401 means show the organizer sign-in form. Keep team and organizer sessions independent. For all admin POST requests, set `X-BugHunt-Admin: 1`. Send `Content-Type: application/json` for JSON bodies. Use same-origin cookies. The browser manages the eight-hour HTTP-only cookie. Treat 204 responses as empty.

| Action | Method and path | Payload or response |
| --- | --- | --- |
| Sign in | `POST /api/admin/login` | Send `{username,password}`. Returns `{username}`. Handle 401 and 429. |
| Sign out | `POST /api/admin/logout` | Returns 204 and clears the organizer session. |
| Read session | `GET /api/admin/me` | Returns `{username}` or 401. |

## Round and team controls

| Action | Method and path | Payload or response |
| --- | --- | --- |
| Read round | `GET /api/admin/rounds/current` | Returns `{roundNo,status,startedAt,endsAt,serverTime,pausedAt,intermissionEndsAt}`. |
| Start, pause, resume | `POST /api/admin/rounds/{roundNo}/{action}` | Use `start`, `pause` or `resume`. Returns the updated round. |
| Extend | `POST /api/admin/rounds/{roundNo}/extend` | Send `{minutes,expectedEndsAt}` with 1–60 minutes and the last deadline from the API. |
| End a round | `POST /api/admin/rounds/{roundNo}/end` | Ends a running or paused round. Returns the current state, which is Round 2 intermission after ending Round 1, or `ended` after ending Round 2. Previously queued submissions still receive verdicts. |
| Extend the break | `POST /api/admin/rounds/2/extend-break` | During intermission, send `{minutes,expectedEndsAt}` with 1–60 minutes and the current `intermissionEndsAt`. |
| Start Round 2 early | `POST /api/admin/rounds/2/start` | After Round 1 closes, send `{"skipIntermission":true}` to start during the break. Round 2 needs questions loaded and gets 75 minutes. |
| List teams | `GET /api/admin/teams` | Returns rows with `id`, `name`, `language`, `codeVersion`, `sessionId` and `sessionExpiresAt`. Both session fields are null when no login is active. |
| Release session | `POST /api/admin/teams/{teamId}/release-session` | Send `{sessionId,reason}` using the roster's session ID. Returns 204. Keeps the code, language, and progress. |
| Replace a code | `POST /api/admin/teams/{teamId}/replace-code` | Send `{expectedVersion,reason}` using the roster's code version. Returns `{team,accessCode}`. Show the replacement once and offer private copy. |
| Disqualify a team | `POST /api/admin/teams/{teamId}/disqualify` | Send `{reason}`. Returns `204`, revokes the session, excludes the team from ranked standings, and retains its work for review. |

Confirm actions that affect the round clock or team access. On 409, refresh the relevant data and show the reason before retrying. Use server time for the countdown.

A completed contest keeps the last round in `ended` and retains its scores, submissions, and audit history. Use a fresh QA rehearsal to return to Round 1.

The roster's `disqualifiedAt` and `disqualifiedRoundNo` fields identify teams removed after two tab switches during active rounds. Player clients report through `POST /api/auth/tab-switch` with the team bearer token and `{roundNo, eventId}`. Generate a new 32-character lowercase hexadecimal event ID for each switch and reuse it on retries. The first switch returns `{status: "warned", tabSwitches: 1}`. The second returns `{status: "disqualified", tabSwitches: 2}`, revokes the session, and blocks further login. Login and `/api/me` include `tabSwitches: 1` for a warned team. Session release and access-code replacement preserve progress, warnings, and disqualification.

## Monitoring and announcements

| Action | Method and path | Payload or response |
| --- | --- | --- |
| Overview | `GET /api/admin/overview` | Returns `{round,teams,activeTeams,questions,queued,running,oldestQueuedAt,recentErrors,health}`. `questions` maps round IDs to loaded counts. `recentErrors` covers 15 minutes. Show a disconnected state if this request fails. |
| Judge errors | `GET /api/admin/judge-errors` | Up to 30 internal errors with receipt ID, team, challenge, language, and time. |
| Retry failed judging | `POST /api/admin/judge-errors/retry` | Requeues every internal error with its original receipt and timestamp. Returns `{ "requeued": 3 }` or `409` if the worker or Judge0 is disconnected. |
| Restore team | `POST /api/admin/teams/:teamId/restore` | Sends `{ "reason": "Organizer reviewed the tab switches" }`. Returns `204` when restored or `409` if the team has no active tab-switch disqualification. The roster's `canRestore` field controls whether the action is available. |
| Activity | `GET /api/admin/activity` | Up to 50 entries with `{id,action,organizer,roundNo,teamId,message,createdAt,endsAt}`. Older actions may have a null organizer. |
| Send announcement | `POST /api/admin/announcements` | Send `{message}`, at most 500 characters. Returns `201 {id,message,createdAt}`. Preview before sending. |
| Read announcement | `GET /api/announcements/latest` | Team bearer token. Returns the latest announcement or JSON `null`. Poll in the waiting room and arena, detect updates by ID, and render as plain text. |

`health.worker` is `online` or `offline`. `health.judge0` is `reachable`, `unreachable`, or `unknown`. Reachable means Judge0 responded and advertises the configured languages. A live submission rehearsal checks execution. Compare loaded question counts against the final event plan before starting.

## Provision a local organizer

With QA Compose running, place the password in a private file outside the repository. In PowerShell:

```powershell
Get-Content -Raw -LiteralPath 'C:/private/organizer-password.txt' |
  docker compose -f compose.qa.yml exec -T -e ORGANIZER_PASSWORD_FILE=/dev/stdin api node setup-organizer.js event-lead
```

Use a 3–40 character lowercase username and a 16–256 character password. Running the command for an existing organizer rotates the password and revokes their sessions. Production uses HTTPS and the secure cookie default. Set the frontend's server-side `ORGANIZER_ORIGIN` to its public origin without a trailing slash.
