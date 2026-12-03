import React, { useCallback, useEffect, useState } from 'react';
import { RealtimeProvider, useLiveQuery } from '@neon/realtime-react';
import type { SealedLiveQuery } from '@neon/realtime/client';
import {
  fetchSealedRealtimeAttendance,
  getNeonAuthToken,
  isNeonHrisRealtimeConfigured,
  type RealtimeAttendanceRow,
} from '../lib/neonClient';
import { hrisRealtimeClient } from '../lib/neonRealtime';
import { useAuthStore } from '../store/useAuthStore';
import {
  RealtimeAttendanceContext,
  type RealtimeAttendanceStatus,
} from '../context/realtimeAttendanceContext';

const LiveAttendanceSubscriber: React.FC<{
  companyId: string;
  sealedQuery: SealedLiveQuery<RealtimeAttendanceRow>;
  children: React.ReactNode;
}> = ({ companyId, sealedQuery, children }) => {
  const refreshQuery = useCallback(
    () => fetchSealedRealtimeAttendance(companyId) as Promise<SealedLiveQuery<RealtimeAttendanceRow>>,
    [companyId]
  );
  const { data, status, error } = useLiveQuery(sealedQuery, { refreshQuery });

  const value: RealtimeAttendanceStatus =
    status === 'error'
      ? { mode: 'error', count: null, errorMessage: error?.message }
      : { mode: 'live', count: Array.isArray(data) ? data.length : null };

  return (
    <RealtimeAttendanceContext.Provider value={value}>
      {children}
    </RealtimeAttendanceContext.Provider>
  );
};

const PersistentRealtimeManager: React.FC<{
  companyId?: string;
  children: React.ReactNode;
}> = ({ companyId = 'comp-h-one-01', children }) => {
  const session = useAuthStore((s) => s.session);
  const [sealed, setSealed] = useState<SealedLiveQuery<RealtimeAttendanceRow> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isNeonHrisRealtimeConfigured || !session || !getNeonAuthToken()) {
      setSealed(null);
      setErr(null);
      return;
    }
    let cancelled = false;
    setSealed(null);
    setErr(null);
    fetchSealedRealtimeAttendance(companyId)
      .then((q) => {
        if (!cancelled) setSealed(q as SealedLiveQuery<RealtimeAttendanceRow>);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'Seal failed');
      });
    return () => {
      cancelled = true;
    };
  }, [companyId, session?.employeeId, session?.role]);

  if (!isNeonHrisRealtimeConfigured) {
    return (
      <RealtimeAttendanceContext.Provider value={{ mode: 'disabled', count: null }}>
        {children}
      </RealtimeAttendanceContext.Provider>
    );
  }
  if (!getNeonAuthToken()) {
    return (
      <RealtimeAttendanceContext.Provider value={{ mode: 'local', count: null }}>
        {children}
      </RealtimeAttendanceContext.Provider>
    );
  }
  if (err) {
    return (
      <RealtimeAttendanceContext.Provider value={{ mode: 'offline', count: null, errorMessage: err }}>
        {children}
      </RealtimeAttendanceContext.Provider>
    );
  }
  if (!sealed) {
    return (
      <RealtimeAttendanceContext.Provider value={{ mode: 'connecting', count: null }}>
        {children}
      </RealtimeAttendanceContext.Provider>
    );
  }

  return (
    <LiveAttendanceSubscriber companyId={companyId} sealedQuery={sealed}>
      {children}
    </LiveAttendanceSubscriber>
  );
};

export const RealtimeAttendanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!hrisRealtimeClient) {
    return (
      <RealtimeAttendanceContext.Provider value={{ mode: 'disabled', count: null }}>
        {children}
      </RealtimeAttendanceContext.Provider>
    );
  }
  return (
    <RealtimeProvider client={hrisRealtimeClient}>
      <PersistentRealtimeManager>{children}</PersistentRealtimeManager>
    </RealtimeProvider>
  );
};

export default RealtimeAttendanceProvider;
