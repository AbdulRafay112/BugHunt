# Deploy Bug Hunt

For named organizer accounts and the browser API, see the [admin panel setup](../ADMIN-FRONTEND.md). Provision accounts against the intended database. Serve the frontend over HTTPS with its server-side `ORGANIZER_ORIGIN` configured and keep `ORGANIZER_COOKIE_INSECURE` unset in production.

This deployment runs one configured round with five questions shared by the imported teams. The frontend can poll the existing receipt route for verdicts. The API and worker share PostgreSQL. PostgreSQL stores the queue, so a saved receipt remains available across restarts. The worker talks to a separate Judge0 instance over a private network.

## Rehearse on a laptop first

Use the same Compose file with these settings in the local .env. Keep the laptop rehearsal database and roster separate from the event's database and roster. Set JUDGE0_URL to the private URL reachable from the worker container. If Judge0 runs in a Linux VM on the laptop, use the VM's reachable private address.

```dotenv
SITE_ADDRESS=http://localhost
PUBLISH_ADDRESS=127.0.0.1
HTTP_PORT=8080
HTTPS_PORT=8443
CORS_ORIGINS=http://localhost:5500,http://127.0.0.1:5500
```

Set a database password and prepare a contest file as described below. For an API-only rehearsal while setting up Judge0, use a placeholder private Judge0 URL and leave the worker stopped.

```sh
docker compose config --quiet
docker compose run --build --rm setup
docker compose up -d --build postgres api caddy
curl --fail http://localhost:8080/api/health
```

Once Judge0 is reachable, verify its verdicts before letting it take queued attempts.

```sh
docker compose run --rm worker node check-judge.js
docker compose up -d worker
```

Set Postman's base URL to http://localhost:8080/api. Use the team code and challenge ID from your rehearsal contest file.

### Measure capacity

From the Backend directory, set TEST_DATABASE_URL to a disposable PostgreSQL database and run `npm run test:load` (`npm.cmd run test:load` on Windows PowerShell). It starts its own loopback API, creates 120 test teams in a temporary schema, measures the login and simultaneous submission times, and checks that all receipts and scores are accounted for. To exercise the real runner, set JUDGE0_URL and, if required, JUDGE0_AUTH_TOKEN. Otherwise, the verdict timing uses a simulated judge. The test uses short sample programs and two tests per submission. Repeat on the intended event machine with the final questions and languages before deciding whether its judging capacity is sufficient.

### Check the C++ question bank

Keep the team-provided question archive outside the repository. Extract it into a private folder with the question IDs directly inside it. From the Backend directory, run `node validate-cpp-bank.js <folder> --inventory` to check that the expected source files and matching test inputs and outputs are present. After the live Judge0 smoke test passes, configure JUDGE0_URL and JUDGE0_AUTH_TOKEN and run the same command without `--inventory`. It checks each corrected program against all its tests and checks that each original program fails at least one test. The report prints only question IDs and verdicts.

With DATABASE_URL set, run `node import-cpp-bank.js <folder> [metadata.json]` to load the bank into `bughunt_cpp_question_bank`. Metadata is keyed by question ID and can hold titles and player-facing descriptions. The import is transactional and can be run again. Active contests still read `bughunt_challenge`. The first input/output pair is the archive sample.

## Configure the server

1. Install Docker and Compose on the API server. Configure DNS for the API domain. Allow HTTPS and HTTP for Caddy. PostgreSQL and the API container have no published ports.
2. Set up Judge0 CE on a compatible Linux host using its official release instructions. Restrict access to the API server over the private network, configure Judge0 authentication, and disable network access for submitted code. For C++17, set `ENABLE_COMPILER_OPTIONS=true` and `ALLOWED_LANGUAGES_FOR_COMPILER_OPTIONS=C++` in Judge0. The backend supplies the fixed `-std=c++17` flag. Verify the configured language IDs with Judge0's /languages endpoint.
3. From this deploy directory, copy .env.example to .env. Set POSTGRES_PASSWORD to a random hex string, SITE_ADDRESS to the API domain, and JUDGE0_URL to the private Judge0 HTTP(S) base URL. Set JUDGE0_AUTH_TOKEN if the runner requires it. CORS_ORIGINS is a comma-separated list of allowed browser origins.
4. Prepare contest.local.json. Keep it out of version control because it contains access codes and hidden tests. If using an external path, set CONTEST_FILE_PATH and give the container user read access. Each team needs a unique access code of 16–256 characters. Each question needs all three language starters and 2–8 tests. The first test is visible. The file shape is shown below. Provide five challenges and change the sample values.

```json
{
  "startsAt": "2027-01-15T04:00:00Z",
  "endsAt": "2027-01-15T05:00:00Z",
  "teams": [{ "name": "Nova Squad", "accessCode": "replace-with-a-unique-random-code" }],
  "challenges": [
    {
      "id": 12,
      "room": "Engine",
      "title": "Thruster Sum",
      "difficulty": "easy",
      "points": 10,
      "story": "The display shows the wrong total.",
      "expectedBehavior": "Read two integers and print their sum.",
      "starter": { "python": "...", "cpp": "...", "java": "..." },
      "tests": [{ "input": "2 3", "expectedOutput": "5" }]
    }
  ]
}
```

## Start and verify

```sh
docker compose config --quiet
docker compose run --build --rm setup
docker compose up -d --build
docker compose ps
curl --fail https://your-api-domain/api/health
docker compose exec worker node check-judge.js
```

The setup command initializes an empty competition database once. The health endpoint checks the API's database connection. The worker smoke test separately checks live Judge0 verdicts. Before the event, use a separate rehearsal database and active rehearsal window. Check login, language selection, and a correct and incorrect submission in all three languages from the browser or Postman. Confirm that a receipt survives an API restart and that stopping Judge0 yields a retry or an internal error without a wrong-attempt penalty. Verify PostgreSQL backups and restoration, then load-test the intended machine before opening the competition.

### If judging stalls during the event

1. In the admin panel, check **Worker**, **Judge0**, the oldest queued submission, and **Judge errors**. A running round shows an alert for disconnected judging, internal errors, or a queue older than one minute. A reachable Judge0 API can still have a stalled compiler or execution queue.
2. If teams are stuck waiting, **Pause round** and broadcast that submissions already received are saved. The server freezes the competition clock while paused. The worker leaves queued submissions in PostgreSQL while its Judge0 connectivity check is failing. Keep PostgreSQL and its data volume running.
3. Restore the affected service and run `docker compose exec worker node check-judge.js`. Check that the backlog is shrinking. Under **Judge errors**, choose **Retry failed judging** to replay saved submissions that ran out of automatic retries. The replay preserves the original receipt, source code, and submission time. It can finish after the round closes, and scoring still awards points only once per team and challenge.
4. Resume the round after judging recovers. Check the queue and Judge errors again before announcing final standings. An outage produces no wrong-attempt penalty. A recovered submission is scored using its actual verdict.

### Judge0 recovery commands

The worker runs known-good submissions at startup in all three languages. If Judge0 reports an infrastructure failure, it pauses dequeueing and probes the affected compiler or interpreter before resuming. A status request can retry using its existing Judge0 token, which avoids another compilation during a brief API interruption. For the bundled Windows QA runner, follow the [root README](../../README.md#start-a-fresh-rehearsal) and use the launcher’s printed logs command.

On the local Windows machine, run the following from PowerShell to inspect Judge0. Use the event server's Judge0 Compose project and configuration for the event deployment.

```powershell
Set-Location D:/judge0-v1.13.1
$judgeCompose = @('-p', 'judge0-v1131', '-f', 'docker-compose.yml', '-f', 'docker-compose.cgroupv2.yml', '-f', 'docker-compose.bughunt-rollover.yml')
docker compose @judgeCompose ps
docker compose @judgeCompose logs --tail 50 workers
```

If execution probes stay red and the worker is stalled, pause the round first, then run `docker compose @judgeCompose restart workers`. If the API itself is down, check `docker compose @judgeCompose logs --tail 50 server` and restart `server` if needed. Run the smoke test from the Bug Hunt deployment directory with `docker compose exec worker node check-judge.js`. Use the admin panel to retry failed receipts and resume the round once the backlog is moving. Keep the PostgreSQL and Redis volumes in place.

Judge0 launches a separate isolated submission for each test case. The defaults allow one active Java receipt across the PostgreSQL queue (`JUDGE_JAVA_WORKERS=1`) and one case at a time for that receipt (`JUDGE_JAVA_CASES_IN_PARALLEL=1`). C++ and Python can use the other available worker lanes. Benchmark those settings with the final roster and question bank on the event machine before raising either Java limit. Use `docker compose up -d worker` after changing the values so Compose applies the updated environment.
