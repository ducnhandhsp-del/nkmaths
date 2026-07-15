import { existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const env = {
  ...process.env,
  FIREBASE_CLI_DISABLE_UPDATE_CHECK: 'true',
  XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME || join(tmpdir(), 'ltn-firebase-config'),
};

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

if (env.JAVA_HOME) env.Path = `${join(env.JAVA_HOME, 'bin')};${env.Path || ''}`;

const firebaseCli = join(process.cwd(), 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
const testCommand = process.platform === 'win32' ? 'npm.cmd run test:firebase:emulated' : 'npm run test:firebase:emulated';
if (!existsSync(firebaseCli)) {
  console.error('Chưa cài firebase-tools trong worktree.');
  process.exit(1);
}
const result = spawnSync(process.execPath, [firebaseCli,
  'emulators:exec',
  '--project', 'demo-nk-local',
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
