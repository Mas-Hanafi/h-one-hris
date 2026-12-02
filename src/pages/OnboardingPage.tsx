import React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Circle, FileSignature, MailCheck, ShieldPlus, Printer, Sparkles } from 'lucide-react';
import { db } from '../db/dexie';
import { useAuthStore } from '../store/useAuthStore';
import { updateOnboardingStep } from '../services/hrisService';
import { printContractPdf } from '../services/payrollEngine';

export const OnboardingPage: React.FC = () => {
  const session = useAuthStore((s) => s.session)!;

  const company = useLiveQuery(async () => (await db.companies.toArray())[0], []);
  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const checklists = useLiveQuery(() => db.onboardingChecklists.orderBy('createdAt').reverse().toArray(), []) ?? [];

  const visibleChecklists =
    session.role === 'employee'
      ? checklists.filter((c) => c.employeeId === session.employeeId)
      : checklists;

  const canEdit = session.role === 'hr_admin';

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
          Lengkapi 3 pilar onboarding di bawah — begitu ketiganya aktif, sistem otomatis memberi saldo cuti 12 hari dan mengaktifkan karyawan di HRIS Core.
        </p>
      </div>

      {visibleChecklists.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#15132B] border border-[#272350] text-center text-xs text-[#9E9BC7]">
          Tidak ada proses onboarding aktif untuk peran Anda saat ini.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleChecklists.map((cl) => {
            const emp = employees.find((e) => e.id === cl.employeeId);
            if (!emp) return null;
            const branch = branches.find((b) => b.id === emp.branchId);
            const bpjsDone = cl.bpjsKesRegistered && cl.bpjsTkRegistered;
            const completedSteps =
              (cl.contractSigned ? 1 : 0) + (cl.workAccountCreated ? 1 : 0) + (bpjsDone ? 1 : 0);
            const pct = Math.round((completedSteps / 3) * 100);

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
                    <div className="flex items-center gap-2">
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
                    </div>
                    <div className="text-xs text-[#9E9BC7] mt-0.5">
                      {emp.position} • {branch?.name ?? '-'} • {cl.contractType}
                    </div>
                  </div>

                  {company && (
                    <button
                      onClick={() => printContractPdf(emp, company, branch?.name ?? '-')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D0C1D] border border-[#2C2857] hover:border-[#7C72FF] text-xs font-bold text-white self-start cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#7C72FF]" />
                      Cetak Kontrak {cl.contractType}
                    </button>
                  )}
                </div>

                {/* Progress Bar */}
                <div className="h-2 rounded-full bg-[#0D0C1D] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7C72FF] to-[#34D399] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* 3 Pillars matching the bottom cards in the infographic! */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Pillar 1: Kontrak */}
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

                  {/* Pillar 2: Akun Kerja */}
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

                  {/* Pillar 3: BPJS */}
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
                      {bpjsDone ? `Saldo cuti 12 hari aktif` : 'Auto-grant 12 hari cuti saat selesai'}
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
