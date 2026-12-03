-- Keep the newest usable session when upgrading an existing competition.
DELETE FROM bughunt_session WHERE expires_at <= now();

DELETE FROM bughunt_session s
USING (
  SELECT token_hash, row_number() OVER (
    PARTITION BY team_id ORDER BY expires_at DESC, token_hash
  ) AS rank
  FROM bughunt_session
) duplicates
WHERE s.token_hash = duplicates.token_hash AND duplicates.rank > 1;

CREATE UNIQUE INDEX bughunt_one_session_per_team ON bughunt_session (team_id);
