import React, { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from '@neon/realtime-react';
import type { SealedLiveQuery } from '@neon/realtime/client';
import { Radio, AlertCircle } from 'lucide-react';
import {
  fetchSealedRealtimeAttendance,
  getNeonAuthToken,
  isNeonHrisRealtimeConfigured,
  type RealtimeAttendanceRow,
} from '../lib/neonClient';
import { useAuthStore } from '../store/useAuthStore';

const LiveAttendanceInner: React.FC<{
  companyId: string;
  sealedQuery: SealedLiveQuery<RealtimeAttendanceRow>;
}> = ({ companyId, sealedQuery }) => {
  const refreshQuery = useCallback(() => fetchSealedRealtimeAttendance(companyId), [companyId]);
  const { data, status, error } = useLiveQuery(sealedQuery, { refreshQuery });

  if (status === 'error') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA] text-[11px] font-bold whitespace-nowrap"
        title={error?.message}
      >
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Realtime Error</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFE4C7] text-[#7F1D1D] border border-[#FDBA74] text-[11px] font-bold tabular-nums whitespace-nowrap shrink-0">
      <Radio className="w-3.5 h-3.5 text-[#DC2626] animate-pulse shrink-0" />
      <span>Neon Realtime: Live</span>
      <span className="px-2 py-0.5 rounded-full bg-[#7F1D1D] text-[#FFF7ED] text-[10px] font-extrabold whitespace-nowrap">
        {Array.isArray(data) ? `${data.length} cloud` : 'sinkron'}
      </span>
    </span>
  );
};

export const NeonAttendanceLiveBadge: React.FC<{ companyId?: string }> = ({
  companyId = 'comp-h-one-01',
}) => {
  const session = useAuthStore((s) => s.session);
  const [sealed, setSealed] = useState<SealedLiveQuery<RealtimeAttendanceRow> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isNeonHrisRealtimeConfigured || !session || !getNeonAuthToken()) return;
    let cancelled = false;
    setSealed(null);
    setErr(null);
    fetchSealedRealtimeAttendance(companyId)
      .then((q) => {
        if (!cancelled) setSealed(q);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'Seal failed');
      });
    return () => {
      cancelled = true;
    };
  }, [companyId, session?.employeeId, session?.role]);

  if (!isNeonHrisRealtimeConfigured) return null;
  if (!getNeonAuthToken()) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFE4C7]/70 text-[#7C4A3A] text-[11px] font-bold whitespace-nowrap">
        Mode Offline Lokal
      </span>
    );
  }
  if (err) {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFE4C7] text-[#9A3412] border border-[#FDBA74] text-[11px] font-bold whitespace-nowrap"
        title={err}
      >
        Realtime Offline
      </span>
    );
  }
  if (!sealed) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFE4C7]/80 text-[#7C4A3A] text-[11px] font-bold whitespace-nowrap">
        Menghubungkan Realtime...
      </span>
    );
  }

  return <LiveAttendanceInner companyId={companyId} sealedQuery={sealed} />;
};
