import React, { useEffect, useState } from 'react';
import { ShieldCheck, Users, Smartphone, ArrowRight, Sparkles, Lock, AlertTriangle, Mail } from 'lucide-react';
import { prewarmNeonApi } from '../lib/neonClient';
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
  const loginWithEmailPin = useAuthStore((s) => s.loginWithEmailPin);

  const [loginMode, setLoginMode] = useState<'role' | 'email'>('role');
  const [selectedRole, setSelectedRole] = useState<HrisRole>('hr_admin');
  const [pin, setPin] = useState(DEMO_ACCOUNTS.hr_admin.demoPin);
  const [customEmail, setCustomEmail] = useState('teguh.prakoso@hone-demo.id');
  const [customPin, setCustomPin] = useState('5555');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    prewarmNeonApi();
  }, []);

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
    const res =
      loginMode === 'role'
        ? await loginWithPin(selectedRole, pin)
        : await loginWithEmailPin(customEmail, customPin);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Gagal masuk. Periksa kredensial Anda.');
    }
  };

  return (
    <div className="min-h-screen m3-surface-bg flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="max-w-4xl w-full space-y-6">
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
            Autentikasi multi-user berbasis Lakebase Postgres (scrypt + HMAC-SHA256) dengan sinkronisasi lintas perangkat dan RBAC ketat sesuai UU PDP.
          </p>

          {/* Material You Mode Switcher */}
          <div className="inline-flex gap-1 p-1 rounded-full bg-[#FFE4C7]/80 border border-[#FDBA74]">
            <button
              type="button"
              onClick={() => {
                setLoginMode('role');
                setError(null);
              }}
              className={`px-4 py-1.5 rounded-full text-xs font-extrabold cursor-pointer transition-all ${
                loginMode === 'role' ? 'bg-[#DC2626] text-white shadow-sm' : 'text-[#7F1D1D]'
              }`}
            >
              Pilih Peran Cepat
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMode('email');
                setError(null);
              }}
              className={`px-4 py-1.5 rounded-full text-xs font-extrabold cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                loginMode === 'email' ? 'bg-[#DC2626] text-white shadow-sm' : 'text-[#7F1D1D]'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              Login Email Karyawan
            </button>
          </div>
        </div>

        {loginMode === 'role' ? (
          <>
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

            <form
              onSubmit={handleSubmit}
              className="p-5 sm:p-6 rounded-[28px] bg-[#FFFBF7] border-2 border-[#FDBA74] flex flex-col sm:flex-row sm:items-end justify-between gap-4 shadow-[0_14px_34px_-16px_rgba(127,29,29,0.2)]"
            >
              <div className="flex-1 space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  Verifikasi Akses RBAC (Lakebase Postgres Auth)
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
          </>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="max-w-lg mx-auto w-full p-6 rounded-[28px] bg-[#FFFBF7] border-2 border-[#FDBA74] space-y-4 shadow-[0_14px_34px_-16px_rgba(127,29,29,0.2)]"
          >
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Login Multi-User Karyawan (Postgres Auth)
              </div>
              <h2 className="text-base font-extrabold text-[#7F1D1D] mt-1">Masuk dengan Email Kerja & PIN</h2>
              <p className="text-xs text-[#7C4A3A] mt-0.5">
                Mendukung seluruh akun karyawan terdaftar (termasuk karyawan baru hasil Hire dengan PIN awal <span className="font-mono font-bold text-[#DC2626]">1234</span>).
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-2xl bg-[#FEE2E2] border border-[#FECACA] text-xs font-bold text-[#991B1B] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">Email Kerja Karyawan</label>
                <input
                  type="email"
                  required
                  value={customEmail}
                  onChange={(e) => setCustomEmail(e.target.value)}
                  placeholder="nama.karyawan@hone-demo.id"
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-4 py-2.5 text-xs font-semibold text-[#2B1210] focus:outline-none focus:ring-2 focus:ring-[#DC2626]/40"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#7C4A3A] block mb-1">PIN Pribadi</label>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  value={customPin}
                  onChange={(e) => setCustomPin(e.target.value)}
                  placeholder="Minimal 4 digit..."
                  className="w-full rounded-full bg-[#FFF7ED] border border-[#FDBA74] px-4 py-2.5 text-sm font-mono tracking-widest text-[#7F1D1D] focus:outline-none focus:ring-2 focus:ring-[#DC2626]/40"
                />
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#FFF7ED] border border-[#F4D7BC] text-[11px] text-[#7C4A3A] space-y-1">
              <div className="font-extrabold text-[#7F1D1D]">Contoh Akun Karyawan Lain:</div>
              <div>• Citra Permata: <span className="font-mono">citra.permata@hone-demo.id</span> (PIN <strong className="text-[#DC2626]">4444</strong>)</div>
              <div>• Teguh Prakoso: <span className="font-mono">teguh.prakoso@hone-demo.id</span> (PIN <strong className="text-[#DC2626]">5555</strong>)</div>
              <div>• Nirmala Sari: <span className="font-mono">nirmala.sari@hone-demo.id</span> (PIN <strong className="text-[#DC2626]">6666</strong>)</div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-full bg-[#DC2626] text-white text-xs font-extrabold hover:bg-[#B91C1C] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <span>{loading ? 'Memverifikasi...' : 'Masuk dengan Email & PIN'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}

        <div className="text-center text-[11px] text-[#7C4A3A]">
          Bagian dari <strong className="text-[#7F1D1D]">H One Business Suite</strong> • Kepatuhan PP 58/2023, PMK 168/2023, PP 35/2021, BPJS 2026 & UU PDP No. 27/2022.
        </div>
      </div>
    </div>
  );
};
