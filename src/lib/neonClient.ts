import {
  createRealtimeClient,
  nodePostgresParsers,
  type SealedLiveQuery,
} from '@neon/realtime/client';

export const NEON_HRIS_API_URL = (import.meta.env.VITE_NEON_HRIS_API_URL || '').replace(/\/$/, '');
export const NEON_HRIS_REALTIME_URL = import.meta.env.VITE_NEON_HRIS_REALTIME_URL || '';

export const isNeonHrisConfigured = Boolean(NEON_HRIS_API_URL);
export const isNeonHrisRealtimeConfigured = Boolean(NEON_HRIS_API_URL && NEON_HRIS_REALTIME_URL);

export const hrisRealtimeClient = isNeonHrisRealtimeConfigured
  ? createRealtimeClient({
      url: NEON_HRIS_REALTIME_URL,
      parsers: { ...nodePostgresParsers },
    })
  : null;

export interface RealtimeAttendanceRow {
  id: string;
  employee_name: string;
  date: string;
  status: string;
  distance_meters: number;
  clock_in_at: string;
}

export interface HrisNeonHealth {
  ok: boolean;
  branch: string;
  branchId: string | null;
  postgres: { connected: boolean; database: string; serverTime: string };
  services: { objectStorage: boolean; aiGateway: boolean; realtime: boolean };
}

export interface HrisAiAdvisorResponse {
  ok: boolean;
  status: 'completed' | 'credits_required' | 'gateway_error';
  model?: string;
  insight?: string;
  catalogCount?: number;
  recoveryUrl?: string;
  message?: string;
}

export async function checkHrisNeonHealth(): Promise<HrisNeonHealth> {
  const res = await fetch(`${NEON_HRIS_API_URL}/api/health`);
  if (!res.ok) throw new Error(`Neon health failed (${res.status})`);
  return res.json();
}

export async function syncAttendanceToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured) return;
  await fetch(`${NEON_HRIS_API_URL}/api/attendance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}

export async function syncPayrollRunToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured) return;
  await fetch(`${NEON_HRIS_API_URL}/api/payroll-runs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}

export async function syncAuditLogToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured) return;
  await fetch(`${NEON_HRIS_API_URL}/api/audit-logs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}

export async function uploadSelfieToNeonStorage(params: {
  companyId: string;
  employeeId: string;
  dataUrl: string;
}): Promise<{ key: string; url: string } | null> {
  if (!isNeonHrisConfigured) return null;
  try {
    const res = await fetch(`${NEON_HRIS_API_URL}/api/storage/document`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, kind: 'selfie' }),
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function fetchSealedRealtimeAttendance(
  companyId = 'comp-h-one-01'
): Promise<SealedLiveQuery<RealtimeAttendanceRow>> {
  const res = await fetch(`${NEON_HRIS_API_URL}/api/realtime/attendance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ companyId }),
  });
  if (!res.ok) throw new Error(`Failed to seal HRIS realtime query (${res.status})`);
  return res.json();
}

export async function fetchNeonHrAdvisor(summary: {
  activeEmployees: number;
  onboardingCount: number;
  lateTodayCount: number;
  pendingLeaves: number;
  avgKpiScore: number;
  latestPayrollTotal: number;
}): Promise<HrisAiAdvisorResponse> {
  const res = await fetch(`${NEON_HRIS_API_URL}/api/ai/hr-advisor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(summary),
  });
  return res.json();
}
