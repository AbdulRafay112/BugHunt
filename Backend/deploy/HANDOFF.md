# Bug Hunt deployment handoff

Bug Hunt is a two-round coding contest for up to 30 teams. Deploy `backend/qa-team-login` from `AbdulRafay112/BugHunt`. Record the exact commit SHA that passes rehearsal. The target is the OVHcloud Singapore VPS-3 with Ubuntu 22.04 x86-64, 6 vCores, 12 GB RAM, and 100 GB NVMe.

The deployment has one public HTTPS hostname. Caddy serves Next.js, whose `/api` route forwards to Express. PostgreSQL holds the roster, answers, scores, and judging queue. The worker calls the internal Judge0 service. `/` is for teams, `/admin` for organizers, and `/projector` for standings.

The full private QA bank contains 20 Round 1 questions, 10 Round 2 questions, and 30 dummy teams. `contest.json` seeds the app. `reference.json` supplies the validator and load tool. Keep both outside Git. The organizer supplies the approved event roster and real team codes separately.

## Latest verified state

- The bundled judge compiles each new Java or C++ submission once, then runs every case in a fresh sandbox. Python runs in a fresh interpreter per case. Two identical Java submits produced separate Judge0 jobs, one compile and five isolated executions each. A network retry with the same receipt key returns the original receipt, and solving a question twice awards points once.
- All 12 backend tests passed, including PostgreSQL integration. All 30 submissions scored correctly in each local burst. Mixed-language verdicts took 33 seconds at the median and 55 seconds at the tail. The Java-only burst took 49 seconds at the median and 70 seconds at the tail.
- The full bank covered 180 starter and reference runs. The first pass matched 170 under sustained load. The remaining 10 timed out and all matched when rerun individually. Treat timeout behavior under sustained traffic as a remaining risk.
- The ten-second verdict target for 30 teams remains open. The actual event VPS, public HTTPS, outage recovery drill, and off-host backup restore require a rehearsal on the VPS.

## Paste into a new coding agent

> Read `Backend/deploy/README.md`, `Backend/deploy/HANDOFF.md`, and `qa/CLAUDE-CODE-TEST-GUIDE.md` in `AbdulRafay112/BugHunt`. Check out the latest `backend/qa-team-login` commit I specify, and record the exact SHA. Help me rehearse and deploy it to my OVHcloud Singapore VPS. Ask for the public IP, SSH username, public hostname, and local private bank path if you need them. Use SSH keys or the provider console for access. Keep private keys, passwords, tokens, question files, and dumps out of Git and chat output.
>
> Start with a separate `bughunt-rehearsal` project and 30 dummy teams. Verify the host cgroups, Docker services, public HTTPS, both logins, both rounds, 20/10 question counts, all three languages, and the full bank. Prove that identical new submits are judged separately, that a network retry keeps its receipt, and that all cases count toward the verdict. Run a mixed 30-team burst, an all-Java 30-team burst, and sustained judging to check for host timeouts. Measure receipt latency and verdict latency separately. The target is ten seconds from Submit to the visible verdict, including queueing. Report first, median, p95, and slowest verdict, plus any timeouts, retries, missing receipts, duplicate points, or unfair penalties. If it misses, tune worker and executor capacity, rerun, and tell me what still fails. Record any revised target only after I approve it.
>
> Practice a worker or Judge0 outage and verify a PostgreSQL restore from an off-host backup. Once the VPS rehearsal passes, prepare the separate `bughunt-event` project at the rehearsed commit, with the approved roster and real credentials. Keep its volumes and project name stable. If there is an outage, pause the active round, preserve receipts and volumes, and verify the queue drains before resuming. Confirm with me before replacing an active database, deleting volumes, or changing public DNS records. Report readiness and remaining risks before I open the event.

## Evidence to collect on the VPS

- Record the exact Git SHA, site URL, runner and Docker versions, and the chosen executor and worker limits.
- Check all public routes from outside the VPS and exercise both player and organizer flows with a dummy account.
- Record live verdicts and recovery results, including whether sustained judging triggers any of the timeouts seen on the laptop. Keep the timed laptop results as a comparison when choosing VPS capacity.
- Export a private database backup off the VPS before going live. Have an organizer keep a copy of the incident steps and the logs commands from the runbook.

[Deployment and recovery runbook](README.md) · [Full QA instructions](../../qa/CLAUDE-CODE-TEST-GUIDE.md)
