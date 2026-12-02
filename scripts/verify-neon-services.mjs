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

async function main() {
  console.log('=== H One HRIS — End-to-End Neon 5-Service Verification ===');
  console.log('hrisapi URL:', API_URL);

  // 1. Neon Functions (/api/health)
  const healthRes = await fetch(`${API_URL}/api/health`);
  const health = await healthRes.json();
  console.log(`\n[1/5] Neon Functions (hrisapi /api/health): HTTP ${healthRes.status} ->`, JSON.stringify(health));
  if (!healthRes.ok || !health.postgres?.connected) throw new Error('hrisapi health failed');

  // 2. Lakebase Postgres (Attendance write + read back)
  const testAttId = `hris-e2e-${Date.now()}`;
  const attRes = await fetch(`${API_URL}/api/attendance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: testAttId,
      companyId: 'comp-h-one-01',
      branchId: 'br-kmg',
      employeeId: 'emp-staff',
      employeeName: 'Raka Pratama (E2E)',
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

  const listRes = await fetch(`${API_URL}/api/attendance?limit=5`);
  const listJson = await listRes.json();
  const found = listJson.logs?.find((l) => l.id === testAttId);
  console.log(`[2/5] Lakebase Postgres (GET /api/attendance): found=${Boolean(found)} (total=${listJson.logs?.length ?? 0})`);
  if (!found) throw new Error('Inserted attendance not found');

  // 3. Neon Object Storage (Upload HR selfie/doc -> Presigned GET verify)
  const sampleSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="28" fill="#7C72FF"/></svg>';
  const uploadRes = await fetch(`${API_URL}/api/storage/document`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      companyId: 'comp-h-one-01',
      employeeId: 'emp-staff',
      kind: 'selfie',
      dataUrl: `data:image/svg+xml;base64,${Buffer.from(sampleSvg).toString('base64')}`,
    }),
  });
  const uploadJson = await uploadRes.json();
  console.log(`\n[3/5] Neon Object Storage (POST /api/storage/document): HTTP ${uploadRes.status} -> bucket=${uploadJson.bucket}, key=${uploadJson.key}`);
  if (!uploadRes.ok || !uploadJson.url) throw new Error('Object Storage upload failed');

  const dlRes = await fetch(uploadJson.url);
  const dlBody = await dlRes.text();
  console.log(`[3/5] Neon Object Storage (Presigned GET verify): HTTP ${dlRes.status}, matchesOriginal=${dlBody === sampleSvg}`);
  if (!dlRes.ok || dlBody !== sampleSvg) throw new Error('Object Storage download mismatch');

  // 4. Neon AI Gateway (/api/ai/models + /api/ai/hr-advisor)
  const modelsRes = await fetch(`${API_URL}/api/ai/models`);
  const modelsJson = await modelsRes.json();
  console.log(`\n[4/5] Neon AI Gateway (GET /api/ai/models): HTTP ${modelsRes.status} -> totalModels=${modelsJson.totalModels}, enabledCount=${modelsJson.enabledCount}`);
  if (!modelsRes.ok) throw new Error('AI Gateway models failed');

  const advisorRes = await fetch(`${API_URL}/api/ai/hr-advisor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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

  // 5. Neon Realtime (Seal Live Query + WebSocket Subscription)
  const sealRes = await fetch(`${API_URL}/api/realtime/attendance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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

  console.log('\n=== ALL 5 NEON HRIS SERVICES VERIFIED END-TO-END ===');
  process.exit(0);
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
