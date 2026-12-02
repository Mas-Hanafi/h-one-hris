import Dexie, { type Table } from 'dexie';
import type {
  AttendanceLog,
  AuditLog,
  Branch,
  Candidate,
  Company,
  Employee,
  EmploymentHistory,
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

export class HOneHrisDatabase extends Dexie {
  companies!: Table<Company, string>;
  branches!: Table<Branch, string>;
  employees!: Table<Employee, string>;
  candidates!: Table<Candidate, string>;
  onboardingChecklists!: Table<OnboardingChecklist, string>;
  employmentHistories!: Table<EmploymentHistory, string>;
  attendanceLogs!: Table<AttendanceLog, string>;
  leaveLedger!: Table<LeaveLedgerEntry, string>;
  leaveRequests!: Table<LeaveRequest, string>;
  overtimeRequests!: Table<OvertimeRequest, string>;
  kpiReviews!: Table<KpiReview, string>;
  mutationRequests!: Table<MutationRequest, string>;
  payrollRuns!: Table<PayrollRun, string>;
  payrollItems!: Table<PayrollItem, string>;
  offboardingCases!: Table<OffboardingCase, string>;
  auditLogs!: Table<AuditLog, string>;

  constructor() {
    super('HOneHrisDB_v1');
    this.version(2).stores({
      companies: 'id',
      branches: 'id, companyId, code',
      employees: 'id, companyId, branchId, employeeCode, role, status, department',
      candidates: 'id, companyId, stage, targetBranchId, createdAt',
      onboardingChecklists: 'id, companyId, employeeId, createdAt',
      employmentHistories: 'id, companyId, employeeId, effectiveDate, createdAt',
      attendanceLogs: 'id, companyId, branchId, employeeId, date',
      leaveLedger: 'id, companyId, employeeId, createdAt',
      leaveRequests: 'id, companyId, branchId, employeeId, status, createdAt',
      overtimeRequests: 'id, companyId, branchId, employeeId, status, date, createdAt',
      kpiReviews: 'id, companyId, branchId, employeeId, period, createdAt',
      mutationRequests: 'id, companyId, employeeId, status, effectiveDate, createdAt',
      payrollRuns: 'id, companyId, period, status',
      payrollItems: 'id, payrollRunId, companyId, employeeId',
      offboardingCases: 'id, companyId, employeeId, status, createdAt',
      auditLogs: 'id, companyId, module, createdAt',
    });
  }
}

export const db = new HOneHrisDatabase();
