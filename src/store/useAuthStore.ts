import { create } from 'zustand';
import type { HrisRole } from '../types/hris';

export interface ActiveSession {
  employeeId: string;
  role: HrisRole;
  fullName: string;
  position: string;
  branchId: string;
}

export const DEMO_ACCOUNTS: Record<HrisRole, ActiveSession> = {
  hr_admin: {
    employeeId: 'emp-hr',
    role: 'hr_admin',
    fullName: 'Rina Wijaya',
    position: 'Head of HR & People',
    branchId: 'br-ho',
  },
  manager: {
    employeeId: 'emp-mgr',
    role: 'manager',
    fullName: 'Dina Kartika',
    position: 'Store Manager Kemang',
    branchId: 'br-kmg',
  },
  employee: {
    employeeId: 'emp-staff',
    role: 'employee',
    fullName: 'Raka Pratama',
    position: 'Senior Barista (ESS)',
    branchId: 'br-kmg',
  },
};

interface AuthState {
  session: ActiveSession | null;
  activeBranchFilter: string; // 'all' or branchId
  loginAsRole: (role: HrisRole) => void;
  logout: () => void;
  setActiveBranchFilter: (branchId: string) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  // Start with Login Gate visible? Let's default to HR Admin OR allow instant 1-click switch & Login Gate!
  // Wait: starting on Login Gate gives immediate 3-role showcase, OR starting logged in as HR Admin with 1-click "Ganti Akun / Login Gate" button!
  // Let's default to HR Admin so cold URL immediately shows the gorgeous Dark Indigo HRIS Core dashboard, AND include a prominent "Ganti Peran / Login Gate" modal/screen!
  session: DEMO_ACCOUNTS.hr_admin,
  activeBranchFilter: 'all',

  loginAsRole: (role) =>
    set({
      session: DEMO_ACCOUNTS[role],
      activeBranchFilter: role === 'manager' ? DEMO_ACCOUNTS[role].branchId : 'all',
    }),

  logout: () => set({ session: null }),

  setActiveBranchFilter: (branchId) => set({ activeBranchFilter: branchId }),
}));
