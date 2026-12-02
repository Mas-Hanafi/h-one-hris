import { db } from '../db/dexie';
import { addDaysYmd, generateId, todayYmd } from '../lib/format';
import {
  provisionEmployeeAccountInNeon,
  revokeEmployeeAccountInNeon,
  syncAuditLogToNeon,
  syncLeaveToNeon,
  syncPayrollRunToNeon,
} from '../lib/neonClient';
import { scheduleCloudWorkspaceSync } from './cloudSync';
import {
  calculateEmployeePayrollItem,
  calculateOffboardingPay,
  calculateOvertimePay,
  calculateThrAmount,
} from './payrollEngine';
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
  OffboardingExitType,
  OnboardingChecklist,
  OvertimeDayType,
  PayrollRun,
  PtkpStatus,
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
  scheduleCloudWorkspaceSync();
}

/**
 * Step 1 -> Step 2: 1-Click Hire Candidate -> Auto-create Employee in HRIS Core + Onboarding Checklist
 */
export async function hireCandidateToOnboarding(params: {
  candidate: Candidate;
  actorName: string;
  actorRole: HrisRole;
}): Promise<Employee> {
  if (params.actorRole !== 'hr_admin') {
    throw new Error('Hanya HR Admin yang dapat menyelesaikan proses Hire kandidat.');
  }

  const latestCand = await db.candidates.get(params.candidate.id);
  if (!latestCand) throw new Error('Kandidat tidak ditemukan.');
  if (latestCand.stage === 'hired' || latestCand.hiredEmployeeId) {
    throw new Error(`Kandidat ${latestCand.fullName} sudah di-Hire sebelumnya.`);
  }

  const nowIso = new Date().toISOString();
  const today = todayYmd();
  const existingEmployees = await db.employees.toArray();
  const maxNum = existingEmployees.reduce((max, e) => {
    const m = e.employeeCode.match(/(\d+)$/);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  const code = `H1-${String(maxNum + 1).padStart(3, '0')}`;
  const empId = generateId();

  const rawSlug = latestCand.fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '') || 'karyawan';
  const existingEmails = new Set(existingEmployees.map((e) => e.email.toLowerCase()));
  let workEmail = `${rawSlug}@hone-demo.id`;
  if (existingEmails.has(workEmail)) {
    workEmail = `${rawSlug}.${maxNum + 1}@hone-demo.id`;
  }

  const branch = await db.branches.get(latestCand.targetBranchId);
  const contractEndDate = addDaysYmd(today, 365);

  const newEmp: Employee = {
    id: empId,
    companyId: latestCand.companyId,
    branchId: latestCand.targetBranchId,
    employeeCode: code,
    fullName: latestCand.fullName,
    email: workEmail,
    phone: latestCand.phone || 'BELUM DIISI',
    nik: 'BELUM DIISI',
    npwp: 'BELUM DIISI',
    bankName: 'BCA',
    bankAccount: 'BELUM DIISI',
    department: latestCand.department,
    position: latestCand.appliedPosition,
    grade: 'L1 Staf',
    role: 'employee',
    managerId: 'emp-mgr',
    employmentType: 'PKWT',
    contractEndDate,
    status: 'onboarding',
    joinDate: today,
    ptkp: 'TK/0',
    baseSalary: Math.max(1_000_000, latestCand.expectedSalary),
    fixedAllowance: 600000,
    profileCompleted: false, // Completed once NIK/NPWP/Rekening diisi di Onboarding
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
    companyId: latestCand.companyId,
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
  await db.candidates.update(latestCand.id, {
    stage: 'hired',
    hiredEmployeeId: empId,
  });
  await db.employmentHistories.put({
    id: generateId(),
    companyId: latestCand.companyId,
    employeeId: empId,
    effectiveDate: today,
    eventType: 'hire',
    newPosition: newEmp.position,
    newBranchName: branch?.name ?? 'Cabang Utama',
    newSalary: newEmp.baseSalary,
    note: `Lolos Rekrutmen ATS (${latestCand.source}) → Masuk Onboarding`,
    createdAt: nowIso,
  });

  void provisionEmployeeAccountInNeon({
    employeeId: newEmp.id,
    branchId: newEmp.branchId,
    email: newEmp.email,
    fullName: newEmp.fullName,
    position: newEmp.position,
    role: newEmp.role,
    pin: '1234',
    active: true,
  });

  await writeAuditLog({
    companyId: latestCand.companyId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    module: 'Rekrutmen',
    action: 'HIRE_TO_ONBOARDING',
    targetName: newEmp.fullName,
    detail: `Kandidat ${newEmp.fullName} (${newEmp.employeeCode}) resmi di-Hire ke posisi ${newEmp.position}, akun login Postgres dibuat (PIN awal 1234).`,
  });

  return newEmp;
}

/**
 * Step 2: Update Employee Onboarding PII (NIK 16 digit, NPWP, Bank, PTKP)
 */
export async function updateEmployeeOnboardingProfile(params: {
  employeeId: string;
  nik: string;
  npwp: string;
  bankName: string;
  bankAccount: string;
  ptkp: PtkpStatus;
  actorName: string;
  actorRole: HrisRole;
}): Promise<void> {
  if (params.actorRole !== 'hr_admin') {
    throw new Error('Hanya HR Admin yang dapat mengubah data identitas karyawan.');
  }
  const cleanNik = params.nik.replace(/\D/g, '');
  if (cleanNik.length !== 16) {
    throw new Error('NIK KTP wajib tepat 16 digit angka sesuai standar Dukcapil.');
  }
  const cleanBankAcc = params.bankAccount.replace(/[^0-9-]/g, '');
  if (cleanBankAcc.length < 8) {
    throw new Error('Nomor rekening bank minimal 8 digit.');
  }
  const emp = await db.employees.get(params.employeeId);
  if (!emp) throw new Error('Karyawan tidak ditemukan.');

  await db.employees.update(emp.id, {
    nik: cleanNik,
    npwp: params.npwp.trim() || cleanNik, // PMK 112/2022: NIK berlaku sebagai NPWP 16 digit
    bankName: params.bankName.trim() || 'BCA',
    bankAccount: cleanBankAcc,
    ptkp: params.ptkp,
    profileCompleted: true,
  });

  await writeAuditLog({
    companyId: emp.companyId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    module: 'Onboarding',
    action: 'UPDATE_EMPLOYEE_PII',
    targetName: emp.fullName,
    detail: `Melengkapi data identitas & pajak (NIK terverifikasi 16 digit, PTKP ${params.ptkp}, Bank ${params.bankName}).`,
  });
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
  if (params.actorRole !== 'hr_admin') {
    throw new Error('Hanya HR Admin yang dapat mengubah status onboarding.');
  }
  const nowIso = new Date().toISOString();
  const next: OnboardingChecklist = { ...params.checklist, ...params.patch };
  const emp = await db.employees.get(next.employeeId);
  if (!emp) return;

  const bpjsDone = next.bpjsKesRegistered && next.bpjsTkRegistered;
  const allDone = next.contractSigned && next.workAccountCreated && bpjsDone;

  // Auto-grant 12 days advance/company-policy annual leave once when all 3 pillars complete
  let nextLeaveBalance = emp.annualLeaveBalance;
  if (allDone && !params.checklist.initialLeaveGranted) {
    next.initialLeaveGranted = true;
    nextLeaveBalance = Math.max(12, emp.annualLeaveBalance);
    await db.leaveLedger.put({
      id: generateId(),
      companyId: emp.companyId,
      employeeId: emp.id,
      type: 'grant',
      daysDelta: 12,
      note: 'Alokasi saldo cuti tahunan 12 hari (kebijakan perusahaan) saat Onboarding selesai',
      createdAt: nowIso,
    });
  }

  // Keep completedAt consistent with allDone
  next.completedAt = allDone ? next.completedAt ?? nowIso : null;

  await db.onboardingChecklists.put(next);
  await db.employees.update(emp.id, {
    contractSigned: next.contractSigned,
    workAccountActive: next.workAccountCreated,
    bpjsRegistered: bpjsDone,
    bpjsKesNumber: next.bpjsKesRegistered
      ? emp.bpjsKesNumber.startsWith('PENDING')
        ? `000219844${String(Math.floor(1000 + Math.random() * 8999))}`
        : emp.bpjsKesNumber
      : 'PENDING-REG',
    bpjsTkNumber: next.bpjsTkRegistered
      ? emp.bpjsTkNumber.startsWith('PENDING')
        ? `2601992${String(Math.floor(1000 + Math.random() * 8999))}`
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
 * Step 4: Submit & Review Leave / Overtime (with Balance Validation, Overlap Check, PP 35/2021 Caps & SoD)
 */
export async function submitLeaveRequest(params: {
  employee: Employee;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
}): Promise<void> {
  const days = Math.round(params.days);
  if (!Number.isFinite(days) || days < 1) {
    throw new Error('Durasi cuti minimal 1 hari.');
  }
  if (params.endDate < params.startDate) {
    throw new Error('Tanggal selesai cuti tidak boleh sebelum tanggal mulai.');
  }
  if (params.leaveType === 'annual' && days > params.employee.annualLeaveBalance) {
    throw new Error(
      `Saldo cuti tahunan tidak mencukupi (tersisa ${params.employee.annualLeaveBalance} hari, diajukan ${days} hari).`
    );
  }

  // Check overlapping pending/approved leaves for same employee
  const existing = await db.leaveRequests.where('employeeId').equals(params.employee.id).toArray();
  const overlap = existing.find(
    (r) => r.status !== 'rejected' && params.startDate <= r.endDate && params.endDate >= r.startDate
  );
  if (overlap) {
    throw new Error(`Tanggal cuti tumpang tindih dengan pengajuan lain (${overlap.startDate} s.d. ${overlap.endDate}).`);
  }

  const record = {
    id: generateId(),
    companyId: params.employee.companyId,
    branchId: params.employee.branchId,
    employeeId: params.employee.id,
    employeeName: params.employee.fullName,
    leaveType: params.leaveType,
    startDate: params.startDate,
    endDate: params.endDate,
    days,
    reason: params.reason.trim(),
    status: 'pending' as const,
    createdAt: new Date().toISOString(),
  };

  await db.leaveRequests.put(record);
  void syncLeaveToNeon(record as unknown as Record<string, unknown>);
  scheduleCloudWorkspaceSync();
}

export async function reviewLeaveRequest(params: {
  requestId: string;
  decision: ApprovalStatus;
  reviewerId: string;
  reviewerName: string;
  reviewerRole: HrisRole;
}): Promise<void> {
  if (params.reviewerRole === 'employee') {
    throw new Error('Karyawan tidak memiliki wewenang menyetujui cuti.');
  }
  const req = await db.leaveRequests.get(params.requestId);
  if (!req || req.status !== 'pending') return;

  // Segregation of Duties (SoD): prohibit self-approval
  if (req.employeeId === params.reviewerId) {
    throw new Error('Pelanggaran Kontrol Internal (SoD): tidak diperbolehkan menyetujui cuti milik sendiri.');
  }

  const nowIso = new Date().toISOString();

  if (params.decision === 'approved' && req.leaveType === 'annual') {
    const emp = await db.employees.get(req.employeeId);
    if (!emp) throw new Error('Karyawan tidak ditemukan.');
    if (emp.annualLeaveBalance < req.days) {
      throw new Error(
        `Tidak dapat menyetujui: saldo cuti ${emp.fullName} tersisa ${emp.annualLeaveBalance} hari (butuh ${req.days} hari).`
      );
    }
    await db.employees.update(emp.id, {
      annualLeaveBalance: emp.annualLeaveBalance - req.days,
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

  await db.leaveRequests.update(req.id, {
    status: params.decision,
    reviewedByName: params.reviewerName,
    reviewedAt: nowIso,
  });

  void syncLeaveToNeon({
    ...req,
    status: params.decision,
    reviewedByName: params.reviewerName,
  } as unknown as Record<string, unknown>);

  await writeAuditLog({
    companyId: req.companyId,
    actorName: params.reviewerName,
    actorRole: params.reviewerRole,
    module: 'Cuti',
    action: params.decision === 'approved' ? 'APPROVE_LEAVE' : 'REJECT_LEAVE',
    targetName: req.employeeName,
    detail: `Pengajuan cuti ${req.leaveType} (${req.days} hari) ${params.decision === 'approved' ? 'disetujui' : 'ditolak'}.`,
  });
}

/**
 * PP 35/2021 Pasal 26: Lembur hari kerja maks 4 jam/hari dan 18 jam/minggu.
 */
export async function submitOvertimeRequest(params: {
  employee: Employee;
  date: string;
  dayType: OvertimeDayType;
  hours: number;
  reason: string;
}): Promise<void> {
  const hours = Math.round(params.hours);
  if (!Number.isFinite(hours) || hours < 1) {
    throw new Error('Durasi lembur minimal 1 jam.');
  }
  if (params.dayType === 'workday' && hours > 4) {
    throw new Error('Sesuai PP No. 35/2021 Pasal 26, lembur hari kerja maksimal 4 jam per hari.');
  }
  if (params.dayType === 'holiday' && hours > 12) {
    throw new Error('Lembur hari libur / istirahat mingguan maksimal 12 jam per hari.');
  }

  // Check weekly 18-hour cap on workday overtime (Monday–Sunday week containing params.date)
  if (params.dayType === 'workday') {
    const dMatch = params.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dMatch) {
      const target = new Date(Number(dMatch[1]), Number(dMatch[2]) - 1, Number(dMatch[3]));
      const dow = target.getDay();
      const diffToMon = dow === 0 ? -6 : 1 - dow;
      const weekStart = addDaysYmd(params.date, diffToMon);
      const weekEnd = addDaysYmd(weekStart, 6);
      const empOts = await db.overtimeRequests.where('employeeId').equals(params.employee.id).toArray();
      const weeklyWorkdayHours = empOts
        .filter(
          (o) =>
            o.status !== 'rejected' &&
            (o.dayType ?? 'workday') === 'workday' &&
            o.date >= weekStart &&
            o.date <= weekEnd
        )
        .reduce((s, o) => s + o.hours, 0);
      if (weeklyWorkdayHours + hours > 18) {
        throw new Error(
          `Melebihi batas UU Cipta Kerja (PP 35/2021): total lembur hari kerja minggu ini ${weeklyWorkdayHours} jam + ${hours} jam > 18 jam/minggu.`
        );
      }
    }
  }

  const estimatedPay = calculateOvertimePay(
    params.employee.baseSalary + params.employee.fixedAllowance,
    hours,
    params.dayType
  );
  await db.overtimeRequests.put({
    id: generateId(),
    companyId: params.employee.companyId,
    branchId: params.employee.branchId,
    employeeId: params.employee.id,
    employeeName: params.employee.fullName,
    date: params.date,
    dayType: params.dayType,
    hours,
    reason: params.reason.trim(),
    estimatedPay,
    status: 'pending',
    createdAt: new Date().toISOString(),
  });
  scheduleCloudWorkspaceSync();
}

export async function reviewOvertimeRequest(params: {
  requestId: string;
  decision: ApprovalStatus;
  reviewerId: string;
  reviewerName: string;
  reviewerRole: HrisRole;
}): Promise<void> {
  if (params.reviewerRole === 'employee') {
    throw new Error('Karyawan tidak memiliki wewenang menyetujui lembur.');
  }
  const req = await db.overtimeRequests.get(params.requestId);
  if (!req || req.status !== 'pending') return;
  if (req.employeeId === params.reviewerId) {
    throw new Error('Pelanggaran Kontrol Internal (SoD): tidak diperbolehkan menyetujui lembur milik sendiri.');
  }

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
    detail: `Lembur ${req.hours} jam (${req.date}, ${req.dayType === 'holiday' ? 'Hari Libur' : 'Hari Kerja'}) ${params.decision === 'approved' ? 'disetujui' : 'ditolak'}.`,
  });
}

/**
 * Step 5: Save & Finalize Weighted KPI Review (with SoD & duplicate period guard)
 */
export async function saveKpiReview(params: {
  employee: Employee;
  period: string;
  reviewerId: string;
  reviewerName: string;
  reviewerRole: HrisRole;
  criteria: KpiCriteria[];
  recommendedBonus: number;
  feedback: string;
}): Promise<KpiReview> {
  if (params.reviewerRole === 'employee') {
    throw new Error('Hanya Manager atau HR Admin yang dapat menilai KPI.');
  }
  if (params.employee.id === params.reviewerId) {
    throw new Error('Pelanggaran Kontrol Internal (SoD): tidak dapat menilai KPI diri sendiri.');
  }
  if (params.recommendedBonus < 0 || !Number.isFinite(params.recommendedBonus)) {
    throw new Error('Nominal rekomendasi bonus KPI tidak boleh negatif.');
  }
  const cleanPeriod = params.period.trim();
  if (!cleanPeriod) throw new Error('Periode KPI wajib diisi.');

  const existingPeriodReview = (await db.kpiReviews.where('employeeId').equals(params.employee.id).toArray()).find(
    (k) => k.period.toLowerCase() === cleanPeriod.toLowerCase()
  );
  if (existingPeriodReview) {
    throw new Error(`Penilaian KPI ${params.employee.fullName} untuk periode "${cleanPeriod}" sudah ada.`);
  }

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
    period: cleanPeriod,
    reviewerName: params.reviewerName,
    criteria: params.criteria,
    finalScore,
    grade,
    recommendedBonus: Math.round(params.recommendedBonus),
    bonusPaidRunId: null,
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
    detail: `Skor KPI ${cleanPeriod}: ${finalScore} (Grade ${grade}), rekomendasi bonus Rp${review.recommendedBonus}.`,
  });

  return review;
}

/**
 * Step 6: Propose & Approve Mutation / Promotion (Effective-Dated Career History!)
 */
export async function proposeMutation(params: {
  employee: Employee;
  mutationType: MutationType;
  proposedById: string;
  proposedByName: string;
  proposedByRole: HrisRole;
  newBranchId: string;
  newPosition: string;
  newGrade: string;
  newBaseSalary: number;
  effectiveDate: string;
  reason: string;
}): Promise<void> {
  if (params.proposedByRole === 'employee') {
    throw new Error('Hanya Manager atau HR Admin yang dapat mengusulkan mutasi/promosi.');
  }
  if (!Number.isFinite(params.newBaseSalary) || params.newBaseSalary < 1_000_000) {
    throw new Error('Gaji pokok baru minimal Rp1.000.000 (tidak boleh negatif/nol).');
  }

  const req: MutationRequest = {
    id: generateId(),
    companyId: params.employee.companyId,
    employeeId: params.employee.id,
    employeeName: params.employee.fullName,
    mutationType: params.mutationType,
    proposedById: params.proposedById,
    proposedByName: params.proposedByName,
    currentBranchId: params.employee.branchId,
    newBranchId: params.newBranchId,
    currentPosition: params.employee.position,
    newPosition: params.newPosition.trim(),
    currentGrade: params.employee.grade,
    newGrade: params.newGrade.trim() || params.employee.grade,
    currentBaseSalary: params.employee.baseSalary,
    newBaseSalary: Math.round(params.newBaseSalary),
    effectiveDate: params.effectiveDate,
    reason: params.reason.trim(),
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
  approverId: string;
  approverName: string;
  approverRole: HrisRole;
}): Promise<void> {
  if (params.approverRole !== 'hr_admin') {
    throw new Error('Hanya HR Admin yang dapat menyetujui usulan mutasi/promosi.');
  }
  const req = await db.mutationRequests.get(params.requestId);
  if (!req || req.status !== 'pending') return;
  if (req.employeeId === params.approverId) {
    throw new Error('Pelanggaran Kontrol Internal (SoD): tidak dapat menyetujui mutasi/kenaikan gaji milik sendiri.');
  }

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
      eventType: req.mutationType, // Preserves promotion | transfer | salary_adjustment | demotion accurately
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
    detail: `Usulan mutasi/promosi ke ${req.newPosition} ${params.decision === 'approved' ? 'disetujui' : 'ditolak'}.`,
  });
}

/**
 * Step 7: Run & Finalize Monthly Indonesian 2026 Payroll (Immutable Snapshot)
 * - Anti-duplicate period check
 * - Supports Jan–Nov TER (PP 58/2023) & December Pasal 17 Reconciliation (PMK 168/2023)
 * - Supports optional THR Keagamaan (Permenaker 6/2016) & one-time unpaid KPI bonus payout
 */
export async function generateAndFinalizePayrollRun(params: {
  period: string; // YYYY-MM
  periodLabel: string;
  includeThr?: boolean;
  includeKpiBonus?: boolean;
  actorName: string;
  actorRole: HrisRole;
}): Promise<PayrollRun> {
  if (params.actorRole !== 'hr_admin') {
    throw new Error('Hanya HR Admin yang berwenang menjalankan & mengunci Payroll.');
  }
  if (!/^\d{4}-\d{2}$/.test(params.period)) {
    throw new Error('Format periode payroll tidak valid (harus YYYY-MM).');
  }

  const existingRuns = await db.payrollRuns.toArray();
  if (existingRuns.some((r) => r.period === params.period)) {
    throw new Error(`Payroll untuk periode ${params.periodLabel} (${params.period}) sudah pernah difinalisasi.`);
  }

  const company = (await db.companies.toArray())[0];
  if (!company) throw new Error('Data perusahaan tidak ditemukan.');

  const employees = (await db.employees.toArray()).filter(
    (e) => e.status === 'active' || e.status === 'offboarding'
  );
  if (employees.length === 0) {
    throw new Error('Tidak ada karyawan aktif yang dapat diproses pada periode ini.');
  }

  const approvedOvertimes = await db.overtimeRequests.where('status').equals('approved').toArray();
  const approvedLeaves = await db.leaveRequests.where('status').equals('approved').toArray();
  const kpiReviews = await db.kpiReviews.orderBy('createdAt').reverse().toArray();

  // Fetch YTD payroll items from earlier months in the same year for December Pasal 17 reconciliation
  const runYear = params.period.slice(0, 4);
  const sameYearPriorRunIds = new Set(
    existingRuns.filter((r) => r.period.startsWith(`${runYear}-`) && r.period < params.period).map((r) => r.id)
  );
  const allPayrollItems = await db.payrollItems.toArray();

  const runId = generateId();
  const nowIso = new Date().toISOString();
  const paidKpiIds: string[] = [];

  const items = employees.map((emp) => {
    const periodOts = approvedOvertimes.filter((o) => o.employeeId === emp.id && o.date.startsWith(params.period));
    const otHours = periodOts.reduce((sum, o) => sum + o.hours, 0);
    const otPayOverride = periodOts.reduce(
      (sum, o) =>
        sum +
        calculateOvertimePay(emp.baseSalary + emp.fixedAllowance, o.hours, o.dayType ?? 'workday'),
      0
    );

    const unpaidDays = approvedLeaves
      .filter((l) => l.employeeId === emp.id && l.leaveType === 'unpaid' && l.startDate.startsWith(params.period))
      .reduce((sum, l) => sum + l.days, 0);

    // Pick ONLY the latest unpaid KPI review so bonus is never double-paid every month
    let kpiBonus = 0;
    if (params.includeKpiBonus !== false) {
      const unpaidKpi = kpiReviews.find(
        (k) => k.employeeId === emp.id && !k.bonusPaidRunId && k.recommendedBonus > 0
      );
      if (unpaidKpi) {
        kpiBonus = unpaidKpi.recommendedBonus;
        paidKpiIds.push(unpaidKpi.id);
      }
    }

    const thrAmount = params.includeThr
      ? calculateThrAmount(emp.baseSalary + emp.fixedAllowance, emp.joinDate, params.period)
      : 0;

    const priorYearItems = allPayrollItems.filter(
      (pi) => pi.employeeId === emp.id && sameYearPriorRunIds.has(pi.payrollRunId)
    );

    return calculateEmployeePayrollItem({
      payrollRunId: runId,
      company,
      employee: emp,
      period: params.period,
      overtimeHours: otHours,
      overtimePayOverride: otPayOverride,
      kpiBonus,
      thrAmount,
      unpaidLeaveDays: unpaidDays,
      priorYearItems,
    });
  });

  const taxMethod = params.period.endsWith('-12') ? 'PASAL_17_DEC' : 'TER';

  const run: PayrollRun = {
    id: runId,
    companyId: company.id,
    period: params.period,
    periodLabel: params.periodLabel,
    taxMethod,
    includesThr: Boolean(params.includeThr),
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
  for (const kpiId of paidKpiIds) {
    await db.kpiReviews.update(kpiId, { bonusPaidRunId: runId });
  }
  void syncPayrollRunToNeon(run as unknown as Record<string, unknown>);

  await writeAuditLog({
    companyId: company.id,
    actorName: params.actorName,
    actorRole: params.actorRole,
    module: 'Payroll',
    action: 'FINALIZE_PAYROLL_RUN',
    targetName: params.periodLabel,
    detail: `Run Payroll ${params.periodLabel} (${taxMethod === 'PASAL_17_DEC' ? 'Pasal 17 Masa Terakhir' : 'TER PMK 168/2023'}${params.includeThr ? ' + THR' : ''}) untuk ${items.length} karyawan (THP Rp${run.totalTakeHomePay}, PPh 21 Rp${run.totalPph21}).`,
  });

  return run;
}

/**
 * Step 8: Offboarding Initiation & Completion (PP 35/2021 compliant)
 */
export async function initiateOffboarding(params: {
  employee: Employee;
  lastWorkingDate: string;
  exitType: OffboardingExitType;
  reason: string;
  actorName: string;
  actorRole: HrisRole;
}): Promise<OffboardingCase> {
  const { employee } = params;
  if (employee.status !== 'active') {
    throw new Error(`Karyawan ${employee.fullName} sudah dalam status ${employee.status}.`);
  }
  const existing = (await db.offboardingCases.where('employeeId').equals(employee.id).toArray()).find(
    (c) => c.status === 'in_progress'
  );
  if (existing) {
    throw new Error(`Pengajuan offboarding untuk ${employee.fullName} sudah aktif.`);
  }

  const calc = calculateOffboardingPay({
    employee,
    lastWorkingDate: params.lastWorkingDate,
    exitType: params.exitType,
  });

  const offCase: OffboardingCase = {
    id: generateId(),
    companyId: employee.companyId,
    branchId: employee.branchId,
    employeeId: employee.id,
    employeeName: employee.fullName,
    department: employee.department,
    position: employee.position,
    exitType: params.exitType,
    reason: params.reason.trim(),
    lastWorkingDate: params.lastWorkingDate,
    assetReturned: false,
    accountRevoked: false,
    exitInterviewDone: false,
    remainingLeaveDays: employee.annualLeaveBalance,
    leaveEncashmentPay: calc.leaveEncashmentPay,
    proratedFinalSalary: calc.proratedFinalSalary,
    pkwtCompensationPay: calc.pkwtCompensationPay,
    severancePay: calc.severancePay,
    totalFinalPay: calc.totalFinalPay,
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
    action: 'INITIATE_OFFBOARDING',
    targetName: employee.fullName,
    detail: `Pengajuan exit (${params.exitType}, hari kerja terakhir ${params.lastWorkingDate}), estimasi final pay Rp${calc.totalFinalPay}.`,
  });

  return offCase;
}

export async function updateOffboardingChecklist(params: {
  offCase: OffboardingCase;
  patch: Partial<OffboardingCase>;
  actorName: string;
  actorRole: HrisRole;
}): Promise<void> {
  if (params.actorRole !== 'hr_admin') {
    throw new Error('Hanya HR Admin yang dapat menyelesaikan checklist offboarding.');
  }
  if (params.offCase.status === 'completed') {
    return; // Completed exit is immutable
  }

  const next: OffboardingCase = { ...params.offCase, ...params.patch };
  const allDone = next.assetReturned && next.accountRevoked && next.exitInterviewDone;
  const nowIso = new Date().toISOString();

  if (allDone) {
    next.status = 'completed';
    next.completedAt = nowIso;
    const emp = await db.employees.get(next.employeeId);
    const branch = emp ? await db.branches.get(emp.branchId) : undefined;
    await db.employees.update(next.employeeId, {
      status: 'exited',
      workAccountActive: false,
      annualLeaveBalance: 0,
      exitDate: next.lastWorkingDate,
    });
    void revokeEmployeeAccountInNeon(next.employeeId);
    if (emp) {
      if (next.remainingLeaveDays > 0) {
        await db.leaveLedger.put({
          id: generateId(),
          companyId: emp.companyId,
          employeeId: emp.id,
          type: 'encashment',
          daysDelta: -next.remainingLeaveDays,
          referenceId: next.id,
          note: `Encashment sisa cuti ${next.remainingLeaveDays} hari saat Offboarding selesai`,
          createdAt: nowIso,
        });
      }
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
        note: `Offboarding selesai (${next.exitType ?? 'resign'}): ${next.reason}`,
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
      detail: `Offboarding selesai, akun kerja dicabut, saldo cuti di-encash, status HRIS Core diubah menjadi Exit.`,
    });
  }

  await db.offboardingCases.put(next);
}
