import { existsSync, readdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor !== 22) {
  console.error(`Firebase Functions tests require Node.js 22; current runtime is ${process.version}.`);
  process.exit(1);
}

const e2e = process.argv.includes('--e2e');
const env = {
  ...process.env,
  FIREBASE_CLI_DISABLE_UPDATE_CHECK: 'true',
  FUNCTIONS_DISCOVERY_TIMEOUT: process.env.FUNCTIONS_DISCOVERY_TIMEOUT || '30000',
  XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME || join(tmpdir(), 'ltn-firebase-config'),
};
if (e2e) {
  for (const key of Object.keys(env)) {
    if (/^(VITE_|FIREBASE_TOKEN|GOOGLE_APPLICATION_CREDENTIALS|FIREBASE_CONFIG|GCLOUD_PROJECT|GOOGLE_CLOUD_PROJECT)/i.test(key)) delete env[key];
  }
  // Isolate Firebase CLI and Google ADC discovery, including the well-known
  // gcloud file that is found even without GOOGLE_APPLICATION_CREDENTIALS.
  const home = join(tmpdir(), 'ltn-e2e-firebase');
  env.FIREBASE_EMULATORS_PATH ||= join(homedir(), '.cache', 'firebase', 'emulators');
  env.XDG_CONFIG_HOME = home;
  env.CLOUDSDK_CONFIG = join(home, 'gcloud');
  if (process.platform === 'win32') env.APPDATA = home;
  else {
    env.PLAYWRIGHT_BROWSERS_PATH ||= join(process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Caches') : env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'ms-playwright');
    env.HOME = home;
  }
}
const pathKey = process.platform === 'win32' ? 'Path' : 'PATH';
env[pathKey] = `${dirname(process.execPath)}${delimiter}${env[pathKey] || ''}`;

if (process.platform === 'win32' && !env.JAVA_HOME) {
  const microsoftRoot = 'C:\\Program Files\\Microsoft';
  if (existsSync(microsoftRoot)) {
    const candidates = readdirSync(microsoftRoot)
      .filter(name => name.startsWith('jdk-'))
      .sort()
      .reverse();
    const selected = candidates.find(name => existsSync(join(microsoftRoot, name, 'bin', 'java.exe')));
    if (selected) env.JAVA_HOME = join(microsoftRoot, selected);
  }
}

if (env.JAVA_HOME) {
  env[pathKey] = `${join(env.JAVA_HOME, 'bin')}${delimiter}${env[pathKey] || ''}`;
}

const firebaseCli = join(process.cwd(), 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
const testCommand = e2e
  ? 'node --import tsx tests/e2e/suite.mjs'
  : process.platform === 'win32' ? 'npm.cmd run test:firebase:emulated' : 'npm run test:firebase:emulated';
if (!existsSync(firebaseCli)) {
  console.error('Chưa cài firebase-tools trong worktree.');
  process.exit(1);
}
const result = spawnSync(process.execPath, [firebaseCli,
  'emulators:exec',
  '--project', e2e ? 'demo-nk-e2e' : 'demo-nk-local',
  '--only', 'auth,firestore,functions',
  testCommand,
], {
  cwd: process.cwd(),
  env,
  stdio: 'inherit',
  shell: false,
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
