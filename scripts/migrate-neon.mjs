import dotenv from 'dotenv';
import pg from 'pg';
import crypto from 'node:crypto';

dotenv.config({ path: '.env.local', override: false });

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('Missing DATABASE_URL_UNPOOLED / DATABASE_URL in .env.local');
  process.exit(1);
}

const client = new pg.Client({ connectionString });

const PIN_SALT = 'h-one-hris-id-2026';
function hashPin(pin) {
  return crypto.scryptSync(pin, PIN_SALT, 32).toString('hex');
}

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
CREATE INDEX IF NOT EXISTS idx_hris_att_company_created ON hris_attendance_logs (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hris_att_company_branch_created ON hris_attendance_logs (company_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hris_att_company_emp_created ON hris_attendance_logs (company_id, employee_id, created_at DESC);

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

-- Multi-user per-employee authentication accounts (scrypt hashed PINs)
CREATE TABLE IF NOT EXISTS hris_user_accounts (
  employee_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  position TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('hr_admin', 'manager', 'employee')),
  pin_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hris_users_email ON hris_user_accounts (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_hris_leaves_company_created ON hris_leave_requests (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hris_leaves_company_emp_created ON hris_leave_requests (company_id, employee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hris_payroll_company_period ON hris_payroll_runs (company_id, period DESC);
CREATE INDEX IF NOT EXISTS idx_hris_audit_company_created ON hris_audit_logs (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hris_docs_company_emp ON hris_documents (company_id, employee_id, created_at DESC);

-- Multi-tenant cross-device workspace sync snapshot (JSONB)
CREATE TABLE IF NOT EXISTS hris_workspace_snapshots (
  company_id TEXT PRIMARY KEY,
  version INT NOT NULL DEFAULT 1,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

const DEFAULT_ACCOUNTS = [
  {
    employee_id: 'emp-hr',
    company_id: 'comp-h-one-01',
    branch_id: 'br-ho',
    email: 'larasati.wibowo@hone-demo.id',
    full_name: 'Larasati Wibowo',
    position: 'Head of HR & People',
    role: 'hr_admin',
    pin: process.env.DEMO_PIN_HR || '1111',
  },
  {
    employee_id: 'emp-mgr',
    company_id: 'comp-h-one-01',
    branch_id: 'br-kmg',
    email: 'hendra.kusuma@hone-demo.id',
    full_name: 'Hendra Kusuma',
    position: 'Store Manager Kemang',
    role: 'manager',
    pin: process.env.DEMO_PIN_MANAGER || '2222',
  },
  {
    employee_id: 'emp-staff',
    company_id: 'comp-h-one-01',
    branch_id: 'br-kmg',
    email: 'bima.nugroho@hone-demo.id',
    full_name: 'Bima Nugroho',
    position: 'Senior Barista (ESS)',
    role: 'employee',
    pin: process.env.DEMO_PIN_EMPLOYEE || '3333',
  },
  {
    employee_id: 'emp-onboard',
    company_id: 'comp-h-one-01',
    branch_id: 'br-kmg',
    email: 'citra.permata@hone-demo.id',
    full_name: 'Citra Permata',
    position: 'Staf Kasir & Service',
    role: 'employee',
    pin: '4444',
  },
  {
    employee_id: 'emp-chef',
    company_id: 'comp-h-one-01',
    branch_id: 'br-kmg',
    email: 'teguh.prakoso@hone-demo.id',
    full_name: 'Teguh Prakoso',
    position: 'Head Chef',
    role: 'employee',
    pin: '5555',
  },
  {
    employee_id: 'emp-scbd',
    company_id: 'comp-h-one-01',
    branch_id: 'br-scb',
    email: 'nirmala.sari@hone-demo.id',
    full_name: 'Nirmala Sari',
    position: 'Barista Express SCBD',
    role: 'employee',
    pin: '6666',
  },
];

async function main() {
  await client.connect();
  try {
    await client.query(MIGRATION_SQL);

    for (const acc of DEFAULT_ACCOUNTS) {
      await client.query(
        `INSERT INTO hris_user_accounts (
          employee_id, company_id, branch_id, email, full_name, position, role, pin_hash, active
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE)
        ON CONFLICT (employee_id) DO UPDATE SET
          email = EXCLUDED.email,
          full_name = EXCLUDED.full_name,
          position = EXCLUDED.position,
          role = EXCLUDED.role,
          pin_hash = EXCLUDED.pin_hash,
          updated_at = NOW()`,
        [
          acc.employee_id,
          acc.company_id,
          acc.branch_id,
          acc.email.toLowerCase(),
          acc.full_name,
          acc.position,
          acc.role,
          hashPin(acc.pin),
        ]
      );
    }

    const { rows } = await client.query(`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename LIKE 'hris_%'
      ORDER BY tablename
    `);
    const { rows: users } = await client.query('SELECT COUNT(*)::int AS cnt FROM hris_user_accounts');
    console.log('H One HRIS Lakebase Postgres migration complete.');
    console.log('Tables:', rows.map((r) => r.tablename).join(', '));
    console.log('Seeded user accounts:', users[0]?.cnt);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
