# Bug Hunt question bank corrections

Apply these organizer-approved constraints to the player-facing statements in Java, C++, and Python when importing the 30-question bank.

| Question | Add to the constraints |
| --- | --- |
| R2-09 · Shuttle Fleet Logistics | Every vehicle ID used in an `ADD` command is unique within the input. |
| R2-10 · Repair Drone Dispatch | Every drone ID used in an `ADD` command is unique within the input. Each test input contains at most 100 `REPORT` commands. |

Check these constraints when adding or replacing public or hidden tests. The `REPORT` limit applies to commands in the input. Each `REPORT` still prints one line per drone in creation order.

Generate the private contest and reference files before importing a fresh competition. Pass the actual event roster when preparing the event fixture. The QA roster is for rehearsal.

```powershell
python qa/prepare_question_bank.py <java-zip> <cpp-python-zip> <roster-json> <private-output-directory>
$env:JUDGE0_URL = 'http://127.0.0.1:2358'
node Backend/validate-final-bank.js <private-output-directory>
```

Store the generated files outside Git. Point `CONTEST_FILE` at the generated `contest.json` when running `Backend/setup-db.js` on an empty competition database. `reference.json` is for organizer validation and does not go into the database. The validator checks each starter and corrected program against each case and saves successful checks so an interrupted run can resume against the same Judge0 URL.

The local Judge0 installation under `D:/judge0-v1.13.1` needs `docker-compose.bughunt-rollover.yml` alongside its base and cgroup-v2 Compose files when recreating the worker. This override keeps sandbox IDs within Isolate's supported range and serializes jobs assigned the same sandbox ID within the worker container. Verify submissions with IDs above 1000 on the event runner before running the capacity rehearsal.
