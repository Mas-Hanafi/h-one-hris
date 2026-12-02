import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Circle,
  FileSignature,
  MailCheck,
  ShieldPlus,
  Printer,
  Sparkles,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { updateEmployeeOnboardingProfile, updateOnboardingStep } from '../services/hrisService';
import { printContractPdf } from '../services/payrollEngine';
import type { Employee, PtkpStatus } from '../types/hris';

export const OnboardingPage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);

  const company = useLiveQuery(async () => (await db.companies.toArray())[0], []);
  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const checklists = useLiveQuery(() => db.onboardingChecklists.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [nik, setNik] = useState('');
  const [npwp, setNpwp] = useState('');
  const [bankName, setBankName] = useState('BCA');
  const [bankAccount, setBankAccount] = useState('');
  const [ptkp, setPtkp] = useState<PtkpStatus>('TK/0');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const empMap = new Map(employees.map((e) => [e.id, e]));

  const visibleChecklists = checklists.filter((c) => {
    const emp = empMap.get(c.employeeId);
    if (!emp) return false;
    if (session.role === 'employee') return c.employeeId === session.employeeId;
    if (session.role === 'manager') return emp.branchId === session.branchId;
    if (activeBranchFilter !== 'all') return emp.branchId === activeBranchFilter;
    return true;
  });

  const canEdit = session.role === 'hr_admin';

  const openProfileForm = (emp: Employee) => {
    setEditingEmpId(emp.id);
    setNik(emp.nik === 'BELUM DIISI' ? '' : emp.nik);
    setNpwp(emp.npwp === 'BELUM DIISI' ? '' : emp.npwp);
    setBankName(emp.bankName || 'BCA');
    setBankAccount(emp.bankAccount === 'BELUM DIISI' ? '' : emp.bankAccount);
    setPtkp(emp.ptkp);
    setFeedback(null);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmpId) return;
    try {
      await updateEmployeeOnboardingProfile({
        employeeId: editingEmpId,
        nik,
        npwp,
        bankName,
        bankAccount,
        ptkp,
        actorName: session.fullName,
        actorRole: session.role,
      });
      setEditingEmpId(null);
      setFeedback({ type: 'ok', text: 'Data identitas (NIK 16 digit, NPWP, Bank & PTKP) berhasil diverifikasi.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data identitas.',
      });
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#F97316]">
          Langkah 2/8 • Onboarding Otomatis
        </div>
        <h2 className="text-xl font-extrabold text-[#7F1D1D]">
          Kontrak, Akun Kerja, dan BPJS Disiapkan Otomatis
        </h2>
        <p className="text-xs text-[#7C4A3A]">
          Lengkapi verifikasi identitas (NIK/NPWP/Rekening) dan 3 pilar onboarding — begitu ketiganya aktif, sistem mengalokasikan saldo cuti tahunan 12 hari dan mengaktifkan karyawan di HRIS Core.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B]'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {visibleChecklists.length === 0 ? (
        <div className="p-10 rounded-[28px] m3-card text-center text-xs text-[#7C4A3A]">
          Tidak ada proses onboarding aktif dalam cakupan peran Anda saat ini.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleChecklists.map((cl) => {
            const emp = empMap.get(cl.employeeId);
            if (!emp) return null;
            const branch = branches.find((b) => b.id === emp.branchId);
            const bpjsDone = cl.bpjsKesRegistered && cl.bpjsTkRegistered;
            const completedSteps =
              (cl.contractSigned ? 1 : 0) + (cl.workAccountCreated ? 1 : 0) + (bpjsDone ? 1 : 0);
            const pct = Math.round((completedSteps / 3) * 100);
            const needsPii = !emp.profileCompleted || emp.nik === 'BELUM DIISI' || emp.bankAccount === 'BELUM DIISI';

            return (
              <div
                key={cl.id}
                className={`p-5 sm:p-6 rounded-[28px] border-2 space-y-4 transition-all ${
                  pct === 100
                    ? 'bg-[#FFFBF7] border-[#86EFAC]'
                    : 'bg-[#FFFBF7] border-[#FDBA74] shadow-[0_12px_28px_-14px_rgba(249,115,22,0.28)]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs text-[#DC2626] font-extrabold">{emp.employeeCode}</span>
                      <span className="font-extrabold text-base text-[#7F1D1D]">{emp.fullName}</span>
                      <span
                        className={`text-[10px] font-extrabold px-3 py-0.5 rounded-full uppercase ${
                          pct === 100
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : 'bg-[#FFE4C7] text-[#9A3412]'
                        }`}
                      >
                        {pct === 100 ? 'Siap Bekerja (Aktif)' : `Progres ${pct}%`}
                      </span>
                      {needsPii && (
                        <span className="text-[10px] font-extrabold px-3 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B]">
                          NIK / Rekening Belum Lengkap
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#7C4A3A] mt-0.5">
                      {emp.position} • {branch?.name ?? '-'} • {cl.contractType} • Saldo Cuti: {emp.annualLeaveBalance} hr
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openProfileForm(emp)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FFE4C7] hover:bg-[#FDBA74] text-xs font-extrabold text-[#7F1D1D] cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-[#DC2626]" />
                        {needsPii ? 'Lengkapi NIK & Rekening' : 'Edit NIK/PTKP'}
                      </button>
                    )}
                    {company && (
                      <button
                        type="button"
                        onClick={() => printContractPdf(emp, company, branch?.name ?? '-')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#7F1D1D] text-[#FFF7ED] hover:bg-[#991B1B] text-xs font-extrabold cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Cetak Kontrak {cl.contractType}
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Real PII Verification Form */}
                {editingEmpId === emp.id && (
                  <form
                    onSubmit={handleSaveProfile}
                    className="p-4 rounded-2xl bg-[#FFF7ED] border border-[#FDBA74] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs"
                  >
                    <input
                      required
                      maxLength={16}
                      value={nik}
                      onChange={(e) => setNik(e.target.value)}
                      placeholder="NIK KTP (16 digit)"
                      className="rounded-full bg-[#FFFBF7] border border-[#FDBA74] px-3.5 py-2 text-[#2B1210] font-mono"
                    />
                    <input
                      value={npwp}
                      onChange={(e) => setNpwp(e.target.value)}
                      placeholder="NPWP (opsional = NIK)"
                      className="rounded-full bg-[#FFFBF7] border border-[#FDBA74] px-3.5 py-2 text-[#2B1210] font-mono"
                    />
                    <select
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="rounded-full bg-[#FFFBF7] border border-[#FDBA74] px-3.5 py-2 text-[#2B1210]"
                    >
                      <option value="BCA">BCA</option>
                      <option value="Mandiri">Mandiri</option>
                      <option value="BRI">BRI</option>
                      <option value="BNI">BNI</option>
                      <option value="BSI">BSI</option>
                    </select>
                    <input
                      required
                      value={bankAccount}
                      onChange={(e) => setBankAccount(e.target.value)}
                      placeholder="No. Rekening Bank"
                      className="rounded-full bg-[#FFFBF7] border border-[#FDBA74] px-3.5 py-2 text-[#2B1210] font-mono"
                    />
                    <select
                      value={ptkp}
                      onChange={(e) => setPtkp(e.target.value as PtkpStatus)}
                      className="rounded-full bg-[#FFFBF7] border border-[#FDBA74] px-3.5 py-2 text-[#2B1210]"
                    >
                      {(['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3'] as PtkpStatus[]).map((p) => (
                        <option key={p} value={p}>
                          PTKP {p}
                        </option>
                      ))}
                    </select>
                    <div className="flex gap-1.5">
                      <button
                        type="submit"
                        className="flex-1 rounded-full bg-[#DC2626] text-white font-extrabold px-3 py-2 cursor-pointer"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingEmpId(null)}
                        className="rounded-full bg-[#FFE4C7] text-[#7F1D1D] font-bold px-3 py-2 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )}

                {/* Progress Bar */}
                <div className="h-2.5 rounded-full bg-[#FFE4C7] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#DC2626] via-[#F97316] to-[#FDBA74] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* 3 Pillars */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <button
                    disabled={!canEdit}
                    onClick={() =>
                      void updateOnboardingStep({
                        checklist: cl,
                        patch: {
                          contractSigned: !cl.contractSigned,
                          contractSignedAt: !cl.contractSigned ? new Date().toISOString() : null,
                        },
                        actorName: session.fullName,
                        actorRole: session.role,
                      })
                    }
                    className={`text-left p-4 rounded-2xl border-2 transition-all disabled:cursor-default cursor-pointer ${
                      cl.contractSigned
                        ? 'border-[#86EFAC] bg-[#DCFCE7]/55'
                        : 'border-[#F4D7BC] bg-[#FFF7ED] hover:border-[#DC2626]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#7C4A3A]">
                        KONTRAK ({cl.contractType})
                      </span>
                      {cl.contractSigned ? (
                        <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                      ) : (
                        <Circle className="w-4 h-4 text-[#C28D7B]" />
                      )}
                    </div>
                    <div className="mt-2 font-extrabold text-sm flex items-center gap-1.5">
                      <FileSignature className="w-4 h-4 text-[#DC2626]" />
                      <span className={cl.contractSigned ? 'text-[#15803D]' : 'text-[#C2410C]'}>
                        {cl.contractSigned ? 'Ditandatangani' : 'Klik untuk Tandatangani'}
                      </span>
                    </div>
                  </button>

                  <button
                    disabled={!canEdit}
                    onClick={() =>
                      void updateOnboardingStep({
                        checklist: cl,
                        patch: { workAccountCreated: !cl.workAccountCreated },
                        actorName: session.fullName,
                        actorRole: session.role,
                      })
                    }
                    className={`text-left p-4 rounded-2xl border-2 transition-all disabled:cursor-default cursor-pointer ${
                      cl.workAccountCreated
                        ? 'border-[#86EFAC] bg-[#DCFCE7]/55'
                        : 'border-[#F4D7BC] bg-[#FFF7ED] hover:border-[#DC2626]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#7C4A3A]">
                        AKUN KERJA
                      </span>
                      {cl.workAccountCreated ? (
                        <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                      ) : (
                        <Circle className="w-4 h-4 text-[#C28D7B]" />
                      )}
                    </div>
                    <div className="mt-2 font-extrabold text-sm flex items-center gap-1.5">
                      <MailCheck className="w-4 h-4 text-[#F97316]" />
                      <span className={cl.workAccountCreated ? 'text-[#15803D]' : 'text-[#C2410C]'}>
                        {cl.workAccountCreated ? 'Aktif' : 'Klik untuk Aktivasi'}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-[#7C4A3A] mt-1 truncate">{cl.workEmail}</div>
                  </button>

                  <button
                    disabled={!canEdit}
                    onClick={() =>
                      void updateOnboardingStep({
                        checklist: cl,
                        patch: {
                          bpjsKesRegistered: !bpjsDone,
                          bpjsTkRegistered: !bpjsDone,
                        },
                        actorName: session.fullName,
                        actorRole: session.role,
                      })
                    }
                    className={`text-left p-4 rounded-2xl border-2 transition-all disabled:cursor-default cursor-pointer ${
                      bpjsDone
                        ? 'border-[#86EFAC] bg-[#DCFCE7]/55'
                        : 'border-[#F97316] bg-[#FFE4C7]/65 hover:border-[#DC2626]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#7C4A3A]">
                        BPJS KES & TK
                      </span>
                      {bpjsDone ? (
                        <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                      ) : (
                        <Sparkles className="w-4 h-4 text-[#F97316]" />
                      )}
                    </div>
                    <div className="mt-2 font-extrabold text-sm flex items-center gap-1.5">
                      <ShieldPlus className="w-4 h-4 text-[#DC2626]" />
                      <span className={bpjsDone ? 'text-[#15803D]' : 'text-[#9A3412]'}>
                        {bpjsDone ? 'Terdaftar' : 'Klik Daftarkan BPJS'}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#7C4A3A] mt-1">
                      {bpjsDone ? `Saldo cuti ${emp.annualLeaveBalance} hari aktif` : 'Auto-grant 12 hari cuti saat 3 pilar selesai'}
                    </div>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
