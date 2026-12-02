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
} from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { formatDate, formatIDR, maskSensitive, todayYmd } from '../lib/format';
import {
  fetchNeonHrAdvisor,
  isNeonHrisConfigured,
  type HrisAiAdvisorResponse,
} from '../lib/neonClient';
import { NeonAttendanceLiveBadge } from '../components/NeonAttendanceLiveBadge';
import type { Employee } from '../types/hris';

export const HrisCorePage: React.FC = () => {
  const navigate = useNavigate();
  const session = useAuthStore((s) => s.session)!;
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);

  const [search, setSearch] = useState('');
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [aiAdvisor, setAiAdvisor] = useState<HrisAiAdvisorResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const candidates = useLiveQuery(() => db.candidates.toArray(), []) ?? [];
  const onboardingList = useLiveQuery(() => db.onboardingChecklists.toArray(), []) ?? [];
  const attendanceToday = useLiveQuery(() => db.attendanceLogs.where('date').equals(todayYmd()).toArray(), []) ?? [];
  const leaveRequests = useLiveQuery(() => db.leaveRequests.toArray(), []) ?? [];
  const kpiReviews = useLiveQuery(() => db.kpiReviews.toArray(), []) ?? [];
  const mutationRequests = useLiveQuery(() => db.mutationRequests.toArray(), []) ?? [];
  const payrollRuns = useLiveQuery(() => db.payrollRuns.orderBy('period').reverse().toArray(), []) ?? [];
  const payrollItems = useLiveQuery(() => db.payrollItems.toArray(), []) ?? [];
  const offboardingCases = useLiveQuery(() => db.offboardingCases.toArray(), []) ?? [];
  const histories = useLiveQuery(() => db.employmentHistories.orderBy('effectiveDate').reverse().toArray(), []) ?? [];

  const branchMap = useMemo(() => new Map(branches.map((b) => [b.id, b])), [branches]);

  const scopedEmployees = useMemo(() => {
    let list = employees;
    if (session.role === 'employee') {
      list = list.filter((e) => e.id === session.employeeId);
    } else if (session.role === 'manager') {
      list = list.filter((e) => e.branchId === session.branchId);
    } else if (activeBranchFilter !== 'all') {
      list = list.filter((e) => e.branchId === activeBranchFilter);
    }
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.position.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q)
    );
  }, [employees, session, activeBranchFilter, search]);

  const myEmployee = employees.find((e) => e.id === session.employeeId);
  const myTodayAttendance = attendanceToday.find((a) => a.employeeId === session.employeeId);
  const myLatestPayslip = payrollItems.find((p) => p.employeeId === session.employeeId);

  const openCandidates = candidates.filter((c) => c.stage !== 'hired' && c.stage !== 'rejected').length;
  const activeOnboarding = onboardingList.filter((o) => !o.completedAt).length;
  const pendingLeaves = leaveRequests.filter((l) => l.status === 'pending').length;
  const pendingMutations = mutationRequests.filter((m) => m.status === 'pending').length;
  const latestRun = payrollRuns[0];

  const lifecycleTop = [
    { step: 1, title: 'Rekrutmen', sub: `${openCandidates} kandidat aktif`, to: '/recruitment', icon: UserPlus, hidden: session.role === 'employee' },
    { step: 2, title: 'Onboarding', sub: `${activeOnboarding} sedang proses`, to: '/onboarding', icon: ClipboardCheck, active: activeOnboarding > 0 },
    { step: 3, title: 'Absensi', sub: `${attendanceToday.length} clock-in hari ini`, to: '/attendance', icon: Clock },
    { step: 4, title: 'Cuti & Lembur', sub: `${pendingLeaves} hari menunggu`, to: '/leave', icon: CalendarOff },
  ];

  const lifecycleBottom = [
    { step: 5, title: 'KPI', sub: `${kpiReviews.length} penilaian selesai`, to: '/kpi', icon: BarChart3 },
    { step: 6, title: 'Mutasi', sub: `${pendingMutations} usulan promosi`, to: '/mutations', icon: ArrowUpDown },
    { step: 7, title: 'Payroll', sub: latestRun ? `Run ${latestRun.periodLabel}` : 'Siap dihitung', to: '/payroll', icon: Wallet, hidden: session.role === 'manager' },
    { step: 8, title: 'Offboarding', sub: `${offboardingCases.length} kasus exit`, to: '/offboarding', icon: LogOut },
  ];

  const selectedHistories = selectedEmp
    ? histories.filter((h) => h.employeeId === selectedEmp.id)
    : [];

  const handleRunHrAdvisor = async () => {
    if (!isNeonHrisConfigured || aiLoading) return;
    setAiLoading(true);
    try {
      const scored = employees.filter((e) => e.latestKpiScore);
      const avgKpi = Math.round(
        scored.reduce((s, e) => s + (e.latestKpiScore || 0), 0) / Math.max(1, scored.length)
      );
      const res = await fetchNeonHrAdvisor({
        activeEmployees: employees.filter((e) => e.status === 'active').length,
        onboardingCount: activeOnboarding,
        lateTodayCount: attendanceToday.filter((a) => a.status === 'late').length,
        pendingLeaves,
        avgKpiScore: avgKpi,
        latestPayrollTotal: latestRun?.totalTakeHomePay ?? 0,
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

  return (
    <div className="space-y-6">
      {/* Employee Self-Service Mobile-First Hero */}
      {session.role === 'employee' && myEmployee && (
        <div className="p-5 rounded-2xl bg-gradient-to-br from-[#1C1842] via-[#15132B] to-[#11192D] border border-[#7C72FF]/40 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#34D399]/15 text-[#34D399]">
                Employee Self-Service (ESS)
              </span>
              <h2 className="text-xl font-extrabold text-white mt-2">
                Halo, {myEmployee.fullName}
              </h2>
              <p className="text-xs text-[#9E9BC7]">
                {myEmployee.position} • {branchMap.get(myEmployee.branchId)?.name}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => navigate('/attendance')}
                className="px-4 py-2.5 rounded-xl bg-[#7C72FF] text-white text-xs font-extrabold hover:bg-[#6A5FF5] cursor-pointer"
              >
                {myTodayAttendance ? 'Lihat Absensi Hari Ini' : 'Clock-In GPS Sekarang'}
              </button>
              <button
                onClick={() => navigate('/leave')}
                className="px-4 py-2.5 rounded-xl bg-[#1C1938] border border-[#2C2857] text-white text-xs font-bold hover:border-[#7C72FF] cursor-pointer"
              >
                Ajukan Cuti / Lembur
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#0D0C1D]/70 border border-[#2C2857]">
              <div className="text-[10px] text-[#8C88B8] uppercase font-bold">Saldo Cuti</div>
              <div className="text-lg font-extrabold text-[#34D399] mt-1 tabular-nums">
                {myEmployee.annualLeaveBalance} hari
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0D0C1D]/70 border border-[#2C2857]">
              <div className="text-[10px] text-[#8C88B8] uppercase font-bold">Skor KPI</div>
              <div className="text-lg font-extrabold text-[#7C72FF] mt-1 tabular-nums">
                {myEmployee.latestKpiScore ?? '—'} {myEmployee.latestKpiGrade ? `(Grade ${myEmployee.latestKpiGrade})` : ''}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0D0C1D]/70 border border-[#2C2857]">
              <div className="text-[10px] text-[#8C88B8] uppercase font-bold">BPJS & Kontrak</div>
              <div className="text-sm font-extrabold text-[#34D399] mt-1.5">
                {myEmployee.bpjsRegistered ? 'TERDAFTAR' : 'PROSES'}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0D0C1D]/70 border border-[#2C2857]">
              <div className="text-[10px] text-[#8C88B8] uppercase font-bold">Slip Gaji Terakhir</div>
              <div className="text-sm font-extrabold text-white mt-1.5 tabular-nums">
                {myLatestPayslip ? formatIDR(myLatestPayslip.takeHomePay) : '—'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Visual Interactive 8-Step HRIS Flow + HRIS Core (Matching the Infographic!) */}
      <div className="p-4 sm:p-6 rounded-3xl bg-[#14122A]/95 border border-[#2B2659] space-y-5 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#8C88B8]">
              ALUR DATA HRIS — SATU SUMBER DATA KARYAWAN
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
              HRIS Core Command Center
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start">
            <NeonAttendanceLiveBadge />
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full bg-[#34D399]/15 text-[#34D399] border border-[#34D399]/30">
              <ShieldCheck className="w-3.5 h-3.5" />
              PPh 21 TER 2026 • BPJS • UU PDP
            </span>
          </div>
        </div>

        {/* Steps 1-4 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {lifecycleTop
            .filter((s) => !s.hidden)
            .map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.step}
                  onClick={() => navigate(s.to)}
                  className={`relative text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                    s.active
                      ? 'bg-[#1B193D] border-[#34D399] shadow-[0_0_24px_rgba(52,211,153,0.16)]'
                      : 'bg-[#1A1736] border-[#2C2857] hover:border-[#7C72FF]'
                  }`}
                >
                  <span
                    className={`absolute -top-2.5 -left-2 w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center ${
                      s.active ? 'bg-[#34D399] text-[#0D0C1D]' : 'bg-[#7C72FF] text-white'
                    }`}
                  >
                    {s.step}
                  </span>
                  <Icon className="w-4 h-4 text-[#B4AEFF] mb-2" />
                  <div className="font-extrabold text-sm text-white">{s.title}</div>
                  <div className="text-[11px] text-[#9E9BC7] mt-0.5">{s.sub}</div>
                </button>
              );
            })}
        </div>

        {/* Center Hub: HRIS Core Live Snapshot */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[#1E1B42] border border-[#7C72FF]/50 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-extrabold text-sm text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-[#7C72FF]" />
                HRIS Core
              </div>
              <div className="text-[11px] text-[#9E9BC7]">
                Satu sumber data karyawan — setiap perubahan di 8 modul otomatis sinkron di sini
              </div>
            </div>
            <span className="text-xs font-extrabold text-[#34D399] tabular-nums">
              {scopedEmployees.length} Karyawan
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { label: 'Profil', value: `${employees.filter((e) => e.profileCompleted).length}/${employees.length} TERISI`, ok: true },
              { label: 'Akun & BPJS', value: `${employees.filter((e) => e.bpjsRegistered).length} AKTIF`, ok: true },
              { label: 'Kehadiran Hari Ini', value: `${attendanceToday.length} hadir`, ok: attendanceToday.length > 0 },
              { label: 'Saldo Cuti Default', value: '12 hari / thn', ok: true },
              { label: 'Rata-rata KPI', value: `${Math.round(employees.filter((e) => e.latestKpiScore).reduce((s, e) => s + (e.latestKpiScore || 0), 0) / Math.max(1, employees.filter((e) => e.latestKpiScore).length))} / 100`, ok: true },
              { label: 'Cabang Aktif', value: `${branches.length} lokasi`, ok: true },
              { label: 'Slip Gaji Terbit', value: `${payrollItems.length} slip`, ok: payrollItems.length > 0 },
              { label: 'Exit / Alumni', value: `${employees.filter((e) => e.status === 'exited').length} orang`, ok: false },
            ].map((tile) => (
              <div
                key={tile.label}
                className={`p-3 rounded-xl bg-[#0F0E22] border text-center ${
                  tile.ok ? 'border-[#34D399]/35' : 'border-[#2C2857]'
                }`}
              >
                <div className="text-[11px] text-[#9E9BC7] font-semibold">{tile.label}</div>
                <div className={`text-xs font-extrabold mt-1 tabular-nums ${tile.ok ? 'text-[#34D399]' : 'text-[#8C88B8]'}`}>
                  {tile.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Steps 5-8 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {lifecycleBottom
            .filter((s) => !s.hidden)
            .map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.step}
                  onClick={() => navigate(s.to)}
                  className="relative text-left p-4 rounded-2xl bg-[#1A1736] border-2 border-[#2C2857] hover:border-[#7C72FF] transition-all cursor-pointer"
                >
                  <span className="absolute -top-2.5 -left-2 w-6 h-6 rounded-full bg-[#7C72FF] text-white text-[11px] font-extrabold flex items-center justify-center">
                    {s.step}
                  </span>
                  <Icon className="w-4 h-4 text-[#B4AEFF] mb-2" />
                  <div className="font-extrabold text-sm text-white">{s.title}</div>
                  <div className="text-[11px] text-[#9E9BC7] mt-0.5">{s.sub}</div>
                </button>
              );
            })}
        </div>
      </div>

      {/* Neon AI Gateway: AI People Analytics Advisor */}
      {isNeonHrisConfigured && session.role !== 'employee' && (
        <div className="p-5 rounded-2xl bg-gradient-to-r from-[#1D1846] to-[#15132B] border border-[#7C72FF]/40 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#7C72FF] text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-white">AI People Analytics Advisor (Neon AI Gateway)</h3>
                <p className="text-[11px] text-[#9E9BC7]">
                  Analisa otomatis kehadiran, beban cuti, skor KPI, dan tren payroll dari HRIS Core via Neon AI Gateway.
                </p>
              </div>
            </div>
            <button
              onClick={() => void handleRunHrAdvisor()}
              disabled={aiLoading}
              className="px-4 py-2 rounded-xl bg-[#7C72FF] text-white text-xs font-extrabold hover:bg-[#6A5FF5] disabled:opacity-60 self-start sm:self-auto shrink-0 cursor-pointer"
            >
              {aiLoading ? 'Menganalisa...' : 'Analisa People AI'}
            </button>
          </div>

          {aiAdvisor && (
            <div className="p-3.5 rounded-xl bg-[#0D0C1D]/80 border border-[#2C2857] text-xs space-y-2">
              {aiAdvisor.status === 'completed' ? (
                <>
                  <div className="text-[10px] font-mono text-[#34D399]">Model: {aiAdvisor.model}</div>
                  <div className="whitespace-pre-line text-[#E2E0FF] leading-relaxed">{aiAdvisor.insight}</div>
                </>
              ) : aiAdvisor.status === 'credits_required' ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[#D7D4F5]">
                  <span>
                    <strong className="text-[#34D399]">Neon AI Gateway Terhubung</strong> ({aiAdvisor.catalogCount} model ditemukan di katalog), namun akun belum memiliki AI Gateway credits.
                  </span>
                  {aiAdvisor.recoveryUrl && (
                    <a
                      href={aiAdvisor.recoveryUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7C72FF] text-white font-bold"
                    >
                      Tambah Credits
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ) : (
                <div className="text-[#FB7185]">{aiAdvisor.message || 'Gagal menghubungi Neon AI Gateway.'}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Employee Master Directory Table (Single Source of Truth) */}
      <div className="p-5 rounded-2xl bg-[#15132B] border border-[#272350] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-base text-white">Direktori Karyawan (HRIS Core)</h3>
            <p className="text-xs text-[#8C88B8]">
              Klik baris karyawan untuk membuka profil 360° (Kontrak, BPJS, Saldo Cuti, KPI, & Riwayat Karir Effective-Dated).
            </p>
          </div>
          {session.role !== 'employee' && (
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#8C88B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, ID, jabatan..."
                className="w-full rounded-xl bg-[#0D0C1D] border border-[#2C2857] pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#7C72FF]/50"
              />
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#272350] text-[#8C88B8]">
                <th className="py-2.5 pr-3">Karyawan</th>
                <th className="py-2.5 px-3">Jabatan & Cabang</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Kontrak / Akun / BPJS</th>
                <th className="py-2.5 px-3 text-center">Cuti</th>
                <th className="py-2.5 px-3 text-center">KPI</th>
                {session.role === 'hr_admin' && <th className="py-2.5 pl-3 text-right">Gaji Pokok</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#221E45]">
              {scopedEmployees.map((emp) => (
                <tr
                  key={emp.id}
                  onClick={() => setSelectedEmp(emp)}
                  className="hover:bg-[#1E1B3E]/70 cursor-pointer transition-colors"
                >
                  <td className="py-3 pr-3">
                    <div className="font-bold text-white">{emp.fullName}</div>
                    <div className="text-[10px] font-mono text-[#8C88B8]">
                      {emp.employeeCode} • {emp.ptkp} • {emp.employmentType}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-[#E2E0FF]">{emp.position}</div>
                    <div className="text-[10px] text-[#8C88B8]">
                      {branchMap.get(emp.branchId)?.name ?? '-'}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        emp.status === 'active'
                          ? 'bg-[#34D399]/15 text-[#34D399]'
                          : emp.status === 'onboarding'
                          ? 'bg-[#7C72FF]/20 text-[#B4AEFF]'
                          : emp.status === 'offboarding'
                          ? 'bg-[#F59E0B]/15 text-[#FBBF24]'
                          : 'bg-[#FB7185]/15 text-[#FB7185]'
                      }`}
                    >
                      {emp.status}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex gap-1 text-[10px] font-bold">
                      <span className={`px-1.5 py-0.5 rounded ${emp.contractSigned ? 'bg-[#34D399]/15 text-[#34D399]' : 'bg-white/5 text-[#8C88B8]'}`}>
                        Kontrak
                      </span>
                      <span className={`px-1.5 py-0.5 rounded ${emp.workAccountActive ? 'bg-[#34D399]/15 text-[#34D399]' : 'bg-white/5 text-[#8C88B8]'}`}>
                        Akun
                      </span>
                      <span className={`px-1.5 py-0.5 rounded ${emp.bpjsRegistered ? 'bg-[#34D399]/15 text-[#34D399]' : 'bg-[#F59E0B]/15 text-[#FBBF24]'}`}>
                        BPJS
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-center font-bold tabular-nums text-[#34D399]">
                    {emp.annualLeaveBalance} hr
                  </td>
                  <td className="py-3 px-3 text-center font-bold tabular-nums">
                    {emp.latestKpiScore ? `${emp.latestKpiScore} (${emp.latestKpiGrade})` : '—'}
                  </td>
                  {session.role === 'hr_admin' && (
                    <td className="py-3 pl-3 text-right font-extrabold tabular-nums text-white">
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
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex justify-end">
          <div className="w-full max-w-lg bg-[#14122A] border-l border-[#2C2857] h-full overflow-y-auto p-5 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#272350] pb-4">
              <div>
                <div className="text-[10px] font-mono text-[#7C72FF] font-bold">{selectedEmp.employeeCode} • {selectedEmp.employmentType}</div>
                <h3 className="text-lg font-extrabold text-white mt-0.5">{selectedEmp.fullName}</h3>
                <div className="text-xs text-[#9E9BC7]">
                  {selectedEmp.position} ({selectedEmp.grade}) • {branchMap.get(selectedEmp.branchId)?.name}
                </div>
              </div>
              <button onClick={() => setSelectedEmp(null)} className="p-1.5 rounded-xl hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 3-Pillar Onboarding Status */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'KONTRAK', val: selectedEmp.contractSigned ? 'Ditandatangani' : 'Belum', ok: selectedEmp.contractSigned },
                { label: 'AKUN KERJA', val: selectedEmp.workAccountActive ? 'Aktif' : 'Nonaktif', ok: selectedEmp.workAccountActive },
                { label: 'BPJS', val: selectedEmp.bpjsRegistered ? 'Terdaftar' : 'Proses', ok: selectedEmp.bpjsRegistered },
              ].map((p) => (
                <div
                  key={p.label}
                  className={`p-3 rounded-xl border ${
                    p.ok ? 'border-[#34D399]/50 bg-[#34D399]/10' : 'border-[#2C2857] bg-[#0D0C1D]'
                  }`}
                >
                  <div className="text-[9px] font-bold tracking-wider text-[#8C88B8]">{p.label}</div>
                  <div className={`text-xs font-extrabold mt-1 flex items-center gap-1 ${p.ok ? 'text-[#34D399]' : 'text-[#FBBF24]'}`}>
                    {p.ok && <CheckCircle2 className="w-3 h-3" />}
                    {p.val}
                  </div>
                </div>
              ))}
            </div>

            {/* Sensitive PII (Masked per UU PDP for non-HR) */}
            <div className="p-4 rounded-2xl bg-[#0D0C1D] border border-[#272350] space-y-2 text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C72FF] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                Data Identitas & Pajak (Terproteksi UU PDP)
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div><span className="text-[#8C88B8]">Email Kerja:</span><div className="font-mono text-[11px]">{selectedEmp.email}</div></div>
                <div><span className="text-[#8C88B8]">No. HP:</span><div className="font-mono text-[11px]">{selectedEmp.phone}</div></div>
                <div>
                  <span className="text-[#8C88B8]">NIK (KTP):</span>
                  <div className="font-mono text-[11px]">
                    {session.role === 'hr_admin' ? selectedEmp.nik : maskSensitive(selectedEmp.nik)}
                  </div>
                </div>
                <div>
                  <span className="text-[#8C88B8]">Status PTKP:</span>
                  <div className="font-bold text-[#34D399]">{selectedEmp.ptkp}</div>
                </div>
                <div><span className="text-[#8C88B8]">BPJS Kesehatan:</span><div className="font-mono text-[11px]">{selectedEmp.bpjsKesNumber}</div></div>
                <div><span className="text-[#8C88B8]">BPJS TK:</span><div className="font-mono text-[11px]">{selectedEmp.bpjsTkNumber}</div></div>
                {(session.role === 'hr_admin' || session.employeeId === selectedEmp.id) && (
                  <>
                    <div><span className="text-[#8C88B8]">Gaji Pokok:</span><div className="font-extrabold tabular-nums">{formatIDR(selectedEmp.baseSalary)}</div></div>
                    <div><span className="text-[#8C88B8]">Tunjangan Tetap:</span><div className="font-extrabold tabular-nums">{formatIDR(selectedEmp.fixedAllowance)}</div></div>
                  </>
                )}
              </div>
            </div>

            {/* Effective-Dated Career Timeline */}
            <div className="space-y-2.5">
              <div className="text-xs font-extrabold text-white">Riwayat Karir (Effective-Dated)</div>
              {selectedHistories.length === 0 ? (
                <div className="text-xs text-[#8C88B8]">Bergabung pada {formatDate(selectedEmp.joinDate)}.</div>
              ) : (
                <div className="space-y-2 border-l-2 border-[#7C72FF]/50 pl-3.5">
                  {selectedHistories.map((h) => (
                    <div key={h.id} className="p-3 rounded-xl bg-[#1A1736] border border-[#2C2857] text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold uppercase text-[10px] text-[#7C72FF]">{h.eventType}</span>
                        <span className="font-mono text-[10px] text-[#8C88B8]">{formatDate(h.effectiveDate)}</span>
                      </div>
                      <div className="font-bold text-white">
                        {h.previousPosition ? `${h.previousPosition} → ${h.newPosition}` : h.newPosition}
                      </div>
                      <div className="text-[11px] text-[#9E9BC7]">{h.note}</div>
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
