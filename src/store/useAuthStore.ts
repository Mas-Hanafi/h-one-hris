import { create } from 'zustand';
import { isNeonHrisConfigured, loginWithNeonApi, setNeonAuthToken } from '../lib/neonClient';
import { pullCloudWorkspaceIntoDexie, setCloudSyncRole } from '../services/cloudSync';
import type { HrisRole } from '../types/hris';

export interface ActiveSession {
  employeeId: string;
  role: HrisRole;
  fullName: string;
  position: string;
  branchId: string;
  email?: string;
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
    setCloudSyncRole(parsed.role);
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
      setCloudSyncRole(null);
      return;
    }
    sessionStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    setCloudSyncRole(session.role);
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
  activeBranchFilter: string;
  cloudSyncing: boolean;
  loginWithPin: (role: HrisRole, pin: string) => Promise<{ ok: boolean; error?: string }>;
  loginWithEmailPin: (email: string, pin: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  setActiveBranchFilter: (branchId: string) => void;
}

const initialSession = loadStoredSession();

export const useAuthStore = create<AuthState>((set) => ({
  session: initialSession,
  activeBranchFilter: initialSession?.role === 'manager' ? initialSession.branchId : 'all',
  cloudSyncing: false,

  loginWithPin: async (role, pin) => {
    const cleanPin = pin.trim();
    if (!cleanPin) return { ok: false, error: 'Masukkan PIN peran terlebih dahulu.' };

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
            email: res.session.email,
            authMode: 'server_verified',
          };
          saveStoredSession(nextSession, res.token);
          // Enter dashboard immediately without blocking on cloud snapshot download
          set({
            session: nextSession,
            activeBranchFilter: nextSession.role === 'manager' ? nextSession.branchId : 'all',
            cloudSyncing: true,
          });
          void pullCloudWorkspaceIntoDexie()
            .catch(() => undefined)
            .finally(() => set({ cloudSyncing: false }));
          return { ok: true };
        }
        return { ok: false, error: res.error || 'PIN tidak valid.' };
      } catch {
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
          email: fallbackAcc.email,
          authMode: 'offline_pin',
        };
        saveStoredSession(offlineSession, null);
        set({
          session: offlineSession,
          activeBranchFilter: role === 'manager' ? fallbackAcc.branchId : 'all',
          cloudSyncing: false,
        });
        return { ok: true };
      }
    }

    const acc = DEMO_ACCOUNTS[role];
    if (cleanPin !== acc.demoPin) return { ok: false, error: 'PIN salah.' };
    const localSession: ActiveSession = {
      employeeId: acc.employeeId,
      role: acc.role,
      fullName: acc.fullName,
      position: acc.position,
      branchId: acc.branchId,
      email: acc.email,
      authMode: 'offline_pin',
    };
    saveStoredSession(localSession, null);
    set({
      session: localSession,
      activeBranchFilter: role === 'manager' ? acc.branchId : 'all',
      cloudSyncing: false,
    });
    return { ok: true };
  },

  loginWithEmailPin: async (email, pin) => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPin = pin.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { ok: false, error: 'Masukkan email kerja karyawan yang valid.' };
    }
    if (cleanPin.length < 4) {
      return { ok: false, error: 'PIN minimal 4 digit.' };
    }
    if (!isNeonHrisConfigured) {
      return { ok: false, error: 'Login email multi-user membutuhkan koneksi Neon Cloud.' };
    }
    try {
      const res = await loginWithNeonApi({ email: cleanEmail, pin: cleanPin });
      if (res.ok && res.token && res.session) {
        const nextSession: ActiveSession = {
          employeeId: res.session.employeeId,
          role: res.session.role,
          fullName: res.session.fullName,
          position: res.session.position,
          branchId: res.session.branchId,
          email: res.session.email,
          authMode: 'server_verified',
        };
        saveStoredSession(nextSession, res.token);
        set({
          session: nextSession,
          activeBranchFilter: nextSession.role === 'manager' ? nextSession.branchId : 'all',
          cloudSyncing: true,
        });
        void pullCloudWorkspaceIntoDexie()
          .catch(() => undefined)
          .finally(() => set({ cloudSyncing: false }));
        return { ok: true };
      }
      return { ok: false, error: res.error || 'Email atau PIN salah.' };
    } catch {
      return { ok: false, error: 'Gagal menghubungi server autentikasi Neon.' };
    }
  },

  logout: () => {
    saveStoredSession(null, null);
    set({ session: null, activeBranchFilter: 'all', cloudSyncing: false });
  },

  setActiveBranchFilter: (branchId) => set({ activeBranchFilter: branchId }),
}));
