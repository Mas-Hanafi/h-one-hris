import React, { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from '@neon/realtime-react';
import type { SealedLiveQuery } from '@neon/realtime/client';
import { Radio, AlertCircle } from 'lucide-react';
import {
  fetchSealedRealtimeAttendance,
  isNeonHrisRealtimeConfigured,
  type RealtimeAttendanceRow,
} from '../lib/neonClient';

const LiveAttendanceInner: React.FC<{
  companyId: string;
  sealedQuery: SealedLiveQuery<RealtimeAttendanceRow>;
}> = ({ companyId, sealedQuery }) => {
  const refreshQuery = useCallback(() => fetchSealedRealtimeAttendance(companyId), [companyId]);
  const { data, status, error } = useLiveQuery(sealedQuery, { refreshQuery });

  if (status === 'error') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FB7185]/15 text-[#FB7185] text-[11px] font-bold"
        title={error?.message}
      >
        <AlertCircle className="w-3.5 h-3.5" />
        Realtime Error
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#34D399]/15 text-[#34D399] border border-[#34D399]/30 text-[11px] font-bold tabular-nums">
      <Radio className="w-3.5 h-3.5 animate-pulse" />
      <span>Neon Realtime: Live</span>
      <span className="px-1.5 py-0.5 rounded-full bg-[#34D399] text-[#0D0C1D] text-[10px] font-extrabold">
        {data ? `${data.length} cloud` : '...'}
      </span>
    </span>
  );
};

export const NeonAttendanceLiveBadge: React.FC<{ companyId?: string }> = ({
  companyId = 'comp-h-one-01',
}) => {
  const [sealed, setSealed] = useState<SealedLiveQuery<RealtimeAttendanceRow> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isNeonHrisRealtimeConfigured) return;
    let cancelled = false;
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
  }, [companyId]);

  if (!isNeonHrisRealtimeConfigured) return null;
  if (err) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F59E0B]/15 text-[#FBBF24] text-[11px] font-bold">
        Realtime Offline
      </span>
    );
  }
  if (!sealed) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-[#9E9BC7] text-[11px] font-bold">
        Menghubungkan Realtime...
      </span>
    );
  }

  return <LiveAttendanceInner companyId={companyId} sealedQuery={sealed} />;
};
