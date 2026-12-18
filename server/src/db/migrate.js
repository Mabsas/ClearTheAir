import pg from "pg";
import { readFile } from "node:fs/promises";
import { env } from "../config/env.js";

const { Pool } = pg;
const migrationUrl = env.databaseUrlUnpooled;

if (!migrationUrl) {
  console.error("DATABASE_URL_UNPOOLED (or DATABASE_URL) must be configured.");
  process.exit(1);
}

const migrationPool = new Pool({
  connectionString: migrationUrl,
  ssl: migrationUrl.includes("localhost") ? false : { rejectUnauthorized: false }
});

try {
  const sql = await readFile(
    new URL("../../migrations/001_initial_schema.sql", import.meta.url),
    "utf8"
  );
  await migrationPool.query(sql);
  console.log("Database migration completed.");
} catch (error) {
  console.error("Migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await migrationPool.end();
}
