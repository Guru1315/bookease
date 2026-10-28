const { Pool } = require("pg");

// On Vercel every serverless instance opens its own pool, so keep it tiny and let the
// Supabase pooler (port 6543) do the real pooling. Locally the default of 5 is fine.
const onVercel = !!process.env.VERCEL;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && !process.env.DATABASE_URL.includes("localhost")
    ? { rejectUnauthorized: false }
    : false,
  max: Number(process.env.DB_POOL_MAX) || (onVercel ? 2 : 5),
  idleTimeoutMillis: onVercel ? 5000 : 30000,
  connectionTimeoutMillis: 10000,
});

// An idle client dropped by the pooler must not crash the function.
pool.on("error", (err) => console.error("Idle database client error:", err.message));

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
};
