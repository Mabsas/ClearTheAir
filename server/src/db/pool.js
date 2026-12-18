import pg from "pg";
import { env } from "../config/env.js";

const { Pool } = pg;

export const pool = env.databaseUrl
  ? new Pool({
      connectionString: env.databaseUrl,
      ssl: env.databaseUrl.includes("localhost")
        ? false
        : { rejectUnauthorized: false }
    })
  : null;
