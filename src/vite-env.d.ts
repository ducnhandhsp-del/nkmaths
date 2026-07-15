/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BACKEND_PROFILE?: 'legacy' | 'hybrid' | 'firebase';
  readonly VITE_FIREBASE_ENV?: 'disabled' | 'local' | 'dev' | 'staging' | 'prod';
  readonly VITE_FIREBASE_SURFACE?: 'admin' | 'portal';
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_FUNCTIONS_REGION?: string;
  readonly VITE_FIREBASE_APP_CHECK_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
