import { Hono, type Context, type Next } from 'hono';
import { cors } from 'hono/cors';
import { Pool } from 'pg';
import { attachDatabasePool } from '@neon/functions';
import { createRealtime, rawSql } from '@neon/realtime/server';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

// 1. Lakebase Postgres — module-scope pooled node-postgres connection
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
});
attachDatabasePool(pool);

function getDbName(url?: string): string {
  if (!url) return 'neondb';
  try {
    return new URL(url).pathname.replace(/^\//, '') || 'neondb';
  } catch {
    return 'neondb';
  }
}

// 2. Neon Object Storage — S3-compatible private bucket (`documents`)
const BUCKET_NAME = 'documents';
const s3 = new S3Client({ forcePathStyle: true });
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB limit
const ALLOWED_UPLOAD_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const ALLOWED_UPLOAD_KINDS = new Set(['selfie', 'contract', 'document']);
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

// 3. Neon Realtime — lazy server-side live SQL query sealer
let cachedRealtime: ReturnType<typeof createRealtime> | null = null;
function getRealtime() {
  if (!cachedRealtime) {
    const secret = process.env.NEON_REALTIME_SECRET || process.env.REALTIME_SIGNING_SECRET;
    if (!secret) throw new Error('Realtime signing secret not configured');
    cachedRealtime = createRealtime({
      secret,
      db: getDbName(process.env.DATABASE_URL),
    });
  }
  return cachedRealtime;
}

// 4. Server-side Multi-User Auth (Lakebase Postgres `hris_user_accounts`) & HMAC-SHA256 Session
type HrisRole = 'hr_admin' | 'manager' | 'employee';

interface SessionClaims {
  sub: string; // employeeId
  companyId: string;
  branchId: string;
  role: HrisRole;
  fullName: string;
  position: string;
  email: string;
  iat: number;
  exp: number;
}

interface DbUserAccount {
  employee_id: string;
  company_id: string;
  branch_id: string;
  email: string;
  full_name: string;
  position: string;
  role: HrisRole;
  pin_hash: string;
  active: boolean;
}

const PIN_SALT = 'h-one-hris-id-2026';
async function hashPin(pin: string): Promise<string> {
  const derived = (await scryptAsync(pin, PIN_SALT, 32)) as Buffer;
  return derived.toString('hex');
}

const ROLE_DEFAULT_EMAIL: Record<HrisRole, string> = {
  hr_admin: 'larasati.wibowo@hone-demo.id',
  manager: 'hendra.kusuma@hone-demo.id',
  employee: 'bima.nugroho@hone-demo.id',
};

function getSessionSecret(): string {
  const secret =
    process.env.HRIS_SESSION_SECRET ||
    process.env.NEON_REALTIME_SECRET ||
    process.env.REALTIME_SIGNING_SECRET;
  if (!secret) throw new Error('Session signing secret not configured');
  return secret;
}

function signSessionToken(claims: SessionClaims): string {
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionClaims;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!parsed.sub || !parsed.role || !parsed.companyId) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Per-instance sliding window rate limiter
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

// Strict CORS origin allowlist
const DEFAULT_ALLOWED_ORIGINS = [
  'https://h-one-hris.vercel.app',
  'https://h-one-hris-mas-han.vercel.app',
  'https://h-one-hris-git-main-mas-han.vercel.app',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
];

function getAllowedOrigins(): Set<string> {
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

type AppVariables = {
  session: SessionClaims;
};

const app = new Hono<{ Variables: AppVariables }>();

app.use(
  '*',
  cors({
    origin: (origin) => {
      if (!origin) return '';
      return getAllowedOrigins().has(origin) ? origin : '';
    },
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  })
);

app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Cache-Control', 'no-store');
});

app.onError((err, c) => {
  console.error('[H One HRIS API Error]', err.message);
  return c.json({ ok: false, error: 'Terjadi kesalahan internal server.' }, 500);
});

async function requireAuth(c: Context<{ Variables: AppVariables }>, next: Next) {
  const authHeader = c.req.header('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return c.json({ ok: false, error: 'Autentikasi diperlukan (Bearer token tidak ditemukan).' }, 401);
  }
  const claims = verifySessionToken(match[1].trim());
  if (!claims) {
    return c.json({ ok: false, error: 'Sesi tidak valid atau sudah kedaluwarsa. Silakan login ulang.' }, 401);
  }
  c.set('session', claims);
  await next();
}

function requireRoles(...roles: HrisRole[]) {
  return async (c: Context<{ Variables: AppVariables }>, next: Next) => {
    const session = c.get('session');
    if (!session || !roles.includes(session.role)) {
      return c.json({ ok: false, error: 'Akses ditolak: peran Anda tidak memiliki izin untuk aksi ini.' }, 403);
    }
    await next();
  };
}

function cleanText(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

app.get('/', (c) =>
  c.json({
    service: 'H One HRIS API (Neon Functions)',
    branch: process.env.NEON_BRANCH ?? 'main',
    status: 'ok',
    authRequired: true,
    multiUserPostgresAuth: true,
  })
);

app.get('/api/health', async (c) => {
  const { rows } = await pool.query('SELECT NOW() AS server_time, current_database() AS db_name');
  return c.json({
    ok: true,
    branch: process.env.NEON_BRANCH ?? 'main',
    branchId: process.env.NEON_BRANCH_ID ?? null,
    postgres: {
      connected: true,
      database: rows[0]?.db_name,
      serverTime: rows[0]?.server_time,
    },
    services: {
      objectStorage: Boolean(process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_ACCESS_KEY_ID),
      aiGateway: Boolean(process.env.NEON_AI_GATEWAY_BASE_URL && process.env.NEON_AI_GATEWAY_TOKEN),
      realtime: Boolean(
        (process.env.NEON_REALTIME_URL || process.env.REALTIME_PUBLIC_URL) &&
          (process.env.NEON_REALTIME_SECRET || process.env.REALTIME_SIGNING_SECRET)
      ),
    },
  });
});

// ============================================================================
// Multi-User Authentication Endpoints (Lakebase Postgres `hris_user_accounts`)
// ============================================================================
app.post('/api/auth/login', async (c) => {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!checkRateLimit(`login:${ip}`, 25, 5 * 60 * 1000)) {
    return c.json({ ok: false, error: 'Terlalu banyak percobaan login. Coba lagi 5 menit kemudian.' }, 429);
  }

  const body = await c.req
    .json<{ role?: HrisRole; email?: string; pin?: string }>()
    .catch(() => ({} as { role?: HrisRole; email?: string; pin?: string }));

  const pin = cleanText(body.pin, 16);
  if (!pin || pin.length < 4) {
    return c.json({ ok: false, error: 'PIN minimal 4 digit wajib diisi.' }, 400);
  }

  const lookupEmail = body.email
    ? cleanText(body.email, 160).toLowerCase()
    : body.role && ROLE_DEFAULT_EMAIL[body.role]
    ? ROLE_DEFAULT_EMAIL[body.role]
    : '';

  if (!lookupEmail) {
    return c.json({ ok: false, error: 'Email atau peran wajib dipilih.' }, 400);
  }

  const { rows } = await pool.query<DbUserAccount>(
    `SELECT employee_id, company_id, branch_id, email, full_name, position, role, pin_hash, active
     FROM hris_user_accounts
     WHERE LOWER(email) = $1
     LIMIT 1`,
    [lookupEmail]
  );

  const account = rows[0];
  if (!account) {
    return c.json({ ok: false, error: 'Akun email tidak terdaftar di database HRIS.' }, 401);
  }
  if (!account.active) {
    return c.json({ ok: false, error: 'Akun kerja Anda telah dinonaktifkan (Exit / Revoked).' }, 403);
  }

  const providedHash = Buffer.from(await hashPin(pin), 'hex');
  const storedHash = Buffer.from(account.pin_hash, 'hex');
  if (providedHash.length !== storedHash.length || !crypto.timingSafeEqual(providedHash, storedHash)) {
    return c.json({ ok: false, error: 'PIN salah. Periksa kembali kredensial akun Anda.' }, 401);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const claims: SessionClaims = {
    sub: account.employee_id,
    companyId: account.company_id,
    branchId: account.branch_id,
    role: account.role,
    fullName: account.full_name,
    position: account.position,
    email: account.email,
    iat: nowSec,
    exp: nowSec + 8 * 3600,
  };

  const token = signSessionToken(claims);
  return c.json({
    ok: true,
    token,
    expiresAt: new Date(claims.exp * 1000).toISOString(),
    session: {
      employeeId: claims.sub,
      companyId: claims.companyId,
      branchId: claims.branchId,
      role: claims.role,
      fullName: claims.fullName,
      position: claims.position,
      email: claims.email,
    },
  });
});

app.get('/api/auth/me', requireAuth, (c) => {
  const s = c.get('session');
  return c.json({
    ok: true,
    session: {
      employeeId: s.sub,
      companyId: s.companyId,
      branchId: s.branchId,
      role: s.role,
      fullName: s.fullName,
      position: s.position,
      email: s.email,
    },
  });
});

app.post('/api/auth/provision-employee', requireAuth, requireRoles('hr_admin'), async (c) => {
  const session = c.get('session');
  const body = await c.req
    .json<{
      employeeId?: string;
      branchId?: string;
      email?: string;
      fullName?: string;
      position?: string;
      role?: HrisRole;
      pin?: string;
      active?: boolean;
    }>()
    .catch(() => null);

  if (!body || !body.employeeId || !SAFE_ID_REGEX.test(body.employeeId) || !body.email) {
    return c.json({ ok: false, error: 'employeeId dan email wajib valid.' }, 400);
  }

  const role: HrisRole = ['hr_admin', 'manager', 'employee'].includes(String(body.role))
    ? (body.role as HrisRole)
    : 'employee';
  const pin = cleanText(body.pin, 16, '0000');
  if (pin.length < 4) {
    return c.json({ ok: false, error: 'PIN minimal 4 digit.' }, 400);
  }

  const { rows } = await pool.query(
    `INSERT INTO hris_user_accounts (
      employee_id, company_id, branch_id, email, full_name, position, role, pin_hash, active
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    ON CONFLICT (employee_id) DO UPDATE SET
      branch_id = EXCLUDED.branch_id,
      email = EXCLUDED.email,
      full_name = EXCLUDED.full_name,
      position = EXCLUDED.position,
      role = EXCLUDED.role,
      active = EXCLUDED.active,
      updated_at = NOW()
    RETURNING employee_id, email, role, active`,
    [
      body.employeeId,
      session.companyId,
      body.branchId && SAFE_ID_REGEX.test(body.branchId) ? body.branchId : session.branchId,
      cleanText(body.email, 160).toLowerCase(),
      cleanText(body.fullName, 120, 'Karyawan'),
      cleanText(body.position, 120, 'Staf'),
      role,
      await hashPin(pin),
      body.active !== false,
    ]
  );

  return c.json({ ok: true, account: rows[0] }, 201);
});

app.post('/api/auth/revoke-employee', requireAuth, requireRoles('hr_admin'), async (c) => {
  const session = c.get('session');
  const body = await c.req.json<{ employeeId?: string }>().catch(() => null);
  if (!body?.employeeId || !SAFE_ID_REGEX.test(body.employeeId)) {
    return c.json({ ok: false, error: 'employeeId tidak valid.' }, 400);
  }
  await pool.query(
    `UPDATE hris_user_accounts SET active = FALSE, updated_at = NOW()
     WHERE employee_id = $1 AND company_id = $2`,
    [body.employeeId, session.companyId]
  );
  return c.json({ ok: true, revoked: body.employeeId });
});

// ============================================================================
// Multi-Device Workspace Cloud Sync (Lakebase Postgres JSONB Snapshot)
// ============================================================================
app.get('/api/workspace/sync', requireAuth, async (c) => {
  const session = c.get('session');
  const { rows } = await pool.query<{ version: number; payload: Record<string, unknown>; updated_at: string; updated_by: string | null }>(
    `SELECT version, payload, updated_at, updated_by
     FROM hris_workspace_snapshots
     WHERE company_id = $1
     LIMIT 1`,
    [session.companyId]
  );
  if (rows.length === 0) {
    return c.json({ ok: true, hasSnapshot: false, version: 0, payload: null });
  }
  return c.json({
    ok: true,
    hasSnapshot: true,
    version: rows[0].version,
    updatedAt: rows[0].updated_at,
    updatedBy: rows[0].updated_by,
    payload: rows[0].payload,
  });
});

app.post('/api/workspace/sync', requireAuth, requireRoles('hr_admin', 'manager'), async (c) => {
  const session = c.get('session');
  const rawText = await c.req.text();
  if (rawText.length > 2 * 1024 * 1024) {
    return c.json({ ok: false, error: 'Payload sinkronisasi melebihi batas 2 MB.' }, 413);
  }
  let parsed: { payload?: Record<string, unknown>; expectedVersion?: number };
  try {
    parsed = JSON.parse(rawText) as { payload?: Record<string, unknown>; expectedVersion?: number };
  } catch {
    return c.json({ ok: false, error: 'Payload JSON tidak valid.' }, 400);
  }
  if (!parsed?.payload || typeof parsed.payload !== 'object') {
    return c.json({ ok: false, error: 'Field payload wajib berupa objek.' }, 400);
  }

  const expectedVersion =
    typeof parsed.expectedVersion === 'number' && Number.isInteger(parsed.expectedVersion) && parsed.expectedVersion >= 0
      ? parsed.expectedVersion
      : null;

  if (expectedVersion !== null) {
    const existing = await pool.query<{ version: number }>(
      `SELECT version FROM hris_workspace_snapshots WHERE company_id = $1 LIMIT 1`,
      [session.companyId]
    );
    const currentVersion = existing.rows[0]?.version ?? 0;
    if (currentVersion > expectedVersion) {
      return c.json(
        {
          ok: false,
          conflict: true,
          currentVersion,
          error: 'Snapshot cloud lebih baru. Tarik versi terbaru sebelum menyimpan.',
        },
        409
      );
    }
  }

  const { rows } = await pool.query<{ version: number; updated_at: string }>(
    `INSERT INTO hris_workspace_snapshots (company_id, version, payload, updated_by, updated_at)
     VALUES ($1, 1, $2::jsonb, $3, NOW())
     ON CONFLICT (company_id) DO UPDATE SET
       version = hris_workspace_snapshots.version + 1,
       payload = EXCLUDED.payload,
       updated_by = EXCLUDED.updated_by,
       updated_at = NOW()
     RETURNING version, updated_at`,
    [session.companyId, JSON.stringify(parsed.payload), session.fullName]
  );

  return c.json({
    ok: true,
    version: rows[0]?.version ?? 1,
    updatedAt: rows[0]?.updated_at,
  });
});

app.delete('/api/workspace/sync', requireAuth, requireRoles('hr_admin'), async (c) => {
  const session = c.get('session');
  await pool.query(`DELETE FROM hris_workspace_snapshots WHERE company_id = $1`, [session.companyId]);
  return c.json({ ok: true, reset: true });
});

// ============================================================================
// Lakebase Postgres: Attendance, Leaves, Payroll Runs, Audit Logs (RBAC Protected)
// ============================================================================
app.get('/api/attendance', requireAuth, async (c) => {
  const session = c.get('session');
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 30)));

  let sql = `SELECT id, company_id, branch_id, employee_id, employee_name, date, clock_in_at, clock_out_at,
                    distance_meters, within_geofence, status, late_minutes, selfie_object_key
             FROM hris_attendance_logs
             WHERE company_id = $1`;
  const params: unknown[] = [session.companyId];

  if (session.role === 'employee') {
    params.push(session.sub);
    sql += ` AND employee_id = $${params.length}`;
  } else if (session.role === 'manager') {
    params.push(session.branchId);
    sql += ` AND branch_id = $${params.length}`;
  }

  params.push(limit);
  sql += ` ORDER BY created_at DESC LIMIT $${params.length}`;

  const { rows } = await pool.query(sql, params);
  return c.json({ logs: rows });
});

app.post('/api/attendance', requireAuth, async (c) => {
  const session = c.get('session');
  const p = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!p) return c.json({ ok: false, error: 'Payload JSON tidak valid.' }, 400);

  const targetEmployeeId =
    session.role === 'hr_admin' && typeof p.employeeId === 'string' && SAFE_ID_REGEX.test(p.employeeId)
      ? p.employeeId
      : session.sub;
  const targetBranchId =
    session.role === 'hr_admin' && typeof p.branchId === 'string' && SAFE_ID_REGEX.test(p.branchId)
      ? p.branchId
      : session.branchId;

  const id = typeof p.id === 'string' && SAFE_ID_REGEX.test(p.id) ? p.id : crypto.randomUUID();
  const dateStr =
    typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date)
      ? p.date
      : new Date().toISOString().slice(0, 10);
  const statusVal = ['on_time', 'late', 'remote'].includes(String(p.status)) ? String(p.status) : 'on_time';
  const distanceMeters = Math.max(0, Math.min(50000, Math.round(Number(p.distanceMeters ?? 0) || 0)));
  const lateMinutes = Math.max(0, Math.min(1440, Math.round(Number(p.lateMinutes ?? 0) || 0)));
  const selfieKey =
    typeof p.selfieObjectKey === 'string' && /^selfie\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(p.selfieObjectKey)
      ? p.selfieObjectKey
      : null;

  const { rows } = await pool.query(
    `INSERT INTO hris_attendance_logs (
      id, company_id, branch_id, employee_id, employee_name, date,
      clock_in_at, clock_out_at, distance_meters, within_geofence, status, late_minutes, selfie_object_key
    ) VALUES (
      $1,$2,$3,$4,$5,$6,
      COALESCE($7::timestamptz, NOW()),$8::timestamptz,$9,$10,$11,$12,$13
    )
    ON CONFLICT (id) DO UPDATE SET
      clock_out_at = COALESCE(EXCLUDED.clock_out_at, hris_attendance_logs.clock_out_at)
    WHERE hris_attendance_logs.company_id = $2
      AND (hris_attendance_logs.employee_id = $4 OR $14 = 'hr_admin')
    RETURNING id, employee_name, status, clock_out_at, pg_current_xact_id()::text AS txid`,
    [
      id,
      session.companyId,
      targetBranchId,
      targetEmployeeId,
      cleanText(p.employeeName, 120, session.fullName),
      dateStr,
      typeof p.clockInAt === 'string' ? p.clockInAt : null,
      typeof p.clockOutAt === 'string' ? p.clockOutAt : null,
      distanceMeters,
      Boolean(p.withinGeofence ?? true),
      statusVal,
      lateMinutes,
      selfieKey,
      session.role,
    ]
  );

  if (rows.length === 0) {
    return c.json({ ok: false, error: 'Tidak diizinkan memperbarui log absensi milik karyawan lain.' }, 403);
  }
  return c.json({ ok: true, log: rows[0], txid: rows[0]?.txid }, 201);
});

app.get('/api/leaves', requireAuth, async (c) => {
  const session = c.get('session');
  let sql = `SELECT id, company_id, employee_id, employee_name, leave_type, start_date, end_date, days, reason, status, reviewed_by_name, created_at
             FROM hris_leave_requests
             WHERE company_id = $1`;
  const params: unknown[] = [session.companyId];
  if (session.role === 'employee') {
    params.push(session.sub);
    sql += ` AND employee_id = $${params.length}`;
  }
  sql += ' ORDER BY created_at DESC LIMIT 50';
  const { rows } = await pool.query(sql, params);
  return c.json({ leaves: rows });
});

app.post('/api/leaves', requireAuth, async (c) => {
  const session = c.get('session');
  const p = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!p) return c.json({ ok: false, error: 'Payload JSON tidak valid.' }, 400);

  const id = typeof p.id === 'string' && SAFE_ID_REGEX.test(p.id) ? p.id : crypto.randomUUID();
  const employeeId =
    session.role !== 'employee' && typeof p.employeeId === 'string' && SAFE_ID_REGEX.test(p.employeeId)
      ? p.employeeId
      : session.sub;
  const statusVal = ['pending', 'approved', 'rejected'].includes(String(p.status)) ? String(p.status) : 'pending';
  if (statusVal !== 'pending' && session.role === 'employee') {
    return c.json({ ok: false, error: 'Karyawan tidak dapat menyetujui cuti sendiri.' }, 403);
  }
  if (statusVal !== 'pending' && employeeId === session.sub) {
    return c.json({ ok: false, error: 'Pelanggaran SoD: tidak diperbolehkan menyetujui pengajuan cuti milik sendiri.' }, 403);
  }

  const leaveType = cleanText(p.leaveType, 32, 'annual');
  const days = Math.max(1, Math.min(180, Math.round(Number(p.days ?? 1) || 1)));
  const startDate =
    typeof p.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.startDate)
      ? p.startDate
      : new Date().toISOString().slice(0, 10);
  const endDate =
    typeof p.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.endDate) ? p.endDate : startDate;

  const { rows } = await pool.query(
    `INSERT INTO hris_leave_requests (
      id, company_id, employee_id, employee_name, leave_type, start_date, end_date, days, reason, status, reviewed_by_name
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT (id) DO UPDATE SET
      status = EXCLUDED.status,
      reviewed_by_name = EXCLUDED.reviewed_by_name
    WHERE hris_leave_requests.company_id = $2
    RETURNING id, status, pg_current_xact_id()::text AS txid`,
    [
      id,
      session.companyId,
      employeeId,
      cleanText(p.employeeName, 120, session.fullName),
      leaveType,
      startDate,
      endDate,
      days,
      cleanText(p.reason, 400, ''),
      statusVal,
      statusVal === 'pending' ? null : session.fullName,
    ]
  );
  return c.json({ ok: true, leave: rows[0], txid: rows[0]?.txid }, 201);
});

app.post('/api/payroll-runs', requireAuth, requireRoles('hr_admin'), async (c) => {
  const session = c.get('session');
  const p = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!p) return c.json({ ok: false, error: 'Payload JSON tidak valid.' }, 400);

  const period = cleanText(p.period, 16);
  const periodLabel = cleanText(p.periodLabel, 64);
  if (!/^\d{4}-\d{2}$/.test(period) || !periodLabel) {
    return c.json({ ok: false, error: 'Format period harus YYYY-MM dan periodLabel wajib diisi.' }, 400);
  }

  const id = typeof p.id === 'string' && SAFE_ID_REGEX.test(p.id) ? p.id : crypto.randomUUID();
  const { rows } = await pool.query(
    `INSERT INTO hris_payroll_runs (
      id, company_id, period, period_label, status, employee_count,
      total_gross, total_pph21, total_bpjs_company, total_bpjs_employee, total_take_home_pay, finalized_by_name
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT (id) DO NOTHING
    RETURNING id, period_label, pg_current_xact_id()::text AS txid`,
    [
      id,
      session.companyId,
      period,
      periodLabel,
      'finalized',
      Math.max(0, Math.round(Number(p.employeeCount ?? 0) || 0)),
      Math.max(0, Number(p.totalGross ?? 0) || 0),
      Math.max(0, Number(p.totalPph21 ?? 0) || 0),
      Math.max(0, Number(p.totalBpjsCompany ?? 0) || 0),
      Math.max(0, Number(p.totalBpjsEmployee ?? 0) || 0),
      Math.max(0, Number(p.totalTakeHomePay ?? 0) || 0),
      session.fullName,
    ]
  );
  return c.json({ ok: true, run: rows[0] ?? { id, period_label: periodLabel }, txid: rows[0]?.txid ?? null }, 201);
});

app.post('/api/audit-logs', requireAuth, async (c) => {
  const session = c.get('session');
  const p = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!p) return c.json({ ok: false, error: 'Payload JSON tidak valid.' }, 400);

  const id = typeof p.id === 'string' && SAFE_ID_REGEX.test(p.id) ? p.id : crypto.randomUUID();
  const { rows } = await pool.query(
    `INSERT INTO hris_audit_logs (
      id, company_id, actor_name, actor_role, module, action, target_name, detail, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::timestamptz, NOW()))
    ON CONFLICT (id) DO NOTHING
    RETURNING id, pg_current_xact_id()::text AS txid`,
    [
      id,
      session.companyId,
      session.fullName,
      session.role,
      cleanText(p.module, 48, 'Core'),
      cleanText(p.action, 64, 'EVENT'),
      cleanText(p.targetName, 120, '-'),
      cleanText(p.detail, 500, ''),
      typeof p.createdAt === 'string' ? p.createdAt : null,
    ]
  );
  return c.json({ ok: true, inserted: rows.length > 0, txid: rows[0]?.txid ?? null });
});

// ============================================================================
// Neon Realtime: Live Attendance Feed (Auth + Role-Scoped Sealed SQL Query)
// ============================================================================
app.post('/api/realtime/attendance', requireAuth, async (c) => {
  const session = c.get('session');
  let query;
  if (session.role === 'employee') {
    query = rawSql<{
      id: string;
      employee_name: string;
      date: string;
      status: string;
      distance_meters: number;
      clock_in_at: string;
    }>(
      `SELECT id, employee_name, date, status, distance_meters, clock_in_at
       FROM hris_attendance_logs
       WHERE company_id = $1 AND employee_id = $2
       ORDER BY created_at DESC
       LIMIT 30`,
      [session.companyId, session.sub]
    );
  } else if (session.role === 'manager') {
    query = rawSql<{
      id: string;
      employee_name: string;
      date: string;
      status: string;
      distance_meters: number;
      clock_in_at: string;
    }>(
      `SELECT id, employee_name, date, status, distance_meters, clock_in_at
       FROM hris_attendance_logs
       WHERE company_id = $1 AND branch_id = $2
       ORDER BY created_at DESC
       LIMIT 30`,
      [session.companyId, session.branchId]
    );
  } else {
    query = rawSql<{
      id: string;
      employee_name: string;
      date: string;
      status: string;
      distance_meters: number;
      clock_in_at: string;
    }>(
      `SELECT id, employee_name, date, status, distance_meters, clock_in_at
       FROM hris_attendance_logs
       WHERE company_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [session.companyId]
    );
  }
  const sealed = await getRealtime().seal({ query });
  return c.json(sealed);
});

// ============================================================================
// Neon Object Storage: Attendance Selfies & HR Documents (Hardened Private Bucket)
// ============================================================================
app.post('/api/storage/document', requireAuth, async (c) => {
  const session = c.get('session');
  const body = await c.req
    .json<{
      employeeId?: string;
      kind?: string;
      dataUrl?: string;
    }>()
    .catch(() => null);

  if (!body || !body.dataUrl) {
    return c.json({ ok: false, error: 'dataUrl wajib diisi.' }, 400);
  }

  const targetEmployeeId =
    session.role === 'hr_admin' && body.employeeId && SAFE_ID_REGEX.test(body.employeeId)
      ? body.employeeId
      : session.sub;

  if (session.role !== 'hr_admin' && body.employeeId && body.employeeId !== session.sub) {
    return c.json({ ok: false, error: 'Tidak diizinkan mengunggah dokumen atas nama karyawan lain.' }, 403);
  }

  const kind = body.kind || 'selfie';
  if (!ALLOWED_UPLOAD_KINDS.has(kind)) {
    return c.json({ ok: false, error: 'Jenis dokumen tidak diizinkan.' }, 400);
  }

  const match = body.dataUrl.match(/^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return c.json({ ok: false, error: 'Format file harus base64 data URL yang valid (JPG, PNG, WEBP, atau PDF).' }, 400);
  }

  const contentType = match[1].toLowerCase();
  const ext = ALLOWED_UPLOAD_MIMES[contentType];
  if (!ext) {
    return c.json(
      { ok: false, error: `Tipe file '${contentType}' ditolak. Hanya JPG, PNG, WEBP, dan PDF yang diizinkan.` },
      415
    );
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_UPLOAD_BYTES) {
    return c.json({ ok: false, error: 'Ukuran file tidak valid atau melebihi batas maksimal 2 MB.' }, 413);
  }

  const docId = crypto.randomUUID();
  const objectKey = `${kind}/${targetEmployeeId}/${docId}.${ext}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: objectKey,
      Body: buffer,
      ContentType: contentType,
      ContentDisposition: 'inline',
      CacheControl: 'private, max-age=3600',
    })
  );

  await pool.query(
    `INSERT INTO hris_documents (id, company_id, employee_id, kind, bucket, object_key, content_type, size_bytes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [docId, session.companyId, targetEmployeeId, kind, BUCKET_NAME, objectKey, contentType, buffer.byteLength]
  );

  const presignedUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: BUCKET_NAME, Key: objectKey }),
    { expiresIn: 900 }
  );

  return c.json({
    ok: true,
    docId,
    bucket: BUCKET_NAME,
    key: objectKey,
    sizeBytes: buffer.byteLength,
    contentType,
    url: presignedUrl,
  });
});

app.get('/api/storage/list', requireAuth, requireRoles('hr_admin'), async (c) => {
  const rawPrefix = c.req.query('prefix') || '';
  const prefix = rawPrefix.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/\.\./g, '').slice(0, 120);
  const res = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET_NAME, Prefix: prefix, MaxKeys: 25 }));
  return c.json({
    bucket: BUCKET_NAME,
    count: res.Contents?.length ?? 0,
    objects: (res.Contents ?? []).map((o) => ({ key: o.Key, size: o.Size, lastModified: o.LastModified })),
  });
});

// ============================================================================
// Neon AI Gateway: Live Model Catalog & People Analytics Advisor
// ============================================================================
app.get('/api/ai/models', requireAuth, requireRoles('hr_admin', 'manager'), async (c) => {
  const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL;
  const token = process.env.NEON_AI_GATEWAY_TOKEN;
  if (!baseUrl || !token) return c.json({ error: 'Neon AI Gateway env vars missing' }, 500);

  const res = await fetch(`${baseUrl}/v1/models`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json()) as {
    data?: Array<{ id: string; enabled?: boolean; unavailable_reason?: string; recovery_url?: string }>;
  };
  const models = data.data ?? [];
  const enabled = models.filter((m) => m.enabled);
  return c.json({
    ok: res.ok,
    totalModels: models.length,
    enabledCount: enabled.length,
    unavailableReason: enabled.length === 0 ? models[0]?.unavailable_reason ?? null : null,
    recoveryUrl: enabled.length === 0 ? models[0]?.recovery_url ?? null : null,
  });
});

app.post('/api/ai/hr-advisor', requireAuth, requireRoles('hr_admin', 'manager'), async (c) => {
  const session = c.get('session');
  if (!checkRateLimit(`ai:${session.sub}`, 10, 5 * 60 * 1000)) {
    return c.json({ ok: false, status: 'gateway_error', message: 'Batas permintaan AI tercapai. Coba lagi 5 menit kemudian.' }, 429);
  }

  const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL;
  const token = process.env.NEON_AI_GATEWAY_TOKEN;
  if (!baseUrl || !token) return c.json({ error: 'Neon AI Gateway env vars missing' }, 500);

  const raw = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
  const summary = {
    activeEmployees: Math.max(0, Math.min(100000, Math.round(Number(raw.activeEmployees ?? 0) || 0))),
    onboardingCount: Math.max(0, Math.min(10000, Math.round(Number(raw.onboardingCount ?? 0) || 0))),
    lateTodayCount: Math.max(0, Math.min(100000, Math.round(Number(raw.lateTodayCount ?? 0) || 0))),
    pendingLeaves: Math.max(0, Math.min(10000, Math.round(Number(raw.pendingLeaves ?? 0) || 0))),
    avgKpiScore: Math.max(0, Math.min(100, Math.round(Number(raw.avgKpiScore ?? 0) || 0))),
    latestPayrollTotal: Math.max(0, Math.min(1_000_000_000_000, Math.round(Number(raw.latestPayrollTotal ?? 0) || 0))),
  };

  const modelsRes = await fetch(`${baseUrl}/v1/models`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const modelsJson = (await modelsRes.json()) as {
    data?: Array<{ id: string; enabled?: boolean; unavailable_reason?: string; recovery_url?: string }>;
  };
  const catalog = modelsJson.data ?? [];
  const enabledModel =
    catalog.find((m) => m.enabled && (m.id.includes('mini') || m.id.includes('flash') || m.id.includes('haiku'))) ??
    catalog.find((m) => m.enabled);

  if (!enabledModel) {
    const locked = catalog[0];
    return c.json({
      ok: true,
      status: 'credits_required',
      gatewayReachable: modelsRes.ok,
      catalogCount: catalog.length,
      unavailableReason: locked?.unavailable_reason ?? 'paid_plan_required',
      recoveryUrl: locked?.recovery_url ?? 'https://console.neon.tech',
      message: 'Neon AI Gateway terhubung, tetapi akun belum memiliki AI Gateway credits.',
    });
  }

  const prompt = `Kamu adalah HR Director & People Analytics Advisor untuk PT H One Nusantara.
Snapshot HRIS Core saat ini:
- Karyawan aktif: ${summary.activeEmployees}, sedang onboarding: ${summary.onboardingCount}
- Keterlambatan hari ini: ${summary.lateTodayCount}, cuti menunggu approval: ${summary.pendingLeaves}
- Rata-rata KPI: ${summary.avgKpiScore}/100, Total Payroll terakhir: Rp${summary.latestPayrollTotal}
Berikan 3 rekomendasi strategis HR singkat (1 kalimat per poin) dalam Bahasa Indonesia.`;

  const completionRes = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: enabledModel.id,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 260,
    }),
  });
  const completion = (await completionRes.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  return c.json({
    ok: completionRes.ok,
    status: completionRes.ok ? 'completed' : 'gateway_error',
    model: enabledModel.id,
    insight: completion.choices?.[0]?.message?.content ?? '',
  });
});

export default app;
