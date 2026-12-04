CREATE TABLE bughunt_tab_switch (
  team_id integer NOT NULL REFERENCES bughunt_team(id) ON DELETE CASCADE,
  strike smallint NOT NULL CHECK (strike IN (1, 2)),
  token_hash text NOT NULL,
  event_id text NOT NULL,
  PRIMARY KEY (team_id, strike),
  UNIQUE (token_hash, event_id)
);
