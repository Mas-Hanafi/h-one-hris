import React, { useState } from 'react';
import { ShieldCheck, Users, Smartphone, ArrowRight, Sparkles, Lock, AlertTriangle } from 'lucide-react';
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
    desc: 'Akses penuh ke HRIS Core, Rekrutmen ATS, Onboarding otomatis, Payroll PPh 21 TER & Pasal 17 Des, BPJS 2026, serta Audit Log UU PDP.',
    highlights: ['Run Payroll TER/Pasal 17 & THR', 'Export CSV Bank + e-Bupot 21', 'Approve Mutasi & Offboarding PP 35/2021'],
    icon: ShieldCheck,
    accent: 'border-[#7C72FF] bg-[#7C72FF]/10',
  },
  {
    role: 'manager',
    title: 'Manager Cabang',
    badge: 'Branch Scope',
    desc: 'Kelola tim cabang Kemang: setujui cuti & lembur bawahan (anti self-approval), beri skor KPI berbobot, dan ajukan promosi ke HR.',
    highlights: ['Approval Cuti & Lembur Tim Kemang', 'Penilaian KPI & Rekomendasi Bonus', 'Usulan Promosi / Mutasi Cabang'],
    icon: Users,
    accent: 'border-[#34D399] bg-[#34D399]/10',
  },
  {
    role: 'employee',
    title: 'Karyawan (Mobile ESS)',
    badge: 'Self-Service',
    desc: 'Pengalaman Mobile-First ESS: absensi GPS Geofencing + selfie UU PDP, ajukan cuti/lembur, cek skor KPI, dan unduh slip gaji pribadi.',
    highlights: ['Clock-in GPS + Selfie Opt-In UU PDP', 'Cek Saldo Cuti & Lembur Pribadi', 'Unduh Slip Gaji Pribadi PDF'],
    icon: Smartphone,
    accent: 'border-[#F59E0B] bg-[#F59E0B]/10',
  },
];

export const LoginGate: React.FC = () => {
  const loginWithPin = useAuthStore((s) => s.loginWithPin);
  const [selectedRole, setSelectedRole] = useState<HrisRole>('hr_admin');
  const [pin, setPin] = useState(DEMO_ACCOUNTS.hr_admin.demoPin);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedAccount = DEMO_ACCOUNTS[selectedRole];

  const handleSelectRole = (role: HrisRole) => {
    setSelectedRole(role);
    setPin(DEMO_ACCOUNTS[role].demoPin);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    const res = await loginWithPin(selectedRole, pin);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Gagal masuk. Periksa PIN Anda.');
    }
  };

  return (
    <div className="min-h-screen bg-[#0D0C1D] hris-grid-bg flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="max-w-4xl w-full space-y-6">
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
            Pilih peran dan verifikasi PIN untuk membuka sesi terautentikasi (HMAC-SHA256 Bearer Token + RBAC server-side) sesuai standar tata kelola perusahaan & UU PDP.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {ROLE_CARDS.map((card) => {
            const Icon = card.icon;
            const acc = DEMO_ACCOUNTS[card.role];
            const isSelected = selectedRole === card.role;
            return (
              <button
                key={card.role}
                type="button"
                onClick={() => handleSelectRole(card.role)}
                className={`text-left p-5 rounded-2xl border-2 transition-all flex flex-col justify-between gap-4 cursor-pointer ${
                  isSelected
                    ? `${card.accent} ring-2 ring-white/25 scale-[1.01]`
                    : 'border-[#272350] bg-[#15132B]/90 hover:border-[#7C72FF]/60'
                }`}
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
                      <strong className="text-white">{acc.fullName}</strong> • PIN Demo:{' '}
                      <span className="font-mono text-[#34D399] font-bold">{acc.demoPin}</span>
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
                  <span>{isSelected ? 'Peran Dipilih' : 'Pilih Peran'}</span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </button>
            );
          })}
        </div>

        {/* PIN Verification Bar */}
        <form
          onSubmit={handleSubmit}
          className="p-5 rounded-2xl bg-[#15132B] border border-[#7C72FF]/45 flex flex-col sm:flex-row sm:items-end justify-between gap-4 shadow-xl"
        >
          <div className="flex-1 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C72FF] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Verifikasi Akses RBAC (Server-Verified Session)
            </div>
            <div className="text-sm font-extrabold text-white">
              {selectedAccount.fullName} — <span className="text-[#9E9BC7] font-semibold">{selectedAccount.email}</span>
            </div>
            {error && (
              <div className="text-xs font-bold text-[#FB7185] flex items-center gap-1.5 pt-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-end gap-2.5">
            <div>
              <label htmlFor="hris-pin" className="text-[10px] font-bold uppercase text-[#9E9BC7] block mb-1">
                PIN Akses (Demo: {selectedAccount.demoPin})
              </label>
              <input
                id="hris-pin"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={12}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Masukkan PIN..."
                className="w-44 rounded-xl bg-[#0D0C1D] border border-[#2C2857] px-3.5 py-2.5 text-sm font-mono tracking-widest text-white focus:outline-none focus:ring-2 focus:ring-[#7C72FF]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-[#34D399] text-[#0D0C1D] text-xs font-extrabold hover:bg-[#2BC089] disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <span>{loading ? 'Memverifikasi...' : 'Masuk HRIS'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>

        <div className="text-center text-[11px] text-[#7D79A8]">
          Bagian dari <strong className="text-[#C7C4E8]">H One Business Suite</strong> • Kepatuhan PP 58/2023, PMK 168/2023, PP 35/2021, BPJS 2026 & UU PDP No. 27/2022.
        </div>
      </div>
    </div>
  );
};
