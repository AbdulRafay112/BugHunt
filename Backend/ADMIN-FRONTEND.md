# Bug Hunt organizer panel API

Build the browser UI under `/admin`, using the React draft at `Frontend/src/components/AdminControlRoom.jsx`. The page currently returns 404 until the UI is wired. Use relative `/api` URLs for admin calls so the browser goes through the Next.js proxy.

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
| List teams | `GET /api/admin/teams` | Returns rows with `id`, `name`, `language`, `codeVersion`, `sessionId` and `sessionExpiresAt`. Both session fields are null when no login is active. |
| Release session | `POST /api/admin/teams/{teamId}/release-session` | Send `{sessionId,reason}` using the roster's session ID. Returns 204. Keeps the code, language, and progress. |
| Replace a code | `POST /api/admin/teams/{teamId}/replace-code` | Send `{expectedVersion,reason}` using the roster's code version. Returns `{team,accessCode}`. Show the replacement once and offer private copy. |

Confirm actions that affect the round clock or team access. On 409, refresh the relevant data and show the reason before retrying. Use server time for the countdown.

## Monitoring and announcements

| Action | Method and path | Payload or response |
| --- | --- | --- |
| Overview | `GET /api/admin/overview` | Returns `{round,teams,activeTeams,questions,queued,running,oldestQueuedAt,recentErrors,health}`. `questions` maps round IDs to loaded counts. `recentErrors` covers 15 minutes. Show a disconnected state if this request fails. |
| Judge errors | `GET /api/admin/judge-errors` | Up to 30 internal errors with receipt ID, team, challenge, language, and time. |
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
