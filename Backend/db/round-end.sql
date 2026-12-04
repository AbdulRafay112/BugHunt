ALTER TABLE bughunt_round_action DROP CONSTRAINT bughunt_round_action_action_check;
ALTER TABLE bughunt_round_action ADD CONSTRAINT bughunt_round_action_type_check
  CHECK (action IN ('start', 'pause', 'resume', 'extend', 'end'));
