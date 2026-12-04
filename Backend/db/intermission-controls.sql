ALTER TABLE bughunt_round ADD COLUMN intermission_ends_at timestamptz;

ALTER TABLE bughunt_round_action DROP CONSTRAINT bughunt_round_action_type_check;
ALTER TABLE bughunt_round_action ADD CONSTRAINT bughunt_round_action_intermission_check
  CHECK (action IN ('start', 'pause', 'resume', 'extend', 'end', 'extend-break'));
