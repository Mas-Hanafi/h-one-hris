import { create } from 'zustand';
import { isNeonHrisConfigured, loginWithNeonApi, setNeonAuthToken } from '../lib/neonClient';
import type { HrisRole } from '../types/hris';

export interface ActiveSession {
  employeeId: string;
  role: HrisRole;
  fullName: string;
  position: string;
  branchId: string;
  authMode: 'server_verified' | 'offline_pin';
}

export const DEMO_ACCOUNTS: Record<HrisRole, Omit<ActiveSession, 'authMode'> & { email: string; demoPin: string }> = {
  hr_admin: {
    employeeId: 'emp-hr',
    role: 'hr_admin',
    fullName: 'Larasati Wibowo',
    position: 'Head of HR & People',
    branchId: 'br-ho',
    email: 'larasati.wibowo@hone-demo.id',
    demoPin: '1111',
  },
  manager: {
    employeeId: 'emp-mgr',
    role: 'manager',
    fullName: 'Hendra Kusuma',
    position: 'Store Manager Kemang',
    branchId: 'br-kmg',
    email: 'hendra.kusuma@hone-demo.id',
    demoPin: '2222',
  },
  employee: {
    employeeId: 'emp-staff',
    role: 'employee',
    fullName: 'Bima Nugroho',
    position: 'Senior Barista (ESS)',
    branchId: 'br-kmg',
    email: 'bima.nugroho@hone-demo.id',
    demoPin: '3333',
  },
};

const STORAGE_SESSION_KEY = 'h_one_hris_session_v3';
const STORAGE_TOKEN_KEY = 'h_one_hris_token_v3';

function loadStoredSession(): ActiveSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_SESSION_KEY);
    const token = sessionStorage.getItem(STORAGE_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveSession;
    if (!parsed?.employeeId || !parsed?.role) return null;
    if (token) setNeonAuthToken(token);
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredSession(session: ActiveSession | null, token: string | null): void {
  try {
    if (!session) {
      sessionStorage.removeItem(STORAGE_SESSION_KEY);
      sessionStorage.removeItem(STORAGE_TOKEN_KEY);
      setNeonAuthToken(null);
      return;
    }
    sessionStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    if (token) {
      sessionStorage.setItem(STORAGE_TOKEN_KEY, token);
      setNeonAuthToken(token);
    } else {
      sessionStorage.removeItem(STORAGE_TOKEN_KEY);
      setNeonAuthToken(null);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

interface AuthState {
  session: ActiveSession | null;
  activeBranchFilter: string; // 'all' or branchId
  loginWithPin: (role: HrisRole, pin: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  setActiveBranchFilter: (branchId: string) => void;
}

const initialSession = loadStoredSession();

export const useAuthStore = create<AuthState>((set) => ({
  session: initialSession,
  activeBranchFilter: initialSession?.role === 'manager' ? initialSession.branchId : 'all',

  loginWithPin: async (role, pin) => {
    const cleanPin = pin.trim();
    if (!cleanPin) {
      return { ok: false, error: 'Masukkan PIN peran terlebih dahulu.' };
    }

    if (isNeonHrisConfigured) {
      try {
        const res = await loginWithNeonApi({ role, pin: cleanPin });
        if (res.ok && res.token && res.session) {
          const nextSession: ActiveSession = {
            employeeId: res.session.employeeId,
            role: res.session.role,
            fullName: res.session.fullName,
            position: res.session.position,
            branchId: res.session.branchId,
            authMode: 'server_verified',
          };
          saveStoredSession(nextSession, res.token);
          set({
            session: nextSession,
            activeBranchFilter: nextSession.role === 'manager' ? nextSession.branchId : 'all',
          });
          return { ok: true };
        }
        return { ok: false, error: res.error || 'PIN tidak valid.' };
      } catch {
        // Offline PWA fallback: verify PIN locally only if network is unreachable
        const fallbackAcc = DEMO_ACCOUNTS[role];
        if (cleanPin !== fallbackAcc.demoPin) {
          return { ok: false, error: 'PIN salah (mode offline).' };
        }
        const offlineSession: ActiveSession = {
          employeeId: fallbackAcc.employeeId,
          role: fallbackAcc.role,
          fullName: fallbackAcc.fullName,
          position: fallbackAcc.position,
          branchId: fallbackAcc.branchId,
          authMode: 'offline_pin',
        };
        saveStoredSession(offlineSession, null);
        set({
          session: offlineSession,
          activeBranchFilter: role === 'manager' ? fallbackAcc.branchId : 'all',
        });
        return { ok: true };
      }
    }

    // Local-only mode (no Neon API configured)
    const acc = DEMO_ACCOUNTS[role];
    if (cleanPin !== acc.demoPin) {
      return { ok: false, error: 'PIN salah.' };
    }
    const localSession: ActiveSession = {
      employeeId: acc.employeeId,
      role: acc.role,
      fullName: acc.fullName,
      position: acc.position,
      branchId: acc.branchId,
      authMode: 'offline_pin',
    };
    saveStoredSession(localSession, null);
    set({
      session: localSession,
      activeBranchFilter: role === 'manager' ? acc.branchId : 'all',
    });
    return { ok: true };
  },

  logout: () => {
    saveStoredSession(null, null);
    set({ session: null, activeBranchFilter: 'all' });
  },

  setActiveBranchFilter: (branchId) => set({ activeBranchFilter: branchId }),
}));
