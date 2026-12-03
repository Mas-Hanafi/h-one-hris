import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { seedHrisDatabaseIfEmpty } from './db/seed';
import { isNeonHrisRealtimeConfigured } from './lib/neonClient';
import { useAuthStore } from './store/useAuthStore';
import { LoginGate } from './components/LoginGate';
import { AppShell } from './components/AppShell';
import {
  RealtimeAttendanceContext,
  type RealtimeAttendanceStatus,
} from './context/realtimeAttendanceContext';

const RealtimeAttendanceBridge = lazy(() => import('./components/RealtimeAttendanceProvider'));
const HrisCorePage = lazy(() => import('./pages/HrisCorePage').then((m) => ({ default: m.HrisCorePage })));
const RecruitmentPage = lazy(() => import('./pages/RecruitmentPage').then((m) => ({ default: m.RecruitmentPage })));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const AttendancePage = lazy(() => import('./pages/AttendancePage').then((m) => ({ default: m.AttendancePage })));
const LeaveOvertimePage = lazy(() => import('./pages/LeaveOvertimePage').then((m) => ({ default: m.LeaveOvertimePage })));
const KpiPage = lazy(() => import('./pages/KpiPage').then((m) => ({ default: m.KpiPage })));
const MutationsPage = lazy(() => import('./pages/MutationsPage').then((m) => ({ default: m.MutationsPage })));
const PayrollPage = lazy(() => import('./pages/PayrollPage').then((m) => ({ default: m.PayrollPage })));
const OffboardingPage = lazy(() => import('./pages/OffboardingPage').then((m) => ({ default: m.OffboardingPage })));
const SettingsAuditPage = lazy(() => import('./pages/SettingsAuditPage').then((m) => ({ default: m.SettingsAuditPage })));

const RouteFallback: React.FC = () => (
  <div className="p-8 rounded-[28px] m3-card flex items-center justify-center gap-2.5 text-xs font-bold text-[#7C4A3A]">
    <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] animate-pulse" />
    <span>Memuat modul HRIS...</span>
  </div>
);

export const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  const session = useAuthStore((s) => s.session);
  const [rtStatus, setRtStatus] = useState<RealtimeAttendanceStatus>({
    mode: isNeonHrisRealtimeConfigured ? 'connecting' : 'disabled',
    count: null,
  });

  useEffect(() => {
    seedHrisDatabaseIfEmpty()
      .catch((err) => console.error('Failed to seed H One HRIS DB:', err))
      .finally(() => setReady(true));
  }, []);

  // Idle-prefetch dashboard chunk on LoginGate so post-login render is instantaneous
  useEffect(() => {
    if (!ready || session) return;
    const timer = setTimeout(() => {
      void import('./pages/HrisCorePage');
    }, 350);
    return () => clearTimeout(timer);
  }, [ready, session]);

  if (!ready) {
    return (
      <div className="min-h-screen m3-surface-bg flex flex-col items-center justify-center gap-3">
        <div className="flex items-center gap-2.5 animate-pulse">
          <img src="/logo-hone-dark.png" alt="H ONE" className="h-9 w-auto object-contain" />
          <span className="px-3 py-1 rounded-full bg-[#DC2626] text-white font-extrabold text-xs tracking-wider">
            HRIS
          </span>
        </div>
        <div className="text-xs font-bold text-[#7C4A3A]">Menyiapkan H One HRIS Core Database...</div>
      </div>
    );
  }

  if (!session) {
    return <LoginGate />;
  }

  return (
    <RealtimeAttendanceContext.Provider value={rtStatus}>
      <Suspense fallback={null}>
        <RealtimeAttendanceBridge onStatus={setRtStatus} />
      </Suspense>
      <BrowserRouter>
        <AppShell>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<HrisCorePage />} />
              <Route
                path="/recruitment"
                element={session.role === 'employee' ? <Navigate to="/" replace /> : <RecruitmentPage />}
              />
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/leave" element={<LeaveOvertimePage />} />
              <Route path="/kpi" element={<KpiPage />} />
              <Route path="/mutations" element={<MutationsPage />} />
              <Route
                path="/payroll"
                element={session.role === 'manager' ? <Navigate to="/" replace /> : <PayrollPage />}
              />
              <Route path="/offboarding" element={<OffboardingPage />} />
              <Route
                path="/settings"
                element={session.role !== 'hr_admin' ? <Navigate to="/" replace /> : <SettingsAuditPage />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AppShell>
      </BrowserRouter>
    </RealtimeAttendanceContext.Provider>
  );
};

export default App;
