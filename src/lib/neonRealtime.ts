import { createRealtimeClient, nodePostgresParsers } from '@neon/realtime/client';
import { isNeonHrisRealtimeConfigured, NEON_HRIS_REALTIME_URL } from './neonClient';

export const hrisRealtimeClient = isNeonHrisRealtimeConfigured
  ? createRealtimeClient({
      url: NEON_HRIS_REALTIME_URL,
      parsers: { ...nodePostgresParsers },
    })
  : null;
