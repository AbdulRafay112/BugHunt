# Bug Hunt QA on `backend/qa-team-login`

This branch runs the React player site and organizer panel against the Express API and PostgreSQL. Each fresh QA database has 30 dummy teams and one sample coding question per round. Start here to test the two-round flow. A separate Judge0 worker is required for real verdicts.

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
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\qa\start-rehearsal.ps1
   ```

4. Open the **Team site** and **Admin** URLs printed by the command. The first build can take several minutes. Use the same origin and port for all requests in that rehearsal. Open `/api/health` on that origin and expect `{"ok":true}`.

Each run creates its own database, project name, and free localhost port. The script also creates the organizer account and prints a `docker compose ... stop` command for that run. Stopping or restarting its containers keeps the database. Run the script again for a clean contest. Keep two rehearsals in separate browser profiles if you need both organizer sessions open, since cookies are shared across ports on the same hostname.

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

## What testers should test

Use distinct teams for ordinary play, code rotation, and disqualification. Use a second browser window or profile to watch the organizer panel without hiding the competing player's tab. For a fast run, use the organizer controls to end each round rather than waiting for the full timer.

| Test | What to do | Expected result |
| --- | --- | --- |
| Team sign-in | Try a wrong code, then sign in with a dummy team. Pick Python, C++17, or Java, confirm, and refresh. | Wrong code fails. The confirmed language survives refresh and the team sees the Round 1 waiting screen. The roster has 30 teams. |
| One active session | While signed in, try the same team in a separate browser profile. Sign out from the first browser and try again. | The second sign-in initially reports an active session. After sign-out, the new login succeeds and retains the language and saved progress. |
| Organizer sign-in | Open `/admin` in a separate profile. Try a wrong password, then use the QA organizer account. | A wrong password keeps the sign-in screen visible. A valid session opens the clock, team roster, judge activity, and broadcasts. |
| Start and navigate Round 1 | Click **Start Round 1** as organizer. Watch the team screen and open the sample question. | The arena opens on the next status refresh, the server deadline starts a 60-minute round, and the waiting-room tab disappears. Round 2 is still locked. |
| Pause, resume, and extend | Pause Round 1, check the team countdown and Submit control, resume, then add five minutes. | The timer freezes and Submit is disabled during the pause. The remaining time is restored on resume and the extension appears for teams. |
| Draft and receipt | Edit the starter, wait for the saved indicator, then refresh in the same tab. Submit once. | The draft is restored and Submit returns a queued receipt. With a live worker, the page updates to a verdict. |
| Broadcast | Send a short test message as organizer. On the player site, mark the toast as read, then open the bell. | A toast appears automatically on the next poll. The bell keeps the latest message after the toast closes. |
| Release a session | Find a signed-in team in the roster, click **Release Session**, and enter a reason. Sign in again using the same code. | The previous session is revoked. The old code still works, and saved language, drafts, and points are retained. |
| Replace a code | Select a different test team, choose **Replace Code**, supply a reason, and copy the new code. Try the old and then the new code. | The old code and session stop working. The new code signs the team in with its saved progress. The action appears in the audit list. |
| Two tab switches | During a running round, switch a spare player's tab away and back. Read the warning, then switch away and back again. | The first switch shows a warning and keeps the team signed in. The second signs it out, shows **Team disqualified**, blocks another login even after code replacement, and flags the admin roster. A refresh after the first warning preserves the warning without adding a strike. |
| Round transition | End Round 1. Extend the break, then choose **Start Round 2 now**. | The player sees the Round 1 completion animation and the break. The break deadline updates. Round 2 opens with a full 60 minutes and displays the Drift Rescue navigation repair. |
| Leaderboard | Open **Leaderboard** during a round and again after Round 2. Compare it with the other team's view. | Teams see the same rankings with their own row highlighted. Round totals update after accepted verdicts. Scores remain visible after the contest. |
| Completion and repeat | End Round 2, check the completed state, and run the fresh rehearsal command again. | The finished run keeps its results and Round 1 stays disabled. The new URL is a separate contest with Round 1 ready to start. |
| Layout and accessibility | Check the player and admin sites at phone and desktop sizes. Try keyboard navigation and reduced-motion settings. | Main controls stay reachable, tables scroll within their panels, messages remain readable, and reduced motion quiets player animations. |

Player state, announcements, and leaderboard refresh through polling. Allow roughly five seconds for changes to reach another browser. The database decides when a round ends and whether submissions are accepted. The browser displays the server's time using elapsed time between syncs. If the laptop is hosting QA, leave its system clock alone because the database runs there too.

## Test real code verdicts with Judge0

The basic Docker rehearsal can test submissions through the `queued` receipt. Connect to a working Judge0 instance for verdicts, scores, and repair animations. Use a private URL reachable from Docker. For example, `http://host.docker.internal:2358` works on Docker Desktop if a local Judge0 instance is reachable on that host port. Set `JUDGE0_AUTH_TOKEN` in your terminal if your instance requires one. Keep real tokens outside the repo.

```powershell
$env:JUDGE0_URL = 'http://host.docker.internal:2358'
docker compose -p <project-name> -f compose.qa.yml exec -e JUDGE0_URL -e JUDGE0_AUTH_TOKEN api node check-judge.js
docker compose -p <project-name> -f compose.qa.yml exec -e JUDGE0_URL -e JUDGE0_AUTH_TOKEN api node worker.js
```

Replace `<project-name>` before running the commands. For the fixed-port stack, omit `-p <project-name>`. Keep the worker terminal open. In the admin panel, look for **Worker: online** and **Judge0: reachable**. The smoke test executes short programs in Python, C++17, and Java.

- **Round 1:** `Thruster Sum` should add the two inputs. With `2 3`, expect `5`. Submit the buggy starter first and verify it fails, then change the multiplication to addition and verify the accepted result.
- **Round 2:** `Correct the Heading` should add the signed correction. With `105 -30`, expect `75`. Change subtraction to addition and verify the accepted result, navigation repair animation, and leaderboard points.
- Use separate teams for all three languages. Verify a wrong answer adds zero points and an accepted solution awards points only once. A repeated submission inside the cooldown should show the wait. Report an internal judge failure separately from a wrong answer.

## API and bug reports

For Postman, use the rehearsal origin plus `/api`. Team calls use `Authorization: Bearer <team token>`. Organizer calls use the login cookie. For organizer POSTs in Postman, send `X-BugHunt-Admin: 1` and an `Origin` header matching the rehearsal origin. See the [player API guide](Backend/FRONTEND-INTEGRATION.md) and [organizer API reference](Backend/ADMIN-FRONTEND.md) for route examples.

With Node.js 20 or later installed, run `npm.cmd --prefix Backend ci` and `npm.cmd --prefix Backend test` in PowerShell. Set `TEST_DATABASE_URL` to a disposable PostgreSQL database to include the integration tests. Use `npm` in shells that run it directly. Keep the manual rehearsal checklist for browser behavior and real Judge0 verdicts.

A QA report should include the commit SHA, browser and device, test name, steps, expected and actual result, and whether Judge0 was connected. For API failures include the route, status, and error code. For judging, include the receipt ID and verdict. Keep passwords, bearer tokens, and session cookies out of screenshots and reports.

The QA questions are fixtures. The final question bank, round format, and scoring rules need separate event validation. A production run also needs a live Judge0 check and a rehearsal on the intended host. See the [deployment guide](Backend/deploy/README.md).
