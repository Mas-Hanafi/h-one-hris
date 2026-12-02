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
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#34D399]">
          Langkah 2/8 • Onboarding Otomatis
        </div>
        <h2 className="text-xl font-extrabold text-white">
          Kontrak, Akun Kerja, dan BPJS Disiapkan Otomatis
        </h2>
        <p className="text-xs text-[#9E9BC7]">
          Lengkapi verifikasi identitas (NIK/NPWP/Rekening) dan 3 pilar onboarding — begitu ketiganya aktif, sistem mengalokasikan saldo cuti tahunan 12 hari (kebijakan perusahaan) dan mengaktifkan karyawan di HRIS Core.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-[#34D399]/15 border border-[#34D399]/40 text-[#34D399]'
              : 'bg-[#FB7185]/15 border border-[#FB7185]/40 text-[#FB7185]'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {visibleChecklists.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#15132B] border border-[#272350] text-center text-xs text-[#9E9BC7]">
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
                className={`p-5 rounded-2xl border-2 space-y-4 transition-all ${
                  pct === 100
                    ? 'bg-[#15132B] border-[#34D399]/60'
                    : 'bg-[#171434] border-[#7C72FF]/60 shadow-[0_0_24px_rgba(124,114,255,0.12)]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs text-[#7C72FF] font-bold">{emp.employeeCode}</span>
                      <span className="font-extrabold text-base text-white">{emp.fullName}</span>
                      <span
                        className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase ${
                          pct === 100
                            ? 'bg-[#34D399]/20 text-[#34D399]'
                            : 'bg-[#7C72FF]/20 text-[#B4AEFF]'
                        }`}
                      >
                        {pct === 100 ? 'Siap Bekerja (Aktif)' : `Progres ${pct}%`}
                      </span>
                      {needsPii && (
                        <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#F59E0B]/20 text-[#FBBF24]">
                          NIK / Rekening Belum Lengkap
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#9E9BC7] mt-0.5">
                      {emp.position} • {branch?.name ?? '-'} • {cl.contractType} • Saldo Cuti: {emp.annualLeaveBalance} hr
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openProfileForm(emp)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1C1938] border border-[#2C2857] hover:border-[#34D399] text-xs font-bold text-[#34D399] cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        {needsPii ? 'Lengkapi NIK & Rekening' : 'Edit NIK/PTKP'}
                      </button>
                    )}
                    {company && (
                      <button
                        type="button"
                        onClick={() => printContractPdf(emp, company, branch?.name ?? '-')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D0C1D] border border-[#2C2857] hover:border-[#7C72FF] text-xs font-bold text-white cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-[#7C72FF]" />
                        Cetak Kontrak {cl.contractType}
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Real PII Verification Form */}
                {editingEmpId === emp.id && (
                  <form
                    onSubmit={handleSaveProfile}
                    className="p-4 rounded-xl bg-[#0D0C1D] border border-[#7C72FF]/50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs"
                  >
                    <input
                      required
                      maxLength={16}
                      value={nik}
                      onChange={(e) => setNik(e.target.value)}
                      placeholder="NIK KTP (16 digit)"
                      className="rounded-lg bg-[#15132B] border border-[#2C2857] px-2.5 py-2 text-white font-mono"
                    />
                    <input
                      value={npwp}
                      onChange={(e) => setNpwp(e.target.value)}
                      placeholder="NPWP (opsional = NIK)"
                      className="rounded-lg bg-[#15132B] border border-[#2C2857] px-2.5 py-2 text-white font-mono"
                    />
                    <select
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="rounded-lg bg-[#15132B] border border-[#2C2857] px-2.5 py-2 text-white"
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
                      className="rounded-lg bg-[#15132B] border border-[#2C2857] px-2.5 py-2 text-white font-mono"
                    />
                    <select
                      value={ptkp}
                      onChange={(e) => setPtkp(e.target.value as PtkpStatus)}
                      className="rounded-lg bg-[#15132B] border border-[#2C2857] px-2.5 py-2 text-white"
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
                        className="flex-1 rounded-lg bg-[#34D399] text-[#0D0C1D] font-extrabold px-3 py-2 cursor-pointer"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingEmpId(null)}
                        className="rounded-lg bg-white/10 text-white font-bold px-2.5 py-2 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )}

                {/* Progress Bar */}
                <div className="h-2 rounded-full bg-[#0D0C1D] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7C72FF] to-[#34D399] transition-all duration-300"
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
                    className={`text-left p-4 rounded-xl border-2 transition-all disabled:cursor-default cursor-pointer ${
                      cl.contractSigned
                        ? 'border-[#34D399] bg-[#34D399]/10'
                        : 'border-[#2C2857] bg-[#0D0C1D] hover:border-[#7C72FF]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C88B8]">
                        KONTRAK ({cl.contractType})
                      </span>
                      {cl.contractSigned ? (
                        <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
                      ) : (
                        <Circle className="w-4 h-4 text-[#6D6996]" />
                      )}
                    </div>
                    <div className="mt-2 font-extrabold text-sm flex items-center gap-1.5 text-white">
                      <FileSignature className="w-4 h-4 text-[#34D399]" />
                      <span className={cl.contractSigned ? 'text-[#34D399]' : 'text-[#FBBF24]'}>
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
                    className={`text-left p-4 rounded-xl border-2 transition-all disabled:cursor-default cursor-pointer ${
                      cl.workAccountCreated
                        ? 'border-[#34D399] bg-[#34D399]/10'
                        : 'border-[#2C2857] bg-[#0D0C1D] hover:border-[#7C72FF]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C88B8]">
                        AKUN KERJA
                      </span>
                      {cl.workAccountCreated ? (
                        <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
                      ) : (
                        <Circle className="w-4 h-4 text-[#6D6996]" />
                      )}
                    </div>
                    <div className="mt-2 font-extrabold text-sm flex items-center gap-1.5">
                      <MailCheck className="w-4 h-4 text-[#34D399]" />
                      <span className={cl.workAccountCreated ? 'text-[#34D399]' : 'text-[#FBBF24]'}>
                        {cl.workAccountCreated ? 'Aktif' : 'Klik untuk Aktivasi'}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-[#8C88B8] mt-1 truncate">{cl.workEmail}</div>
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
                    className={`text-left p-4 rounded-xl border-2 transition-all disabled:cursor-default cursor-pointer ${
                      bpjsDone
                        ? 'border-[#34D399] bg-[#34D399]/10'
                        : 'border-[#F59E0B]/60 bg-[#F59E0B]/10 hover:border-[#34D399]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C88B8]">
                        BPJS KES & TK
                      </span>
                      {bpjsDone ? (
                        <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
                      ) : (
                        <Sparkles className="w-4 h-4 text-[#FBBF24]" />
                      )}
                    </div>
                    <div className="mt-2 font-extrabold text-sm flex items-center gap-1.5">
                      <ShieldPlus className="w-4 h-4 text-[#34D399]" />
                      <span className={bpjsDone ? 'text-[#34D399]' : 'text-[#FBBF24]'}>
                        {bpjsDone ? 'Terdaftar' : 'Klik Daftarkan BPJS'}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#9E9BC7] mt-1">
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
