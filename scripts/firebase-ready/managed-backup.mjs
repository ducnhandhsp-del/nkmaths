import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const environment = args[0];
const reportPath = arg('--report');
const projects = { dev: 'ltnk-dev-20260715', staging: 'ltnk-staging-20260715', production: 'ltnk-prod-20260728' };
const project = projects[environment];
if (!project) throw new Error('Backup chỉ cho dev/staging/production.');

const app = initializeApp({ credential: applicationDefault(), projectId: project });
const routing = (await getFirestore(app).doc('settings/backendRouting').get()).data() || {};
if (routing.globalWriteLocked !== true) throw new Error('Phải khóa ghi trước backup.');

const bucket = environment === 'staging' ? 'ltnk-staging-20260715-firestore-backup' : arg('--bucket');
if (!bucket) throw new Error('Dev/production cần --bucket.');
if (!/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/.test(bucket)) throw new Error('Bucket backup không hợp lệ.');

const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13);
const uri = `gs://${bucket}/ready-${stamp}`;
const gcloudArgs = ['firestore', 'export', uri, '--project', project];
const isWindows = process.platform === 'win32';
const executable = isWindows ? (process.env.ComSpec || 'cmd.exe') : 'gcloud';
const executableArgs = isWindows
  ? ['/d', '/s', '/c', ['gcloud.cmd', ...gcloudArgs].join(' ')]
  : gcloudArgs;
const result = spawnSync(executable, executableArgs, { stdio: 'inherit', shell: false });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
const report = {
  contractVersion: 'managed-backup-v1',
  project,
  uri,
  completed: true,
  completedAt: new Date().toISOString(),
  routingLocked: true,
  rtoTargetMinutes: 120,
};
if (reportPath) {
  const target = resolve(reportPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}
console.log(JSON.stringify(report));
