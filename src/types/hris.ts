export type HrisRole = 'hr_admin' | 'manager' | 'employee';
export type PtkpStatus = 'TK/0' | 'TK/1' | 'TK/2' | 'TK/3' | 'K/0' | 'K/1' | 'K/2' | 'K/3';
export type TerCategory = 'A' | 'B' | 'C';
export type EmploymentType = 'PKWT' | 'PKWTT' | 'Probation';
export type EmployeeLifecycleStatus = 'onboarding' | 'active' | 'offboarding' | 'exited';
export type CandidateStage = 'applied' | 'screening' | 'interview' | 'offering' | 'hired' | 'rejected';
export type LeaveType = 'annual' | 'sick' | 'maternity' | 'special' | 'unpaid';
export type OvertimeDayType = 'workday' | 'holiday';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type MutationType = 'promotion' | 'transfer' | 'salary_adjustment' | 'demotion';
export type OffboardingExitType = 'resign' | 'pkwt_end' | 'termination_efficiency';

export interface Company {
  id: string;
  name: string;
  npwp: string;
  address: string;
  jkkRate: number; // PP 44/2015: 0.0024 | 0.0054 | 0.0089 | 0.0127 | 0.0174
  bpjsKesCap: number; // Rp 12.000.000
  bpjsJpCap: number; // Rp 11.086.300 (Maret 2026)
  createdAt: string;
}

export interface Branch {
  id: string;
  companyId: string;
  code: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  geofenceRadiusMeters: number;
  workStartTime: string; // e.g., '09:00'
  workEndTime: string; // e.g., '18:00'
}

export interface Employee {
  id: string;
  companyId: string;
  branchId: string;
  employeeCode: string; // e.g., 'H1-001'
  fullName: string;
  email: string;
  phone: string;
  nik: string; // 16-digit NIK KTP — masked for non-HR
  npwp: string;
  bankName: string;
  bankAccount: string;
  department: string;
  position: string;
  grade: string; // e.g., 'L1 Staf', 'L2 Senior', 'L3 Manager'
  role: HrisRole;
  managerId?: string | null;
  employmentType: EmploymentType;
  contractEndDate?: string | null; // For PKWT (PP 35/2021 max 5 tahun)
  status: EmployeeLifecycleStatus;
  joinDate: string;
  ptkp: PtkpStatus;
  baseSalary: number;
  fixedAllowance: number;
  // HRIS Core status flags
  profileCompleted: boolean;
  contractSigned: boolean;
  workAccountActive: boolean;
  bpjsRegistered: boolean;
  bpjsKesNumber: string;
  bpjsTkNumber: string;
  annualLeaveBalance: number;
  latestKpiScore?: number | null;
  latestKpiGrade?: 'A' | 'B' | 'C' | 'D' | null;
  pdpConsentAccepted: boolean;
  exitDate?: string | null;
}

export interface Candidate {
  id: string;
  companyId: string;
  targetBranchId: string;
  fullName: string;
  email: string;
  phone: string;
  appliedPosition: string;
  department: string;
  expectedSalary: number;
  experienceYears: number;
  source: string; // 'LinkedIn', 'Glints', 'Referral'
  stage: CandidateStage;
  notes: string;
  hiredEmployeeId?: string | null;
  createdAt: string;
}

export interface OnboardingChecklist {
  id: string;
  companyId: string;
  employeeId: string;
  contractType: EmploymentType;
  contractSigned: boolean;
  contractSignedAt?: string | null;
  workAccountCreated: boolean;
  workEmail: string;
  bpjsKesRegistered: boolean;
  bpjsTkRegistered: boolean;
  initialLeaveGranted: boolean;
  completedAt?: string | null;
  createdAt: string;
}

export interface EmploymentHistory {
  id: string;
  companyId: string;
  employeeId: string;
  effectiveDate: string;
  eventType: 'hire' | 'promotion' | 'transfer' | 'salary_adjustment' | 'demotion' | 'exit';
  previousPosition?: string;
  newPosition: string;
  previousBranchName?: string;
  newBranchName: string;
  previousSalary?: number;
  newSalary: number;
  note: string;
  createdAt: string;
}

export interface AttendanceLog {
  id: string;
  companyId: string;
  branchId: string;
  employeeId: string;
  employeeName: string;
  date: string; // YYYY-MM-DD
  clockInAt: string;
  clockOutAt?: string | null;
  clockInLat: number;
  clockInLng: number;
  distanceMeters: number;
  withinGeofence: boolean;
  isSimulatedLocation: boolean;
  selfieDataUrl?: string | null;
  selfieObjectKey?: string | null;
  status: 'on_time' | 'late' | 'remote';
  lateMinutes: number;
  notes?: string;
}

export interface LeaveLedgerEntry {
  id: string;
  companyId: string;
  employeeId: string;
  type: 'grant' | 'used' | 'adjustment' | 'encashment';
  daysDelta: number;
  referenceId?: string;
  note: string;
  createdAt: string;
}

export interface LeaveRequest {
  id: string;
  companyId: string;
  branchId: string;
  employeeId: string;
  employeeName: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: ApprovalStatus;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface OvertimeRequest {
  id: string;
  companyId: string;
  branchId: string;
  employeeId: string;
  employeeName: string;
  date: string;
  dayType?: OvertimeDayType;
  hours: number;
  reason: string;
  estimatedPay: number;
  status: ApprovalStatus;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface KpiCriteria {
  id: string;
  title: string;
  weightPct: number; // sum = 100
  target: string;
  actualScore: number; // 0-100
}

export interface KpiReview {
  id: string;
  companyId: string;
  branchId: string;
  employeeId: string;
  employeeName: string;
  period: string; // e.g., 'Q4 2026'
  reviewerName: string;
  criteria: KpiCriteria[];
  finalScore: number;
  grade: 'A' | 'B' | 'C' | 'D';
  recommendedBonus: number;
  bonusPaidRunId?: string | null;
  feedback: string;
  status: 'draft' | 'finalized';
  createdAt: string;
}

export interface MutationRequest {
  id: string;
  companyId: string;
  employeeId: string;
  employeeName: string;
  mutationType: MutationType;
  proposedById?: string;
  proposedByName: string;
  currentBranchId: string;
  newBranchId: string;
  currentPosition: string;
  newPosition: string;
  currentGrade: string;
  newGrade: string;
  currentBaseSalary: number;
  newBaseSalary: number;
  effectiveDate: string;
  reason: string;
  status: ApprovalStatus;
  approvedByName?: string | null;
  approvedAt?: string | null;
  createdAt: string;
}

export interface PayrollItem {
  id: string;
  payrollRunId: string;
  companyId: string;
  branchId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  position: string;
  bankName: string;
  bankAccount: string;
  npwp?: string;
  ptkp: PtkpStatus;
  terCategory: TerCategory;
  terRatePct: number;
  taxMethod?: 'TER' | 'PASAL_17_DEC';
  baseSalary: number;
  fixedAllowance: number;
  overtimeHours: number;
  overtimePay: number;
  kpiBonus: number;
  thrAmount?: number;
  unpaidLeaveDays: number;
  unpaidLeaveDeduction: number;
  // BPJS Company
  bpjsKesCompany: number;
  bpjsJhtCompany: number;
  bpjsJpCompany: number;
  bpjsJkkCompany: number;
  bpjsJkmCompany: number;
  // BPJS Employee
  bpjsKesEmployee: number;
  bpjsJhtEmployee: number;
  bpjsJpEmployee: number;
  // Tax & Totals
  taxableGross: number;
  pph21Ter: number;
  totalEarnings: number;
  totalDeductions: number;
  takeHomePay: number;
}

export interface PayrollRun {
  id: string;
  companyId: string;
  period: string; // YYYY-MM e.g. '2026-11'
  periodLabel: string; // e.g. 'November 2026'
  taxMethod?: 'TER' | 'PASAL_17_DEC';
  includesThr?: boolean;
  status: 'draft' | 'finalized';
  employeeCount: number;
  totalGross: number;
  totalBpjsCompany: number;
  totalBpjsEmployee: number;
  totalPph21: number;
  totalTakeHomePay: number;
  finalizedByName?: string | null;
  finalizedAt?: string | null;
  createdAt: string;
}

export interface OffboardingCase {
  id: string;
  companyId: string;
  branchId?: string;
  employeeId: string;
  employeeName: string;
  department: string;
  position: string;
  exitType?: OffboardingExitType;
  reason: string;
  lastWorkingDate: string;
  assetReturned: boolean;
  accountRevoked: boolean;
  exitInterviewDone: boolean;
  remainingLeaveDays: number;
  leaveEncashmentPay: number;
  proratedFinalSalary: number;
  pkwtCompensationPay?: number;
  severancePay?: number;
  totalFinalPay: number;
  status: 'in_progress' | 'completed';
  completedAt?: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  companyId: string;
  actorName: string;
  actorRole: HrisRole;
  module: string;
  action: string;
  targetName: string;
  detail: string;
  createdAt: string;
}
