import { resolve } from 'node:path';

import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const surface = env.VITE_FIREBASE_SURFACE;
  if (surface !== 'admin' && surface !== 'portal') {
    throw new Error('Firebase smoke build cần VITE_FIREBASE_SURFACE=admin|portal.');
  }
  return {
    build: {
      outDir: `dist/firebase-staging-${surface}`,
      emptyOutDir: true,
      rollupOptions: {
        input: surface === 'admin'
          ? {
              smoke: resolve(process.cwd(), 'firebase-appcheck-smoke.html'),
              app: resolve(process.cwd(), 'firebase-admin-app.html'),
            }
          : resolve(process.cwd(), 'firebase-appcheck-smoke.html'),
      },
    },
  };
});
