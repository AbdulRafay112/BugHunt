CREATE TABLE IF NOT EXISTS bughunt_organizer (
  username text PRIMARY KEY,
  password_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS bughunt_organizer_session (
  token_hash text PRIMARY KEY,
  username text NOT NULL REFERENCES bughunt_organizer(username),
  expires_at timestamptz NOT NULL
);

ALTER TABLE bughunt_round_action ADD COLUMN IF NOT EXISTS organizer text;
ALTER TABLE bughunt_team_code_change ADD COLUMN IF NOT EXISTS organizer text;
ALTER TABLE bughunt_session ADD COLUMN IF NOT EXISTS session_id uuid NOT NULL DEFAULT gen_random_uuid();

CREATE TABLE IF NOT EXISTS bughunt_admin_event (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organizer text NOT NULL,
  action text NOT NULL CHECK (action IN ('session_release', 'announcement')),
  team_id integer REFERENCES bughunt_team(id),
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE IF NOT EXISTS bughunt_worker_status (
  id integer PRIMARY KEY CHECK (id = 1),
  seen_at timestamptz NOT NULL,
  judge_reachable boolean NOT NULL
);
