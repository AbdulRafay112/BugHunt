ALTER TABLE bughunt_round DROP CONSTRAINT bughunt_round_id_check;
ALTER TABLE bughunt_round ADD CHECK (id IN (1, 2));
ALTER TABLE bughunt_round ALTER COLUMN started_at DROP NOT NULL;
ALTER TABLE bughunt_round ALTER COLUMN ends_at DROP NOT NULL;
ALTER TABLE bughunt_round ADD COLUMN paused_at timestamptz;
ALTER TABLE bughunt_round ADD CHECK ((started_at IS NULL) = (ends_at IS NULL));
ALTER TABLE bughunt_round ADD CHECK (paused_at IS NULL OR (started_at IS NOT NULL AND paused_at >= started_at AND paused_at < ends_at));

INSERT INTO bughunt_round (id) VALUES (2);
ALTER TABLE bughunt_challenge ADD COLUMN round_id integer NOT NULL DEFAULT 1 REFERENCES bughunt_round(id);
ALTER TABLE bughunt_challenge DROP CONSTRAINT bughunt_challenge_position_key;
ALTER TABLE bughunt_challenge ADD UNIQUE (round_id, position);

CREATE TABLE bughunt_round_action (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  round_id integer NOT NULL REFERENCES bughunt_round(id),
  action text NOT NULL CHECK (action IN ('start', 'pause', 'resume', 'extend')),
  performed_at timestamptz NOT NULL,
  previous_ends_at timestamptz,
  ends_at timestamptz NOT NULL
);
