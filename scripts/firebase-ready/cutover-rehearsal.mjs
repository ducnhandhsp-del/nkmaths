import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const args = process.argv.slice(2);
const arg = name => { const index = args.indexOf(name); return index >= 0 ? String(args[index + 1] || '') : ''; };
const environment = arg('--env');
if (environment !== 'staging') throw new Error('Cutover rehearsal chi duoc chay tren staging.');
if (arg('--approval') !== 'REHEARSE-STAGING-NO-PRODUCTION') throw new Error('Thieu approval rehearsal chinh xac.');
if (existsSync('.vercel/project.json')) throw new Error('Khong duoc rehearsal trong Vercel-linked workspace.');

const readReport = path => JSON.parse(readFileSync(resolve(path), 'utf8'));
const candidate = readReport(arg('--candidate-report') || 'output/ready/candidate-qa-staging.json');
const parity = readReport(arg('--parity-report') || 'output/ready/parity-staging.json');
const rollback = readReport(arg('--rollback-report') || 'output/release/admin-rollback-drill/report.json');
const backupUri = arg('--backup-uri');
const project = 'ltnk-staging-20260715';
const app = initializeApp({ credential: applicationDefault(), projectId: project });
const routing = (await getFirestore(app).doc('settings/backendRouting').get()).data() || {};
const domains = ['training', 'enrollment', 'operations', 'scores', 'finance', 'reports', 'rental'];
const parityChecks = Object.values(parity.checks || {});
const routingLocked = routing.globalWriteLocked === true && domains.every(domain => routing.domains?.[domain]?.writesEnabled === false && routing.domains?.[domain]?.writeSource === 'locked');
const checks = {
  firebaseCandidateVerified: candidate.verified === true && candidate.project === project,
  parityVerified: parity.verified === true && parityChecks.length === 12 && parityChecks.every(check => check?.matched === true),
  backupRecorded: backupUri.startsWith('gs://ltnk-staging-20260715-firestore-backup/'),
  artifactRollbackVerified: rollback.verified === true && rollback.legacyHash === rollback.restoredHash,
  routingRelocked: routingLocked,
  productionCutoverDisabled: routing.readyRouting?.productionCutover === false,
  vercelUntouched: !existsSync('.vercel/project.json'),
};
const report = {
  contractVersion: 'firebase-cutover-rehearsal-v1', environment, project,
  rehearsedAt: new Date().toISOString(), backupUri, checks,
  simulatedCutover: true, productionMutation: false, vercelDeployment: false,
  verified: Object.values(checks).every(Boolean),
};
const output = resolve(arg('--report') || 'output/ready/cutover-rehearsal-staging.json');
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!report.verified) process.exitCode = 3;
