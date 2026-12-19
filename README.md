# Bug Hunt

Bug Hunt is a two-round coding competition. Teams sign in with an organizer-issued access code, choose C++17, Java, or Python, and wait for the organizer to start. Teams solve programming repairs to transmit a rescue signal in Round 1, then unlock spaceship repairs in order in Round 2. Organizers control the contest from `/admin`, and `/projector` shows the live standings.

Use `backend/qa-team-login` for team and organizer rehearsal. The default QA fixture has 30 dummy teams and two challenges, **Thruster Sum** in Round 1 and **Correct the Heading** in Round 2. The launcher can start the app, PostgreSQL, and a local Judge0 together. The event server has a separate [deployment and recovery runbook](Backend/deploy/README.md).

To take over deployment in another chat or tool, use the [deployment handoff](Backend/deploy/HANDOFF.md).

## How it works

```text
Team, organizer, and projector browsers
                   |
         Next.js pages and /api proxy
                   |
              Express API
                   |
  PostgreSQL (clock, sessions, drafts, receipts, scores)
                   |
            Bug Hunt worker  <-->  Judge0
```

The API saves a submission and returns a receipt. The worker takes the saved job, sends its tests to Judge0, and records the verdict and points in PostgreSQL. The player and organizer screens poll the API for updates. The server owns round deadlines and accepts or rejects submissions against those deadlines. A stale browser clock cannot extend a round.

## Start a fresh rehearsal

1. Start Docker Desktop with Linux containers and wait for it to finish starting.
2. Open PowerShell and clone the QA branch.

   ```powershell
   git clone --branch backend/qa-team-login https://github.com/AbdulRafay112/BugHunt.git
   cd BugHunt
   ```

   Already cloned? Switch to `backend/qa-team-login` and run `git pull --ff-only origin backend/qa-team-login`.

3. From the repo root, run this command.

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\qa\start-rehearsal.ps1 -WithLocalJudge
   ```

4. Wait for **Judge0 ready for Python, C++17 and Java**, then open the **Team site** and **Admin** URLs. The first run pulls and builds Docker images and can take several minutes. The launcher waits until Judge0 runs actual test programs in all three languages. Omit `-WithLocalJudge` for a UI-only rehearsal.

The bundled runner uses a pinned community image on Windows x64 with Docker Desktop Linux containers and cgroup v2. The Compose file includes its databases, cgroup configuration, and rollover fix. If setup fails, run the **View rehearsal logs** command printed by the launcher and check the first error. For a Docker engine connection error, open Docker Desktop and wait until `docker info` succeeds. For an `isolate` error, include the `judge-executor` logs when reporting it.

Each run creates its own database, project name, and free localhost port. The script also creates the organizer account and prints a `docker compose ... stop` command for that run. Stopping or restarting its containers keeps the database. Run the script again for a clean contest. Each local preview port has its own organizer session. Older preview builds can be opened in a separate browser profile if their sessions conflict.

### Rehearse with all 30 questions

Get the organizer's full-bank QA ZIP through your private team channel and extract it outside the repository. The package uses the same dummy team accounts listed below. Give Claude Code access to the extracted directory when it needs to validate the whole bank. Run this from the repo root and replace the example path with your extracted `contest.json` path.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\qa\start-rehearsal.ps1 -ContestFile 'C:\Private\BugHunt-Full-Bank-QA\contest.json' -WithLocalJudge
```

The launcher creates a fresh database with 20 Round 1 and 10 Round 2 questions. Start the rounds from `/admin`. To use an existing Judge0, set `JUDGE0_URL` to its container-reachable address, optionally set `JUDGE0_AUTH_TOKEN`, and pass `-WithJudge`.

On a shell without PowerShell, set `QA_CONTEST_FILE` to the absolute fixture path, then add `--profile judge` to the fixed-port Compose commands below for live judging. Use a fresh Compose project name so it gets a fresh database.

### Run at a fixed port on Windows, macOS, or Linux

Use the same commands on a new clone or to bring back the default QA database.

```sh
docker compose -f compose.qa.yml up --build -d --wait
```

Open [the team site](http://127.0.0.1:8085/) and [the admin panel](http://127.0.0.1:8085/admin). For the fixed-port setup only, run this once to create the organizer. The quoted password is the public local QA password.

```sh
echo 'BugHunt-QA-Organizer-Only' | docker compose -f compose.qa.yml exec -T -e ORGANIZER_PASSWORD_FILE=/dev/stdin api node setup-organizer.js qa-organizer
```

Rerunning organizer setup signs that organizer out. If port 8085 is occupied or an existing QA database lacks Round 2 sample data, use the fresh rehearsal launcher or choose a new Compose project and set `QA_WEB_PORT` to a free port. Use `docker compose -f compose.qa.yml stop` for the fixed-port stack. If startup fails, check `docker compose -f compose.qa.yml logs seed api web`. For a named rehearsal, add `-p <project-name>` to Compose commands as shown in the launcher output.

## QA sign-in accounts

These accounts are for the local dummy roster. Testers share an account only when testing the one-session rule. Use individual credentials for shared or production environments.

| Organizer username | Organizer password |
| --- | --- |
| `qa-organizer` | `BugHunt-QA-Organizer-Only` |

| Team name | Access code |
| --- | --- |
| QA Team 01 | `BugHunt-QA-Team-01-Only` |
| QA Team 02 | `BugHunt-QA-Team-02-Only` |
| QA Team 03 | `BugHunt-QA-Team-03-Only` |
| QA Team 04 | `BugHunt-QA-Team-04-Only` |
| QA Team 05 | `BugHunt-QA-Team-05-Only` |
| QA Team 06 | `BugHunt-QA-Team-06-Only` |
| QA Team 07 | `BugHunt-QA-Team-07-Only` |
| QA Team 08 | `BugHunt-QA-Team-08-Only` |
| QA Team 09 | `BugHunt-QA-Team-09-Only` |
| QA Team 10 | `BugHunt-QA-Team-10-Only` |
| QA Team 11 | `BugHunt-QA-Team-11-Only` |
| QA Team 12 | `BugHunt-QA-Team-12-Only` |
| QA Team 13 | `BugHunt-QA-Team-13-Only` |
| QA Team 14 | `BugHunt-QA-Team-14-Only` |
| QA Team 15 | `BugHunt-QA-Team-15-Only` |
| QA Team 16 | `BugHunt-QA-Team-16-Only` |
| QA Team 17 | `BugHunt-QA-Team-17-Only` |
| QA Team 18 | `BugHunt-QA-Team-18-Only` |
| QA Team 19 | `BugHunt-QA-Team-19-Only` |
| QA Team 20 | `BugHunt-QA-Team-20-Only` |
| QA Team 21 | `BugHunt-QA-Team-21-Only` |
| QA Team 22 | `BugHunt-QA-Team-22-Only` |
| QA Team 23 | `BugHunt-QA-Team-23-Only` |
| QA Team 24 | `BugHunt-QA-Team-24-Only` |
| QA Team 25 | `BugHunt-QA-Team-25-Only` |
| QA Team 26 | `BugHunt-QA-Team-26-Only` |
| QA Team 27 | `BugHunt-QA-Team-27-Only` |
| QA Team 28 | `BugHunt-QA-Team-28-Only` |
| QA Team 29 | `BugHunt-QA-Team-29-Only` |
| QA Team 30 | `BugHunt-QA-Team-30-Only` |

## What to test in the admin panel

Start with organizer sign-in, then use dummy teams to see how the controls affect the player screens. Use distinct teams for sign-in, code rotation, and disqualification. Keep the player tab visible while operating the admin panel in a second window or profile. For a fast run, use the organizer controls to end each round early.

| Test | What to do | Expected result |
| --- | --- | --- |
| Organizer sign-in | Open `/admin` in a separate profile. Try a wrong password, then use the QA organizer account. | A wrong password keeps the sign-in screen visible. A valid session opens the clock, roster, activity, and broadcasts. |
| Team sign-in and roster | Try a wrong team code, then sign in with a dummy team. Pick a language, confirm, and refresh. Search for that team in the admin roster. | Wrong code fails. The confirmed language survives refresh and the team sees the Round 1 waiting screen. The roster lists 30 teams and shows the signed-in team as active. |
| One active session | While signed in, try the same team in a separate browser profile. Sign out from the first browser and try again. | The second sign-in initially reports an active session. After sign-out, the new login succeeds and retains the language. |
| Start Round 1 | Click **Start Round 1** as organizer and watch the team screen. | The arena opens on the next refresh, the clock starts a 60-minute round, and the waiting-room tab disappears. Round 2 is still locked. |
| Pause, resume, and extend | Pause Round 1, check the team countdown and Submit control, resume, then add five minutes. | The timer freezes and Submit is disabled during the pause. The remaining time is restored on resume and the extension appears for teams. |
| Broadcast | Send a short test message as organizer. On the player site, mark the toast as read, then open the bell. | A toast appears automatically on the next poll. The bell keeps the latest message after the toast closes. |
| Release a session | Find a signed-in team in the roster, click **Release Session**, and enter a reason. Sign in again using the same code. | The previous session is revoked. The old code still works, and saved language, drafts, and points are retained. |
| Replace a code | Select a different test team, choose **Replace Code**, supply a reason, and copy the new code. Try the old and then the new code. | The old code and session stop working. The new code signs the team in with its saved progress. The action appears in the audit list. |
| Two tab switches | During a running round, switch a spare player's tab away and back. Read the warning, then switch away and back again. | The first switch shows a warning and keeps the team signed in. The second signs it out, shows **Team disqualified**, blocks another login even after code replacement, and flags the admin roster. A refresh after the first warning preserves the warning without adding a strike. |
| Restore a tab-disqualified team | Restore that team from the roster with a reason. Sign in again using the current code. | The team regains access with its saved work and points, the active strikes are cleared, and an audit entry records the restoration. |
| Round transition | End Round 1. Extend the break, then choose **Start Round 2 now**. | The player sees the Round 1 completion animation and the break. The break deadline updates and Core Meltdown opens with a full 75 minutes. |
| Organizer disqualification | Use a spare team in the roster, choose **Disqualify**, enter a reason, and confirm. | The session is revoked, the team is excluded from rankings, and the reason is recorded with the organizer's name. |
| Projector | Open `/projector` from the admin panel. | The public standings refresh and show counted wrong attempts alongside marks. |
| Completion and repeat | End Round 2, check the completed state, and run the fresh rehearsal command again. | The finished run keeps its results and Round 1 stays disabled. The new URL is a separate contest with Round 1 ready to start. |
| Layout and accessibility | Check the player and admin sites at phone and desktop sizes. Try keyboard navigation and reduced-motion settings. | Main controls stay reachable, tables scroll within their panels, messages remain readable, and reduced motion quiets player animations. |

Allow roughly five seconds for round changes and broadcasts to reach the player screen. The countdowns follow the server's time. If your laptop is hosting QA, leave its system clock alone because the database runs there too.

## Rule-book question bank

The official format is 20 Programming Fundamentals repairs in 60 minutes and 10 object-oriented repairs in 75 minutes. Each round is worth 50 marks. Round 1 order is shuffled consistently for each team. Round 2 sectors unlock in order. Rankings use combined marks and then fewer wrong submissions. Compile errors, runtime errors, and timeouts count as failed attempts. Internal judging errors do not count.

Set `"ruleBook": true` in the private contest JSON before importing it into a fresh event database. The importer checks 10 easy questions at 1 mark, 5 medium at 3 marks and 5 hard at 5 marks in Round 1, and 10 at 5 marks in Round 2. Use Round 2 question order in the file to set the repair sequence. Prepare and validate the official bank using the [private question-bank workflow](qa/question-bank-corrections.md). Keep the real roster, archives, hidden tests, reference answers, and generated files outside Git.

## API and bug reports

For Postman, use the rehearsal origin plus `/api` and keep its cookie jar enabled. Team and organizer sign-ins set separate session cookies. On POST, PUT, and DELETE requests, send an `Origin` header matching the rehearsal origin. Organizer POSTs also need `X-BugHunt-Admin: 1`. The direct Express API still supports bearer tokens for CLI clients. See the [player API guide](Backend/FRONTEND-INTEGRATION.md) and [organizer API reference](Backend/ADMIN-FRONTEND.md) for route examples.

With Node.js 20 or later installed, run these from the repo root in PowerShell. Use `npm` in shells that run it directly.

```powershell
npm.cmd --prefix Backend ci
npm.cmd --prefix Backend test
npm.cmd --prefix Frontend ci
npm.cmd --prefix Frontend run build
```

Set `TEST_DATABASE_URL` to a disposable PostgreSQL database and rerun the backend tests to include the database integration cases. Review skipped tests in the output. For live end-to-end judging, test a known good and known bad submission in each of the three languages, verify the score and unlock behavior, then rehearse worker recovery and a 30-team submission burst on the intended event host. A healthy `/api/health` response verifies the app can reach its database. Use the worker smoke test to verify judging separately. Release readiness depends on measured queue and verdict times on the event host.

A QA report should include the commit SHA, browser and device, test name, steps, and the expected and actual results. For API failures, include the route, status, and error code. Keep passwords, bearer tokens, and session cookies out of screenshots and reports.

Use the [Claude Code QA instructions](qa/CLAUDE-CODE-TEST-GUIDE.md) for a full test run, including scoring, concurrent submissions, failure recovery, and deployment readiness.
