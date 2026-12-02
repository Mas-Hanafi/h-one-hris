import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { LogOut, CheckCircle2, Circle, Printer, AlertTriangle, Lock } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { initiateOffboarding, updateOffboardingChecklist } from '../services/hrisService';
import { printPaklaringPdf } from '../services/payrollEngine';
import { formatDate, formatIDR, todayYmd } from '../lib/format';
import type { OffboardingExitType } from '../types/hris';

const EXIT_TYPE_LABELS: Record<OffboardingExitType, string> = {
  resign: 'Resign Sukarela (Prorata + Sisa Cuti)',
  pkwt_end: 'Habis Kontrak PKWT (+ Uang Kompensasi PP 35/2021)',
  termination_efficiency: 'PHK Efisiensi (+ Pesangon 0,5x & UPMK PP 35/2021)',
};

export const OffboardingPage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);
  const isHr = session.role === 'hr_admin';

  const company = useLiveQuery(async () => (await db.companies.toArray())[0], []);
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const cases = useLiveQuery(() => db.offboardingCases.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const empMap = useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const hrHeadName =
    employees.find((e) => e.role === 'hr_admin')?.fullName ?? session.fullName;

  const activeEmps = employees.filter((e) => {
    if (e.status !== 'active') return false;
    if (session.role === 'employee') return e.id === session.employeeId;
    if (session.role === 'manager') return e.branchId === session.branchId;
    if (activeBranchFilter !== 'all') return e.branchId === activeBranchFilter;
    return true;
  });

  const visibleCases = cases.filter((c) => {
    const emp = empMap.get(c.employeeId);
    const bId = c.branchId ?? emp?.branchId;
    if (session.role === 'employee') return c.employeeId === session.employeeId;
    if (session.role === 'manager') return bId === session.branchId;
    if (activeBranchFilter !== 'all') return bId === activeBranchFilter;
    return true;
  });

  const [targetEmpId, setTargetEmpId] = useState('');
  const [exitType, setExitType] = useState<OffboardingExitType>('resign');
  const [lastDate, setLastDate] = useState(todayYmd());
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleInitiate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const emp = activeEmps.find((x) => x.id === (targetEmpId || activeEmps[0]?.id));
    if (!emp || !reason.trim()) return;
    try {
      await initiateOffboarding({
        employee: emp,
        lastWorkingDate: lastDate,
        exitType: session.role === 'employee' ? 'resign' : exitType,
        reason: reason.trim(),
        actorName: session.fullName,
        actorRole: session.role,
      });
      setReason('');
      setNotice({ type: 'ok', text: `Proses offboarding untuk ${emp.fullName} berhasil dimulai.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gagal memulai offboarding.' });
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626]">
          Langkah 8/8 • Offboarding & Exit (PP No. 35/2021)
        </div>
        <h2 className="text-xl font-extrabold text-[#7F1D1D]">Pengajuan Resign, Kompensasi Akhir & Surat Paklaring</h2>
        <p className="text-xs text-[#7C4A3A]">
          Otomatis menghitung gaji prorata hari kerja aktual, encashment sisa cuti (berbasis upah tetap), Uang Kompensasi PKWT / Pesangon & UPMK, checklist exit, hingga Paklaring resmi.
        </p>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B]'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form
          onSubmit={handleInitiate}
          className="p-5 rounded-[28px] m3-card space-y-3 self-start"
        >
          <h3 className="font-extrabold text-sm text-[#7F1D1D] flex items-center gap-1.5">
            <LogOut className="w-4 h-4 text-[#DC2626]" />
            Ajukan Resign / Offboarding
          </h3>
          <div>
            <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Karyawan</label>
            <select
              value={targetEmpId || activeEmps[0]?.id || ''}
              onChange={(e) => setTargetEmpId(e.target.value)}
              className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
            >
              {activeEmps.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} ({e.position} • {e.employmentType})
                </option>
              ))}
            </select>
          </div>
          {session.role !== 'employee' && (
            <div>
              <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Jenis Exit (PP 35/2021)</label>
              <select
                value={exitType}
                onChange={(e) => setExitType(e.target.value as OffboardingExitType)}
                className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
              >
                {(Object.keys(EXIT_TYPE_LABELS) as OffboardingExitType[]).map((key) => (
                  <option key={key} value={key}>
                    {EXIT_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Hari Kerja Terakhir</label>
            <input
              type="date"
              value={lastDate}
              onChange={(e) => setLastDate(e.target.value)}
              className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Alasan Exit / Resign</label>
            <textarea
              required
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Mis. Melanjutkan pendidikan / kontrak PKWT selesai..."
              className="w-full rounded-2xl bg-[#FFF7ED] border border-[#FDBA74] px-3.5 py-2 text-xs text-[#2B1210]"
            />
          </div>
          <button
            type="submit"
            disabled={activeEmps.length === 0}
            className="w-full py-2.5 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer shadow-sm"
          >
            Mulai Proses Offboarding
          </button>
        </form>

        <div className="lg:col-span-2 space-y-4">
          {visibleCases.length === 0 ? (
            <div className="p-10 rounded-[28px] m3-card text-center text-xs text-[#7C4A3A]">
              <AlertTriangle className="w-7 h-7 mx-auto text-[#F97316] opacity-70 mb-2" />
              Belum ada pengajuan offboarding/resign. Anda dapat memulai pengajuan melalui formulir pengajuan.
            </div>
          ) : (
            visibleCases.map((oc) => {
              const emp = empMap.get(oc.employeeId);
              const isCompleted = oc.status === 'completed';
              const extraComp = (oc.pkwtCompensationPay ?? 0) + (oc.severancePay ?? 0);
              return (
                <div key={oc.id} className="p-5 rounded-[28px] m3-card space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-base text-[#7F1D1D]">{oc.employeeName}</div>
                      <div className="text-xs text-[#7C4A3A]">
                        {oc.position} • Hari terakhir: {formatDate(oc.lastWorkingDate)}
                        {oc.exitType ? ` • ${oc.exitType.toUpperCase()}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-[11px] font-extrabold uppercase ${
                        isCompleted
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#FFE4C7] text-[#9A3412]'
                      }`}
                    >
                      {isCompleted ? 'Exit Selesai (Terkunci)' : 'Dalam Proses'}
                    </span>
                  </div>

                  {/* Final Pay Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-3 rounded-2xl bg-[#FFF7ED] border border-[#F4D7BC]">
                      <div className="text-[10px] text-[#7C4A3A]">Gaji Prorata</div>
                      <div className="font-extrabold text-[#2B1210] tabular-nums mt-1">{formatIDR(oc.proratedFinalSalary)}</div>
                    </div>
                    <div className="p-3 rounded-2xl bg-[#FFF7ED] border border-[#F4D7BC]">
                      <div className="text-[10px] text-[#7C4A3A]">Sisa Cuti ({oc.remainingLeaveDays} hr)</div>
                      <div className="font-extrabold text-[#2B1210] tabular-nums mt-1">{formatIDR(oc.leaveEncashmentPay)}</div>
                    </div>
                    <div className="p-3 rounded-2xl bg-[#FFF7ED] border border-[#F4D7BC]">
                      <div className="text-[10px] text-[#7C4A3A]">Kompensasi / Pesangon</div>
                      <div className="font-extrabold text-[#2B1210] tabular-nums mt-1">{formatIDR(extraComp)}</div>
                    </div>
                    <div className="p-3 rounded-2xl bg-[#7F1D1D] text-[#FFF7ED]">
                      <div className="text-[10px] text-[#FFE4C7]">Total Final Pay</div>
                      <div className="font-extrabold text-[#FDBA74] tabular-nums mt-1">
                        {formatIDR(oc.totalFinalPay)}
                      </div>
                    </div>
                  </div>

                  {/* Exit Checklist */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        { key: 'assetReturned', label: 'Pengembalian Aset', checked: oc.assetReturned },
                        { key: 'accountRevoked', label: 'Revoke Akun Kerja', checked: oc.accountRevoked },
                        { key: 'exitInterviewDone', label: 'Exit Interview', checked: oc.exitInterviewDone },
                      ] as const
                    ).map((step) => (
                      <button
                        key={step.key}
                        disabled={!isHr || isCompleted}
                        onClick={() => {
                          const willComplete =
                            !step.checked &&
                            (step.key === 'assetReturned' ? true : oc.assetReturned) &&
                            (step.key === 'accountRevoked' ? true : oc.accountRevoked) &&
                            (step.key === 'exitInterviewDone' ? true : oc.exitInterviewDone);
                          if (
                            willComplete &&
                            !window.confirm(
                              `Selesaikan offboarding ${oc.employeeName}? Status akan dikunci menjadi Exited, akun dicabut, dan sisa cuti di-encash.`
                            )
                          ) {
                            return;
                          }
                          void updateOffboardingChecklist({
                            offCase: oc,
                            patch: { [step.key]: !step.checked },
                            actorName: session.fullName,
                            actorRole: session.role,
                          });
                        }}
                        className={`p-3 rounded-2xl border-2 text-left text-xs font-extrabold flex items-center justify-between cursor-pointer disabled:cursor-default ${
                          step.checked
                            ? 'border-[#86EFAC] bg-[#DCFCE7]/60 text-[#15803D]'
                            : 'border-[#F4D7BC] bg-[#FFF7ED] text-[#7C4A3A]'
                        }`}
                      >
                        <span>{step.label}</span>
                        {step.checked ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                      </button>
                    ))}
                  </div>

                  {emp && company && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      {!isCompleted ? (
                        <span className="text-[11px] text-[#7C4A3A] inline-flex items-center gap-1">
                          <Lock className="w-3.5 h-3.5" />
                          Selesaikan 3 checklist exit untuk menerbitkan Paklaring resmi.
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#15803D] font-bold">
                          Exit selesai — Paklaring siap diterbitkan.
                        </span>
                      )}
                      <button
                        disabled={!isCompleted}
                        onClick={() => printPaklaringPdf(emp, company, oc.lastWorkingDate, hrHeadName)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#7F1D1D] text-[#FFF7ED] text-xs font-extrabold hover:bg-[#991B1B] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Cetak Surat Paklaring PDF
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
