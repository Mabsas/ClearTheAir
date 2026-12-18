CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY,
  player_name VARCHAR(16),
  best_score INTEGER NOT NULL DEFAULT 0 CHECK (best_score >= 0),
  best_score_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE game_sessions
  ADD COLUMN IF NOT EXISTS player_id UUID REFERENCES players(id);
ALTER TABLE scores
  ADD COLUMN IF NOT EXISTS player_id UUID REFERENCES players(id);
ALTER TABLE reward_vouchers
  ADD COLUMN IF NOT EXISTS player_id UUID REFERENCES players(id),
  ADD COLUMN IF NOT EXISTS token_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS token_iv TEXT,
  ADD COLUMN IF NOT EXISTS token_auth_tag TEXT;

-- Preserve existing test/event scores as legacy leaderboard entries.
WITH legacy AS (
  SELECT s.id AS score_id, gen_random_uuid() AS player_id,
         s.player_name, s.score, s.created_at
  FROM scores s
  WHERE s.player_id IS NULL
), inserted AS (
  INSERT INTO players (id, player_name, best_score, best_score_at)
  SELECT player_id, player_name, score, created_at FROM legacy
  RETURNING id
)
UPDATE scores s
SET player_id = legacy.player_id
FROM legacy
WHERE s.id = legacy.score_id;

UPDATE game_sessions gs
SET player_id = s.player_id
FROM scores s
WHERE s.session_id = gs.id AND gs.player_id IS NULL;

UPDATE reward_vouchers v
SET player_id = s.player_id
FROM scores s
WHERE v.score_id = s.id AND v.player_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_scores_player_created
  ON scores(player_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_players_leaderboard
  ON players(best_score DESC, best_score_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_vouchers_one_per_player
  ON reward_vouchers(player_id)
  WHERE player_id IS NOT NULL;
