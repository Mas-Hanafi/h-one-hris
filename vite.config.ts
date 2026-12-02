import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const branchId = process.env.NEON_BRANCH_ID || env.NEON_BRANCH_ID || '';
  const hostSuffix = process.env.NEON_FUNCTION_HOST_SUFFIX || env.NEON_FUNCTION_HOST_SUFFIX || '';
  const apiUrl =
    process.env.VITE_NEON_HRIS_API_URL ||
    env.VITE_NEON_HRIS_API_URL ||
    (branchId && hostSuffix ? `https://${branchId}-hrisapi${hostSuffix}` : '');
  const realtimeUrl =
    process.env.VITE_NEON_HRIS_REALTIME_URL ||
    env.VITE_NEON_HRIS_REALTIME_URL ||
    process.env.NEON_REALTIME_URL ||
    env.NEON_REALTIME_URL ||
    '';

  return {
    define: {
      'import.meta.env.VITE_NEON_HRIS_API_URL': JSON.stringify(apiUrl),
      'import.meta.env.VITE_NEON_HRIS_REALTIME_URL': JSON.stringify(realtimeUrl),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['logo-hone-light.png', 'logo-hone-dark.png', 'logo-hone-icon.png'],
        manifest: {
          name: 'H One HRIS — Satu Database Karyawan',
          short_name: 'H One HRIS',
          description:
            'Multi-Tenant Indonesian HRIS SaaS: Rekrutmen, Onboarding, Absensi GPS, Cuti, KPI, Mutasi, Payroll TER 2026 & Offboarding',
          theme_color: '#FFF7ED',
          background_color: '#FFF7ED',
          display: 'standalone',
          orientation: 'any',
          icons: [
            {
              src: 'logo-hone-icon.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom', 'zustand'],
            'vendor-db': ['dexie', 'dexie-react-hooks'],
            'vendor-neon': ['@neon/realtime', '@neon/realtime-react'],
            'vendor-icons': ['lucide-react'],
          },
        },
      },
    },
    server: {
      port: 5174,
      host: true,
    },
  };
});
