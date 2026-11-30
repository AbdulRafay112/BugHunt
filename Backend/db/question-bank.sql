CREATE TABLE IF NOT EXISTS bughunt_cpp_question_bank (
  question_id text PRIMARY KEY CHECK (question_id ~ '^R[12]-[0-9]{2}$'),
  source_round smallint GENERATED ALWAYS AS (substring(question_id from 2 for 1)::smallint) STORED,
  buggy_code text NOT NULL CHECK (length(btrim(buggy_code)) > 0),
  fixed_code text NOT NULL CHECK (length(btrim(fixed_code)) > 0),
  tests jsonb NOT NULL CHECK (jsonb_typeof(tests) = 'array' AND jsonb_array_length(tests) >= 2),
  metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object')
);
