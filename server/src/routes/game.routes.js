import { Router } from "express";
import { randomBytes, createHash } from "node:crypto";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";

const router = Router();

function requireDatabase(_req, res, next) {
  if (!pool) return res.status(503).json({ success: false, message: "The game service is temporarily unavailable." });
  next();
}

function normalizeName(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}

// A guest session is created before the player enters the game.
router.post("/sessions", requireDatabase, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      "INSERT INTO game_sessions DEFAULT VALUES RETURNING id, started_at"
    );
    res.status(201).json({
      success: true,
      session: { id: rows[0].id, startedAt: rows[0].started_at }
    });
  } catch (error) {
    next(error);
  }
});

// A session may submit exactly one score. Voucher tokens are returned only once.
router.post("/scores", requireDatabase, async (req, res, next) => {
  const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId : "";
  const playerName = normalizeName(req.body?.playerName);
  const score = Number(req.body?.score);

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)) {
    return res.status(400).json({ success: false, message: "A valid game session is required." });
  }
  if (!playerName) {
    return res.status(400).json({ success: false, message: "Please enter your name." });
  }
  if (!Number.isSafeInteger(score) || score < 0 || score > 1000000) {
    return res.status(400).json({ success: false, message: "The submitted score is invalid." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const sessionResult = await client.query(
      "SELECT id, status, started_at FROM game_sessions WHERE id = $1 FOR UPDATE",
      [sessionId]
    );
    if (!sessionResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "Game session not found. Please start a new game." });
    }
    const session = sessionResult.rows[0];
    if (session.status !== "STARTED") {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "A score has already been submitted for this game." });
    }
    const ageMs = Date.now() - new Date(session.started_at).getTime();
    if (ageMs < 0 || ageMs > 4 * 60 * 60 * 1000) {
      await client.query("ROLLBACK");
      return res.status(410).json({ success: false, message: "This game session has expired. Please start a new game." });
    }

    const scoreResult = await client.query(
      "INSERT INTO scores (session_id, player_name, score) VALUES ($1, $2, $3) RETURNING id, player_name, score, created_at",
      [sessionId, playerName, score]
    );
    const savedScore = scoreResult.rows[0];
    let voucher = null;

    if (score >= env.prizeScore) {
      const token = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await client.query(
        "INSERT INTO reward_vouchers (score_id, token_hash) VALUES ($1, $2)",
        [savedScore.id, tokenHash]
      );
      voucher = { token, status: "ISSUED" };
    }

    await client.query(
      "UPDATE game_sessions SET status = 'SUBMITTED', submitted_at = NOW() WHERE id = $1",
      [sessionId]
    );
    await client.query("COMMIT");

    res.status(201).json({
      success: true,
      score: {
        id: savedScore.id,
        playerName: savedScore.player_name,
        score: savedScore.score,
        createdAt: savedScore.created_at
      },
      eligible: Boolean(voucher),
      voucher,
      prizeScore: env.prizeScore
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

router.get("/leaderboard", requireDatabase, async (req, res, next) => {
  try {
    const requested = Number.parseInt(req.query.limit, 10);
    const limit = Number.isInteger(requested) ? Math.min(50, Math.max(1, requested)) : 5;
    const { rows } = await pool.query(
      "SELECT player_name AS name, score, created_at AS submitted_at FROM scores ORDER BY score DESC, created_at ASC LIMIT $1",
      [limit]
    );
    res.json({ success: true, scores: rows });
  } catch (error) {
    next(error);
  }
});

export default router;
