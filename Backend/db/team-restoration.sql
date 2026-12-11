ALTER TABLE bughunt_tab_switch ADD COLUMN cleared_at timestamptz;
ALTER TABLE bughunt_tab_switch DROP CONSTRAINT bughunt_tab_switch_pkey;
ALTER TABLE bughunt_tab_switch ADD PRIMARY KEY (token_hash, event_id);
ALTER TABLE bughunt_tab_switch DROP CONSTRAINT bughunt_tab_switch_token_hash_event_id_key;
CREATE UNIQUE INDEX bughunt_tab_switch_active_strikes ON bughunt_tab_switch (team_id, strike)
  WHERE cleared_at IS NULL;

ALTER TABLE bughunt_admin_event DROP CONSTRAINT bughunt_admin_event_judge_recovery_check;
ALTER TABLE bughunt_admin_event ADD CONSTRAINT bughunt_admin_event_team_restoration_check
  CHECK (action IN ('session_release', 'announcement', 'disqualification', 'judge_retry', 'team_restore'));
