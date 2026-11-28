# Deploy Bug Hunt

This deployment runs one configured round with five questions shared by the imported teams. The frontend can poll the existing receipt route for verdicts. The API and worker share PostgreSQL. PostgreSQL stores the queue, so a saved receipt remains available across restarts. The worker talks to a separate Judge0 instance over a private network.

## Configure the server

1. Install Docker and Compose on the API server. Configure DNS for the API domain. Allow HTTPS and HTTP for Caddy. PostgreSQL and the API container have no published ports.
2. Set up Judge0 CE on a compatible Linux host using its official release instructions. Restrict access to the API server over the private network, configure Judge0 authentication, and disable network access for submitted code in the Judge0 configuration. Verify the configured language IDs with Judge0's /languages endpoint.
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
