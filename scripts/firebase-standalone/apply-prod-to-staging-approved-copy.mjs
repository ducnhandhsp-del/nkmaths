/*
 * Guarded one-way business-data copy: production -> staging.
 * - Never writes production.
 * - Never deletes staging-only documents.
 * - Never copies environment configuration, users, operational audit or idempotency data.
 * - Applies exact source documents, with staging update-time guards in atomic chunks.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { FieldValue, Timestamp, getFirestore } = require('firebase-admin/firestore');

const args = process.argv.slice(2);
const arg = name => { const index = args.indexOf(name); return index >= 0 ? String(args[index + 1] || '') : ''; };
const mode = arg('--mode') || 'preview';
const approval = arg('--approval');
const backupReportPath = resolve(arg('--backup-report') || 'output/audits/prod-staging-copy-2026-10-04/managed-backup-before-apply.json');
const reportPath = resolve(arg('--report') || `output/audits/prod-staging-copy-2026-10-04/copy-${mode}.json`);
const APPROVAL = 'CONFIRM-PROD-TO-STAGING-COPY-20261004';
const sourceProject = 'ltnk-prod-20260728';
const targetProject = 'ltnk-staging-20260715';
const copyRoots = new Set([
  'students', 'classes', 'teachers', 'enrollments', 'lessonSessions', 'scheduleOccurrences',
  'assessments', 'tuitionAgreements', 'tuitionAccounts', 'payments', 'expenses',
  'financeAdjustments', 'monthlySummaries', 'tuitionMonthlySnapshots', 'rentalSlots',
  'rentalPeriods', 'rentalPayments', 'rentalPricePlans',
]);
const chunkSize = 200;

if (!['preview', 'apply', 'verify'].includes(mode)) throw new Error('Mode chỉ nhận preview|apply|verify.');
if (mode === 'apply' && approval !== APPROVAL) throw new Error('Thiếu approval token apply chính xác.');
if (process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Không chạy copy cloud qua emulator.');

function normalize(value) {
  if (value === null || typeof value !== 'object') return value;
  if (typeof value.toMillis === 'function') return { timestamp: value.toMillis() };
  if (typeof value.path === 'string' && value.firestore) return { reference: value.path };
  if (Buffer.isBuffer(value)) return { bytes: value.toString('base64') };
  if (Array.isArray(value)) return value.map(normalize);
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])]));
}
function hash(data) { return createHash('sha256').update(JSON.stringify(normalize(data))).digest('hex'); }
function selectedPath(path) {
  const root = path.split('/')[0];
  if (copyRoots.has(root)) return true;
  // Only the known rental uniqueness dependencies are copied, never the general key store.
  return /^uniqueKeys\/rentalReceipt_[^/]+$/.test(path);
}
function publicDoc(snapshot) {
  return {
    path: snapshot.ref.path,
    hash: hash(snapshot.data()),
    updateTime: snapshot.updateTime.toDate().toISOString(),
    data: snapshot.data(),
  };
}
async function inventory(app, includeData) {
  const db = getFirestore(app);
  const documents = new Map();
  async function scan(collection) {
    const refs = await collection.listDocuments();
    for (let offset = 0; offset < refs.length; offset += 20) {
      await Promise.all(refs.slice(offset, offset + 20).map(async ref => {
        const snapshot = await ref.get();
        if (snapshot.exists && selectedPath(ref.path)) {
          const item = publicDoc(snapshot);
          documents.set(ref.path, includeData ? item : { path: item.path, hash: item.hash, updateTime: item.updateTime });
        }
        for (const child of await ref.listCollections()) await scan(child);
      }));
    }
  }
  for (const root of (await db.listCollections()).sort((a, b) => a.id.localeCompare(b.id))) await scan(root);
  return documents;
}
function plan(source, target) {
  const creates = [], updates = [], same = [];
  for (const [path, item] of [...source.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const targetItem = target.get(path);
    if (!targetItem) creates.push({ path, sourceHash: item.hash, sourceUpdateTime: item.updateTime });
    else if (targetItem.hash !== item.hash) updates.push({ path, sourceHash: item.hash, sourceUpdateTime: item.updateTime, targetHash: targetItem.hash, targetUpdateTime: targetItem.updateTime });
    else same.push({ path, sourceHash: item.hash });
  }
  const stagingOnly = [...target.keys()].filter(path => !source.has(path)).sort();
  const fingerprint = createHash('sha256').update(JSON.stringify({ creates, updates, same, stagingOnly })).digest('hex');
  return { creates, updates, same, stagingOnly, fingerprint };
}
function backup() {
  if (!existsSync(backupReportPath)) throw new Error(`Thiếu backup report: ${backupReportPath}`);
  const value = JSON.parse(readFileSync(backupReportPath, 'utf8'));
  const age = Date.now() - Date.parse(value.completedAt || '');
  if (value.project !== targetProject || value.completed !== true || value.routingLocked !== true || !String(value.uri || '').startsWith('gs://ltnk-staging-20260715-firestore-backup/') || !Number.isFinite(age) || age < 0 || age > 2 * 60 * 60 * 1000) {
    throw new Error('Backup staging không đúng project, chưa hoàn tất, không khóa ghi hoặc quá 2 giờ.');
  }
  return { uri: value.uri, completedAt: value.completedAt };
}
function withoutData(item) { const { data: unused, ...publicItem } = item; return publicItem; }
function writeReport(report) {
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}

const sourceApp = initializeApp({ credential: applicationDefault(), projectId: sourceProject }, 'approved-copy-source');
const targetApp = initializeApp({ credential: applicationDefault(), projectId: targetProject }, 'approved-copy-target');
const sourceDb = getFirestore(sourceApp);
const targetDb = getFirestore(targetApp);

try {
  const routing = (await targetDb.doc('settings/backendRouting').get()).data() || {};
  if (routing.globalWriteLocked !== true || routing.readyRouting?.mode !== 'locked') throw new Error('Staging phải khóa ghi trước copy.');

  // Two source reads establish a stable capture window without locking production.
  const source = await inventory(sourceApp, true);
  const sourceVerify = await inventory(sourceApp, false);
  const sourceChanged = [...source.entries()].filter(([path, item]) => {
    const refreshed = sourceVerify.get(path);
    return !refreshed || refreshed.hash !== item.hash || refreshed.updateTime !== item.updateTime;
  }).map(([path]) => path);
  const sourceRemoved = [...sourceVerify.keys()].filter(path => !source.has(path));
  if (sourceChanged.length || sourceRemoved.length) throw new Error(`Production thay đổi trong cửa sổ capture: changed=${sourceChanged.length}, added=${sourceRemoved.length}. Chạy lại preview.`);

  const target = await inventory(targetApp, false);
  const decision = plan(source, target);
  const manifest = {
    sourceProject,
    targetProject,
    policy: {
      commonPath: 'source_wins_exact_document',
      stagingOnly: 'preserve_no_delete',
      excludedRoots: ['settings', 'users', 'auditLogs', 'idempotencyKeys', 'migrationBatches', 'jobs', 'outbox'],
      rentalUnpaidConflict: 'source_wins_exact_status_and_version',
      summaries: 'copy_source_snapshot_then_rebuild_separately_when_approved',
    },
    creates: decision.creates,
    updates: decision.updates,
    sameCount: decision.same.length,
    stagingOnly: decision.stagingOnly,
    fingerprint: decision.fingerprint,
  };
  const manifestPath = resolve(`output/audits/prod-staging-copy-2026-10-04/approved-manifest-${mode}.json`);
  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  let backupEvidence = null;
  let appliedBatches = 0;
  let auditId = null;
  if (mode === 'apply') {
    backupEvidence = backup();
    const actions = [...decision.creates.map(item => ({ ...item, kind: 'create' })), ...decision.updates.map(item => ({ ...item, kind: 'update' }))];
    for (let start = 0; start < actions.length; start += chunkSize) {
      const group = actions.slice(start, start + chunkSize);
      await targetDb.runTransaction(async transaction => {
        const before = await Promise.all(group.map(item => transaction.get(targetDb.doc(item.path))));
        for (let index = 0; index < group.length; index += 1) {
          const action = group[index];
          const current = before[index];
          if (action.kind === 'create' && current.exists) throw new Error(`Target changed: expected missing ${action.path}`);
          if (action.kind === 'update' && (!current.exists || current.updateTime.toDate().toISOString() !== action.targetUpdateTime || hash(current.data()) !== action.targetHash)) throw new Error(`Target changed: ${action.path}`);
          const sourceItem = source.get(action.path);
          if (!sourceItem || sourceItem.hash !== action.sourceHash || sourceItem.updateTime !== action.sourceUpdateTime) throw new Error(`Source manifest mismatch: ${action.path}`);
          transaction.set(targetDb.doc(action.path), sourceItem.data, { merge: false });
        }
      });
      appliedBatches += 1;
    }
    const auditRef = targetDb.collection('auditLogs').doc();
    auditId = auditRef.id;
    await auditRef.create({
      schemaVersion: 2,
      action: 'copyProductionBusinessDataToStaging',
      entityType: 'environmentCopy',
      entityId: `prod-to-staging-${decision.fingerprint.slice(0, 16)}`,
      requestId: randomUUID(),
      resultCode: 'SUCCESS',
      source: 'maintenance-cli',
      actorUid: 'owner-approved-maintenance',
      actorRole: 'owner-approved-maintenance',
      occurredAt: Timestamp.now(),
      sourceProject,
      targetProject,
      backupUri: backupEvidence.uri,
      manifestFingerprint: decision.fingerprint,
      createCount: decision.creates.length,
      updateCount: decision.updates.length,
      preservedStagingOnlyCount: decision.stagingOnly.length,
      policy: 'source_wins_exact_document; staging_only_preserved; environment_configuration_excluded',
      changedFields: ['business-data-scope'],
    });
  }

  const readBack = mode === 'preview' ? null : plan(await inventory(sourceApp, false), await inventory(targetApp, false));
  const verified = mode === 'preview'
    ? true
    : readBack.creates.length === 0 && readBack.updates.length === 0 && readBack.same.length === source.size;
  const report = {
    contractVersion: 'prod-to-staging-business-copy-v1', mode, sourceProject, targetProject,
    routing: { globalWriteLocked: routing.globalWriteLocked === true, readyMode: routing.readyRouting?.mode || null },
    backup: backupEvidence, manifestPath, manifestFingerprint: decision.fingerprint,
    counts: { sourceScoped: source.size, create: decision.creates.length, update: decision.updates.length, same: decision.same.length, preserveStagingOnly: decision.stagingOnly.length },
    appliedBatches, auditId,
    readBack: readBack ? { create: readBack.creates.length, update: readBack.updates.length, same: readBack.same.length, preserveStagingOnly: readBack.stagingOnly.length, fingerprint: readBack.fingerprint } : null,
    verified,
    completedAt: new Date().toISOString(),
  };
  writeReport(report);
  console.log(JSON.stringify({ output: reportPath, ...report.counts, appliedBatches, auditId, verified }, null, 2));
  if (!verified) process.exitCode = 3;
} finally {
  await deleteApp(sourceApp);
  await deleteApp(targetApp);
}
