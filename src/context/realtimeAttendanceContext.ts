import { createContext, useContext } from 'react';

export interface RealtimeAttendanceStatus {
  mode: 'disabled' | 'local' | 'connecting' | 'live' | 'offline' | 'error';
  count: number | null;
  errorMessage?: string;
}

export const RealtimeAttendanceContext = createContext<RealtimeAttendanceStatus>({
  mode: 'disabled',
  count: null,
});

export function useRealtimeAttendanceStatus(): RealtimeAttendanceStatus {
  return useContext(RealtimeAttendanceContext);
}
