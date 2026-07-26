import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { canonicalJson, classifyPreviewDocument, evaluateImportSafety, sha256, validateImportManifest } from './import-contract.mjs';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore, Timestamp } = require('firebase-admin/firestore');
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
if (!projectId) throw new Error('Controlled apply chi ho tro dev/staging.');
const manifest = validateImportManifest(JSON.parse(readFileSync(resolve(arg('--manifest') || '.missing'), 'utf8')));
const preview = JSON.parse(readFileSync(resolve(arg('--preview') || '.missing'), 'utf8'));
if (preview.contractVersion !== 'firebase-standalone-import-preview-v1'
  || preview.environment !== environment
  || preview.projectId !== projectId
  || preview.manifestChecksum !== manifest.manifestChecksum
  || preview.verified !== true) throw new Error('Preview khong hop le/khong khop target.');
if (arg('--approval') !== preview.approvalHash) throw new Error('Thieu hoac sai owner approval hash.');
const actor = arg('--actor');
if (actor !== 'owner') throw new Error('Controlled apply can --actor owner.');
if (environment === 'staging') {
  const backup = JSON.parse(readFileSync(resolve(arg('--backup-evidence') || '.missing'), 'utf8'));
  if (backup.verified !== true || !String(backup.backupUri || '').startsWith('gs://ltnk-staging-20260715-firestore-backup/')) {
    throw new Error('Staging apply can managed backup evidence dat.');
  }
}

const builders = {
  students: buildStudentMigrationPlan,
  training: buildRosterMigrationPlan,
  operations: buildOperationsMigrationPlan,
  scores: buildScoresMigrationPlan,
  finance: buildFinanceMigrationPlan,
  reports: buildReportsMigrationPlan,
};
const plans = Object.fromEntries(Object.entries(manifest.domains).map(([domain, item]) => [
  domain,
  builders[domain](JSON.parse(readFileSync(item.path, 'utf8'))),
]));
const normalize = value => value instanceof Timestamp
  ? value.toDate().toISOString()
  : Array.isArray(value)
    ? value.map(normalize)
    : value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item)]))
      : value;
const timestamped = data => Object.fromEntries(Object.entries(data).map(([key, value]) => [
  key,
  /At$/.test(key) && typeof value === 'string' && !Number.isNaN(Date.parse(value))
    ? Timestamp.fromDate(new Date(value))
    : value,
]));

const app = initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app);
try {
  const routing = (await db.doc('settings/backendRouting').get()).data() || {};
  if (routing.globalWriteLocked !== true) throw new Error('Controlled import bat buoc globalWriteLocked=true.');
  const proposed = [];
  const liveTotals = { create: 0, update: 0, unchanged: 0, conflict: 0, rejected: 0, delete: 0 };
  for (const [domain, plan] of Object.entries(plans)) {
    for (let offset = 0; offset < plan.documents.length; offset += 100) {
      const documents = plan.documents.slice(offset, offset + 100);
      const current = await db.getAll(...documents.map(item => db.doc(item.path)));
      documents.forEach((document, index) => {
        const action = classifyPreviewDocument(document.data, current[index].exists ? normalize(current[index].data()) : null);
        liveTotals[action] += 1;
        if (action === 'create' || action === 'update') proposed.push({ domain, action, ...document });
      });
    }
    liveTotals.rejected += plan.issues.filter(issue => issue.severity === 'critical' || issue.severity === 'high').length;
  }
  const safety = evaluateImportSafety(liveTotals, {
    maxMutations: preview.safety.maxMutations,
    maxMutationRatio: preview.safety.maxMutationRatio,
  });
  const comparableKeys = ['create', 'update', 'unchanged', 'conflict', 'rejected', 'delete'];
  if (!comparableKeys.every(key => Number(preview.totals[key] || 0) === Number(liveTotals[key] || 0))) {
    throw new Error('Firestore da thay doi sau preview; phai preview va phe duyet lai.');
  }
  if (!safety.safeToRequestApproval) throw new Error('Controlled apply bi safety policy chan.');
  const requestId = arg('--request-id') || `standalone-import-${preview.approvalHash.slice(0, 24)}`;
  const jobRef = db.doc(`standaloneImportJobs/${preview.approvalHash}`);
  const auditRef = db.doc(`auditLogs/standalone-import-${preview.approvalHash}`);
  let replayed = false;
  await db.runTransaction(async transaction => {
    const existing = await transaction.get(jobRef);
    if (existing.exists) {
      const data = existing.data() || {};
      if (data.status === 'completed' && data.manifestChecksum === manifest.manifestChecksum && data.requestId === requestId) {
        replayed = true;
        return;
      }
      throw new Error('Import idempotency key da ton tai voi ket qua khac.');
    }
    for (const item of proposed) transaction.set(db.doc(item.path), timestamped(item.data));
    const completedAt = FieldValue.serverTimestamp();
    transaction.create(jobRef, {
      schemaVersion: 1,
      environment,
      projectId,
      requestId,
      actor,
      status: 'completed',
      manifestChecksum: manifest.manifestChecksum,
      approvalHash: preview.approvalHash,
      totals: liveTotals,
      mutationCount: proposed.length,
      createdAt: completedAt,
      completedAt,
    });
    transaction.create(auditRef, {
      schemaVersion: 1,
      eventName: 'standalone_import_apply',
      environment,
      projectId,
      requestId,
      actor,
      before: { previewTotals: preview.totals, routingLocked: true },
      after: { applied: proposed.length, preservedFirebaseOnly: preview.totals.firebaseOnlyPreserved || 0 },
      result: 'success',
      manifestChecksum: manifest.manifestChecksum,
      approvalHash: preview.approvalHash,
      changedPathHashes: proposed.map(item => sha256(item.path).slice(0, 16)),
      createdAt: completedAt,
    });
  });
  const report = {
    contractVersion: 'firebase-standalone-controlled-apply-v1',
    environment,
    projectId,
    requestId,
    actor,
    manifestChecksum: manifest.manifestChecksum,
    approvalHash: preview.approvalHash,
    liveTotals,
    safety,
    applied: replayed ? 0 : proposed.length,
    replayed,
    idempotent: true,
    deletes: 0,
    auditPathHash: sha256(auditRef.path).slice(0, 16),
    verified: true,
  };
  const output = resolve(arg('--report') || `output/standalone/s5-controlled-apply-${environment}.json`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ output, applied: report.applied, replayed, liveTotals, verified: true }));
} finally {
  await deleteApp(app);
}

