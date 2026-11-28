CREATE TABLE IF NOT EXISTS bughunt_round (
  id integer PRIMARY KEY CHECK (id = 1),
  started_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > started_at)
);

CREATE TABLE IF NOT EXISTS bughunt_team (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  code_hash text NOT NULL,
  language text CHECK (language IN ('python', 'cpp', 'java'))
);
CREATE UNIQUE INDEX IF NOT EXISTS bughunt_team_name ON bughunt_team (lower(name));

CREATE TABLE IF NOT EXISTS bughunt_session (
  token_hash text PRIMARY KEY,
  team_id integer NOT NULL REFERENCES bughunt_team(id),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS bughunt_challenge (
  id integer PRIMARY KEY,
  position integer UNIQUE NOT NULL,
  content jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS bughunt_draft (
  team_id integer REFERENCES bughunt_team(id),
  challenge_id integer REFERENCES bughunt_challenge(id),
  code text NOT NULL,
  PRIMARY KEY (team_id, challenge_id)
);

CREATE TABLE IF NOT EXISTS bughunt_submission (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_id integer NOT NULL REFERENCES bughunt_team(id),
  challenge_id integer NOT NULL REFERENCES bughunt_challenge(id),
  language text NOT NULL CHECK (language IN ('python', 'cpp', 'java')),
  code text NOT NULL,
  retry_key text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN
    ('queued','running','accepted','wrong_answer','compile_error','runtime_error','time_limit','internal_error')),
  passed_tests integer NOT NULL DEFAULT 0,
  total_tests integer NOT NULL,
  points_awarded integer NOT NULL DEFAULT 0,
  submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  attempts integer NOT NULL DEFAULT 0,
  lease_until timestamptz,
  lease_token uuid,
  UNIQUE (team_id, retry_key)
);

CREATE INDEX IF NOT EXISTS bughunt_submission_pending ON bughunt_submission (available_at, id)
  WHERE status IN ('queued', 'running');
CREATE INDEX IF NOT EXISTS bughunt_submission_history ON bughunt_submission (team_id, submitted_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS bughunt_solve (
  team_id integer REFERENCES bughunt_team(id),
  challenge_id integer REFERENCES bughunt_challenge(id),
  submission_id integer NOT NULL REFERENCES bughunt_submission(id),
  points integer NOT NULL,
  PRIMARY KEY (team_id, challenge_id)
);
