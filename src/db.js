import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('DATABASE_URL is not set. Copy .env.example to .env and add your Neon connection string.');
}

const isLocal = !connectionString
  || /localhost|127\.0\.0\.1|sslmode=disable/i.test(connectionString);

export const pool = new Pool({
  connectionString,
  ssl: isLocal ? false : { rejectUnauthorized: true },
  options: '-c search_path=campusflow,public',
  max: 8,
  idleTimeoutMillis: 15000,
  connectionTimeoutMillis: 15000,
});

pool.on('error', (error) => {
  console.error('PostgreSQL pool error:', error.message);
});

export function query(text, params) {
  return pool.query(text, params);
}

export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function getDbInfo() {
  const { rows } = await query(`
    SELECT
      current_database() AS database,
      split_part(current_setting('server_version'), ' ', 1) AS version,
      current_user AS db_user,
      (SELECT count(*)::int FROM information_schema.tables
        WHERE table_schema = 'campusflow' AND table_type = 'BASE TABLE') AS table_count,
      (SELECT count(*)::int FROM information_schema.views
        WHERE table_schema = 'campusflow') AS view_count
  `);
  return rows[0];
}
