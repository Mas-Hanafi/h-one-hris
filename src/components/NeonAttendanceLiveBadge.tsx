import React from 'react';
import { Radio, AlertCircle } from 'lucide-react';
import { useRealtimeAttendanceStatus } from '../context/realtimeAttendanceContext';

export const NeonAttendanceLiveBadge: React.FC<{ companyId?: string }> = () => {
  const { mode, count, errorMessage } = useRealtimeAttendanceStatus();

  if (mode === 'disabled') return null;

  if (mode === 'local') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFE4C7]/70 text-[#7C4A3A] text-[11px] font-bold whitespace-nowrap">
        Mode Offline Lokal
      </span>
    );
  }

  if (mode === 'offline') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFE4C7] text-[#9A3412] border border-[#FDBA74] text-[11px] font-bold whitespace-nowrap"
        title={errorMessage}
      >
        Realtime Offline
      </span>
    );
  }

  if (mode === 'connecting') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFE4C7]/80 text-[#7C4A3A] text-[11px] font-bold whitespace-nowrap">
        Menghubungkan Realtime...
      </span>
    );
  }

  if (mode === 'error') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA] text-[11px] font-bold whitespace-nowrap"
        title={errorMessage}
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
        {typeof count === 'number' ? `${count} cloud` : 'sinkron'}
      </span>
    </span>
  );
};
