ALTER TABLE bughunt_admin_event DROP CONSTRAINT bughunt_admin_event_action_check;
ALTER TABLE bughunt_admin_event ADD CONSTRAINT bughunt_admin_event_rulebook_check
  CHECK (action IN ('session_release', 'announcement', 'disqualification'));
