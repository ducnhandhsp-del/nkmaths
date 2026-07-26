import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const environment = arg('--env');
const projectId = { dev: 'ltnk-dev-20260715', staging: 'ltnk-staging-20260715' }[environment];
if (!projectId) throw new Error('Verify controlled apply chi ho tro dev/staging.');
const apply = JSON.parse(readFileSync(resolve(arg('--apply-report') || '.missing'), 'utf8'));
const replay = JSON.parse(readFileSync(resolve(arg('--replay-report') || '.missing'), 'utf8'));
if (apply.approvalHash !== replay.approvalHash) throw new Error('Apply/replay approval hash khong khop.');

const app = initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app);
try {
  const [job, audit, routing] = await Promise.all([
    db.doc(`standaloneImportJobs/${apply.approvalHash}`).get(),
    db.doc(`auditLogs/standalone-import-${apply.approvalHash}`).get(),
    db.doc('settings/backendRouting').get(),
  ]);
  const jobData = job.data() || {};
  const auditData = audit.data() || {};
  const checks = {
    applyVerified: apply.verified === true && apply.replayed === false,
    replayVerified: replay.verified === true && replay.replayed === true && replay.applied === 0,
    jobCompleted: job.exists && jobData.status === 'completed',
    jobIdentityMatches: jobData.requestId === apply.requestId && jobData.manifestChecksum === apply.manifestChecksum,
    auditExists: audit.exists && auditData.result === 'success' && auditData.requestId === apply.requestId,
    auditBeforeAfter: Boolean(auditData.before) && Boolean(auditData.after),
    noDeletes: jobData.totals?.delete === 0,
    routingLocked: routing.data()?.globalWriteLocked === true,
  };
  const report = {
    contractVersion: 'firebase-standalone-controlled-apply-verification-v1',
    environment,
    projectId,
    approvalHash: apply.approvalHash,
    checks,
    verified: Object.values(checks).every(Boolean),
  };
  const output = resolve(arg('--report') || `output/standalone/s5-controlled-verify-${environment}.json`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(report));
  if (!report.verified) process.exitCode = 3;
} finally {
  await deleteApp(app);
}

