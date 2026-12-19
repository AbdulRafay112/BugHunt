# Deploy Bug Hunt on one Linux VPS

Caddy serves the contest over HTTPS and forwards requests to Next.js. Next.js calls the private Express API. PostgreSQL stores teams, answers, scores and judging receipts. A Bug Hunt worker claims receipts and sends cases to Judge0. The Judge0 API, executor, database and Redis run on a separate Docker network with no published ports. The Judge0 services build from the official Linux image and suppress the startup scripts' dump of configuration to stdout. The same Bug Hunt stack can use an external private Judge0 instead.

The event release starts as a candidate on `backend/qa-team-login`. Rehearse the exact commit on the actual VPS with 30 dummy teams before loading the real roster. The local compile-once update passed both 30-team scoring bursts. The last mixed verdict took 55 seconds and the last all-Java verdict took 70 seconds. The ten-second target remains open. Review the latest results in the [handoff](HANDOFF.md).

## Prepare the VPS

1. Use Ubuntu 22.04 x86-64. Install Docker Engine and its Compose plugin. For the bundled Judge0 services, follow the official Judge0 CE 1.13.1 cgroup v1 setup and confirm `docker info --format '{{.CgroupVersion}}'` prints `1` after reboot. [Docker installation](https://docs.docker.com/engine/install/ubuntu/) · [Judge0 release setup](https://github.com/judge0/judge0/releases/tag/v1.13.1#deployment-procedure)
2. Point the contest hostname to the VPS, allow inbound TCP 80 and 443, and reserve SSH access for organizers. Only Caddy publishes application ports. Use the same HTTPS hostname for team login, organizer login, and the projector. [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)
3. In `Backend/deploy`, copy `.env.example` to `.env` and `judge0.conf.example` to `judge0.local.conf`. Set `SITE_ADDRESS` to the bare hostname. Generate separate random hex secrets for the Bug Hunt DB, Judge0 DB, Judge0 Redis, and Judge0 API token. Put the same Judge0 API token in `.env` as `JUDGE0_AUTH_TOKEN` and in `judge0.local.conf` as `AUTHN_TOKEN`. Keep the config files private. For an external Judge0, use `compose.yml` alone and set `JUDGE0_URL` and `JUDGE0_AUTH_TOKEN` for it.
4. Set `CONTEST_FILE_PATH` to the absolute path of the approved `contest.json`. Keep the full bank and roster outside the repo and allow the setup container user to read the fixture. Prepare separate databases for the rehearsal roster and event roster. [Question bank workflow](../../qa/question-bank-corrections.md)

### First login and configuration

Use the SSH username shown by OVHcloud and the public IPv4 address. Replace `YOUR_SSH_USER`, `YOUR_VPS_IP`, and `YOUR_CONTEST_HOST` throughout this guide. Run the connection from your laptop. Run the deployment commands in Bash on the VPS using an account that can run Docker. If your user needs `sudo`, prepend it to the Docker commands and put `sudo` before `docker` in the `compose` array below.

```bash
ssh YOUR_SSH_USER@YOUR_VPS_IP
```

On the fresh Ubuntu 22.04 server, install Docker Engine and the Compose plugin from Docker's Ubuntu repository. For the bundled Judge0 image, use `sudoedit /etc/default/grub` and append `systemd.unified_cgroup_hierarchy=0` inside the existing `GRUB_CMDLINE_LINUX` value. Run `sudo update-grub`, then `sudo reboot` and reconnect over SSH. Verify the cgroup version in the next block before starting the stack. [Docker installation commands](https://docs.docker.com/engine/install/ubuntu/#install-using-the-apt-repository) · [Judge0 system requirements](https://github.com/judge0/judge0/releases/tag/v1.13.1#system-requirements)

After installing Docker and configuring the kernel from step 1, check the runner prerequisites and clone the release branch.

```bash
uname -m
docker compose version
docker info --format '{{.CgroupVersion}}'
git clone --branch backend/qa-team-login https://github.com/AbdulRafay112/BugHunt.git
cd BugHunt
git rev-parse HEAD
git checkout --detach YOUR_REHEARSAL_COMMIT
cd Backend/deploy
umask 077
cp -n .env.example .env
cp -n judge0.conf.example judge0.local.conf
openssl rand -hex 32
```

Replace `YOUR_REHEARSAL_COMMIT` with the SHA selected for testing. Record it with your test results. Generate four separate values with `openssl rand -hex 32`. In `.env`, fill in `SITE_ADDRESS`, `POSTGRES_PASSWORD`, `JUDGE0_AUTH_TOKEN`, and `CONTEST_FILE_PATH`. In `judge0.local.conf`, replace `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, and `AUTHN_TOKEN`. Use the same token for `AUTHN_TOKEN` and `JUDGE0_AUTH_TOKEN`. Leave the private `JUDGE0_URL` at its default for the bundled runner. The Judge0 image reads the mounted `judge0.local.conf` as UID 1000, so grant that UID read access if the file owner differs.

Upload the rehearsal `contest.json` and `reference.json` privately over SSH, outside the checkout. For example, with a private `bughunt-bank` folder created under your VPS login home, run these from your laptop after replacing the two local paths.

```bash
scp /path/to/contest.json /path/to/reference.json YOUR_SSH_USER@YOUR_VPS_IP:~/bughunt-bank/
```

Use the absolute path of `bughunt-bank/contest.json` for `CONTEST_FILE_PATH`. The `setup` and `worker` images run as the `node` user with UID 1000. Give that user access to the mounted fixture files. Keep the containing directory private. Replace `/private/bank` below with the absolute path to `bughunt-bank`.

## Start and verify

Run these commands from `Backend/deploy`. Begin with `bughunt-rehearsal` and the dummy roster. Run the setup command once for each fresh project database. If you are restarting an initialized project, start at `up -d --wait`.

```bash
compose=(docker compose -p bughunt-rehearsal -f compose.yml -f compose.judge0.yml)
"${compose[@]}" config --quiet
"${compose[@]}" --profile setup build
"${compose[@]}" run --rm setup
"${compose[@]}" up -d --wait
"${compose[@]}" ps
curl --fail https://YOUR_CONTEST_HOST/api/health
"${compose[@]}" exec -T worker node check-judge.js
```

The setup command seeds an empty database once. A healthy API means PostgreSQL is reachable. The Judge0 smoke test compiles or runs known-good programs in each language and checks a wrong-answer verdict. Verify both before handing out the contest link. Create an organizer account with the password piped from a private file, then check `/admin` over HTTPS.

```bash
"${compose[@]}" exec -T -e ORGANIZER_PASSWORD_FILE=/dev/stdin api node setup-organizer.js YOUR_ORGANIZER_USERNAME < /private/organizer-password.txt
```

Use a unique organizer password of 16–256 characters, and replace `/private/organizer-password.txt` with its actual path. Verify the question counts and roster size.

```bash
"${compose[@]}" exec -T postgres psql -U bughunt -d bughunt \
  -c 'SELECT round_id, count(*) FROM bughunt_challenge GROUP BY round_id ORDER BY round_id' \
  -c 'SELECT count(*) AS teams FROM bughunt_team'
```

Expect 20 and 10 questions. In the full rehearsal, expect 30 dummy teams. For the event, compare with the approved roster. Use a real team login on the event hostname before the round starts, and confirm the waiting screen at `/`, organizer access at `/admin`, and standings at `/projector`.

## Measure capacity before event day

Use a rehearsal database and a private folder containing `contest.json` and `reference.json`. Run the bank validator once on the target Judge0, then the 30-team burst in mixed languages and again with `LOAD_LANGUAGE=java`. Repeat the burst with different worker settings and at the planned event time if possible. The harness uses a temporary database schema with dummy teams and real Round 1 reference solutions, and checks that every receipt earns the expected score. Use the same worker limits as the deployment you are measuring. The harness measures a burst separately from the browser and organizer walkthrough.

```bash
"${compose[@]}" run --rm -v /private/bank:/bank worker node validate-final-bank.js /bank
"${compose[@]}" run --rm -v /private/bank:/bank -e LOAD_BANK_DIR=/bank -e LOAD_TEAMS=30 -e LOAD_JUDGE_DEADLINE_MS=600000 worker sh -c 'TEST_DATABASE_URL="$DATABASE_URL" node benchmark.js'
"${compose[@]}" run --rm -v /private/bank:/bank -e LOAD_BANK_DIR=/bank -e LOAD_TEAMS=30 -e LOAD_LANGUAGE=java -e LOAD_JUDGE_DEADLINE_MS=600000 worker sh -c 'TEST_DATABASE_URL="$DATABASE_URL" node benchmark.js'
```

The bank validator saves a journal in the bank folder. Give its container user write access to a private copy of that folder. Confirm the evaluator still accepts submissions after Judge0 passes submission ID 1000. Record p50, p95, and slowest verdict times separately from receipt times, and track CPU, RAM, disk, queue depth, timeouts, and retries. Repeat with a steady flow of submissions to check for the timeouts that appeared on the laptop. Both bursts and the browser walkthrough should meet the ten-second target from Submit to visible verdict, with every receipt accounted for, accurate pass counts, and points awarded once. If the VPS misses it, tune concurrency and rerun. Bring a measured result to the organizers before approving an alternative target or changing capacity.

Rehearse stopping and recovering each component with disposable submissions. Confirm that a saved receipt survives a worker crash, a stopped Judge0, and an API restart. Back up PostgreSQL off the VPS before opening the contest and verify restoration to a disposable database. Export standings and take a final backup after the event.

## Switch to the real event

1. Confirm the rehearsal results for the selected commit and VPS. Keep the tested checkout, images, and worker configuration for the event.
2. On the VPS, stop the rehearsal with `"${compose[@]}" stop`. Set `CONTEST_FILE_PATH` to the approved event fixture. In the **Start and verify** commands, use `-p bughunt-event` in the `compose` array and run setup once. Each project has its own database volume. Keep `bughunt-event` as the project name for every subsequent start, backup, and recovery command.
3. Create the real organizer login. Verify the hostname over HTTPS from a different network, sign in with one approved team, check the roster and scoreboard, and confirm Round 1 is waiting for the organizer.
4. Take an off-host backup. At the venue, open `/admin`, confirm the worker and Judge0 are healthy, run the live judge smoke check, and check the queue before opening the round. Keep a copy of the recovery commands with the organizer.

### Back up and test a restore

From Bash on the VPS, use the `compose` array for the project you intend to back up. Download the resulting file over SSH to a private location off the VPS. Repeat before and after the event, and after any important roster change.

```bash
umask 077
mkdir -p "$HOME/bughunt-backups"
backup="$HOME/bughunt-backups/bughunt-$(date -u +%Y%m%dT%H%M%SZ).dump"
"${compose[@]}" exec -T postgres pg_dump -U bughunt -d bughunt -Fc > "$backup" &&
  "${compose[@]}" exec -T postgres pg_restore --list < "$backup" > /dev/null
```

Test the restore in a rehearsal database container. The command creates a new database with a unique name and prints counts to compare with the backup source. [PostgreSQL restore reference](https://www.postgresql.org/docs/16/app-pgrestore.html)

```bash
restore_db="bughunt_restore_$(date -u +%Y%m%d_%H%M%S)"
"${compose[@]}" exec -T postgres createdb -U bughunt -T template0 "$restore_db" &&
  "${compose[@]}" exec -T postgres pg_restore -U bughunt --exit-on-error -d "$restore_db" < "$backup" &&
  "${compose[@]}" exec -T postgres psql -U bughunt -d "$restore_db" \
    -c 'SELECT count(*) AS teams FROM bughunt_team' \
    -c 'SELECT count(*) AS submissions FROM bughunt_submission'
```

## First checks when something breaks

| Symptom | Check or action |
| --- | --- |
| SSH fails | Verify the OVH IP, SSH username, access rules, and server status. Use the OVH console to recover access. |
| Website or HTTPS fails | Check that the DNS A record resolves to the VPS and TCP 80/443 are open. Run `"${compose[@]}" ps` and `"${compose[@]}" logs --tail 80 caddy web`. |
| `/api/health` fails | Check `"${compose[@]}" logs --tail 80 web api postgres`. Confirm the database volume, initialized schema, and Bug Hunt database credentials. |
| Site opens but judging is down | Check worker, judge-server, and judge-executor logs, run the judge smoke test, and follow the pause-and-recover steps below. Check cgroup version if logs report Isolate or sandbox initialization errors. |
| Disk is filling | Run `df -h` and `docker system df`. Verify the off-host backup before any storage cleanup. Preserve all running contest volumes. |
| A new release breaks the site | Pause the round, record the active SHA and current database state, then back up. Redeploy the last rehearsed compatible app release against the same project and volumes. Confirm version compatibility before reverting application code after any database migration. |

### If judging stalls during the event

1. In the admin panel, check **Worker**, **Judge0**, the oldest queued submission, and **Judge errors**. A running round shows an alert for disconnected judging, internal errors, or a queue older than one minute. A reachable Judge0 API can still have a stalled compiler or execution queue.
2. If teams are stuck waiting, **Pause round** and broadcast that submissions already received are saved. The server freezes the competition clock while paused. The worker leaves queued submissions in PostgreSQL while its Judge0 connectivity check is failing. Keep PostgreSQL and its data volume running.
3. Check whether the service has recovered and the backlog is shrinking. Run `"${compose[@]}" exec -T worker node check-judge.js` to confirm. Under **Judge errors**, choose **Retry failed judging** to replay saved submissions that ran out of automatic retries. The replay preserves the original receipt, source code, and submission time. It can finish after the round closes, and scoring still awards points only once per team and challenge.
4. Resume the round after judging recovers. Check the queue and Judge errors again before announcing final standings. An outage produces no wrong-attempt penalty. A recovered submission is scored using its actual verdict.

### Judge0 recovery commands

Docker restarts the production services after a crash. A live worker renews its claim every eight seconds. If it dies, a replacement can reclaim the receipt around 30 seconds after the last renewal. A failed Judge0 probe holds the affected language until it recovers, and the worker can continue judging languages that have passed their probes. A failed status read retries the same Judge0 token.

For a persistent outage on the VPS, start with these service logs.

```bash
"${compose[@]}" logs --tail 80 worker judge-server judge-executor
"${compose[@]}" ps
```

If a service stays wedged after automatic recovery, pause the round and restart only the stalled service. Then rerun the worker smoke test and resume once the backlog moves. Preserve the PostgreSQL and Redis volumes. For Windows QA, use the launcher’s printed logs command. [Windows QA instructions](../../README.md#start-a-fresh-rehearsal)

The bundled Judge0 runs one job for each new receipt. It compiles C++ or Java once, then runs every test in a fresh sandbox with only that case's input and a fresh copy of the compiled files. Python uses a fresh interpreter for each test. Every case contributes to the pass count. Each new receipt triggers new judging, even when the source is identical. A network retry with the same receipt key returns the original receipt. An external Judge0 uses the standard API and its per-case limits `JUDGE_JAVA_CASES_IN_PARALLEL` and `JUDGE_CASES_IN_PARALLEL`.

For the bundled runner, tune `JUDGE_WORKERS` and `JUDGE_JAVA_WORKERS` alongside the Judge0 executor process count `COUNT`. Rehearse with the full bank and compare the defaults with a configuration where the worker can use all executor slots. Compare the mixed burst, all-Java burst, and a steady stream before choosing settings. Record median and slowest verdict times, receipt times, queue depth, and any internal errors. The performance target is 10 seconds from Submit to the visible verdict for the 30-team rehearsal. Include a browser check so measurement covers the time after judging as well.
