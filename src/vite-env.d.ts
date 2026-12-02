/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_NEON_HRIS_API_URL?: string;
  readonly VITE_NEON_HRIS_REALTIME_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
