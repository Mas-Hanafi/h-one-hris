import { db } from '../db/dexie';
import {
  getNeonAuthToken,
  isNeonHrisConfigured,
  pullWorkspaceSnapshotFromNeon,
  pushWorkspaceSnapshotToNeon,
  resetWorkspaceSnapshotInNeon,
} from '../lib/neonClient';
import type {
  AttendanceLog,
  AuditLog,
  Branch,
  Candidate,
  Company,
  Employee,
  EmploymentHistory,
  HrisRole,
  KpiReview,
  LeaveLedgerEntry,
  LeaveRequest,
  MutationRequest,
  OffboardingCase,
  OnboardingChecklist,
  OvertimeRequest,
  PayrollItem,
  PayrollRun,
} from '../types/hris';

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let lastKnownCloudVersion: number | null = null;
let activeSyncRole: HrisRole | null = null;

export function setCloudSyncRole(role: HrisRole | null): void {
  activeSyncRole = role;
  if (!role) {
    lastKnownCloudVersion = null;
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
  }
}

/**
 * Pull multi-user cloud state from Lakebase Postgres into local Dexie cache.
 * Preserves local-only selfie DataURLs while keeping all business records consistent across devices.
 */
export async function pullCloudWorkspaceIntoDexie(): Promise<{ synced: boolean; version?: number }> {
  if (!isNeonHrisConfigured || !getNeonAuthToken()) return { synced: false };

  const res = await pullWorkspaceSnapshotFromNeon();
  if (!res?.ok) {
    return { synced: false };
  }
  if (typeof res.version === 'number') {
    lastKnownCloudVersion = res.version;
  }
  if (!res.hasSnapshot || !res.payload) {
    return { synced: false, version: res.version };
  }

  const p = res.payload;
  const arr = <T>(key: string): T[] | null => (Array.isArray(p[key]) ? (p[key] as T[]) : null);

  await db.transaction(
    'rw',
    [
      db.companies,
      db.branches,
      db.employees,
      db.candidates,
      db.onboardingChecklists,
      db.employmentHistories,
      db.attendanceLogs,
      db.leaveLedger,
      db.leaveRequests,
      db.overtimeRequests,
      db.kpiReviews,
      db.mutationRequests,
      db.payrollRuns,
      db.payrollItems,
      db.offboardingCases,
      db.auditLogs,
    ],
    async () => {
      const companies = arr<Company>('companies');
      if (companies && companies.length > 0) {
        await db.companies.clear();
        await db.companies.bulkPut(companies);
      }
      const branches = arr<Branch>('branches');
      if (branches && branches.length > 0) {
        await db.branches.clear();
        await db.branches.bulkPut(branches);
      }
      const employees = arr<Employee>('employees');
      if (employees && employees.length > 0) {
        await db.employees.clear();
        await db.employees.bulkPut(employees);
      }
      const candidates = arr<Candidate>('candidates');
      if (candidates) {
        await db.candidates.clear();
        await db.candidates.bulkPut(candidates);
      }
      const onboardingChecklists = arr<OnboardingChecklist>('onboardingChecklists');
      if (onboardingChecklists) {
        await db.onboardingChecklists.clear();
        await db.onboardingChecklists.bulkPut(onboardingChecklists);
      }
      const employmentHistories = arr<EmploymentHistory>('employmentHistories');
      if (employmentHistories) {
        await db.employmentHistories.clear();
        await db.employmentHistories.bulkPut(employmentHistories);
      }
      const attendanceLogs = arr<AttendanceLog>('attendanceLogs');
      if (attendanceLogs) {
        // Preserve local-only base64 selfie previews (cloud snapshot strips them for size)
        const existingLocal = await db.attendanceLogs.toArray();
        const localSelfies = new Map<string, string>();
        for (const row of existingLocal) {
          if (row.selfieDataUrl) localSelfies.set(row.id, row.selfieDataUrl);
        }
        const mergedAttendance = attendanceLogs.map((row) => ({
          ...row,
          selfieDataUrl: row.selfieDataUrl ?? localSelfies.get(row.id) ?? null,
        }));
        await db.attendanceLogs.clear();
        await db.attendanceLogs.bulkPut(mergedAttendance);
      }
      const leaveLedger = arr<LeaveLedgerEntry>('leaveLedger');
      if (leaveLedger) {
        await db.leaveLedger.clear();
        await db.leaveLedger.bulkPut(leaveLedger);
      }
      const leaveRequests = arr<LeaveRequest>('leaveRequests');
      if (leaveRequests) {
        await db.leaveRequests.clear();
        await db.leaveRequests.bulkPut(leaveRequests);
      }
      const overtimeRequests = arr<OvertimeRequest>('overtimeRequests');
      if (overtimeRequests) {
        await db.overtimeRequests.clear();
        await db.overtimeRequests.bulkPut(overtimeRequests);
      }
      const kpiReviews = arr<KpiReview>('kpiReviews');
      if (kpiReviews) {
        await db.kpiReviews.clear();
        await db.kpiReviews.bulkPut(kpiReviews);
      }
      const mutationRequests = arr<MutationRequest>('mutationRequests');
      if (mutationRequests) {
        await db.mutationRequests.clear();
        await db.mutationRequests.bulkPut(mutationRequests);
      }
      const payrollRuns = arr<PayrollRun>('payrollRuns');
      if (payrollRuns) {
        await db.payrollRuns.clear();
        await db.payrollRuns.bulkPut(payrollRuns);
      }
      const payrollItems = arr<PayrollItem>('payrollItems');
      if (payrollItems) {
        await db.payrollItems.clear();
        await db.payrollItems.bulkPut(payrollItems);
      }
      const offboardingCases = arr<OffboardingCase>('offboardingCases');
      if (offboardingCases) {
        await db.offboardingCases.clear();
        await db.offboardingCases.bulkPut(offboardingCases);
      }
      const auditLogs = arr<AuditLog>('auditLogs');
      if (auditLogs) {
        await db.auditLogs.clear();
        await db.auditLogs.bulkPut(auditLogs);
      }
    }
  );

  return { synced: true, version: res.version };
}

/**
 * Push current workspace records to Lakebase Postgres (`hris_workspace_snapshots`) for multi-device sync.
 * Restricted to hr_admin & manager roles with optimistic version checking so stale devices cannot clobber newer data.
 */
export async function pushDexieWorkspaceToCloudNow(): Promise<void> {
  if (!isNeonHrisConfigured || !getNeonAuthToken()) return;
  if (activeSyncRole !== 'hr_admin' && activeSyncRole !== 'manager') return;

  const [
    companies,
    branches,
    employees,
    candidates,
    onboardingChecklists,
    employmentHistories,
    attendanceLogs,
    leaveLedger,
    leaveRequests,
    overtimeRequests,
    kpiReviews,
    mutationRequests,
    payrollRuns,
    payrollItems,
    offboardingCases,
    auditLogs,
  ] = await Promise.all([
    db.companies.toArray(),
    db.branches.toArray(),
    db.employees.toArray(),
    db.candidates.toArray(),
    db.onboardingChecklists.toArray(),
    db.employmentHistories.toArray(),
    db.attendanceLogs.toArray(),
    db.leaveLedger.toArray(),
    db.leaveRequests.toArray(),
    db.overtimeRequests.toArray(),
    db.kpiReviews.toArray(),
    db.mutationRequests.toArray(),
    db.payrollRuns.toArray(),
    db.payrollItems.toArray(),
    db.offboardingCases.toArray(),
    db.auditLogs.toArray(),
  ]);

  const sanitizedAttendance = attendanceLogs.map((a) => ({ ...a, selfieDataUrl: null }));

  const res = await pushWorkspaceSnapshotToNeon(
    {
      companies,
      branches,
      employees,
      candidates,
      onboardingChecklists,
      employmentHistories,
      attendanceLogs: sanitizedAttendance,
      leaveLedger,
      leaveRequests,
      overtimeRequests,
      kpiReviews,
      mutationRequests,
      payrollRuns,
      payrollItems,
      offboardingCases,
      auditLogs: auditLogs.slice(-150),
    },
    lastKnownCloudVersion
  );

  if (res?.ok && typeof res.version === 'number') {
    lastKnownCloudVersion = res.version;
  } else if (res?.conflict) {
    // Cloud snapshot is newer than our local copy; refresh from cloud instead of overwriting
    await pullCloudWorkspaceIntoDexie().catch(() => undefined);
  }
}

export function scheduleCloudWorkspaceSync(): void {
  if (!isNeonHrisConfigured || !getNeonAuthToken()) return;
  if (activeSyncRole !== 'hr_admin' && activeSyncRole !== 'manager') return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void pushDexieWorkspaceToCloudNow();
  }, 600);
}

export async function clearCloudWorkspaceSnapshot(): Promise<void> {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  await resetWorkspaceSnapshotInNeon();
  lastKnownCloudVersion = 0;
}
