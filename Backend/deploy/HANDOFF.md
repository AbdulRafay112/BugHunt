# Bug Hunt deployment handoff

Bug Hunt is a two-round coding contest for up to 30 teams. Deploy `backend/qa-team-login` from `AbdulRafay112/BugHunt`. Record the exact commit SHA that passes rehearsal. The target is the OVHcloud Singapore VPS-3 with Ubuntu 22.04 x86-64, 6 vCores, 12 GB RAM, and 100 GB NVMe.

The deployment has one public HTTPS hostname. Caddy serves Next.js, whose `/api` route forwards to Express. PostgreSQL holds the roster, answers, scores, and judging queue. The worker calls the internal Judge0 service. `/` is for teams, `/admin` for organizers, and `/projector` for standings.

The full private QA bank contains 20 Round 1 questions, 10 Round 2 questions, and 30 dummy teams. `contest.json` seeds the app. `reference.json` supplies the validator and load tool. Keep both outside Git. The organizer supplies the approved event roster and real team codes separately.

## Paste into a new coding agent

> Read `Backend/deploy/README.md`, `Backend/deploy/HANDOFF.md`, and `qa/CLAUDE-CODE-TEST-GUIDE.md` in the BugHunt repo. Help me deploy the exact tested release from `backend/qa-team-login` to my OVHcloud Singapore VPS. Ask for the public IP, SSH username, public hostname, and local private bank path if you need them. Use SSH keys or the provider's console for access. Keep SSH private keys, passwords, tokens, question files, and dumps out of Git and chat output.
>
> Start with a separate `bughunt-rehearsal` project and dummy roster. Verify the host cgroups, Docker services, public HTTPS, organizer login, team login, 20/10 question counts, three-language judge smoke tests, bank validation, mixed and Java-only 30-team bursts, an outage recovery drill, and a backup restore. Record receipt and verdict times separately. For the burst, aim for a median verdict under 45 seconds and all verdicts within 90 seconds, with zero lost or duplicate receipts or infra penalties. Confirm the organizers accept the measured result before switching to the event roster.
>
> Once the rehearsal passes, prepare the separate `bughunt-event` project using the approved real roster. Keep its volumes and project name stable. If there is an outage, follow the runbook. Pause the active round if judging is delayed, preserve receipts and volumes, and verify the queue drains before resuming. Confirm with me before replacing an active database, deleting volumes, or changing public DNS records.

## Evidence to collect on the VPS

- Record the exact Git SHA, site URL, runner and Docker versions, and the chosen executor and worker limits.
- Check all public routes from outside the VPS and exercise both player and organizer flows with a dummy account.
- Record successful live verdict and recovery checks, separate from simulated queue results. Before this deployment work, the laptop's live judge check was blocked by cgroup errors. Linux Judge0 startup, HTTPS, and real verdict capacity on OVHcloud require a VPS rehearsal.
- Export a private database backup off the VPS before going live. Have an organizer keep a copy of the incident steps and the logs commands from the runbook.

[Deployment and recovery runbook](README.md) · [Full QA instructions](../../qa/CLAUDE-CODE-TEST-GUIDE.md)
