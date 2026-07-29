import { existsSync, readFileSync } from 'node:fs';

const environments = Object.freeze({
  dev: {
    projectId: 'ltnk-dev-20260715',
    clientPath: '.env.firebase.dev-admin.local',
    runtimeEnv: 'dev',
    artifactDir: 'dist/firebase-dev-admin',
  },
  staging: {
    projectId: 'ltnk-staging-20260715',
    clientPath: '.env.firebase.staging-admin.local',
    runtimeEnv: 'staging',
    artifactDir: 'dist/firebase-staging-admin',
  },
  production: {
    projectId: 'ltnk-prod-20260728',
    clientPath: '.env.firebase.production-admin.local',
    runtimeEnv: 'prod',
    artifactDir: 'dist/firebase-production-admin',
  },
});

const parseEnv = path => Object.fromEntries(
  readFileSync(path, 'utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter(line => line && !line.startsWith('#') && line.includes('='))
    .map(line => {
      const separator = line.indexOf('=');
      return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
    }),
);

const errors = [];
const rc = JSON.parse(readFileSync('.firebaserc', 'utf8'));

for (const [environment, contract] of Object.entries(environments)) {
  const { projectId, clientPath, runtimeEnv } = contract;
  if (rc.projects?.[environment] !== projectId) {
    errors.push(`${environment}: alias không trỏ tới project bất biến ${projectId}`);
  }

  const functionPath = `functions/.env.${projectId}`;
  if (!existsSync(clientPath)) {
    errors.push(`${environment}: thiếu ${clientPath}`);
  } else {
    const clientEnv = parseEnv(clientPath);
    if (clientEnv.VITE_FIREBASE_ENV !== runtimeEnv) {
      errors.push(`${environment}: VITE_FIREBASE_ENV phải là ${runtimeEnv}`);
    }
    if (clientEnv.VITE_FIREBASE_PROJECT_ID !== projectId) {
      errors.push(`${environment}: project client phải là ${projectId}`);
    }
    if (clientEnv.VITE_BACKEND_PROFILE !== 'firebase') {
      errors.push(`${environment}: Admin Standalone phải dùng firebase profile`);
    }
    if (clientEnv.VITE_FIREBASE_FUNCTIONS_REGION !== 'asia-southeast1') {
      errors.push(`${environment}: functions region phải là asia-southeast1`);
    }
    if (environment !== 'dev' && !clientEnv.VITE_FIREBASE_APP_CHECK_SITE_KEY) {
      errors.push(`${environment}: thiếu App Check site key`);
    }
  }

  if (!existsSync(functionPath)) {
    errors.push(`${environment}: thiếu ${functionPath}`);
  } else if (parseEnv(functionPath).LTN_FIREBASE_ENV !== runtimeEnv) {
    errors.push(`${environment}: LTN_FIREBASE_ENV phải là ${runtimeEnv}`);
  }
}

const firebase = JSON.parse(readFileSync('firebase.json', 'utf8'));
const publicDirs = (firebase.hosting || []).map(entry => String(entry.public || ''));
if (publicDirs.some(path => /vercel/i.test(path))) {
  errors.push('Firebase Hosting không được tham chiếu Vercel');
}
for (const environment of ['staging', 'production']) {
  const artifactDir = environments[environment].artifactDir;
  if (!publicDirs.includes(artifactDir)) {
    errors.push(`${environment}: firebase.json thiếu hosting artifact ${artifactDir}`);
  }
}
if (existsSync('.vercel/project.json')) {
  errors.push('Worktree Firebase không được liên kết Vercel');
}

if (errors.length) {
  errors.forEach(error => console.error(`FAIL ${error}`));
  process.exit(2);
}

console.log(JSON.stringify({
  contractVersion: 'firebase-environment-guard-v2',
  verified: true,
  environments: Object.fromEntries(
    Object.entries(environments).map(([name, contract]) => [name, contract.projectId]),
  ),
  region: 'asia-southeast1',
  vercelDeploymentAllowed: false,
  productionConfigurationVerified: true,
  productionDeploymentRequiresSafeWrapper: true,
  manualFirebaseCliAllowed: false,
}));
