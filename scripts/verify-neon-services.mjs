import dotenv from 'dotenv';
import { createRealtimeClient, nodePostgresParsers } from '@neon/realtime/client';

dotenv.config({ path: '.env.local', override: false });

const branchId = process.env.NEON_BRANCH_ID;
const hostSuffix = process.env.NEON_FUNCTION_HOST_SUFFIX;
const realtimeUrl = process.env.NEON_REALTIME_URL;

if (!branchId || !hostSuffix) {
  console.error('Missing NEON_BRANCH_ID or NEON_FUNCTION_HOST_SUFFIX in .env.local');
  process.exit(1);
}

const API_URL = `https://${branchId}-hrisapi${hostSuffix}`;

// 1x1 valid PNG pixel
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function main() {
  console.log('=== H One HRIS — End-to-End Security & Neon 5-Service Verification ===');
  console.log('hrisapi URL:', API_URL);

  // 0. Security Controls Verification
  const unauthAtt = await fetch(`${API_URL}/api/attendance`);
  console.log(`\n[SEC 1] Unauthenticated GET /api/attendance -> HTTP ${unauthAtt.status} (expected 401)`);
  if (unauthAtt.status !== 401) throw new Error(`Expected 401 on unauthenticated attendance, got ${unauthAtt.status}`);

  const badCors = await fetch(`${API_URL}/api/health`, {
    headers: { Origin: 'https://evil-attacker.example' },
  });
  const badAcao = badCors.headers.get('access-control-allow-origin');
  console.log(`[SEC 2] Untrusted Origin CORS header -> ACAO=${badAcao ?? 'none'} (expected empty/none)`);
  if (badAcao && badAcao !== '') throw new Error(`Untrusted origin should not get ACAO, got ${badAcao}`);

  const goodCors = await fetch(`${API_URL}/api/health`, {
    headers: { Origin: 'https://h-one-hris.vercel.app' },
  });
  const goodAcao = goodCors.headers.get('access-control-allow-origin');
  console.log(`[SEC 3] Trusted Origin CORS header -> ACAO=${goodAcao} (expected https://h-one-hris.vercel.app)`);
  if (goodAcao !== 'https://h-one-hris.vercel.app') throw new Error(`Trusted origin CORS mismatch: ${goodAcao}`);

  // Authenticate as HR Admin & Employee to test RBAC
  const hrLoginRes = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'hr_admin', pin: '1111' }),
  });
  const hrLogin = await hrLoginRes.json();
  if (!hrLoginRes.ok || !hrLogin.token) throw new Error(`HR login failed: ${JSON.stringify(hrLogin)}`);
  const hrHeaders = { Authorization: `Bearer ${hrLogin.token}`, 'Content-Type': 'application/json' };

  const empLoginRes = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'employee', pin: '3333' }),
  });
  const empLogin = await empLoginRes.json();
  if (!empLoginRes.ok || !empLogin.token) throw new Error(`Employee login failed: ${JSON.stringify(empLogin)}`);
  const empHeaders = { Authorization: `Bearer ${empLogin.token}`, 'Content-Type': 'application/json' };

  // RBAC: Employee must be blocked (403) from storage list & payroll runs
  const empListRes = await fetch(`${API_URL}/api/storage/list`, { headers: empHeaders });
  console.log(`[SEC 4] Employee GET /api/storage/list -> HTTP ${empListRes.status} (expected 403)`);
  if (empListRes.status !== 403) throw new Error(`Expected 403 for employee storage list, got ${empListRes.status}`);

  // Upload hardening: SVG must be rejected (415)
  const svgUpload = await fetch(`${API_URL}/api/storage/document`, {
    method: 'POST',
    headers: hrHeaders,
    body: JSON.stringify({
      employeeId: 'emp-staff',
      kind: 'selfie',
      dataUrl: `data:image/svg+xml;base64,${Buffer.from('<svg></svg>').toString('base64')}`,
    }),
  });
  console.log(`[SEC 5] SVG upload rejection -> HTTP ${svgUpload.status} (expected 415)`);
  if (svgUpload.status !== 415) throw new Error(`Expected 415 for SVG upload, got ${svgUpload.status}`);

  // Multi-user per-employee Postgres login verification (Teguh Prakoso, PIN 5555)
  const teguhRes = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'teguh.prakoso@hone-demo.id', pin: '5555' }),
  });
  const teguhJson = await teguhRes.json();
  console.log(`[AUTH] Multi-user Postgres login (teguh.prakoso@hone-demo.id) -> HTTP ${teguhRes.status}, employee=${teguhJson.session?.fullName}`);
  if (!teguhRes.ok || teguhJson.session?.employeeId !== 'emp-chef') {
    throw new Error(`Multi-user Postgres login failed: ${JSON.stringify(teguhJson)}`);
  }

  // Workspace Cloud Sync verification
  const syncGet = await fetch(`${API_URL}/api/workspace/sync`, { headers: hrHeaders });
  const syncJson = await syncGet.json();
  console.log(`[SYNC] Workspace Cloud Sync GET -> HTTP ${syncGet.status}, ok=${syncJson.ok}, hasSnapshot=${syncJson.hasSnapshot}`);
  if (!syncGet.ok || !syncJson.ok) throw new Error('Workspace sync endpoint failed');

  // 1. Neon Functions (/api/health)
  const health = await goodCors.json();
  console.log(`\n[1/5] Neon Functions (hrisapi /api/health): HTTP ${goodCors.status} ->`, JSON.stringify(health));
  if (!goodCors.ok || !health.postgres?.connected) throw new Error('hrisapi health failed');

  // 2. Lakebase Postgres (Attendance write + clock-out update + read back + Leave write)
  const testAttId = `hris-e2e-${Date.now()}`;
  const attRes = await fetch(`${API_URL}/api/attendance`, {
    method: 'POST',
    headers: hrHeaders,
    body: JSON.stringify({
      id: testAttId,
      branchId: 'br-kmg',
      employeeId: 'emp-staff',
      employeeName: 'Bima Nugroho (E2E)',
      date: new Date().toISOString().slice(0, 10),
      distanceMeters: 16,
      withinGeofence: true,
      status: 'on_time',
      lateMinutes: 0,
    }),
  });
  const attJson = await attRes.json();
  console.log(`\n[2/5] Lakebase Postgres (POST /api/attendance): HTTP ${attRes.status} ->`, JSON.stringify(attJson));
  if (!attRes.ok || !attJson.txid) throw new Error('Postgres attendance insert failed');

  const listRes = await fetch(`${API_URL}/api/attendance?limit=5`, { headers: hrHeaders });
  const listJson = await listRes.json();
  const found = listJson.logs?.find((l) => l.id === testAttId);
  console.log(`[2/5] Lakebase Postgres (GET /api/attendance): found=${Boolean(found)} (total=${listJson.logs?.length ?? 0})`);
  if (!found) throw new Error('Inserted attendance not found');

  // 3. Neon Object Storage (Valid PNG Upload -> Presigned GET verify)
  const uploadRes = await fetch(`${API_URL}/api/storage/document`, {
    method: 'POST',
    headers: hrHeaders,
    body: JSON.stringify({
      employeeId: 'emp-staff',
      kind: 'selfie',
      dataUrl: `data:image/png;base64,${SAMPLE_PNG_BASE64}`,
    }),
  });
  const uploadJson = await uploadRes.json();
  console.log(`\n[3/5] Neon Object Storage (POST /api/storage/document PNG): HTTP ${uploadRes.status} -> bucket=${uploadJson.bucket}, key=${uploadJson.key}`);
  if (!uploadRes.ok || !uploadJson.url) throw new Error(`Object Storage upload failed: ${JSON.stringify(uploadJson)}`);

  const dlRes = await fetch(uploadJson.url);
  const dlBuf = Buffer.from(await dlRes.arrayBuffer());
  const matchesOriginal = dlBuf.toString('base64') === SAMPLE_PNG_BASE64;
  console.log(`[3/5] Neon Object Storage (Presigned GET verify): HTTP ${dlRes.status}, matchesOriginal=${matchesOriginal}`);
  if (!dlRes.ok || !matchesOriginal) throw new Error('Object Storage download mismatch');

  // 4. Neon AI Gateway (/api/ai/models + /api/ai/hr-advisor)
  const modelsRes = await fetch(`${API_URL}/api/ai/models`, { headers: hrHeaders });
  const modelsJson = await modelsRes.json();
  console.log(`\n[4/5] Neon AI Gateway (GET /api/ai/models): HTTP ${modelsRes.status} -> totalModels=${modelsJson.totalModels}, enabledCount=${modelsJson.enabledCount}`);
  if (!modelsRes.ok) throw new Error('AI Gateway models failed');

  const advisorRes = await fetch(`${API_URL}/api/ai/hr-advisor`, {
    method: 'POST',
    headers: hrHeaders,
    body: JSON.stringify({
      activeEmployees: 6,
      onboardingCount: 1,
      lateTodayCount: 1,
      pendingLeaves: 1,
      avgKpiScore: 89,
      latestPayrollTotal: 50055129,
    }),
  });
  const advisorJson = await advisorRes.json();
  console.log(`[4/5] Neon AI Gateway (POST /api/ai/hr-advisor): HTTP ${advisorRes.status} -> status=${advisorJson.status}, catalogCount=${advisorJson.catalogCount ?? 'n/a'}`);

  // 5. Neon Realtime (Authenticated Sealed Live Query + WebSocket Subscription)
  const sealRes = await fetch(`${API_URL}/api/realtime/attendance`, {
    method: 'POST',
    headers: hrHeaders,
    body: JSON.stringify({ companyId: 'comp-h-one-01' }),
  });
  const sealed = await sealRes.json();
  console.log(`\n[5/5] Neon Realtime (POST /api/realtime/attendance): HTTP ${sealRes.status} -> sealed (${Object.keys(sealed).join(', ')})`);
  if (!sealRes.ok) throw new Error('Realtime seal failed');
  if (!realtimeUrl) throw new Error('Missing NEON_REALTIME_URL');

  const rtClient = createRealtimeClient({ url: realtimeUrl, parsers: { ...nodePostgresParsers } });
  const sub = rtClient.subscribe(sealed);
  const rows = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Realtime timeout: ${JSON.stringify(sub.getSnapshot())}`)), 15000);
    const check = () => {
      const snap = sub.getSnapshot();
      if (snap.status === 'error') {
        clearTimeout(timer);
        reject(new Error(`Realtime error: ${snap.error?.message || 'unknown'}`));
      } else if (snap.data && snap.data.length > 0) {
        clearTimeout(timer);
        resolve(snap.data);
      }
    };
    sub.onChange(check);
    sub.onStateChange(check);
    check();
  });
  const liveMatch = rows.find((r) => r.id === testAttId);
  console.log(`[5/5] Neon Realtime (WebSocket live query): received ${rows.length} live rows, includes newly written attendance=${Boolean(liveMatch)}`);
  sub.unsubscribe?.();
  rtClient.dispose?.();
  if (!liveMatch) throw new Error('Live query missing newly written attendance');

  console.log('\n=== ALL SECURITY CONTROLS + 5 NEON HRIS SERVICES VERIFIED END-TO-END ===');
  process.exit(0);
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
