import {
  createRealtimeClient,
  nodePostgresParsers,
  type SealedLiveQuery,
} from '@neon/realtime/client';
import type { HrisRole } from '../types/hris';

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

let activeAuthToken: string | null = null;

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
  const res = await fetch(`${NEON_HRIS_API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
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
  await fetch(`${NEON_HRIS_API_URL}/api/auth/provision-employee`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  }).catch(() => undefined);
}

export async function revokeEmployeeAccountInNeon(employeeId: string): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetch(`${NEON_HRIS_API_URL}/api/auth/revoke-employee`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ employeeId }),
  }).catch(() => undefined);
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
    const res = await fetch(`${NEON_HRIS_API_URL}/api/workspace/sync`, {
      headers: authHeaders(),
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function pushWorkspaceSnapshotToNeon(
  payload: Record<string, unknown[]>
): Promise<{ ok: boolean; version?: number; updatedAt?: string } | null> {
  if (!isNeonHrisConfigured || !activeAuthToken) return null;
  try {
    const res = await fetch(`${NEON_HRIS_API_URL}/api/workspace/sync`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ payload }),
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function checkHrisNeonHealth(): Promise<HrisNeonHealth> {
  const res = await fetch(`${NEON_HRIS_API_URL}/api/health`);
  if (!res.ok) throw new Error(`Neon health failed (${res.status})`);
  return res.json();
}

export async function syncAttendanceToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetch(`${NEON_HRIS_API_URL}/api/attendance`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}

export async function syncLeaveToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetch(`${NEON_HRIS_API_URL}/api/leaves`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}

export async function syncPayrollRunToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetch(`${NEON_HRIS_API_URL}/api/payroll-runs`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}

export async function syncAuditLogToNeon(payload: Record<string, unknown>): Promise<void> {
  if (!isNeonHrisConfigured || !activeAuthToken) return;
  await fetch(`${NEON_HRIS_API_URL}/api/audit-logs`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  }).catch(() => undefined);
}

export async function uploadSelfieToNeonStorage(params: {
  companyId: string;
  employeeId: string;
  dataUrl: string;
}): Promise<{ key: string; url: string } | null> {
  if (!isNeonHrisConfigured || !activeAuthToken) return null;
  try {
    const res = await fetch(`${NEON_HRIS_API_URL}/api/storage/document`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ employeeId: params.employeeId, dataUrl: params.dataUrl, kind: 'selfie' }),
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
    headers: authHeaders({ 'Content-Type': 'application/json' }),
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
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(summary),
  });
  return res.json();
}
