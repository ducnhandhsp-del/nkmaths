import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import { manualChunks } from './vite.chunks';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const environment = env.VITE_FIREBASE_ENV;
  if (env.VITE_BACKEND_PROFILE !== 'firebase') throw new Error('Admin Firebase Standalone bat buoc dung firebase profile.');
  if (!['dev', 'staging', 'prod'].includes(environment)) throw new Error('Admin Firebase build chỉ chấp nhận dev/staging/prod.');
  const outputEnvironment = environment === 'prod' ? 'production' : environment;
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(__dirname, '.') } },
    build: {
      outDir: `dist/firebase-${outputEnvironment}-admin`, emptyOutDir: true,
      rollupOptions: {
        input: { smoke: path.resolve(__dirname, 'firebase-appcheck-smoke.html'), app: path.resolve(__dirname, 'firebase-admin-app.html') },
        output: { manualChunks },
      },
    },
  };
});
