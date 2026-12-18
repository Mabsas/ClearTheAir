import "dotenv/config";

export const env = {
  port: Number(process.env.PORT || 5000),
  databaseUrl: process.env.DATABASE_URL,
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  staffPin: process.env.STAFF_PIN,
  prizeScore: Number(process.env.PRIZE_SCORE || 15000)
};

if (!env.databaseUrl) {
  console.warn("DATABASE_URL is not set. Database-backed routes will not work.");
}
