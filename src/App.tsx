import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RealtimeProvider } from '@neon/realtime-react';
import { seedHrisDatabaseIfEmpty } from './db/seed';
import { hrisRealtimeClient } from './lib/neonClient';
import { useAuthStore } from './store/useAuthStore';
import { LoginGate } from './components/LoginGate';
import { AppShell } from './components/AppShell';
import { HrisCorePage } from './pages/HrisCorePage';
import { RecruitmentPage } from './pages/RecruitmentPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { AttendancePage } from './pages/AttendancePage';
import { LeaveOvertimePage } from './pages/LeaveOvertimePage';
import { KpiPage } from './pages/KpiPage';
import { MutationsPage } from './pages/MutationsPage';
import { PayrollPage } from './pages/PayrollPage';
import { OffboardingPage } from './pages/OffboardingPage';
import { SettingsAuditPage } from './pages/SettingsAuditPage';

export const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  const session = useAuthStore((s) => s.session);

  useEffect(() => {
    seedHrisDatabaseIfEmpty()
      .catch((err) => console.error('Failed to seed H One HRIS DB:', err))
      .finally(() => setReady(true));
  }, []);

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

  const appRoutes = (
    <BrowserRouter>
      <AppShell>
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
      </AppShell>
    </BrowserRouter>
  );

  if (hrisRealtimeClient) {
    return <RealtimeProvider client={hrisRealtimeClient}>{appRoutes}</RealtimeProvider>;
  }
  return appRoutes;
};

export default App;
