import React, { useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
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
  Shield,
  Menu,
  X,
  Building2,
  UserCog,
  ExternalLink,
  Lock,
} from 'lucide-react';
import { db } from '../db/dexie';
import { isNeonHrisConfigured } from '../lib/neonClient';
import { useAuthStore } from '../store/useAuthStore';
import type { HrisRole } from '../types/hris';

const ROLE_BADGE: Record<HrisRole, { label: string; style: string }> = {
  hr_admin: { label: 'HR Admin', style: 'bg-[#DC2626] text-white border-[#DC2626]' },
  manager: { label: 'Manager', style: 'bg-[#F97316] text-white border-[#F97316]' },
  employee: { label: 'Karyawan ESS', style: 'bg-[#FFE4C7] text-[#7F1D1D] border-[#FDBA74]' },
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const session = useAuthStore((s) => s.session);
  const logout = useAuthStore((s) => s.logout);
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);
  const setActiveBranchFilter = useAuthStore((s) => s.setActiveBranchFilter);
  const cloudSyncing = useAuthStore((s) => s.cloudSyncing);

  const shellData = useLiveQuery(async () => {
    const [companies, branches, employees, leaveRequests, overtimeRequests, mutationRequests, onboardingChecklists] =
      await Promise.all([
        db.companies.toArray(),
        db.branches.toArray(),
        db.employees.toArray(),
        db.leaveRequests.where('status').equals('pending').toArray(),
        db.overtimeRequests.where('status').equals('pending').toArray(),
        db.mutationRequests.where('status').equals('pending').toArray(),
        db.onboardingChecklists.toArray(),
      ]);
    return {
      company: companies[0],
      branches,
      employees,
      leaveRequests,
      overtimeRequests,
      mutationRequests,
      onboardingChecklists,
    };
  }, []);

  const company = shellData?.company;
  const branches = shellData?.branches ?? [];
  const employees = shellData?.employees ?? [];
  const leaveRequests = shellData?.leaveRequests ?? [];
  const overtimeRequests = shellData?.overtimeRequests ?? [];
  const mutationRequests = shellData?.mutationRequests ?? [];
  const onboardingChecklists = shellData?.onboardingChecklists ?? [];

  const empBranchMap = useMemo(() => new Map(employees.map((e) => [e.id, e.branchId])), [employees]);

  // Strict RBAC scoping for all nav badges
  const scopedBadges = useMemo(() => {
    if (!session) return { onboarding: 0, leaveOvertime: 0, mutations: 0 };

    const inScope = (employeeId: string, branchId?: string) => {
      if (session.role === 'employee') return employeeId === session.employeeId;
      const bId = branchId ?? empBranchMap.get(employeeId);
      if (session.role === 'manager') return bId === session.branchId;
      if (activeBranchFilter !== 'all') return bId === activeBranchFilter;
      return true;
    };

    const onboarding = onboardingChecklists.filter(
      (c) => !c.completedAt && inScope(c.employeeId)
    ).length;
    const pendingLeaves = leaveRequests.filter(
      (r) => r.status === 'pending' && inScope(r.employeeId, r.branchId)
    ).length;
    const pendingOvertimes = overtimeRequests.filter(
      (r) => r.status === 'pending' && inScope(r.employeeId, r.branchId)
    ).length;
    const mutations = mutationRequests.filter(
      (m) => m.status === 'pending' && inScope(m.employeeId, m.currentBranchId)
    ).length;

    return {
      onboarding,
      leaveOvertime: pendingLeaves + pendingOvertimes,
      mutations,
    };
  }, [session, activeBranchFilter, empBranchMap, onboardingChecklists, leaveRequests, overtimeRequests, mutationRequests]);

  if (!session) return null;

  const allNavItems: Array<{
    to: string;
    step?: string;
    label: string;
    short: string;
    icon: React.FC<{ className?: string }>;
    roles: HrisRole[];
    badge?: number;
  }> = [
    { to: '/', label: 'HRIS Core Hub', short: 'Core', icon: Database, roles: ['hr_admin', 'manager', 'employee'] },
    { to: '/recruitment', step: '1', label: 'Rekrutmen ATS', short: 'Rekrut', icon: UserPlus, roles: ['hr_admin', 'manager'] },
    { to: '/onboarding', step: '2', label: 'Onboarding', short: 'Onboard', icon: ClipboardCheck, roles: ['hr_admin', 'manager', 'employee'], badge: scopedBadges.onboarding },
    { to: '/attendance', step: '3', label: 'Absensi GPS', short: 'Absensi', icon: Clock, roles: ['hr_admin', 'manager', 'employee'] },
    { to: '/leave', step: '4', label: 'Cuti & Lembur', short: 'Cuti', icon: CalendarOff, roles: ['hr_admin', 'manager', 'employee'], badge: scopedBadges.leaveOvertime },
    { to: '/kpi', step: '5', label: 'KPI & Penilaian', short: 'KPI', icon: BarChart3, roles: ['hr_admin', 'manager', 'employee'] },
    { to: '/mutations', step: '6', label: 'Mutasi & Promosi', short: 'Mutasi', icon: ArrowUpDown, roles: ['hr_admin', 'manager', 'employee'], badge: scopedBadges.mutations },
    { to: '/payroll', step: '7', label: session.role === 'employee' ? 'Slip Gaji Saya' : 'Payroll 2026', short: 'Payroll', icon: Wallet, roles: ['hr_admin', 'employee'] },
    { to: '/offboarding', step: '8', label: 'Offboarding', short: 'Exit', icon: LogOut, roles: ['hr_admin', 'manager', 'employee'] },
    { to: '/settings', label: 'Audit UU PDP & Setting', short: 'Audit', icon: Shield, roles: ['hr_admin'] },
  ];

  const visibleNav = allNavItems.filter((item) => item.roles.includes(session.role));

  const mobileBottomNav = visibleNav
    .filter((n) =>
      session.role === 'employee'
        ? ['/', '/attendance', '/leave', '/kpi', '/payroll'].includes(n.to)
        : session.role === 'manager'
        ? ['/', '/onboarding', '/attendance', '/leave', '/kpi'].includes(n.to)
        : ['/', '/onboarding', '/attendance', '/leave', '/payroll'].includes(n.to)
    )
    .slice(0, 5);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row m3-surface-bg text-[#2B1210]">
      {/* Desktop Material You Navigation Drawer */}
      <aside className="hidden lg:flex lg:flex-col lg:w-68 lg:fixed lg:inset-y-0 bg-[#FFF2E4]/95 backdrop-blur border-r border-[#F4D7BC] z-30">
        {/* Brand */}
        <div className="px-5 py-4 border-b border-[#F4D7BC] space-y-1.5">
          <div className="flex items-center gap-2">
            <img src="/logo-hone-dark.png" alt="H ONE" className="h-6 w-auto object-contain select-none" />
            <span className="px-2.5 py-0.5 rounded-full bg-[#DC2626] text-white font-extrabold text-[10px] tracking-wider uppercase">
              HRIS
            </span>
          </div>
          <div className="text-[10px] font-bold tracking-wide text-[#7C4A3A] uppercase">
            {isNeonHrisConfigured ? 'Neon Cloud • ID 2026' : 'Single Source HR • ID 2026'}
          </div>
          <a
            href="https://h-one-pos.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#F97316] hover:text-[#DC2626] transition-colors"
          >
            <span>H One Suite: Buka H One POS</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>

        {/* Branch Scope Filter (HR Admin only) */}
        {session.role === 'hr_admin' && (
          <div className="p-3.5 border-b border-[#F4D7BC] bg-[#FFE4C7]/45">
            <label className="text-[10px] font-extrabold uppercase tracking-wider text-[#7F1D1D] flex items-center gap-1.5 mb-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#DC2626]" />
              Filter Cabang (Multi-Outlet)
            </label>
            <select
              value={activeBranchFilter}
              onChange={(e) => setActiveBranchFilter(e.target.value)}
              className="w-full text-xs font-bold bg-[#FFFBF7] border border-[#FDBA74] text-[#2B1210] rounded-full px-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-[#DC2626]/35"
            >
              <option value="all">Semua Cabang ({branches.length})</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Nav Links — M3 Stadium Active Pill */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3.5 py-2.5 rounded-full text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-[#DC2626] text-white shadow-[0_6px_16px_-6px_rgba(220,38,38,0.5)]'
                      : 'text-[#6B3E2E] hover:bg-[#FFE4C7] hover:text-[#7F1D1D]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="flex items-center gap-2.5 min-w-0">
                      {item.step ? (
                        <span
                          className={`w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center shrink-0 ${
                            isActive ? 'bg-white/25 text-white' : 'bg-[#FFE4C7] text-[#7F1D1D]'
                          }`}
                        >
                          {item.step}
                        </span>
                      ) : (
                        <Icon className="w-4 h-4 shrink-0" />
                      )}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full tabular-nums ${
                          isActive ? 'bg-[#FFF7ED] text-[#7F1D1D]' : 'bg-[#F97316] text-white'
                        }`}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Authenticated Session Footer */}
        <div className="p-3.5 border-t border-[#F4D7BC] bg-[#FFE4C7]/55 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[#7F1D1D] truncate">{session.fullName}</div>
              <div className="text-[10px] text-[#7C4A3A] font-medium truncate">{session.position}</div>
            </div>
            <span
              title={session.authMode === 'server_verified' ? 'Sesi terverifikasi server (HMAC-SHA256)' : 'Mode PIN Offline'}
              className="p-1.5 rounded-full bg-[#FDBA74]/50 text-[#7F1D1D] shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
            </span>
          </div>
          <button
            onClick={logout}
            className="w-full py-2 px-3 rounded-full bg-[#FFFBF7] border border-[#FDBA74] hover:bg-[#FFE4C7] text-[11px] font-extrabold text-[#7F1D1D] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <UserCog className="w-3.5 h-3.5 text-[#DC2626]" />
            <span>Ganti Peran / Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col lg:pl-68 min-h-screen">
        {/* Top App Bar (Material You Surface) */}
        <header className="sticky top-0 z-20 bg-[#FFF7ED]/90 backdrop-blur border-b border-[#F4D7BC] px-3 sm:px-6 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-full hover:bg-[#FFE4C7] text-[#7F1D1D]"
              aria-label="Buka Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden flex items-center gap-1.5">
              <img src="/logo-hone-dark.png" alt="H ONE" className="h-5 w-auto object-contain" />
              <span className="px-2 py-0.5 rounded-full bg-[#DC2626] text-white font-extrabold text-[9px] tracking-wider">
                HRIS
              </span>
            </div>
            <div className="hidden lg:flex items-center gap-2.5">
              <h1 className="font-extrabold text-base text-[#7F1D1D]">
                {visibleNav.find((n) => (n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to)))?.label ?? 'H One HRIS'}
              </h1>
              <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-[#FFE4C7] text-[#7F1D1D]">
                {company?.name ?? 'PT H One Nusantara'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cloudSyncing && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#FFE4C7] text-[#7F1D1D]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F97316] animate-pulse" />
                Sinkron Cloud...
              </span>
            )}
            <span className={`text-[11px] font-extrabold px-3 py-1 rounded-full border ${ROLE_BADGE[session.role].style}`}>
              {ROLE_BADGE[session.role].label}
            </span>
            <button
              onClick={logout}
              className="text-[11px] font-extrabold px-3.5 py-1.5 rounded-full bg-[#FFFBF7] border border-[#FDBA74] text-[#7F1D1D] hover:bg-[#FFE4C7] transition-colors cursor-pointer"
            >
              Keluar
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-28 lg:pb-10 max-w-[1540px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Material You Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FFF2E4]/95 backdrop-blur border-t border-[#F4D7BC] px-2 py-1.5 grid grid-cols-5 gap-1">
        {mobileBottomNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className="relative flex flex-col items-center justify-center py-1 text-[10px] font-bold"
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`px-3.5 py-1 rounded-full transition-colors mb-0.5 ${
                      isActive ? 'bg-[#FDBA74]/70 text-[#7F1D1D]' : 'text-[#7C4A3A]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                  <span className={`truncate ${isActive ? 'text-[#7F1D1D] font-extrabold' : 'text-[#7C4A3A]'}`}>
                    {item.short}
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute top-0.5 right-3 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[9px] font-extrabold flex items-center justify-center">
                      {item.badge}
                    </span>
                  ) : null}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-[#7F1D1D]/30 backdrop-blur-[2px]" onClick={() => setDrawerOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-[#FFF2E4] border-r border-[#F4D7BC] h-full flex flex-col z-10 shadow-2xl rounded-r-[28px]">
            <div className="px-4 py-4 border-b border-[#F4D7BC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <img src="/logo-hone-dark.png" alt="H ONE" className="h-5 w-auto" />
                <span className="px-2 py-0.5 rounded-full bg-[#DC2626] text-white font-extrabold text-[10px]">HRIS</span>
              </div>
              <button onClick={() => setDrawerOpen(false)} className="p-1.5 rounded-full hover:bg-[#FFE4C7] text-[#7F1D1D]" aria-label="Tutup Menu">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-[#F4D7BC] bg-[#FFE4C7]/60 space-y-2">
              <div className="text-xs font-extrabold text-[#7F1D1D]">{session.fullName}</div>
              <div className="text-[10px] text-[#7C4A3A]">{session.position}</div>
              <button
                onClick={() => {
                  setDrawerOpen(false);
                  logout();
                }}
                className="w-full py-2 rounded-full bg-[#FFFBF7] border border-[#FDBA74] text-[11px] font-extrabold text-[#7F1D1D]"
              >
                Ganti Peran / Keluar
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-3.5 py-2.5 rounded-full text-xs font-bold ${
                        isActive ? 'bg-[#DC2626] text-white' : 'text-[#6B3E2E] hover:bg-[#FFE4C7]'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#F97316] text-white text-[10px] font-extrabold">
                        {item.badge}
                      </span>
                    ) : null}
                  </NavLink>
                );
              })}
            </nav>
          </div>
        </div>
      )}
    </div>
  );
};
