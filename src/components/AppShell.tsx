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
  hr_admin: { label: 'HR Admin', style: 'bg-[#7C72FF]/20 text-[#B4AEFF] border-[#7C72FF]/40' },
  manager: { label: 'Manager', style: 'bg-[#34D399]/15 text-[#34D399] border-[#34D399]/35' },
  employee: { label: 'Karyawan ESS', style: 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35' },
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const session = useAuthStore((s) => s.session);
  const logout = useAuthStore((s) => s.logout);
  const activeBranchFilter = useAuthStore((s) => s.activeBranchFilter);
  const setActiveBranchFilter = useAuthStore((s) => s.setActiveBranchFilter);

  const company = useLiveQuery(async () => (await db.companies.toArray())[0], []);
  const branches = useLiveQuery(() => db.branches.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const leaveRequests = useLiveQuery(() => db.leaveRequests.toArray(), []) ?? [];
  const overtimeRequests = useLiveQuery(() => db.overtimeRequests.toArray(), []) ?? [];
  const mutationRequests = useLiveQuery(() => db.mutationRequests.toArray(), []) ?? [];
  const onboardingChecklists = useLiveQuery(() => db.onboardingChecklists.toArray(), []) ?? [];

  const empBranchMap = useMemo(() => new Map(employees.map((e) => [e.id, e.branchId])), [employees]);

  // Strict RBAC scoping for all nav badges (zero cross-branch or cross-employee leaks)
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
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#0D0C1D] text-[#F5F4FF] hris-grid-bg">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#131127]/95 backdrop-blur border-r border-[#272350] z-30">
        {/* Brand */}
        <div className="px-5 py-4 border-b border-[#272350] space-y-1.5">
          <div className="flex items-center gap-2">
            <img src="/logo-hone-light.png" alt="H ONE" className="h-6 w-auto object-contain select-none" />
            <span className="px-2 py-0.5 rounded-md bg-[#7C72FF] text-white font-extrabold text-[10px] tracking-wider uppercase">
              HRIS
            </span>
          </div>
          <div className="text-[10px] font-semibold tracking-wide text-[#8C88B8] uppercase">
            {isNeonHrisConfigured ? 'Neon Cloud • ID 2026' : 'Single Source HR • ID 2026'}
          </div>
          <a
            href="https://h-one-pos.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[10px] font-bold text-[#34D399] hover:underline"
          >
            <span>H One Suite: Buka H One POS</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>

        {/* Branch Scope Filter (HR Admin only) */}
        {session.role === 'hr_admin' && (
          <div className="p-3 border-b border-[#272350] bg-[#181533]">
            <label className="text-[10px] font-bold uppercase tracking-wider text-[#8C88B8] flex items-center gap-1 mb-1.5">
              <Building2 className="w-3 h-3 text-[#7C72FF]" />
              Filter Cabang (Multi-Outlet)
            </label>
            <select
              value={activeBranchFilter}
              onChange={(e) => setActiveBranchFilter(e.target.value)}
              className="w-full text-xs font-semibold bg-[#0D0C1D] border border-[#2C2857] text-[#F5F4FF] rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-[#7C72FF]/50"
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

        {/* Nav Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-[#7C72FF] text-white shadow-[0_0_20px_rgba(124,114,255,0.35)]'
                      : 'text-[#A9A5D1] hover:bg-[#1E1B3E] hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {item.step ? (
                    <span className="w-4 h-4 rounded-full bg-white/15 text-[10px] font-extrabold flex items-center justify-center shrink-0">
                      {item.step}
                    </span>
                  ) : (
                    <Icon className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-[#34D399] text-[#0D0C1D] tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        {/* Authenticated Session Footer (Switch role requires PIN verification via Login Gate) */}
        <div className="p-3 border-t border-[#272350] bg-[#161330] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white truncate">{session.fullName}</div>
              <div className="text-[10px] text-[#8C88B8] truncate">{session.position}</div>
            </div>
            <span
              title={session.authMode === 'server_verified' ? 'Sesi terverifikasi server (HMAC-SHA256)' : 'Mode PIN Offline'}
              className="p-1.5 rounded-lg bg-[#34D399]/15 text-[#34D399] shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
            </span>
          </div>
          <button
            onClick={logout}
            className="w-full py-2 px-3 rounded-xl bg-[#0D0C1D] border border-[#2C2857] hover:border-[#7C72FF] text-[11px] font-bold text-[#D7D4F5] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <UserCog className="w-3.5 h-3.5 text-[#7C72FF]" />
            <span>Ganti Peran / Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col lg:pl-64 min-h-screen">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-[#131127]/90 backdrop-blur border-b border-[#272350] px-3 sm:px-6 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-xl hover:bg-white/10 text-white"
              aria-label="Buka Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden flex items-center gap-1.5">
              <img src="/logo-hone-light.png" alt="H ONE" className="h-5 w-auto object-contain" />
              <span className="px-1.5 py-0.5 rounded bg-[#7C72FF] text-white font-extrabold text-[9px] tracking-wider">
                HRIS
              </span>
            </div>
            <div className="hidden lg:flex items-center gap-2.5">
              <h1 className="font-extrabold text-sm text-white">
                {visibleNav.find((n) => (n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to)))?.label ?? 'H One HRIS'}
              </h1>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#1C1938] border border-[#2C2857] text-[#9E9BC7]">
                {company?.name ?? 'PT H One Coffee & Eatery Group'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${ROLE_BADGE[session.role].style}`}>
              {ROLE_BADGE[session.role].label}
            </span>
            <button
              onClick={logout}
              className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-[#1C1938] border border-[#2C2857] text-[#D7D4F5] hover:border-[#7C72FF] transition-colors cursor-pointer"
            >
              Keluar
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-28 lg:pb-10 max-w-[1540px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#131127]/95 backdrop-blur border-t border-[#272350] px-1 py-1.5 grid grid-cols-5 gap-1">
        {mobileBottomNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-bold ${
                  isActive ? 'text-[#7C72FF] bg-[#7C72FF]/15' : 'text-[#8C88B8]'
                }`
              }
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span className="truncate">{item.short}</span>
              {item.badge && item.badge > 0 ? (
                <span className="absolute top-1 right-3 min-w-[15px] h-4 px-1 rounded-full bg-[#34D399] text-[#0D0C1D] text-[9px] font-extrabold flex items-center justify-center">
                  {item.badge}
                </span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-[1px]" onClick={() => setDrawerOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-[#131127] border-r border-[#272350] h-full flex flex-col z-10">
            <div className="px-4 py-3.5 border-b border-[#272350] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <img src="/logo-hone-light.png" alt="H ONE" className="h-5 w-auto" />
                <span className="px-1.5 py-0.5 rounded bg-[#7C72FF] text-white font-extrabold text-[10px]">HRIS</span>
              </div>
              <button onClick={() => setDrawerOpen(false)} className="p-1.5 rounded-lg hover:bg-white/10" aria-label="Tutup Menu">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 border-b border-[#272350] bg-[#181533] space-y-2">
              <div className="text-xs font-extrabold">{session.fullName}</div>
              <div className="text-[10px] text-[#8C88B8]">{session.position}</div>
              <button
                onClick={() => {
                  setDrawerOpen(false);
                  logout();
                }}
                className="w-full py-1.5 rounded-lg bg-[#0D0C1D] border border-[#2C2857] text-[11px] font-bold text-[#D7D4F5]"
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
                      `flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold ${
                        isActive ? 'bg-[#7C72FF] text-white' : 'text-[#A9A5D1] hover:bg-[#1E1B3E]'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#34D399] text-[#0D0C1D] text-[10px] font-extrabold">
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
