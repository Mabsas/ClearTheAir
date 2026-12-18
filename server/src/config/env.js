import dotenv from "dotenv";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const configDirectory = fileURLToPath(new URL(".", import.meta.url));

// Prefer server/.env for backend-specific settings, then fill missing values
// from the Neon CLI-generated root .env.local file.
dotenv.config({ path: resolve(configDirectory, "../../.env") });
dotenv.config({ path: resolve(configDirectory, "../../../.env.local"), override: false });

export const env = {
  port: Number(process.env.PORT || 5000),
  databaseUrl: process.env.DATABASE_URL,
  databaseUrlUnpooled: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  staffPin: process.env.STAFF_PIN,
  staffTokenSecret: process.env.STAFF_TOKEN_SECRET,
  prizeScore: Number(process.env.PRIZE_SCORE || 15000)
};

if (!env.databaseUrl) console.warn("DATABASE_URL is not set.");
