import type { HrisRole } from '../types/hris';

export const NEON_HRIS_API_URL = (import.meta.env.VITE_NEON_HRIS_API_URL || '').replace(/\/$/, '');
export const NEON_HRIS_REALTIME_URL = import.meta.env.VITE_NEON_HRIS_REALTIME_URL || '';

export const isNeonHrisConfigured = Boolean(NEON_HRIS_API_URL);
export const isNeonHrisRealtimeConfigured = Boolean(NEON_HRIS_API_URL && NEON_HRIS_REALTIME_URL);

/**
 * Use same-origin Vercel Edge rewrite (/neon-api) in production to eliminate cross-origin
 * CORS OPTIONS preflights (cutting 1 full trans-Pacific RTT from every authenticated request).
 */
export function getEffectiveApiBase(): string {
  if (!NEON_HRIS_API_URL) return '';
  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return '/neon-api';
  }
  return NEON_HRIS_API_URL;
}

let activeAuthToken: string | null = null;
let prewarmStarted = false;

export function setNeonAuthToken(token: string | null): void {
  activeAuthToken = token;
}

export function getNeonAuthToken(): string | null {
  return activeAuthToken;
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (activeAuthToken) {
    headers.Authorization = `Bearer ${activeAuthToken}`;
  }
  return headers;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Silently pre-warm Neon Function + Postgres pool while the user views the Login screen,
 * avoiding a 3-4s scale-to-zero cold start when clicking "Masuk HRIS".
 */
export function prewarmNeonApi(): void {
  if (!isNeonHrisConfigured || prewarmStarted) return;
  prewarmStarted = true;
  const base = getEffectiveApiBase();
  void fetchWithTimeout(`${base}/api/health`, { method: 'GET' }, 10000).catch(() => undefined);
}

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

export interface NeonLoginResult {
  ok: boolean;
  token?: string;
  expiresAt?: string;
  error?: string;
  session?: {
    employeeId: string;
    companyId: string;
    branchId: string;
    role: HrisRole;
    fullName: string;
    position: string;
    email?: string;
  };
}

export async function loginWithNeonApi(params: {
  role?: HrisRole;
  email?: string;
  pin: string;
}): Promise<NeonLoginResult> {
  if (!isNeonHrisConfigured) {
    return { ok: false, error: 'Neon API tidak terkonfigurasi.' };
  }
  const res = await fetchWithTimeout(
    `${getEffectiveApiBase()}/api/auth/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    9000
  );
  return res.json();
}

export async function provisionEmployeeAccountInNeon(params: {
  employeeId: string;
  branchId: string;
  email: string;
  fullName: string;
  position: string;
  role: HrisRole;
  pin?: string;
  active?: boolean;
}): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetchWithTimeout(
    `${getEffectiveApiBase()}/api/auth/provision-employee`,
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    },
    8000
  ).catch(() => undefined);
}

export async function revokeEmployeeAccountInNeon(employeeId: string): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetchWithTimeout(
    `${getEffectiveApiBase()}/api/auth/revoke-employee`,
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ employeeId }),
    },
    8000
  ).catch(() => undefined);
}

export async function pullWorkspaceSnapshotFromNeon(): Promise<{
  ok: boolean;
  hasSnapshot?: boolean;
  version?: number;
  updatedAt?: string;
  updatedBy?: string | null;
  payload?: Record<string, unknown[]> | null;
} | null> {
  if (!isNeonHrisConfigured || !activeAuthToken) return null;
  try {
    const res = await fetchWithTimeout(
      `${getEffectiveApiBase()}/api/workspace/sync`,
      { headers: authHeaders() },
      8000
    );
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function pushWorkspaceSnapshotToNeon(
  payload: Record<string, unknown[]>,
  expectedVersion?: number | null
): Promise<{ ok: boolean; version?: number; updatedAt?: string; conflict?: boolean; currentVersion?: number } | null> {
  if (!isNeonHrisConfigured || !activeAuthToken) return null;
  try {
    const res = await fetchWithTimeout(
      `${getEffectiveApiBase()}/api/workspace/sync`,
      {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          payload,
          ...(typeof expectedVersion === 'number' ? { expectedVersion } : {}),
        }),
      },
      10000
    );
    if (res.status === 409) {
      return res.json().catch(() => ({ ok: false, conflict: true }));
    }
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function resetWorkspaceSnapshotInNeon(): Promise<boolean> {
  if (!isNeonHrisConfigured || !activeAuthToken) return false;
  try {
    const res = await fetchWithTimeout(
      `${getEffectiveApiBase()}/api/workspace/sync`,
      { method: 'DELETE', headers: authHeaders() },
      8000
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function checkHrisNeonHealth(): Promise<HrisNeonHealth> {
  const res = await fetchWithTimeout(`${getEffectiveApiBase()}/api/health`, {}, 10000);
  if (!res.ok) throw new Error(`Neon health failed (${res.status})`);
  return res.json();
}

export async function syncAttendanceToNeon(payload: Record<string, unknown>): Promise<boolean> {
  if (!isNeonHrisConfigured || !activeAuthToken) return false;
  try {
    const res = await fetchWithTimeout(
      `${getEffectiveApiBase()}/api/attendance`,
      {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      },
      8000
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncLeaveToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetchWithTimeout(
    `${getEffectiveApiBase()}/api/leaves`,
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    },
    8000
  ).catch(() => undefined);
}

export async function syncPayrollRunToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetchWithTimeout(
    `${getEffectiveApiBase()}/api/payroll-runs`,
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    },
    8000
  ).catch(() => undefined);
}

export async function syncAuditLogToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetchWithTimeout(
    `${getEffectiveApiBase()}/api/audit-logs`,
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    },
    8000
  ).catch(() => undefined);
}

export async function uploadSelfieToNeonStorage(params: {
  companyId: string;
  employeeId: string;
  dataUrl: string;
}): Promise<{ key: string; url: string } | null> {
  if (!isNeonHrisConfigured || !activeAuthToken) return null;
  try {
    const res = await fetchWithTimeout(
      `${getEffectiveApiBase()}/api/storage/document`,
      {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ employeeId: params.employeeId, dataUrl: params.dataUrl, kind: 'selfie' }),
      },
      12000
    );
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function fetchSealedRealtimeAttendance(
  companyId = 'comp-h-one-01'
): Promise<unknown> {
  const res = await fetchWithTimeout(
    `${getEffectiveApiBase()}/api/realtime/attendance`,
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ companyId }),
    },
    8000
  );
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
  const res = await fetchWithTimeout(
    `${getEffectiveApiBase()}/api/ai/hr-advisor`,
    {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(summary),
    },
    18000
  );
  return res.json();
}
