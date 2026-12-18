import { Router } from "express";
import {
  randomBytes, createHash, createCipheriv, createDecipheriv
} from "node:crypto";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";

const router = Router();
const PLAYER_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireDatabase(_req, res, next) {
  if (!pool) return res.status(503).json({ success: false, message: "The game service is temporarily unavailable." });
  next();
}
function normalizeName(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}
function encryptionKey() {
  if (!env.staffTokenSecret || env.staffTokenSecret.length < 32) {
    throw new Error("STAFF_TOKEN_SECRET must contain at least 32 characters to protect voucher recovery.");
  }
  return createHash("sha256").update(env.staffTokenSecret).digest();
}
function encryptToken(token) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return {
    token_encrypted: encrypted.toString("base64url"),
    token_iv: iv.toString("base64url"),
    token_auth_tag: cipher.getAuthTag().toString("base64url")
  };
}
function decryptToken(row) {
  if (!row.token_encrypted || !row.token_iv || !row.token_auth_tag) return null;
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(row.token_iv, "base64url"));
  decipher.setAuthTag(Buffer.from(row.token_auth_tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(row.token_encrypted, "base64url")),
    decipher.final()
  ]).toString("utf8");
}

// The browser creates a random guest ID once and reuses it on this device.
router.post("/sessions", requireDatabase, async (req, res, next) => {
  const playerId = typeof req.body?.playerId === "string" ? req.body.playerId : "";
  if (!PLAYER_ID_RE.test(playerId)) {
    return res.status(400).json({ success: false, message: "A valid player identity is required." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO players (id) VALUES ($1) ON CONFLICT (id) DO NOTHING",
      [playerId]
    );
    const { rows } = await client.query(
      "INSERT INTO game_sessions (player_id) VALUES ($1) RETURNING id, started_at",
      [playerId]
    );
    await client.query("COMMIT");
    res.status(201).json({ success: true, session: { id: rows[0].id, startedAt: rows[0].started_at } });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

router.post("/scores", requireDatabase, async (req, res, next) => {
  const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId : "";
  const playerId = typeof req.body?.playerId === "string" ? req.body.playerId : "";
  const submittedName = normalizeName(req.body?.playerName);
  const score = Number(req.body?.score);

  if (!PLAYER_ID_RE.test(sessionId) || !PLAYER_ID_RE.test(playerId)) {
    return res.status(400).json({ success: false, message: "A valid game session and player identity are required." });
  }
  if (!Number.isSafeInteger(score) || score < 0 || score > 1000000) {
    return res.status(400).json({ success: false, message: "The submitted score is invalid." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const sessionResult = await client.query(
      "SELECT id, player_id, status, started_at FROM game_sessions WHERE id = $1 FOR UPDATE",
      [sessionId]
    );
    if (!sessionResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "Game session not found. Please start a new game." });
    }
    const session = sessionResult.rows[0];
    if (session.player_id !== playerId) {
      await client.query("ROLLBACK");
      return res.status(403).json({ success: false, message: "This game session belongs to a different player." });
    }
    if (session.status !== "STARTED") {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "A score has already been submitted for this game." });
    }
    const ageMs = Date.now() - new Date(session.started_at).getTime();
    if (ageMs < 0 || ageMs > 4 * 60 * 60 * 1000) {
      await client.query("ROLLBACK");
      return res.status(410).json({ success: false, message: "This game session has expired. Please start a new game." });
    }

    const playerResult = await client.query(
      "SELECT id, player_name, best_score FROM players WHERE id = $1 FOR UPDATE",
      [playerId]
    );
    if (!playerResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "Player identity not found. Please refresh and try again." });
    }
    const player = playerResult.rows[0];
    const playerName = player.player_name || submittedName || "Player";
    if (!player.player_name) {
      await client.query("UPDATE players SET player_name = $2 WHERE id = $1", [playerId, playerName]);
    }

    const scoreResult = await client.query(
      "INSERT INTO scores (session_id, player_id, player_name, score) VALUES ($1, $2, $3, $4) RETURNING id, player_name, score, created_at",
      [sessionId, playerId, playerName, score]
    );
    const isNewHighScore = score > Number(player.best_score);
    if (isNewHighScore) {
      await client.query(
        "UPDATE players SET best_score = $2, best_score_at = NOW() WHERE id = $1",
        [playerId, score]
      );
    }

    let voucher = null;
    const existingVoucher = await client.query(
      "SELECT status, issued_at, token_encrypted, token_iv, token_auth_tag FROM reward_vouchers WHERE player_id = $1",
      [playerId]
    );
    if (!existingVoucher.rowCount && score >= env.prizeScore) {
      const token = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      const encrypted = encryptToken(token);
      await client.query(
        `INSERT INTO reward_vouchers
          (score_id, player_id, token_hash, token_encrypted, token_iv, token_auth_tag)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [scoreResult.rows[0].id, playerId, tokenHash, encrypted.token_encrypted, encrypted.token_iv, encrypted.token_auth_tag]
      );
      voucher = { token, status: "ISSUED" };
    } else if (existingVoucher.rowCount) {
      const row = existingVoucher.rows[0];
      voucher = { status: row.status, token: decryptToken(row) };
    }

    await client.query(
      "UPDATE game_sessions SET status = 'SUBMITTED', submitted_at = NOW() WHERE id = $1",
      [sessionId]
    );
    await client.query("COMMIT");

    res.status(201).json({
      success: true,
      player: { id: playerId, name: playerName },
      score: { id: scoreResult.rows[0].id, playerName, score, createdAt: scoreResult.rows[0].created_at },
      bestScore: Math.max(Number(player.best_score), score),
      isNewHighScore,
      eligible: Boolean(voucher),
      voucher: voucher ? { token: voucher.token, status: voucher.status } : null,
      prizeScore: env.prizeScore
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

router.get("/players/:playerId/voucher", requireDatabase, async (req, res, next) => {
  const { playerId } = req.params;
  if (!PLAYER_ID_RE.test(playerId)) return res.status(400).json({ success: false, message: "Invalid player identity." });
  try {
    const { rows } = await pool.query(
      `SELECT p.player_name, p.best_score, v.status, v.issued_at,
              v.token_encrypted, v.token_iv, v.token_auth_tag
       FROM players p
       LEFT JOIN reward_vouchers v ON v.player_id = p.id
       WHERE p.id = $1`,
      [playerId]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: "Player profile not found on this device." });
    const row = rows[0];
    const token = row.status ? decryptToken(row) : null;
    res.json({
      success: true,
      player: { name: row.player_name, bestScore: row.best_score },
      voucher: row.status ? { status: row.status, issuedAt: row.issued_at, token } : null
    });
  } catch (error) {
    next(error);
  }
});

router.get("/leaderboard", requireDatabase, async (req, res, next) => {
  try {
    const requested = Number.parseInt(req.query.limit, 10);
    const limit = Number.isInteger(requested) ? Math.min(50, Math.max(1, requested)) : 5;
    const { rows } = await pool.query(
      `SELECT player_name AS name, best_score AS score, best_score_at AS submitted_at
       FROM players
       WHERE best_score > 0
       ORDER BY best_score DESC, best_score_at ASC
       LIMIT $1`,
      [limit]
    );
    res.json({ success: true, scores: rows });
  } catch (error) {
    next(error);
  }
});

export default router;
