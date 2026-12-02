import { db } from '../db/dexie';
import { generateId, todayYmd } from '../lib/format';
import { syncAuditLogToNeon, syncPayrollRunToNeon } from '../lib/neonClient';
import { calculateEmployeePayrollItem, calculateOvertimePay } from './payrollEngine';
import type {
  ApprovalStatus,
  AuditLog,
  Candidate,
  Employee,
  HrisRole,
  KpiCriteria,
  KpiReview,
  LeaveType,
  MutationRequest,
  MutationType,
  OffboardingCase,
  OnboardingChecklist,
  PayrollRun,
} from '../types/hris';

export async function writeAuditLog(params: {
  companyId: string;
  actorName: string;
  actorRole: HrisRole;
  module: string;
  action: string;
  targetName: string;
  detail: string;
}): Promise<void> {
  const entry: AuditLog = {
    id: generateId(),
    ...params,
    createdAt: new Date().toISOString(),
  };
  await db.auditLogs.put(entry);
  void syncAuditLogToNeon(entry as unknown as Record<string, unknown>);
}

/**
 * Step 1 -> Step 2: 1-Click Hire Candidate -> Auto-create Employee in HRIS Core + Onboarding Checklist
 */
export async function hireCandidateToOnboarding(params: {
  candidate: Candidate;
  actorName: string;
  actorRole: HrisRole;
}): Promise<Employee> {
  const { candidate } = params;
  const nowIso = new Date().toISOString();
  const today = todayYmd();
  const existingCount = await db.employees.count();
  const code = `H1-${String(existingCount + 1).padStart(3, '0')}`;
  const empId = generateId();
  const slug = candidate.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.');
  const workEmail = `${slug}@honegroup.id`;
  const branch = await db.branches.get(candidate.targetBranchId);

  const newEmp: Employee = {
    id: empId,
    companyId: candidate.companyId,
    branchId: candidate.targetBranchId,
    employeeCode: code,
    fullName: candidate.fullName,
    email: workEmail,
    phone: candidate.phone,
    nik: `31740${Math.floor(10000000000 + Math.random() * 89999999999)}`,
    npwp: `72.${Math.floor(100 + Math.random() * 899)}.${Math.floor(100 + Math.random() * 899)}.1-011.000`,
    bankName: 'BCA',
    bankAccount: `${Math.floor(1000000000 + Math.random() * 8999999999)}`,
    department: candidate.department,
    position: candidate.appliedPosition,
    grade: 'L1 Staf',
    role: 'employee',
    managerId: 'emp-mgr',
    employmentType: 'PKWT',
    status: 'onboarding',
    joinDate: today,
    ptkp: 'TK/0',
    baseSalary: candidate.expectedSalary,
    fixedAllowance: 600000,
    profileCompleted: true,
    contractSigned: false,
    workAccountActive: false,
    bpjsRegistered: false,
    bpjsKesNumber: 'PENDING-REG',
    bpjsTkNumber: 'PENDING-REG',
    annualLeaveBalance: 0,
    latestKpiScore: null,
    latestKpiGrade: null,
    pdpConsentAccepted: false,
  };

  const checklist: OnboardingChecklist = {
    id: generateId(),
    companyId: candidate.companyId,
    employeeId: empId,
    contractType: 'PKWT',
    contractSigned: false,
    contractSignedAt: null,
    workAccountCreated: false,
    workEmail,
    bpjsKesRegistered: false,
    bpjsTkRegistered: false,
    initialLeaveGranted: false,
    completedAt: null,
    createdAt: nowIso,
  };

  await db.employees.put(newEmp);
  await db.onboardingChecklists.put(checklist);
  await db.candidates.update(candidate.id, {
    stage: 'hired',
    hiredEmployeeId: empId,
  });
  await db.employmentHistories.put({
    id: generateId(),
    companyId: candidate.companyId,
    employeeId: empId,
    effectiveDate: today,
    eventType: 'hire',
    newPosition: newEmp.position,
    newBranchName: branch?.name ?? 'Cabang Utama',
    newSalary: newEmp.baseSalary,
    note: `Lolos Rekrutmen ATS (${candidate.source}) → Masuk Onboarding`,
    createdAt: nowIso,
  });

  await writeAuditLog({
    companyId: candidate.companyId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    module: 'Rekrutmen',
    action: 'HIRE_TO_ONBOARDING',
    targetName: newEmp.fullName,
    detail: `Kandidat ${newEmp.fullName} (${newEmp.employeeCode}) resmi di-Hire ke posisi ${newEmp.position} dan masuk checklist Onboarding.`,
  });

  return newEmp;
}

/**
 * Step 2: Toggle Onboarding pillars (Contract, Work Account, BPJS, 12-day Leave Grant)
 */
export async function updateOnboardingStep(params: {
  checklist: OnboardingChecklist;
  patch: Partial<OnboardingChecklist>;
  actorName: string;
  actorRole: HrisRole;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const next: OnboardingChecklist = { ...params.checklist, ...params.patch };
  const emp = await db.employees.get(next.employeeId);
  if (!emp) return;

  const bpjsDone = next.bpjsKesRegistered && next.bpjsTkRegistered;
  const allDone = next.contractSigned && next.workAccountCreated && bpjsDone;

  // Auto-grant 12 days annual leave on first completion or explicit grant
  let nextLeaveBalance = emp.annualLeaveBalance;
  if ((allDone || next.initialLeaveGranted) && !params.checklist.initialLeaveGranted) {
    next.initialLeaveGranted = true;
    nextLeaveBalance = Math.max(12, emp.annualLeaveBalance);
    await db.leaveLedger.put({
      id: generateId(),
      companyId: emp.companyId,
      employeeId: emp.id,
      type: 'grant',
      daysDelta: 12,
      note: 'Auto-grant saldo cuti tahunan 12 hari saat Onboarding',
      createdAt: nowIso,
    });
  }

  if (allDone && !next.completedAt) {
    next.completedAt = nowIso;
  }

  await db.onboardingChecklists.put(next);
  await db.employees.update(emp.id, {
    contractSigned: next.contractSigned,
    workAccountActive: next.workAccountCreated,
    bpjsRegistered: bpjsDone,
    bpjsKesNumber: next.bpjsKesRegistered
      ? emp.bpjsKesNumber.startsWith('PENDING')
        ? `000219844${Math.floor(1000 + Math.random() * 8999)}`
        : emp.bpjsKesNumber
      : 'PENDING-REG',
    bpjsTkNumber: next.bpjsTkRegistered
      ? emp.bpjsTkNumber.startsWith('PENDING')
        ? `2601992${Math.floor(1000 + Math.random() * 8999)}`
        : emp.bpjsTkNumber
      : 'PENDING-REG',
    annualLeaveBalance: nextLeaveBalance,
    status: allDone ? 'active' : 'onboarding',
  });

  await writeAuditLog({
    companyId: emp.companyId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    module: 'Onboarding',
    action: allDone ? 'COMPLETE_ONBOARDING' : 'UPDATE_ONBOARDING_PILLAR',
    targetName: emp.fullName,
    detail: allDone
      ? `Onboarding selesai — Kontrak, Akun Kerja, BPJS aktif & karyawan siap bekerja.`
      : `Memperbarui progres onboarding ${emp.fullName}.`,
  });
}

/**
 * Step 4: Submit & Review Leave / Overtime
 */
export async function submitLeaveRequest(params: {
  employee: Employee;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
}): Promise<void> {
  await db.leaveRequests.put({
    id: generateId(),
    companyId: params.employee.companyId,
    branchId: params.employee.branchId,
    employeeId: params.employee.id,
    employeeName: params.employee.fullName,
    leaveType: params.leaveType,
    startDate: params.startDate,
    endDate: params.endDate,
    days: Math.max(1, params.days),
    reason: params.reason,
    status: 'pending',
    createdAt: new Date().toISOString(),
  });
}

export async function reviewLeaveRequest(params: {
  requestId: string;
  decision: ApprovalStatus;
  reviewerName: string;
  reviewerRole: HrisRole;
}): Promise<void> {
  const req = await db.leaveRequests.get(params.requestId);
  if (!req || req.status !== 'pending') return;
  const nowIso = new Date().toISOString();

  await db.leaveRequests.update(req.id, {
    status: params.decision,
    reviewedByName: params.reviewerName,
    reviewedAt: nowIso,
  });

  if (params.decision === 'approved' && req.leaveType === 'annual') {
    const emp = await db.employees.get(req.employeeId);
    if (emp) {
      await db.employees.update(emp.id, {
        annualLeaveBalance: Math.max(0, emp.annualLeaveBalance - req.days),
      });
      await db.leaveLedger.put({
        id: generateId(),
        companyId: emp.companyId,
        employeeId: emp.id,
        type: 'used',
        daysDelta: -req.days,
        referenceId: req.id,
        note: `Cuti tahunan disetujui (${req.startDate} s.d. ${req.endDate})`,
        createdAt: nowIso,
      });
    }
  }

  await writeAuditLog({
    companyId: req.companyId,
    actorName: params.reviewerName,
    actorRole: params.reviewerRole,
    module: 'Cuti',
    action: params.decision === 'approved' ? 'APPROVE_LEAVE' : 'REJECT_LEAVE',
    targetName: req.employeeName,
    detail: `Pengajuan cuti ${req.leaveType} (${req.days} hari) ${params.decision}.`,
  });
}

export async function submitOvertimeRequest(params: {
  employee: Employee;
  date: string;
  hours: number;
  reason: string;
}): Promise<void> {
  const estimatedPay = calculateOvertimePay(
    params.employee.baseSalary + params.employee.fixedAllowance,
    params.hours
  );
  await db.overtimeRequests.put({
    id: generateId(),
    companyId: params.employee.companyId,
    branchId: params.employee.branchId,
    employeeId: params.employee.id,
    employeeName: params.employee.fullName,
    date: params.date,
    hours: params.hours,
    reason: params.reason,
    estimatedPay,
    status: 'pending',
    createdAt: new Date().toISOString(),
  });
}

export async function reviewOvertimeRequest(params: {
  requestId: string;
  decision: ApprovalStatus;
  reviewerName: string;
  reviewerRole: HrisRole;
}): Promise<void> {
  const req = await db.overtimeRequests.get(params.requestId);
  if (!req || req.status !== 'pending') return;
  await db.overtimeRequests.update(req.id, {
    status: params.decision,
    reviewedByName: params.reviewerName,
    reviewedAt: new Date().toISOString(),
  });
  await writeAuditLog({
    companyId: req.companyId,
    actorName: params.reviewerName,
    actorRole: params.reviewerRole,
    module: 'Lembur',
    action: params.decision === 'approved' ? 'APPROVE_OVERTIME' : 'REJECT_OVERTIME',
    targetName: req.employeeName,
    detail: `Lembur ${req.hours} jam (${req.date}) ${params.decision}.`,
  });
}

/**
 * Step 5: Save & Finalize Weighted KPI Review
 */
export async function saveKpiReview(params: {
  employee: Employee;
  period: string;
  reviewerName: string;
  reviewerRole: HrisRole;
  criteria: KpiCriteria[];
  recommendedBonus: number;
  feedback: string;
}): Promise<KpiReview> {
  const totalWeight = params.criteria.reduce((s, c) => s + c.weightPct, 0) || 100;
  const finalScore = Math.round(
    params.criteria.reduce((s, c) => s + (c.actualScore * c.weightPct) / totalWeight, 0)
  );
  const grade: KpiReview['grade'] =
    finalScore >= 88 ? 'A' : finalScore >= 75 ? 'B' : finalScore >= 60 ? 'C' : 'D';

  const review: KpiReview = {
    id: generateId(),
    companyId: params.employee.companyId,
    branchId: params.employee.branchId,
    employeeId: params.employee.id,
    employeeName: params.employee.fullName,
    period: params.period,
    reviewerName: params.reviewerName,
    criteria: params.criteria,
    finalScore,
    grade,
    recommendedBonus: params.recommendedBonus,
    feedback: params.feedback,
    status: 'finalized',
    createdAt: new Date().toISOString(),
  };

  await db.kpiReviews.put(review);
  await db.employees.update(params.employee.id, {
    latestKpiScore: finalScore,
    latestKpiGrade: grade,
  });

  await writeAuditLog({
    companyId: params.employee.companyId,
    actorName: params.reviewerName,
    actorRole: params.reviewerRole,
    module: 'KPI',
    action: 'FINALIZE_KPI_REVIEW',
    targetName: params.employee.fullName,
    detail: `Skor KPI ${params.period}: ${finalScore} (Grade ${grade}), rekomendasi bonus Rp${params.recommendedBonus}.`,
  });

  return review;
}

/**
 * Step 6: Propose & Approve Mutation / Promotion (Effective-Dated Career History!)
 */
export async function proposeMutation(params: {
  employee: Employee;
  mutationType: MutationType;
  proposedByName: string;
  proposedByRole: HrisRole;
  newBranchId: string;
  newPosition: string;
  newGrade: string;
  newBaseSalary: number;
  effectiveDate: string;
  reason: string;
}): Promise<void> {
  const req: MutationRequest = {
    id: generateId(),
    companyId: params.employee.companyId,
    employeeId: params.employee.id,
    employeeName: params.employee.fullName,
    mutationType: params.mutationType,
    proposedByName: params.proposedByName,
    currentBranchId: params.employee.branchId,
    newBranchId: params.newBranchId,
    currentPosition: params.employee.position,
    newPosition: params.newPosition,
    currentGrade: params.employee.grade,
    newGrade: params.newGrade,
    currentBaseSalary: params.employee.baseSalary,
    newBaseSalary: params.newBaseSalary,
    effectiveDate: params.effectiveDate,
    reason: params.reason,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  await db.mutationRequests.put(req);
  await writeAuditLog({
    companyId: req.companyId,
    actorName: params.proposedByName,
    actorRole: params.proposedByRole,
    module: 'Mutasi',
    action: 'PROPOSE_MUTATION',
    targetName: req.employeeName,
    detail: `Usulan ${req.mutationType}: ${req.currentPosition} → ${req.newPosition} (efektif ${req.effectiveDate}).`,
  });
}

export async function reviewMutationRequest(params: {
  requestId: string;
  decision: ApprovalStatus;
  approverName: string;
  approverRole: HrisRole;
}): Promise<void> {
  const req = await db.mutationRequests.get(params.requestId);
  if (!req || req.status !== 'pending') return;
  const nowIso = new Date().toISOString();

  await db.mutationRequests.update(req.id, {
    status: params.decision,
    approvedByName: params.approverName,
    approvedAt: nowIso,
  });

  if (params.decision === 'approved') {
    const oldBranch = await db.branches.get(req.currentBranchId);
    const newBranch = await db.branches.get(req.newBranchId);
    await db.employees.update(req.employeeId, {
      branchId: req.newBranchId,
      position: req.newPosition,
      grade: req.newGrade,
      baseSalary: req.newBaseSalary,
    });
    await db.employmentHistories.put({
      id: generateId(),
      companyId: req.companyId,
      employeeId: req.employeeId,
      effectiveDate: req.effectiveDate,
      eventType: req.mutationType === 'demotion' ? 'transfer' : req.mutationType,
      previousPosition: req.currentPosition,
      newPosition: req.newPosition,
      previousBranchName: oldBranch?.name,
      newBranchName: newBranch?.name ?? '-',
      previousSalary: req.currentBaseSalary,
      newSalary: req.newBaseSalary,
      note: req.reason,
      createdAt: nowIso,
    });
  }

  await writeAuditLog({
    companyId: req.companyId,
    actorName: params.approverName,
    actorRole: params.approverRole,
    module: 'Mutasi',
    action: params.decision === 'approved' ? 'APPROVE_MUTATION' : 'REJECT_MUTATION',
    targetName: req.employeeName,
    detail: `Usulan mutasi/promosi ke ${req.newPosition} ${params.decision}.`,
  });
}

/**
 * Step 7: Run & Finalize Monthly Indonesian 2026 Payroll (Immutable Snapshot)
 */
export async function generateAndFinalizePayrollRun(params: {
  period: string;
  periodLabel: string;
  actorName: string;
  actorRole: HrisRole;
}): Promise<PayrollRun> {
  const company = (await db.companies.toArray())[0];
  if (!company) throw new Error('Perusahaan tidak ditemukan');

  const employees = (await db.employees.toArray()).filter(
    (e) => e.status === 'active' || e.status === 'offboarding'
  );
  const approvedOvertimes = await db.overtimeRequests.where('status').equals('approved').toArray();
  const approvedLeaves = await db.leaveRequests.where('status').equals('approved').toArray();
  const kpiReviews = await db.kpiReviews.toArray();

  const runId = generateId();
  const nowIso = new Date().toISOString();

  const items = employees.map((emp) => {
    const otHours = approvedOvertimes
      .filter((o) => o.employeeId === emp.id && o.date.startsWith(params.period))
      .reduce((sum, o) => sum + o.hours, 0);
    const unpaidDays = approvedLeaves
      .filter((l) => l.employeeId === emp.id && l.leaveType === 'unpaid' && l.startDate.startsWith(params.period))
      .reduce((sum, l) => sum + l.days, 0);
    const empKpi = kpiReviews.find((k) => k.employeeId === emp.id);
    const kpiBonus = empKpi?.recommendedBonus ?? 0;

    return calculateEmployeePayrollItem({
      payrollRunId: runId,
      company,
      employee: emp,
      overtimeHours: otHours,
      kpiBonus,
      unpaidLeaveDays: unpaidDays,
    });
  });

  const run: PayrollRun = {
    id: runId,
    companyId: company.id,
    period: params.period,
    periodLabel: params.periodLabel,
    status: 'finalized',
    employeeCount: items.length,
    totalGross: items.reduce((s, i) => s + i.totalEarnings, 0),
    totalBpjsCompany: items.reduce(
      (s, i) => s + i.bpjsKesCompany + i.bpjsJhtCompany + i.bpjsJpCompany + i.bpjsJkkCompany + i.bpjsJkmCompany,
      0
    ),
    totalBpjsEmployee: items.reduce(
      (s, i) => s + i.bpjsKesEmployee + i.bpjsJhtEmployee + i.bpjsJpEmployee,
      0
    ),
    totalPph21: items.reduce((s, i) => s + i.pph21Ter, 0),
    totalTakeHomePay: items.reduce((s, i) => s + i.takeHomePay, 0),
    finalizedByName: params.actorName,
    finalizedAt: nowIso,
    createdAt: nowIso,
  };

  await db.payrollRuns.put(run);
  await db.payrollItems.bulkPut(items);
  void syncPayrollRunToNeon(run as unknown as Record<string, unknown>);

  await writeAuditLog({
    companyId: company.id,
    actorName: params.actorName,
    actorRole: params.actorRole,
    module: 'Payroll',
    action: 'FINALIZE_PAYROLL_RUN',
    targetName: params.periodLabel,
    detail: `Run Payroll ${params.periodLabel} untuk ${items.length} karyawan (Total THP Rp${run.totalTakeHomePay}, PPh 21 TER Rp${run.totalPph21}).`,
  });

  return run;
}

/**
 * Step 8: Offboarding Initiation & Completion
 */
export async function initiateOffboarding(params: {
  employee: Employee;
  lastWorkingDate: string;
  reason: string;
  actorName: string;
  actorRole: HrisRole;
}): Promise<OffboardingCase> {
  const { employee } = params;
  const dayOfMonth = Math.min(22, Math.max(1, new Date(params.lastWorkingDate).getDate()));
  const proratedFinalSalary = Math.round(((employee.baseSalary + employee.fixedAllowance) * dayOfMonth) / 22);
  const leaveEncashmentPay = Math.round((employee.annualLeaveBalance * employee.baseSalary) / 22);
  const totalFinalPay = proratedFinalSalary + leaveEncashmentPay;

  const offCase: OffboardingCase = {
    id: generateId(),
    companyId: employee.companyId,
    employeeId: employee.id,
    employeeName: employee.fullName,
    department: employee.department,
    position: employee.position,
    reason: params.reason,
    lastWorkingDate: params.lastWorkingDate,
    assetReturned: false,
    accountRevoked: false,
    exitInterviewDone: false,
    remainingLeaveDays: employee.annualLeaveBalance,
    leaveEncashmentPay,
    proratedFinalSalary,
    totalFinalPay,
    status: 'in_progress',
    createdAt: new Date().toISOString(),
  };

  await db.offboardingCases.put(offCase);
  await db.employees.update(employee.id, { status: 'offboarding' });

  await writeAuditLog({
    companyId: employee.companyId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    module: 'Offboarding',
    action: 'INITIATE_RESIGNATION',
    targetName: employee.fullName,
    detail: `Pengajuan resign (hari kerja terakhir ${params.lastWorkingDate}), estimasi final pay Rp${totalFinalPay}.`,
  });

  return offCase;
}

export async function updateOffboardingChecklist(params: {
  offCase: OffboardingCase;
  patch: Partial<OffboardingCase>;
  actorName: string;
  actorRole: HrisRole;
}): Promise<void> {
  const next: OffboardingCase = { ...params.offCase, ...params.patch };
  const allDone = next.assetReturned && next.accountRevoked && next.exitInterviewDone;
  const nowIso = new Date().toISOString();

  if (allDone && next.status !== 'completed') {
    next.status = 'completed';
    next.completedAt = nowIso;
    const emp = await db.employees.get(next.employeeId);
    const branch = emp ? await db.branches.get(emp.branchId) : undefined;
    await db.employees.update(next.employeeId, {
      status: 'exited',
      workAccountActive: false,
      exitDate: next.lastWorkingDate,
    });
    if (emp) {
      await db.employmentHistories.put({
        id: generateId(),
        companyId: emp.companyId,
        employeeId: emp.id,
        effectiveDate: next.lastWorkingDate,
        eventType: 'exit',
        previousPosition: emp.position,
        newPosition: 'Exited / Alumni',
        previousBranchName: branch?.name,
        newBranchName: branch?.name ?? '-',
        previousSalary: emp.baseSalary,
        newSalary: 0,
        note: `Offboarding selesai: ${next.reason}`,
        createdAt: nowIso,
      });
    }
    await writeAuditLog({
      companyId: next.companyId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      module: 'Offboarding',
      action: 'COMPLETE_OFFBOARDING',
      targetName: next.employeeName,
      detail: `Offboarding selesai, akun kerja dicabut, status HRIS Core diubah menjadi Exit.`,
    });
  }

  await db.offboardingCases.put(next);
}
