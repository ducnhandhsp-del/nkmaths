import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { canonicalJson, classifyPreviewDocument, evaluateImportSafety, sha256, validateImportManifest } from './import-contract.mjs';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { buildStudentMigrationPlan } = require('./lib/training/studentMigration.js');
const { buildRosterMigrationPlan } = require('./lib/training/rosterMigration.js');
const { buildOperationsMigrationPlan } = require('./lib/operations/migration.js');
const { buildScoresMigrationPlan } = require('./lib/scores/migration.js');
const { buildFinanceMigrationPlan } = require('./lib/finance/migration.js');
const { buildReportsMigrationPlan } = require('./lib/reports/migration.js');

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const environment = arg('--env');
const projectId = { dev: 'ltnk-dev-20260715', staging: 'ltnk-staging-20260715' }[environment];
if (!projectId) throw new Error('Import preview chi ho tro dev/staging.');
const manifestPath = resolve(arg('--manifest') || '.missing');
const manifest = validateImportManifest(JSON.parse(readFileSync(manifestPath, 'utf8')));
const devEvidence = arg('--dev-evidence')
  ? JSON.parse(readFileSync(resolve(arg('--dev-evidence')), 'utf8'))
  : null;
if (environment === 'staging' && (
  devEvidence?.environment !== 'dev'
  || devEvidence?.verified !== true
  || devEvidence?.manifestChecksum !== manifest.manifestChecksum
)) {
  throw new Error('Staging preview can dev evidence dat va cung manifest checksum.');
}
const builders = {
  students: buildStudentMigrationPlan,
  training: buildRosterMigrationPlan,
  operations: buildOperationsMigrationPlan,
  scores: buildScoresMigrationPlan,
  finance: buildFinanceMigrationPlan,
  reports: buildReportsMigrationPlan,
};
const normalize = value => value instanceof Timestamp
  ? value.toDate().toISOString()
  : Array.isArray(value)
    ? value.map(normalize)
    : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item)]))
      : value;
const plans = Object.fromEntries(Object.entries(manifest.domains).map(([domain, item]) => {
  const snapshot = JSON.parse(readFileSync(item.path, 'utf8'));
  return [domain, builders[domain](snapshot)];
}));

const app = initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app);
try {
  const routingBefore = await db.doc('settings/backendRouting').get();
  const domains = {};
  for (const [domain, plan] of Object.entries(plans)) {
    const current = [];
    for (let offset = 0; offset < plan.documents.length; offset += 100) {
      const batch = plan.documents.slice(offset, offset + 100);
      const snapshots = await db.getAll(...batch.map(item => db.doc(item.path)));
      current.push(...snapshots.map(snapshot => snapshot.exists ? normalize(snapshot.data()) : null));
    }
    const counts = { create: 0, update: 0, unchanged: 0, conflict: 0, rejected: 0, delete: 0, firebaseOnlyPreserved: 0 };
    const changes = [];
    plan.documents.forEach((document, index) => {
      const action = classifyPreviewDocument(document.data, current[index]);
      counts[action] += 1;
      if (action !== 'unchanged') changes.push({
        action,
        collection: document.path.split('/')[0],
        pathHash: sha256(document.path).slice(0, 16),
      });
    });
    const blockingIssues = plan.issues.filter(issue => issue.severity === 'critical' || issue.severity === 'high');
    counts.rejected = blockingIssues.length;
    const plannedPaths = new Set(plan.documents.map(document => document.path));
    const collectionPaths = new Set(plan.documents.map(document => document.path.split('/').slice(0, -1).join('/')));
    for (const collectionPath of collectionPaths) {
      const snapshot = await db.collection(collectionPath).get();
      counts.firebaseOnlyPreserved += snapshot.docs.filter(document => !plannedPaths.has(document.ref.path)).length;
    }
    domains[domain] = {
      snapshotId: plan.snapshotId,
      sourceChecksum: plan.sourceChecksum,
      planHash: plan.planHash,
      canApply: plan.reconciliation.canApply,
      counts,
      changes,
      issues: plan.issues,
    };
  }
  const routingAfter = await db.doc('settings/backendRouting').get();
  const totals = Object.values(domains).reduce((result, domain) => {
    Object.keys(result).forEach(key => result[key] += domain.counts[key]);
    return result;
  }, { create: 0, update: 0, unchanged: 0, conflict: 0, rejected: 0, delete: 0, firebaseOnlyPreserved: 0 });
  const safety = evaluateImportSafety(totals, {
    maxMutations: Number(arg('--max-mutations') || 100),
    maxMutationRatio: Number(arg('--max-mutation-ratio') || 0.1),
  });
  const approvalCore = {
    contractVersion: 'firebase-standalone-import-approval-v1',
    environment,
    projectId,
    manifestChecksum: manifest.manifestChecksum,
    totals,
    domainPlanHashes: Object.fromEntries(Object.entries(domains).map(([domain, item]) => [domain, item.planHash])),
  };
  const approvalHash = sha256(canonicalJson(approvalCore));
  const checks = {
    environmentAllowed: environment === 'dev' || Boolean(devEvidence),
    routingWasLocked: routingBefore.data()?.globalWriteLocked === true,
    routingUnchanged: routingBefore.updateTime?.toMillis() === routingAfter.updateTime?.toMillis(),
    allPlansValid: Object.values(domains).every(domain => domain.canApply),
    noMutationAttempted: true,
    conflictSafetyPassed: safety.safeToRequestApproval,
  };
  const report = {
    contractVersion: 'firebase-standalone-import-preview-v1',
    mode: 'dry-run',
    environment,
    projectId,
    createdAt: new Date().toISOString(),
    manifestChecksum: manifest.manifestChecksum,
    mutationAttempted: false,
    domains,
    totals,
    safety,
    approvalRequiredForApply: true,
    approvalHash,
    checks,
    verified: Object.values(checks).every(Boolean),
  };
  const output = resolve(arg('--report') || `output/standalone/s3-import-preview-${environment}.json`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ output, totals, checks, verified: report.verified }));
  if (!report.verified) process.exitCode = 3;
} finally {
  await deleteApp(app);
}
