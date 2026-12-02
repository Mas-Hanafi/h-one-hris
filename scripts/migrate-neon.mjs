import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({ path: '.env.local', override: false });

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('Missing DATABASE_URL_UNPOOLED / DATABASE_URL in .env.local');
  process.exit(1);
}

const client = new pg.Client({ connectionString });

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS hris_attendance_logs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  date TEXT NOT NULL,
  clock_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  clock_out_at TIMESTAMPTZ,
  distance_meters INT NOT NULL DEFAULT 0,
  within_geofence BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'on_time',
  late_minutes INT NOT NULL DEFAULT 0,
  selfie_object_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hris_att_date ON hris_attendance_logs (date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS hris_leave_requests (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  leave_type TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days INT NOT NULL DEFAULT 1,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hris_payroll_runs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  period TEXT NOT NULL,
  period_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'finalized',
  employee_count INT NOT NULL DEFAULT 0,
  total_gross NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_pph21 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_bpjs_company NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_bpjs_employee NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_take_home_pay NUMERIC(14, 2) NOT NULL DEFAULT 0,
  finalized_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hris_documents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'selfie',
  bucket TEXT NOT NULL DEFAULT 'documents',
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL,
  size_bytes INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hris_audit_logs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  target_name TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

async function main() {
  await client.connect();
  try {
    await client.query(MIGRATION_SQL);
    const { rows } = await client.query(`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename LIKE 'hris_%'
      ORDER BY tablename
    `);
    console.log('H One HRIS Lakebase Postgres migration complete. Tables:', rows.map((r) => r.tablename).join(', '));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
