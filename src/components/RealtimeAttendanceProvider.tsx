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
import type { RealtimeAttendanceStatus } from '../context/realtimeAttendanceContext';

const LiveAttendanceSubscriber: React.FC<{
  companyId: string;
  sealedQuery: SealedLiveQuery<RealtimeAttendanceRow>;
  onStatus: (status: RealtimeAttendanceStatus) => void;
}> = ({ companyId, sealedQuery, onStatus }) => {
  const refreshQuery = useCallback(
    () => fetchSealedRealtimeAttendance(companyId) as Promise<SealedLiveQuery<RealtimeAttendanceRow>>,
    [companyId]
  );
  const { data, status, error } = useLiveQuery(sealedQuery, { refreshQuery });

  useEffect(() => {
    if (status === 'error') {
      onStatus({ mode: 'error', count: null, errorMessage: error?.message });
    } else {
      onStatus({ mode: 'live', count: Array.isArray(data) ? data.length : null });
    }
  }, [status, data, error, onStatus]);

  return null;
};

const PersistentRealtimeManager: React.FC<{
  companyId?: string;
  onStatus: (status: RealtimeAttendanceStatus) => void;
}> = ({ companyId = 'comp-h-one-01', onStatus }) => {
  const session = useAuthStore((s) => s.session);
  const [sealed, setSealed] = useState<SealedLiveQuery<RealtimeAttendanceRow> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isNeonHrisRealtimeConfigured) {
      onStatus({ mode: 'disabled', count: null });
      return;
    }
    if (!session || !getNeonAuthToken()) {
      setSealed(null);
      setErr(null);
      onStatus({ mode: 'local', count: null });
      return;
    }
    let cancelled = false;
    setSealed(null);
    setErr(null);
    onStatus({ mode: 'connecting', count: null });
    fetchSealedRealtimeAttendance(companyId)
      .then((q) => {
        if (!cancelled) setSealed(q as SealedLiveQuery<RealtimeAttendanceRow>);
      })
      .catch((e) => {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : 'Seal failed';
          setErr(msg);
          onStatus({ mode: 'offline', count: null, errorMessage: msg });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [companyId, session?.employeeId, session?.role, onStatus]);

  if (!sealed || err) return null;
  return <LiveAttendanceSubscriber companyId={companyId} sealedQuery={sealed} onStatus={onStatus} />;
};

/**
 * Renderless background bridge for Neon Realtime. Mounted inside a non-blocking Suspense
 * sibling so the 162KB Realtime SDK never delays dashboard rendering after login.
 */
export const RealtimeAttendanceBridge: React.FC<{
  onStatus: (status: RealtimeAttendanceStatus) => void;
}> = ({ onStatus }) => {
  useEffect(() => {
    if (!hrisRealtimeClient) {
      onStatus({ mode: 'disabled', count: null });
    }
  }, [onStatus]);

  if (!hrisRealtimeClient) return null;
  return (
    <RealtimeProvider client={hrisRealtimeClient}>
      <PersistentRealtimeManager onStatus={onStatus} />
    </RealtimeProvider>
  );
};

export default RealtimeAttendanceBridge;
