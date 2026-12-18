CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS game_sessions(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),status VARCHAR(20) NOT NULL DEFAULT 'STARTED' CHECK(status IN('STARTED','SUBMITTED')),started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),submitted_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS scores(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),session_id UUID NOT NULL UNIQUE REFERENCES game_sessions(id),player_name VARCHAR(16) NOT NULL CHECK(length(trim(player_name)) BETWEEN 1 AND 16),score INTEGER NOT NULL CHECK(score>=0),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS reward_vouchers(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),score_id UUID NOT NULL UNIQUE REFERENCES scores(id),token_hash VARCHAR(64) NOT NULL UNIQUE,status VARCHAR(20) NOT NULL DEFAULT 'ISSUED' CHECK(status IN('ISSUED','REDEEMED')),issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),redeemed_at TIMESTAMPTZ,redeemed_by VARCHAR(100));
CREATE INDEX IF NOT EXISTS idx_scores_leaderboard ON scores(score DESC,created_at ASC);
CREATE INDEX IF NOT EXISTS idx_vouchers_status ON reward_vouchers(status);
