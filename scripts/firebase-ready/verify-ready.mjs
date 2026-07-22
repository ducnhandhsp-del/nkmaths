import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const args = process.argv.slice(2);
const arg = name => { const index = args.indexOf(name); return index >= 0 ? String(args[index + 1] || '') : ''; };
const environment = arg('--env');
if (environment !== 'staging') throw new Error('Final readiness chi xac nhan tren staging.');
if (existsSync('.vercel/project.json')) throw new Error('Readiness workspace khong duoc lien ket Vercel.');
const read = path => JSON.parse(readFileSync(resolve(path), 'utf8'));
const candidate = read('output/ready/candidate-qa-staging.json');
const parity = read('output/ready/parity-staging.json');
const rehearsal = read('output/ready/cutover-rehearsal-staging.json');
const project = 'ltnk-staging-20260715';
const app = initializeApp({ credential: applicationDefault(), projectId: project });
const routing = (await getFirestore(app).doc('settings/backendRouting').get()).data() || {};
const domains = ['training', 'enrollment', 'operations', 'scores', 'finance', 'reports', 'rental'];
const parityChecks = Object.values(parity.checks || {});
const checks = {
  candidateQa: candidate.verified === true,
  parity12Of12: parity.verified === true && parityChecks.length === 12 && parityChecks.every(check => check?.matched === true),
  cutoverRehearsal: rehearsal.verified === true && rehearsal.productionMutation === false && rehearsal.vercelDeployment === false,
  backupEvidence: String(rehearsal.backupUri || '').startsWith('gs://ltnk-staging-20260715-firestore-backup/'),
  monitoringConfig: existsSync('scripts/firebase-ready/staging-error-policy.json'),
  environmentGuard: existsSync('scripts/firebase-ready/validate-environments.mjs'),
  runbook: existsSync('docs/project/FIREBASE_READY_FOR_CUTOVER.md'),
  routingLocked: routing.globalWriteLocked === true && domains.every(domain => routing.domains?.[domain]?.writesEnabled === false && routing.domains?.[domain]?.writeSource === 'locked'),
  productionCutoverDisabled: routing.readyRouting?.productionCutover === false,
  vercelUntouched: !existsSync('.vercel/project.json'),
};
const report = {
  contractVersion: 'firebase-ready-for-cutover-v1', environment, project,
  verifiedAt: new Date().toISOString(), checks,
  readyForCutoverCommand: Object.values(checks).every(Boolean),
  cutoverExecuted: false, writesRemainLocked: true,
  freshnessWarning: 'Phai extract delta moi va parity lai ngay truoc cutover vi Vercel/GAS van dang duoc su dung.',
};
const output = resolve(arg('--report') || 'output/ready/firebase-ready-final.json');
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!report.readyForCutoverCommand) process.exitCode = 3;
