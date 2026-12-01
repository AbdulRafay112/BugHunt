ALTER TABLE bughunt_team ADD COLUMN code_version integer NOT NULL DEFAULT 1;
CREATE INDEX bughunt_session_team_id ON bughunt_session (team_id);

CREATE TABLE bughunt_team_code_change (
  team_id integer NOT NULL REFERENCES bughunt_team(id),
  code_version integer NOT NULL,
  reason text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (team_id, code_version)
);
