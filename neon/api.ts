import { Hono } from 'hono';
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

const app = new Hono();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  })
);

app.get('/', (c) =>
  c.json({
    service: 'H One HRIS API (Neon Functions)',
    branch: process.env.NEON_BRANCH ?? 'main',
    status: 'ok',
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
// Lakebase Postgres: Attendance, Leaves, Payroll Runs, Audit Logs
// ============================================================================
app.get('/api/attendance', async (c) => {
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') || 30)));
  const { rows } = await pool.query(
    `SELECT id, company_id, branch_id, employee_id, employee_name, date, clock_in_at, clock_out_at,
            distance_meters, within_geofence, status, late_minutes, selfie_object_key
     FROM hris_attendance_logs
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit]
  );
  return c.json({ logs: rows });
});

app.post('/api/attendance', async (c) => {
  const p = await c.req.json<Record<string, unknown>>();
  const { rows } = await pool.query(
    `INSERT INTO hris_attendance_logs (
      id, company_id, branch_id, employee_id, employee_name, date,
      clock_in_at, clock_out_at, distance_meters, within_geofence, status, late_minutes, selfie_object_key
    ) VALUES (
      $1,$2,$3,$4,$5,$6,
      COALESCE($7::timestamptz, NOW()),$8::timestamptz,$9,$10,$11,$12,$13
    )
    ON CONFLICT (id) DO UPDATE SET
      clock_out_at = EXCLUDED.clock_out_at
    RETURNING id, employee_name, status, pg_current_xact_id()::text AS txid`,
    [
      p.id || crypto.randomUUID(),
      p.companyId || 'comp-h-one-01',
      p.branchId || 'br-kmg',
      p.employeeId || 'emp-staff',
      p.employeeName || 'Karyawan',
      p.date || new Date().toISOString().slice(0, 10),
      p.clockInAt ?? null,
      p.clockOutAt ?? null,
      Number(p.distanceMeters ?? 0),
      Boolean(p.withinGeofence ?? true),
      p.status || 'on_time',
      Number(p.lateMinutes ?? 0),
      p.selfieObjectKey ?? null,
    ]
  );
  return c.json({ ok: true, log: rows[0], txid: rows[0]?.txid }, 201);
});

app.post('/api/payroll-runs', async (c) => {
  const p = await c.req.json<Record<string, unknown>>();
  const { rows } = await pool.query(
    `INSERT INTO hris_payroll_runs (
      id, company_id, period, period_label, status, employee_count,
      total_gross, total_pph21, total_bpjs_company, total_bpjs_employee, total_take_home_pay, finalized_by_name
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT (id) DO UPDATE SET
      status = EXCLUDED.status,
      total_take_home_pay = EXCLUDED.total_take_home_pay
    RETURNING id, period_label, pg_current_xact_id()::text AS txid`,
    [
      p.id || crypto.randomUUID(),
      p.companyId || 'comp-h-one-01',
      p.period,
      p.periodLabel,
      p.status || 'finalized',
      Number(p.employeeCount ?? 0),
      Number(p.totalGross ?? 0),
      Number(p.totalPph21 ?? 0),
      Number(p.totalBpjsCompany ?? 0),
      Number(p.totalBpjsEmployee ?? 0),
      Number(p.totalTakeHomePay ?? 0),
      p.finalizedByName ?? null,
    ]
  );
  return c.json({ ok: true, run: rows[0], txid: rows[0]?.txid }, 201);
});

app.post('/api/audit-logs', async (c) => {
  const p = await c.req.json<Record<string, unknown>>();
  const { rows } = await pool.query(
    `INSERT INTO hris_audit_logs (
      id, company_id, actor_name, actor_role, module, action, target_name, detail, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::timestamptz, NOW()))
    ON CONFLICT (id) DO NOTHING
    RETURNING id, pg_current_xact_id()::text AS txid`,
    [
      p.id || crypto.randomUUID(),
      p.companyId || 'comp-h-one-01',
      p.actorName || 'System',
      p.actorRole || 'hr_admin',
      p.module || 'Core',
      p.action || 'EVENT',
      p.targetName || '-',
      p.detail || '',
      p.createdAt ?? null,
    ]
  );
  return c.json({ ok: true, inserted: rows.length > 0, txid: rows[0]?.txid ?? null });
});

// ============================================================================
// Neon Realtime: Live Attendance Feed (Sealed SQL Query)
// ============================================================================
app.post('/api/realtime/attendance', async (c) => {
  const body = await c.req.json<{ companyId?: string }>().catch(() => ({} as { companyId?: string }));
  const companyId = body.companyId || 'comp-h-one-01';
  const query = rawSql<{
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
    [companyId]
  );
  const sealed = await getRealtime().seal({ query });
  return c.json(sealed);
});

// ============================================================================
// Neon Object Storage: Attendance Selfies & HR Documents (Private Bucket)
// ============================================================================
app.post('/api/storage/document', async (c) => {
  const body = await c.req.json<{
    companyId?: string;
    employeeId: string;
    kind?: string;
    dataUrl: string;
  }>();

  if (!body.employeeId || !body.dataUrl) {
    return c.json({ error: 'employeeId and dataUrl are required' }, 400);
  }

  const match = body.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  let contentType = 'image/jpeg';
  let buffer: Buffer;

  if (match) {
    contentType = match[1];
    buffer = Buffer.from(match[2], 'base64');
  } else {
    contentType = 'text/plain';
    buffer = Buffer.from(body.dataUrl, 'utf8');
  }

  const ext = contentType.includes('png')
    ? 'png'
    : contentType.includes('svg')
    ? 'svg'
    : contentType.includes('pdf')
    ? 'pdf'
    : 'jpg';

  const docId = crypto.randomUUID();
  const kind = body.kind || 'selfie';
  const objectKey = `${kind}/${body.employeeId}/${docId}.${ext}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: objectKey,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'private, max-age=3600',
    })
  );

  await pool.query(
    `INSERT INTO hris_documents (id, company_id, employee_id, kind, bucket, object_key, content_type, size_bytes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [docId, body.companyId || 'comp-h-one-01', body.employeeId, kind, BUCKET_NAME, objectKey, contentType, buffer.byteLength]
  );

  const presignedUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: BUCKET_NAME, Key: objectKey }),
    { expiresIn: 3600 }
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

app.get('/api/storage/list', async (c) => {
  const prefix = c.req.query('prefix') || '';
  const res = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET_NAME, Prefix: prefix, MaxKeys: 25 }));
  return c.json({
    bucket: BUCKET_NAME,
    count: res.Contents?.length ?? 0,
    objects: (res.Contents ?? []).map((o) => ({ key: o.Key, size: o.Size, lastModified: o.LastModified })),
  });
});

// ============================================================================
// Neon AI Gateway: Live Model Catalog & AI People Analytics Advisor
// ============================================================================
app.get('/api/ai/models', async (c) => {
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

app.post('/api/ai/hr-advisor', async (c) => {
  const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL;
  const token = process.env.NEON_AI_GATEWAY_TOKEN;
  if (!baseUrl || !token) return c.json({ error: 'Neon AI Gateway env vars missing' }, 500);

  const summary = await c.req.json<{
    activeEmployees: number;
    onboardingCount: number;
    lateTodayCount: number;
    pendingLeaves: number;
    avgKpiScore: number;
    latestPayrollTotal: number;
  }>();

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

  const prompt = `Kamu adalah HR Director & People Analytics Advisor untuk H One Coffee & Eatery Group.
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
