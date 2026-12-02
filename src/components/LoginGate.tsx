import React from 'react';
import { ShieldCheck, Users, Smartphone, ArrowRight, Sparkles } from 'lucide-react';
import { DEMO_ACCOUNTS, useAuthStore } from '../store/useAuthStore';
import type { HrisRole } from '../types/hris';

const ROLE_CARDS: Array<{
  role: HrisRole;
  title: string;
  badge: string;
  desc: string;
  highlights: string[];
  icon: React.FC<{ className?: string }>;
  accent: string;
}> = [
  {
    role: 'hr_admin',
    title: 'HR Admin & Payroll',
    badge: 'Full Access',
    desc: 'Akses penuh ke HRIS Core, Rekrutmen ATS, Onboarding otomatis, Payroll PPh 21 TER & BPJS 2026, serta Audit Log UU PDP.',
    highlights: ['Run Payroll TER 2026 & Export CSV', '1-Klik Hire → Auto-Onboarding', 'Approve Mutasi & Offboarding'],
    icon: ShieldCheck,
    accent: 'border-[#7C72FF] bg-[#7C72FF]/10',
  },
  {
    role: 'manager',
    title: 'Manager Cabang',
    badge: 'Team Scope',
    desc: 'Kelola tim cabang Kemang: setujui cuti & lembur, beri skor KPI berbobot, dan ajukan promosi karyawan ke HR.',
    highlights: ['Approval Cuti & Lembur Tim', 'Penilaian KPI & Rekomendasi Bonus', 'Usulan Promosi / Mutasi'],
    icon: Users,
    accent: 'border-[#34D399] bg-[#34D399]/10',
  },
  {
    role: 'employee',
    title: 'Karyawan (Mobile ESS)',
    badge: 'Self-Service',
    desc: 'Pengalaman Mobile-First ESS: absensi GPS Geofencing + selfie, ajukan cuti/lembur, cek skor KPI, dan unduh slip gaji sendiri.',
    highlights: ['Clock-in GPS + Selfie UU PDP', 'Cek Saldo Cuti 12 Hari', 'Unduh Slip Gaji Pribadi PDF'],
    icon: Smartphone,
    accent: 'border-[#F59E0B] bg-[#F59E0B]/10',
  },
];

export const LoginGate: React.FC = () => {
  const loginAsRole = useAuthStore((s) => s.loginAsRole);

  return (
    <div className="min-h-screen bg-[#0D0C1D] hris-grid-bg flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="max-w-4xl w-full space-y-8">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2.5 justify-center">
            <img src="/logo-hone-light.png" alt="H ONE" className="h-9 w-auto object-contain" />
            <span className="px-2.5 py-1 rounded-lg bg-[#7C72FF] text-white font-extrabold text-sm tracking-wider">
              HRIS
            </span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
            Satu database karyawan. <span className="text-[#7C72FF]">Semua proses HR terhubung.</span>
          </h1>
          <p className="text-sm text-[#9E9BC7] max-w-2xl mx-auto">
            Pilih peran demo di bawah untuk langsung menguji RBAC nyata lintas 8 tahapan siklus HR — mulai dari Rekrutmen ATS, Onboarding otomatis, Absensi GPS, hingga Payroll PPh 21 TER 2026.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {ROLE_CARDS.map((card) => {
            const Icon = card.icon;
            const acc = DEMO_ACCOUNTS[card.role];
            return (
              <button
                key={card.role}
                onClick={() => loginAsRole(card.role)}
                className={`text-left p-5 rounded-2xl border-2 ${card.accent} hover:scale-[1.01] transition-all flex flex-col justify-between gap-4 cursor-pointer`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-[#15132B] border border-[#2C2857] flex items-center justify-center text-white">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/10 text-white">
                      {card.badge}
                    </span>
                  </div>
                  <div>
                    <div className="font-extrabold text-base text-white">{card.title}</div>
                    <div className="text-xs text-[#9E9BC7] mt-0.5">
                      Masuk sebagai <strong className="text-white">{acc.fullName}</strong>
                    </div>
                  </div>
                  <p className="text-xs text-[#B8B5DC] leading-relaxed">{card.desc}</p>
                  <ul className="space-y-1.5 pt-1">
                    {card.highlights.map((h) => (
                      <li key={h} className="text-[11px] text-[#34D399] font-semibold flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 shrink-0" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs font-extrabold text-white">
                  <span>Masuk Demo</span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </button>
            );
          })}
        </div>

        <div className="text-center text-[11px] text-[#7D79A8]">
          Bagian dari <strong className="text-[#C7C4E8]">H One Business Suite</strong> (terintegrasi skema cabang dengan H One POS) • Kepatuhan PPh 21 TER, BPJS 2026 & UU PDP.
        </div>
      </div>
    </div>
  );
};
