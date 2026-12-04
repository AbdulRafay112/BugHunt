ALTER TABLE bughunt_team
  ADD COLUMN IF NOT EXISTS disqualified_at timestamptz,
  ADD COLUMN IF NOT EXISTS disqualified_round_id integer REFERENCES bughunt_round(id);
