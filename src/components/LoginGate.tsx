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
  selectedBg: string;
  iconBg: string;
}> = [
  {
    role: 'hr_admin',
    title: 'HR Admin & Payroll',
    badge: 'Full Access',
    desc: 'Akses penuh ke HRIS Core, Rekrutmen ATS, Onboarding otomatis, Payroll PPh 21 TER & Pasal 17 Des, BPJS 2026, serta Audit Log UU PDP.',
    highlights: ['Run Payroll TER/Pasal 17 & THR', 'Export CSV Bank + e-Bupot 21', 'Approve Mutasi & Offboarding PP 35/2021'],
    icon: ShieldCheck,
    selectedBg: 'border-[#DC2626] bg-[#FFE4C7]/75 shadow-[0_12px_32px_-12px_rgba(220,38,38,0.28)]',
    iconBg: 'bg-[#DC2626] text-white',
  },
  {
    role: 'manager',
    title: 'Manager Cabang',
    badge: 'Branch Scope',
    desc: 'Kelola tim cabang Kemang: setujui cuti & lembur bawahan (anti self-approval), beri skor KPI berbobot, dan ajukan promosi ke HR.',
    highlights: ['Approval Cuti & Lembur Tim Kemang', 'Penilaian KPI & Rekomendasi Bonus', 'Usulan Promosi / Mutasi Cabang'],
    icon: Users,
    selectedBg: 'border-[#F97316] bg-[#FFE4C7]/75 shadow-[0_12px_32px_-12px_rgba(249,115,22,0.28)]',
    iconBg: 'bg-[#F97316] text-white',
  },
  {
    role: 'employee',
    title: 'Karyawan (Mobile ESS)',
    badge: 'Self-Service',
    desc: 'Pengalaman Mobile-First ESS: absensi GPS Geofencing + selfie UU PDP, ajukan cuti/lembur, cek skor KPI, dan unduh slip gaji pribadi.',
    highlights: ['Clock-in GPS + Selfie Opt-In UU PDP', 'Cek Saldo Cuti & Lembur Pribadi', 'Unduh Slip Gaji Pribadi PDF'],
    icon: Smartphone,
    selectedBg: 'border-[#7F1D1D] bg-[#FFE4C7]/75 shadow-[0_12px_32px_-12px_rgba(127,29,29,0.24)]',
    iconBg: 'bg-[#7F1D1D] text-[#FFF7ED]',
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
    <div className="min-h-screen m3-surface-bg flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="max-w-4xl w-full space-y-7">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2.5 justify-center px-4 py-2 rounded-full bg-[#FFE4C7]/70 border border-[#FDBA74]/60">
            <img src="/logo-hone-dark.png" alt="H ONE" className="h-7 w-auto object-contain" />
            <span className="px-2.5 py-0.5 rounded-full bg-[#DC2626] text-white font-extrabold text-xs tracking-wider">
              HRIS
            </span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#7F1D1D]">
            Satu database karyawan. <span className="text-[#DC2626]">Semua proses HR terhubung.</span>
          </h1>
          <p className="text-sm text-[#7C4A3A] max-w-2xl mx-auto">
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
                className={`text-left p-5 rounded-[28px] border-2 transition-all flex flex-col justify-between gap-4 cursor-pointer ${
                  isSelected
                    ? `${card.selectedBg} scale-[1.01]`
                    : 'border-[#F4D7BC] bg-[#FFFBF7] hover:border-[#FDBA74] hover:bg-[#FFF4E8]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${card.iconBg}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-[#FFE4C7] text-[#7F1D1D]">
                      {card.badge}
                    </span>
                  </div>
                  <div>
                    <div className="font-extrabold text-base text-[#7F1D1D]">{card.title}</div>
                    <div className="text-xs text-[#7C4A3A] mt-0.5">
                      <strong className="text-[#2B1210]">{acc.fullName}</strong> • PIN:{' '}
                      <span className="font-mono text-[#DC2626] font-extrabold">{acc.demoPin}</span>
                    </div>
                  </div>
                  <p className="text-xs text-[#6B3E2E] leading-relaxed">{card.desc}</p>
                  <ul className="space-y-1.5 pt-1">
                    {card.highlights.map((h) => (
                      <li key={h} className="text-[11px] text-[#7F1D1D] font-bold flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-[#F4D7BC] flex items-center justify-between text-xs font-extrabold text-[#7F1D1D]">
                  <span>{isSelected ? 'Peran Dipilih' : 'Pilih Peran'}</span>
                  <span className={`w-7 h-7 rounded-full flex items-center justify-center ${isSelected ? 'bg-[#DC2626] text-white' : 'bg-[#FFE4C7] text-[#7F1D1D]'}`}>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Material You Tonal PIN Verification Pill Bar */}
        <form
          onSubmit={handleSubmit}
          className="p-5 sm:p-6 rounded-[28px] bg-[#FFFBF7] border-2 border-[#FDBA74] flex flex-col sm:flex-row sm:items-end justify-between gap-4 shadow-[0_14px_34px_-16px_rgba(127,29,29,0.2)]"
        >
          <div className="flex-1 space-y-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Verifikasi Akses RBAC (Server-Verified Session)
            </div>
            <div className="text-sm font-extrabold text-[#7F1D1D]">
              {selectedAccount.fullName} — <span className="text-[#7C4A3A] font-semibold">{selectedAccount.email}</span>
            </div>
            {error && (
              <div className="text-xs font-bold text-[#DC2626] flex items-center gap-1.5 pt-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-end gap-2.5">
            <div>
              <label htmlFor="hris-pin" className="text-[10px] font-bold uppercase text-[#7C4A3A] block mb-1">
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
                className="w-44 rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-4 py-2.5 text-sm font-mono tracking-widest text-[#7F1D1D] focus:outline-none focus:ring-2 focus:ring-[#DC2626]/40"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-sm transition-colors"
            >
              <span>{loading ? 'Memverifikasi...' : 'Masuk HRIS'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>

        <div className="text-center text-[11px] text-[#7C4A3A]">
          Bagian dari <strong className="text-[#7F1D1D]">H One Business Suite</strong> • Kepatuhan PP 58/2023, PMK 168/2023, PP 35/2021, BPJS 2026 & UU PDP No. 27/2022.
        </div>
      </div>
    </div>
  );
};
