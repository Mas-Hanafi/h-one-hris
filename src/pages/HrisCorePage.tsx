import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Database,
  UserPlus,
  ClipboardCheck,
  Clock,
  CalendarOff,
  BarChart3,
  ArrowUpDown,
  Wallet,
  LogOut,
  Search,
  X,
  CheckCircle2,
  ShieldCheck,
  FileText,
  Sparkles,
  ExternalLink,
  Eye,
  EyeOff,
} from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { formatDate, formatIDR, maskSensitive, todayYmd } from '../lib/format';
import {
  fetchNeonHrAdvisor,
  isNeonHrisConfigured,
  type HrisAiAdvisorResponse,
} from '../lib/neonClient';
import { writeAuditLog } from '../services/hrisService';
import { NeonAttendanceLiveBadge } from '../components/NeonAttendanceLiveBadge';

export const HrisCorePage: React.FC = () => {
  const navigate = useNavigate();
  const session = useAuthStore((s) => s.session)!;
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);

  const [search, setSearch] = useState('');
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [revealPii, setRevealPii] = useState(false);
  const [aiAdvisor, setAiAdvisor] = useState<HrisAiAdvisorResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const coreData = useLiveQuery(async () => {
    const [
      branches,
      employees,
      candidates,
      onboardingList,
      attendanceToday,
      leaveRequests,
      overtimeRequests,
      kpiReviews,
      mutationRequests,
      payrollRuns,
      payrollItems,
      offboardingCases,
      histories,
    ] = await Promise.all([
      db.branches.toArray(),
      db.employees.toArray(),
      db.candidates.toArray(),
      db.onboardingChecklists.toArray(),
      db.attendanceLogs.where('date').equals(todayYmd()).toArray(),
      db.leaveRequests.toArray(),
      db.overtimeRequests.toArray(),
      db.kpiReviews.toArray(),
      db.mutationRequests.toArray(),
      db.payrollRuns.orderBy('period').reverse().toArray(),
      db.payrollItems.toArray(),
      db.offboardingCases.toArray(),
      db.employmentHistories.orderBy('effectiveDate').reverse().toArray(),
    ]);
    return {
      branches,
      employees,
      candidates,
      onboardingList,
      attendanceToday,
      leaveRequests,
      overtimeRequests,
      kpiReviews,
      mutationRequests,
      payrollRuns,
      payrollItems,
      offboardingCases,
      histories,
    };
  }, []);

  const branches = coreData?.branches ?? [];
  const employees = coreData?.employees ?? [];
  const candidates = coreData?.candidates ?? [];
  const onboardingList = coreData?.onboardingList ?? [];
  const attendanceToday = coreData?.attendanceToday ?? [];
  const leaveRequests = coreData?.leaveRequests ?? [];
  const overtimeRequests = coreData?.overtimeRequests ?? [];
  const kpiReviews = coreData?.kpiReviews ?? [];
  const mutationRequests = coreData?.mutationRequests ?? [];
  const payrollRuns = coreData?.payrollRuns ?? [];
  const payrollItems = coreData?.payrollItems ?? [];
  const offboardingCases = coreData?.offboardingCases ?? [];
  const histories = coreData?.histories ?? [];

  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);
  const empBranchMap = useMemo(() => new Map(employees.map((e) => [e.id, e.branchId])), [employees]);

  const inScope = useMemo(() => {
    return (employeeId: string, branchId?: string) => {
      if (session.role === 'employee') return employeeId === session.employeeId;
      const bId = branchId ?? empBranchMap.get(employeeId);
      if (session.role === 'manager') return bId === session.branchId;
      if (activeBranchFilter !== 'all') return bId === activeBranchFilter;
      return true;
    };
  }, [session, activeBranchFilter, empBranchMap]);

  const roleScopedEmployees = useMemo(
    () => employees.filter((e) => inScope(e.id, e.branchId)),
    [employees, inScope]
  );

  const scopedEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roleScopedEmployees;
    return roleScopedEmployees.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.position.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q)
    );
  }, [roleScopedEmployees, search]);

  const scopedAttendanceToday = useMemo(
    () => attendanceToday.filter((a) => inScope(a.employeeId, a.branchId)),
    [attendanceToday, inScope]
  );
  const scopedCandidates = useMemo(
    () =>
      candidates.filter((c) => {
        if (session.role === 'employee') return false;
        if (session.role === 'manager') return c.targetBranchId === session.branchId;
        if (activeBranchFilter !== 'all') return c.targetBranchId === activeBranchFilter;
        return true;
      }),
    [candidates, session, activeBranchFilter]
  );
  const scopedOnboarding = useMemo(
    () => onboardingList.filter((o) => !o.completedAt && inScope(o.employeeId)),
    [onboardingList, inScope]
  );
  const scopedPendingLeaves = useMemo(
    () => leaveRequests.filter((l) => l.status === 'pending' && inScope(l.employeeId, l.branchId)),
    [leaveRequests, inScope]
  );
  const scopedPendingOvertimes = useMemo(
    () => overtimeRequests.filter((o) => o.status === 'pending' && inScope(o.employeeId, o.branchId)),
    [overtimeRequests, inScope]
  );
  const scopedKpis = useMemo(
    () => kpiReviews.filter((k) => inScope(k.employeeId, k.branchId)),
    [kpiReviews, inScope]
  );
  const scopedPendingMutations = useMemo(
    () => mutationRequests.filter((m) => m.status === 'pending' && inScope(m.employeeId, m.currentBranchId)),
    [mutationRequests, inScope]
  );
  const scopedOffboardings = useMemo(
    () => offboardingCases.filter((c) => inScope(c.employeeId, c.branchId)),
    [offboardingCases, inScope]
  );
  const scopedPayrollItems = useMemo(
    () => payrollItems.filter((p) => inScope(p.employeeId, p.branchId)),
    [payrollItems, inScope]
  );

  const latestRun = payrollRuns[0];
  const myEmployee = employees.find((e) => e.id === session.employeeId);
  const myTodayAttendance = attendanceToday.find((a) => a.employeeId === session.employeeId);
  const myLatestPayslip = latestRun
    ? payrollItems.find((p) => p.payrollRunId === latestRun.id && p.employeeId === session.employeeId)
    : undefined;

  const selectedEmp = selectedEmpId
    ? roleScopedEmployees.find((e) => e.id === selectedEmpId) ?? null
    : null;
  const selectedHistories = selectedEmp
    ? histories.filter((h) => h.employeeId === selectedEmp.id)
    : [];

  const openCandidates = scopedCandidates.filter((c) => c.stage !== 'hired' && c.stage !== 'rejected').length;
  const activeOnboarding = scopedOnboarding.length;
  const pendingApprovalCount = scopedPendingLeaves.length + scopedPendingOvertimes.length;
  const pendingMutations = scopedPendingMutations.length;

  const lifecycleTop = [
    { step: 1, title: 'Rekrutmen', sub: `${openCandidates} kandidat aktif`, to: '/recruitment', icon: UserPlus, hidden: session.role === 'employee' },
    { step: 2, title: 'Onboarding', sub: `${activeOnboarding} sedang proses`, to: '/onboarding', icon: ClipboardCheck, active: activeOnboarding > 0 },
    { step: 3, title: 'Absensi', sub: `${scopedAttendanceToday.length} clock-in hari ini`, to: '/attendance', icon: Clock },
    { step: 4, title: 'Cuti & Lembur', sub: `${pendingApprovalCount} pengajuan menunggu`, to: '/leave', icon: CalendarOff },
  ].filter((s) => !s.hidden);

  const lifecycleBottom = [
    { step: 5, title: 'KPI', sub: `${scopedKpis.length} penilaian selesai`, to: '/kpi', icon: BarChart3 },
    { step: 6, title: 'Mutasi', sub: `${pendingMutations} usulan menunggu`, to: '/mutations', icon: ArrowUpDown },
    { step: 7, title: 'Payroll', sub: latestRun ? `Run ${latestRun.periodLabel}` : 'Siap dihitung', to: '/payroll', icon: Wallet, hidden: session.role === 'manager' },
    { step: 8, title: 'Offboarding', sub: `${scopedOffboardings.length} kasus exit`, to: '/offboarding', icon: LogOut },
  ].filter((s) => !s.hidden);

  const scoredScoped = roleScopedEmployees.filter((e) => e.latestKpiScore != null);
  const avgKpiScoped =
    scoredScoped.length > 0
      ? Math.round(scoredScoped.reduce((s, e) => s + (e.latestKpiScore || 0), 0) / scoredScoped.length)
      : 0;
  const avgLeaveScoped =
    roleScopedEmployees.length > 0
      ? Math.round(
          (roleScopedEmployees.reduce((s, e) => s + e.annualLeaveBalance, 0) / roleScopedEmployees.length) * 10
        ) / 10
      : 0;
  const scopedBranchCount =
    session.role === 'hr_admin' && activeBranchFilter === 'all' ? branches.length : 1;

  const handleOpenProfile = (empId: string) => {
    setSelectedEmpId(empId);
    setRevealPii(false);
  };

  const handleToggleRevealPii = async () => {
    if (!selectedEmp) return;
    const next = !revealPii;
    setRevealPii(next);
    if (next && session.role === 'hr_admin') {
      await writeAuditLog({
        companyId: selectedEmp.companyId,
        actorName: session.fullName,
        actorRole: session.role,
        module: 'UU PDP',
        action: 'VIEW_SENSITIVE_PII',
        targetName: selectedEmp.fullName,
        detail: `HR Admin membuka tampilan PII lengkap (NIK/NPWP/Rekening) untuk ${selectedEmp.employeeCode}.`,
      });
    }
  };

  const handleRunHrAdvisor = async () => {
    if (!isNeonHrisConfigured || aiLoading) return;
    setAiLoading(true);
    try {
      const res = await fetchNeonHrAdvisor({
        activeEmployees: roleScopedEmployees.filter((e) => e.status === 'active').length,
        onboardingCount: activeOnboarding,
        lateTodayCount: scopedAttendanceToday.filter((a) => a.status === 'late').length,
        pendingLeaves: scopedPendingLeaves.length,
        avgKpiScore: avgKpiScoped,
        latestPayrollTotal: session.role === 'hr_admin' ? latestRun?.totalTakeHomePay ?? 0 : 0,
      });
      setAiAdvisor(res);
    } catch (err) {
      setAiAdvisor({
        ok: false,
        status: 'gateway_error',
        message: err instanceof Error ? err.message : 'Gagal menghubungi Neon AI Gateway',
      });
    } finally {
      setAiLoading(false);
    }
  };

  const canRevealFullPii = selectedEmp
    ? session.role === 'hr_admin' || session.employeeId === selectedEmp.id
    : false;

  return (
    <div className="space-y-6">
      {/* Employee Self-Service Mobile-First Hero */}
      {session.role === 'employee' && myEmployee && (
        <div className="p-6 rounded-[28px] bg-gradient-to-br from-[#FFE4C7] via-[#FFF1E1] to-[#FFFBF7] border-2 border-[#FDBA74] space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-[#7F1D1D] text-[#FFF7ED]">
                Employee Self-Service (ESS)
              </span>
              <h2 className="text-xl font-extrabold text-[#7F1D1D] mt-2">
                Halo, {myEmployee.fullName}
              </h2>
              <p className="text-xs text-[#7C4A3A]">
                {myEmployee.position} • {branchMap.get(myEmployee.branchId)?.name}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => navigate('/attendance')}
                className="px-5 py-2.5 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] cursor-pointer shadow-sm"
              >
                {myTodayAttendance ? 'Lihat Absensi Hari Ini' : 'Clock-In GPS Sekarang'}
              </button>
              <button
                onClick={() => navigate('/leave')}
                className="px-5 py-2.5 rounded-full bg-[#FFFBF7] border border-[#FDBA74] text-[#7F1D1D] text-xs font-extrabold hover:bg-[#FFE4C7] cursor-pointer"
              >
                Ajukan Cuti / Lembur
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[#FFFBF7] border border-[#F4D7BC]">
              <div className="text-[10px] text-[#7C4A3A] uppercase font-bold">Saldo Cuti</div>
              <div className="text-lg font-extrabold text-[#DC2626] mt-1 tabular-nums">
                {myEmployee.annualLeaveBalance} hari
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-[#FFFBF7] border border-[#F4D7BC]">
              <div className="text-[10px] text-[#7C4A3A] uppercase font-bold">Skor KPI</div>
              <div className="text-lg font-extrabold text-[#F97316] mt-1 tabular-nums">
                {myEmployee.latestKpiScore ?? '—'} {myEmployee.latestKpiGrade ? `(Grade ${myEmployee.latestKpiGrade})` : ''}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-[#FFFBF7] border border-[#F4D7BC]">
              <div className="text-[10px] text-[#7C4A3A] uppercase font-bold">BPJS & Kontrak</div>
              <div className="text-sm font-extrabold text-[#15803D] mt-1.5">
                {myEmployee.bpjsRegistered ? 'TERDAFTAR' : 'PROSES'}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-[#FFFBF7] border border-[#F4D7BC]">
              <div className="text-[10px] text-[#7C4A3A] uppercase font-bold">Slip Gaji Terakhir</div>
              <div className="text-sm font-extrabold text-[#7F1D1D] mt-1.5 tabular-nums">
                {myLatestPayslip ? formatIDR(myLatestPayslip.takeHomePay) : '—'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Visual Interactive 8-Step HRIS Flow + HRIS Core (Material You) */}
      <div className="p-5 sm:p-6 rounded-[32px] m3-card space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-[#F97316]">
              ALUR DATA HRIS — SATU SUMBER DATA KARYAWAN
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#7F1D1D] mt-0.5">
              HRIS Core Command Center
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start">
            <NeonAttendanceLiveBadge />
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-full bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              PMK 168/2023 • BPJS 2026 • UU PDP
            </span>
          </div>
        </div>

        {/* Steps 1-4 */}
        <div className={`grid gap-3.5 ${lifecycleTop.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 lg:grid-cols-4'}`}>
          {lifecycleTop.map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.step}
                onClick={() => navigate(s.to)}
                className={`relative text-left p-4 rounded-3xl border-2 transition-all cursor-pointer ${
                  s.active
                    ? 'bg-[#FFE4C7] border-[#F97316] shadow-[0_10px_24px_-12px_rgba(249,115,22,0.4)]'
                    : 'bg-[#FFF7ED] border-[#F4D7BC] hover:border-[#DC2626] hover:bg-[#FFE4C7]/55'
                }`}
              >
                <span
                  className={`absolute -top-2.5 -left-2 w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shadow-sm ${
                    s.active ? 'bg-[#F97316] text-white' : 'bg-[#7F1D1D] text-[#FFF7ED]'
                  }`}
                >
                  {s.step}
                </span>
                <div className="w-8 h-8 rounded-2xl bg-[#FFFBF7] border border-[#F4D7BC] flex items-center justify-center text-[#DC2626] mb-2">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="font-extrabold text-sm text-[#7F1D1D]">{s.title}</div>
                <div className="text-[11px] text-[#7C4A3A] font-medium mt-0.5">{s.sub}</div>
              </button>
            );
          })}
        </div>

        {/* Center Hub: HRIS Core Live Snapshot */}
        <div className="p-5 rounded-[28px] bg-gradient-to-br from-[#7F1D1D] via-[#991B1B] to-[#B91C1C] text-[#FFF7ED] space-y-4 shadow-[0_16px_36px_-18px_rgba(127,29,29,0.55)]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-extrabold text-base text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-[#FDBA74]" />
                HRIS Core
              </div>
              <div className="text-[11px] text-[#FFE4C7]/90">
                {session.role === 'employee'
                  ? 'Ringkasan data pribadi Anda yang tersinkron lintas seluruh modul HR'
                  : session.role === 'manager'
                  ? `Cakupan cabang: ${branchMap.get(session.branchId)?.name ?? 'Cabang Anda'}`
                  : 'Satu sumber data karyawan — setiap perubahan di 8 modul otomatis sinkron di sini'}
              </div>
            </div>
            <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-[#FDBA74] text-[#7F1D1D] tabular-nums whitespace-nowrap">
              {roleScopedEmployees.length} Karyawan
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              {
                label: 'Profil Lengkap',
                value: `${roleScopedEmployees.filter((e) => e.profileCompleted).length}/${roleScopedEmployees.length} TERISI`,
                ok: roleScopedEmployees.length > 0 && roleScopedEmployees.every((e) => e.profileCompleted),
              },
              {
                label: 'Akun & BPJS',
                value: `${roleScopedEmployees.filter((e) => e.bpjsRegistered).length} AKTIF`,
                ok: roleScopedEmployees.some((e) => e.bpjsRegistered),
              },
              {
                label: 'Kehadiran Hari Ini',
                value: `${scopedAttendanceToday.length} hadir`,
                ok: scopedAttendanceToday.length > 0,
              },
              {
                label: session.role === 'employee' ? 'Sisa Cuti Anda' : 'Rata-rata Saldo Cuti',
                value: `${avgLeaveScoped} hari`,
                ok: avgLeaveScoped > 0,
              },
              {
                label: session.role === 'employee' ? 'Skor KPI Anda' : 'Rata-rata KPI',
                value: scoredScoped.length > 0 ? `${avgKpiScoped} / 100` : '—',
                ok: avgKpiScoped >= 75,
              },
              {
                label: 'Cakupan Cabang',
                value: `${scopedBranchCount} lokasi`,
                ok: true,
              },
              {
                label: session.role === 'manager' ? 'Payroll (HR Only)' : 'Slip Gaji Terbit',
                value: session.role === 'manager' ? 'Terproteksi' : `${scopedPayrollItems.length} slip`,
                ok: session.role !== 'manager' && scopedPayrollItems.length > 0,
              },
              {
                label: 'Exit / Alumni',
                value: `${roleScopedEmployees.filter((e) => e.status === 'exited').length} orang`,
                ok: false,
              },
            ].map((tile) => (
              <div
                key={tile.label}
                className="p-3 rounded-2xl bg-[#FFF7ED]/12 backdrop-blur-sm border border-[#FDBA74]/25 text-center"
              >
                <div className="text-[11px] text-[#FFE4C7] font-semibold">{tile.label}</div>
                <div className={`text-xs font-extrabold mt-1 tabular-nums ${tile.ok ? 'text-[#FDBA74]' : 'text-[#FFE4C7]/75'}`}>
                  {tile.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Steps 5-8 */}
        <div className={`grid gap-3.5 ${lifecycleBottom.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 lg:grid-cols-4'}`}>
          {lifecycleBottom.map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.step}
                onClick={() => navigate(s.to)}
                className="relative text-left p-4 rounded-3xl bg-[#FFF7ED] border-2 border-[#F4D7BC] hover:border-[#DC2626] hover:bg-[#FFE4C7]/55 transition-all cursor-pointer"
              >
                <span className="absolute -top-2.5 -left-2 w-6 h-6 rounded-full bg-[#7F1D1D] text-[#FFF7ED] text-[11px] font-extrabold flex items-center justify-center shadow-sm">
                  {s.step}
                </span>
                <div className="w-8 h-8 rounded-2xl bg-[#FFFBF7] border border-[#F4D7BC] flex items-center justify-center text-[#F97316] mb-2">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="font-extrabold text-sm text-[#7F1D1D]">{s.title}</div>
                <div className="text-[11px] text-[#7C4A3A] font-medium mt-0.5">{s.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* People Analytics Advisor */}
      {isNeonHrisConfigured && session.role !== 'employee' && (
        <div className="p-5 rounded-[28px] bg-gradient-to-r from-[#FFE4C7] via-[#FFF1E1] to-[#FFFBF7] border border-[#FDBA74] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#F97316] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-[#7F1D1D]">People Analytics Advisor (Neon AI Gateway)</h3>
                <p className="text-[11px] text-[#7C4A3A]">
                  Analisa otomatis kehadiran, beban cuti, skor KPI, dan tren payroll dari HRIS Core via Neon AI Gateway.
                </p>
              </div>
            </div>
            <button
              onClick={() => void handleRunHrAdvisor()}
              disabled={aiLoading}
              className="px-5 py-2.5 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] disabled:opacity-60 self-start sm:self-auto shrink-0 cursor-pointer shadow-sm"
            >
              {aiLoading ? 'Menganalisa...' : 'Analisa People'}
            </button>
          </div>

          {aiAdvisor && (
            <div className="p-4 rounded-2xl bg-[#FFFBF7] border border-[#F4D7BC] text-xs space-y-2">
              {aiAdvisor.status === 'completed' ? (
                <>
                  <div className="text-[10px] font-mono text-[#15803D] font-bold">Model: {aiAdvisor.model}</div>
                  <div className="whitespace-pre-line text-[#2B1210] leading-relaxed">{aiAdvisor.insight}</div>
                </>
              ) : aiAdvisor.status === 'credits_required' ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[#6B3E2E]">
                  <span>
                    <strong className="text-[#15803D]">Neon AI Gateway Terhubung</strong> ({aiAdvisor.catalogCount} model ditemukan di katalog), namun akun belum memiliki AI Gateway credits.
                  </span>
                  {aiAdvisor.recoveryUrl && (
                    <a
                      href={aiAdvisor.recoveryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-[#DC2626] text-white font-bold"
                    >
                      Tambah Credits
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ) : (
                <div className="text-[#DC2626] font-bold">{aiAdvisor.message || 'Gagal menghubungi Neon AI Gateway.'}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Employee Master Directory Table */}
      <div className="p-5 sm:p-6 rounded-[28px] m3-card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-base text-[#7F1D1D]">Direktori Karyawan (HRIS Core)</h3>
            <p className="text-xs text-[#7C4A3A]">
              Klik baris karyawan untuk membuka profil 360° (Kontrak, BPJS, Saldo Cuti, KPI, & Riwayat Karir Effective-Dated).
            </p>
          </div>
          {session.role !== 'employee' && (
            <div className="relative w-full sm:w-68">
              <Search className="w-4 h-4 text-[#7C4A3A] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, ID, jabatan..."
                className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] pl-10 pr-4 py-2 text-xs text-[#2B1210] placeholder:text-[#9A6B5C] focus:outline-none focus:ring-2 focus:ring-[#DC2626]/35"
              />
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#F4D7BC] text-[#7C4A3A]">
                <th className="py-2.5 pr-3">Karyawan</th>
                <th className="py-2.5 px-3">Jabatan & Cabang</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Kontrak / Akun / BPJS</th>
                <th className="py-2.5 px-3 text-center">Cuti</th>
                <th className="py-2.5 px-3 text-center">KPI</th>
                {session.role === 'hr_admin' && <th className="py-2.5 pl-3 text-right">Gaji Pokok</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F7E3D0]">
              {scopedEmployees.map((emp, idx) => (
                <tr
                  key={emp.id}
                  onClick={() => handleOpenProfile(emp.id)}
                  className="hover:bg-[#FFE4C7]/45 cursor-pointer transition-colors"
                >
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={`/avatars/avatar-${(idx % 4) + 1}.svg`}
                        alt={emp.fullName}
                        className="w-8 h-8 rounded-full shrink-0 border border-[#F4D7BC]"
                        loading="lazy"
                      />
                      <div>
                        <div className="font-extrabold text-[#2B1210]">{emp.fullName}</div>
                        <div className="text-[10px] font-mono text-[#7C4A3A]">
                          {emp.employeeCode} • {emp.ptkp} • {emp.employmentType}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-bold text-[#7F1D1D]">{emp.position}</div>
                    <div className="text-[10px] text-[#7C4A3A]">
                      {branchMap.get(emp.branchId)?.name ?? '-'}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                        emp.status === 'active'
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : emp.status === 'onboarding'
                          ? 'bg-[#FFE4C7] text-[#9A3412]'
                          : emp.status === 'offboarding'
                          ? 'bg-[#FFEDD5] text-[#C2410C]'
                          : 'bg-[#FEE2E2] text-[#991B1B]'
                      }`}
                    >
                      {emp.status}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex gap-1 text-[10px] font-bold">
                      <span className={`px-2 py-0.5 rounded-full ${emp.contractSigned ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FFF2E4] text-[#7C4A3A]'}`}>
                        Kontrak
                      </span>
                      <span className={`px-2 py-0.5 rounded-full ${emp.workAccountActive ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FFF2E4] text-[#7C4A3A]'}`}>
                        Akun
                      </span>
                      <span className={`px-2 py-0.5 rounded-full ${emp.bpjsRegistered ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FFE4C7] text-[#C2410C]'}`}>
                        BPJS
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-center font-extrabold tabular-nums text-[#DC2626]">
                    {emp.annualLeaveBalance} hr
                  </td>
                  <td className="py-3 px-3 text-center font-extrabold tabular-nums text-[#7F1D1D]">
                    {emp.latestKpiScore ? `${emp.latestKpiScore} (${emp.latestKpiGrade})` : '—'}
                  </td>
                  {session.role === 'hr_admin' && (
                    <td className="py-3 pl-3 text-right font-extrabold tabular-nums text-[#7F1D1D] whitespace-nowrap">
                      {formatIDR(emp.baseSalary)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee 360° Profile Drawer */}
      {selectedEmp && (
        <div className="fixed inset-0 z-50 bg-[#7F1D1D]/30 backdrop-blur-[2px] flex justify-end">
          <div className="w-full max-w-lg bg-[#FFFBF7] border-l border-[#F4D7BC] h-full overflow-y-auto p-6 space-y-5 shadow-2xl rounded-l-[28px]">
            <div className="flex items-start justify-between gap-3 border-b border-[#F4D7BC] pb-4">
              <div>
                <div className="text-[10px] font-mono text-[#DC2626] font-extrabold">
                  {selectedEmp.employeeCode} • {selectedEmp.employmentType}
                </div>
                <h3 className="text-lg font-extrabold text-[#7F1D1D] mt-0.5">{selectedEmp.fullName}</h3>
                <div className="text-xs text-[#7C4A3A]">
                  {selectedEmp.position} ({selectedEmp.grade}) • {branchMap.get(selectedEmp.branchId)?.name}
                </div>
              </div>
              <button onClick={() => setSelectedEmpId(null)} className="p-2 rounded-full hover:bg-[#FFE4C7] text-[#7F1D1D]" aria-label="Tutup Profil">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 3-Pillar Onboarding Status */}
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { label: 'KONTRAK', val: selectedEmp.contractSigned ? 'Ditandatangani' : 'Belum', ok: selectedEmp.contractSigned },
                { label: 'AKUN KERJA', val: selectedEmp.workAccountActive ? 'Aktif' : 'Nonaktif', ok: selectedEmp.workAccountActive },
                { label: 'BPJS', val: selectedEmp.bpjsRegistered ? 'Terdaftar' : 'Proses', ok: selectedEmp.bpjsRegistered },
              ].map((p) => (
                <div
                  key={p.label}
                  className={`p-3 rounded-2xl border ${
                    p.ok ? 'border-[#BBF7D0] bg-[#DCFCE7]/70' : 'border-[#FDBA74] bg-[#FFF7ED]'
                  }`}
                >
                  <div className="text-[9px] font-bold tracking-wider text-[#7C4A3A]">{p.label}</div>
                  <div className={`text-xs font-extrabold mt-1 flex items-center gap-1 ${p.ok ? 'text-[#15803D]' : 'text-[#C2410C]'}`}>
                    {p.ok && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                    {p.val}
                  </div>
                </div>
              ))}
            </div>

            {/* Sensitive PII */}
            <div className="p-4 rounded-3xl bg-[#FFF7ED] border border-[#F4D7BC] space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  Data Identitas & Pajak (Terproteksi UU PDP)
                </div>
                {canRevealFullPii && (
                  <button
                    type="button"
                    onClick={() => void handleToggleRevealPii()}
                    className="inline-flex items-center gap-1 text-[10px] font-extrabold px-3 py-1 rounded-full bg-[#FFE4C7] text-[#7F1D1D] hover:bg-[#FDBA74] cursor-pointer"
                  >
                    {revealPii ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {revealPii ? 'Sembunyikan' : 'Tampilkan PII'}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div><span className="text-[#7C4A3A]">Email Kerja:</span><div className="font-mono text-[11px] font-bold text-[#2B1210] truncate">{selectedEmp.email}</div></div>
                <div>
                  <span className="text-[#7C4A3A]">No. HP:</span>
                  <div className="font-mono text-[11px] font-bold text-[#2B1210]">
                    {revealPii && canRevealFullPii ? selectedEmp.phone : maskSensitive(selectedEmp.phone)}
                  </div>
                </div>
                <div>
                  <span className="text-[#7C4A3A]">NIK (KTP):</span>
                  <div className="font-mono text-[11px] font-bold text-[#2B1210]">
                    {revealPii && canRevealFullPii ? selectedEmp.nik : maskSensitive(selectedEmp.nik)}
                  </div>
                </div>
                <div>
                  <span className="text-[#7C4A3A]">NPWP:</span>
                  <div className="font-mono text-[11px] font-bold text-[#2B1210]">
                    {revealPii && canRevealFullPii ? selectedEmp.npwp : maskSensitive(selectedEmp.npwp)}
                  </div>
                </div>
                <div>
                  <span className="text-[#7C4A3A]">BPJS Kesehatan:</span>
                  <div className="font-mono text-[11px] font-bold text-[#2B1210]">
                    {revealPii && canRevealFullPii ? selectedEmp.bpjsKesNumber : maskSensitive(selectedEmp.bpjsKesNumber)}
                  </div>
                </div>
                <div>
                  <span className="text-[#7C4A3A]">BPJS TK:</span>
                  <div className="font-mono text-[11px] font-bold text-[#2B1210]">
                    {revealPii && canRevealFullPii ? selectedEmp.bpjsTkNumber : maskSensitive(selectedEmp.bpjsTkNumber)}
                  </div>
                </div>
                <div>
                  <span className="text-[#7C4A3A]">Status PTKP:</span>
                  <div className="font-extrabold text-[#DC2626]">{selectedEmp.ptkp}</div>
                </div>
                <div>
                  <span className="text-[#7C4A3A]">Persetujuan UU PDP:</span>
                  <div className={`font-extrabold ${selectedEmp.pdpConsentAccepted ? 'text-[#15803D]' : 'text-[#C2410C]'}`}>
                    {selectedEmp.pdpConsentAccepted ? 'Disetujui' : 'Belum Opt-In'}
                  </div>
                </div>
                {canRevealFullPii && (
                  <>
                    <div>
                      <span className="text-[#7C4A3A]">Rekening ({selectedEmp.bankName}):</span>
                      <div className="font-mono text-[11px] font-bold text-[#2B1210]">
                        {revealPii ? selectedEmp.bankAccount : maskSensitive(selectedEmp.bankAccount)}
                      </div>
                    </div>
                    <div>
                      <span className="text-[#7C4A3A]">Gaji + Tunj. Tetap:</span>
                      <div className="font-extrabold text-[#7F1D1D] tabular-nums">
                        {formatIDR(selectedEmp.baseSalary + selectedEmp.fixedAllowance)}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Effective-Dated Career Timeline */}
            <div className="space-y-2.5">
              <div className="text-xs font-extrabold text-[#7F1D1D]">Riwayat Karir (Effective-Dated)</div>
              {selectedHistories.length === 0 ? (
                <div className="text-xs text-[#7C4A3A]">Bergabung pada {formatDate(selectedEmp.joinDate)}.</div>
              ) : (
                <div className="space-y-2 border-l-2 border-[#F97316] pl-3.5">
                  {selectedHistories.map((h) => (
                    <div key={h.id} className="p-3 rounded-2xl bg-[#FFF7ED] border border-[#F4D7BC] text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold uppercase text-[10px] text-[#DC2626]">{h.eventType}</span>
                        <span className="font-mono text-[10px] text-[#7C4A3A]">{formatDate(h.effectiveDate)}</span>
                      </div>
                      <div className="font-extrabold text-[#7F1D1D]">
                        {h.previousPosition ? `${h.previousPosition} → ${h.newPosition}` : h.newPosition}
                      </div>
                      <div className="text-[11px] text-[#7C4A3A]">{h.note}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
