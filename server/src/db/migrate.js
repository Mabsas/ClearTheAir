import pg from "pg";
import { readdir, readFile } from "node:fs/promises";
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
  const migrationDirectory = new URL("../../migrations/", import.meta.url);
  const files = (await readdir(migrationDirectory))
    .filter((file) => /^\d+_.*\.sql$/.test(file))
    .sort();

  for (const file of files) {
    const sql = await readFile(new URL(file, migrationDirectory), "utf8");
    await migrationPool.query(sql);
    console.log(`Applied ${file}`);
  }
  console.log("Database migrations completed.");
} catch (error) {
  console.error("Migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await migrationPool.end();
}
