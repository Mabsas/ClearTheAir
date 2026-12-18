import { Router } from "express";
import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { pool } from "../db/pool.js";
import { env } from "../config/env.js";

const router = Router();
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

function sign(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", env.staffTokenSecret).update(encoded).digest("base64url");
  return encoded + "." + signature;
}

function verify(token) {
  if (!env.staffTokenSecret || typeof token !== "string") return false;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return false;
  const expected = createHmac("sha256", env.staffTokenSecret).update(encoded).digest();
  let supplied;
  try { supplied = Buffer.from(signature, "base64url"); } catch { return false; }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    return payload.role === "STAFF" && Number.isFinite(payload.exp) && payload.exp > Date.now();
  } catch {
    return false;
  }
}

function requireStaff(req, res, next) {
  const authorization = req.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!verify(token)) return res.status(401).json({ success: false, message: "Staff session expired. Please sign in again." });
  next();
}

function requireDatabase(_req, res, next) {
  if (!pool) return res.status(503).json({ success: false, message: "The redemption service is temporarily unavailable." });
  next();
}

function tokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

router.post("/login", (req, res) => {
  if (!env.staffPin || !env.staffTokenSecret) return res.status(503).json({ success: false, message: "Staff access has not been configured." });
  const pin = typeof req.body?.pin === "string" ? req.body.pin : "";
  const expected = Buffer.from(env.staffPin);
  const supplied = Buffer.from(pin);
  const valid = expected.length === supplied.length && timingSafeEqual(expected, supplied);
  if (!valid) return res.status(401).json({ success: false, message: "Incorrect staff PIN." });

  const now = Date.now();
  const token = sign({ role: "STAFF", iat: now, exp: now + TOKEN_TTL_MS });
  res.json({ success: true, token, expiresAt: new Date(now + TOKEN_TTL_MS).toISOString() });
});

router.get("/vouchers/:token", requireDatabase, requireStaff, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT v.status, v.issued_at, v.redeemed_at, v.redeemed_by,
              s.player_name, s.score
       FROM reward_vouchers v
       JOIN scores s ON s.id = v.score_id
       WHERE v.token_hash = $1`,
      [tokenHash(req.params.token)]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: "Voucher not found. Check the QR code and try again." });
    res.json({ success: true, voucher: rows[0] });
  } catch (error) {
    next(error);
  }
});

router.post("/vouchers/:token/redeem", requireDatabase, requireStaff, async (req, res, next) => {
  const redeemedBy = typeof req.body?.staffName === "string"
    ? req.body.staffName.trim().slice(0, 60)
    : "Event staff";
  try {
    const { rows } = await pool.query(
      `UPDATE reward_vouchers
       SET status = 'REDEEMED', redeemed_at = NOW(), redeemed_by = $2
       WHERE token_hash = $1 AND status = 'ISSUED'
       RETURNING id, status, redeemed_at, redeemed_by`,
      [tokenHash(req.params.token), redeemedBy || "Event staff"]
    );
    if (!rows.length) {
      const existing = await pool.query(
        "SELECT status FROM reward_vouchers WHERE token_hash = $1",
        [tokenHash(req.params.token)]
      );
      if (!existing.rowCount) return res.status(404).json({ success: false, message: "Voucher not found." });
      return res.status(409).json({ success: false, message: "This voucher has already been redeemed.", status: existing.rows[0].status });
    }
    res.json({ success: true, message: "Voucher redeemed successfully.", voucher: rows[0] });
  } catch (error) {
    next(error);
  }
});

export default router;
