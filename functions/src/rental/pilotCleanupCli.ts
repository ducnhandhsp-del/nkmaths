import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore, type DocumentReference } from 'firebase-admin/firestore';

import { decodeFirestoreValue, parseRentalBackup } from './recovery';

function arg(name: string): string {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(name);
  return index >= 0 ? String(argv[index + 1] || '') : '';
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function output(path: string, value: unknown): void {
  const target = resolve(path);
  if (relative(resolve('output'), target).startsWith('..')) throw new Error('Cleanup report bắt buộc nằm trong output/.');
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

async function main(): Promise<void> {
  const projectId = arg('--project');
  if (projectId !== 'ltnk-staging-20260715') throw new Error('Pilot cleanup chỉ được chạy trên staging đã duyệt.');
  const pilotId = arg('--pilot-id');
  if (!/^r1-staging-[a-z0-9-]{6,80}$/.test(pilotId)) throw new Error('Pilot ID không hợp lệ.');
  const slotId = arg('--slot-id');
  if (!/^[0-9a-f-]{36}$/i.test(slotId)) throw new Error('Slot ID không hợp lệ.');
  const backupPath = arg('--backup');
  const reportPath = arg('--report');
  if (!backupPath || !reportPath) throw new Error('Cần --backup và --report.');
  const manifest = parseRentalBackup(JSON.parse(readFileSync(resolve(backupPath), 'utf8')));
  if (manifest.source.projectId !== projectId) throw new Error('Backup không thuộc staging mục tiêu.');

  const app = initializeApp({ credential: applicationDefault(), projectId }, `rental-pilot-cleanup-${Date.now()}`);
  try {
    const db = getFirestore(app);
    const routingSnapshot = await db.doc('settings/backendRouting').get();
    const routing = routingSnapshot.data() || {};
    const rental = ((routing.domains as Record<string, unknown> | undefined)?.rental || {}) as Record<string, unknown>;
    if (routing.globalWriteLocked !== true || rental.writesEnabled !== false || rental.writeSource !== 'locked') {
      throw new Error('Phải khóa ghi staging trước khi lập kế hoạch cleanup.');
    }

    const slotRef = db.doc(`rentalSlots/${slotId}`);
    const slotSnapshot = await slotRef.get();
    if (!slotSnapshot.exists) throw new Error('Không tìm thấy slot pilot.');
    const slot = slotSnapshot.data() || {};
    const marker = `[pilot:${pilotId}]`;
    if (slot.note !== marker || slot.migrationBatchId || !slot.createdBy) {
      throw new Error('Slot không có marker pilot chính xác hoặc không phải dữ liệu tạo qua app.');
    }

    const [rules, periods, payments, idempotency] = await Promise.all([
      slotRef.collection('scheduleRules').get(),
      db.collection('rentalPeriods').where('slotId', '==', slotId).get(),
      db.collection('rentalPayments').where('slotId', '==', slotId).get(),
      db.collection('idempotencyKeys').get(),
    ]);
    const paymentIds = new Set(payments.docs.map(document => document.id));
    const periodIds = new Set(periods.docs.map(document => document.id));
    const idempotencyDocs = idempotency.docs.filter(document => {
      const resultRef = String(document.get('resultRef') || '');
      const entityId = resultRef.split('/').pop() || '';
      return entityId === slotId || paymentIds.has(entityId) || periodIds.has(entityId);
    });
    const uniqueKeySnapshots = await Promise.all([...paymentIds].map(paymentId => db.collection('uniqueKeys').where('entityId', '==', paymentId).get()));
    const uniqueKeyDocs = uniqueKeySnapshots.flatMap(snapshot => snapshot.docs);
    const monthKeys = [...new Set(periods.docs.map(document => String(document.get('monthKey') || '')).filter(Boolean))].sort();
    const summaryRestores = monthKeys.map(monthKey => {
      const path = `monthlySummaries/rental_${monthKey}`;
      const baseline = manifest.documents.find(document => document.path === path);
      if (!baseline) throw new Error(`Backup thiếu summary nền ${path}.`);
      return { path, data: decodeFirestoreValue(baseline.data) as Record<string, unknown> };
    });
    const deleteRefs: DocumentReference[] = [
      ...rules.docs.map(document => document.ref),
      ...payments.docs.map(document => document.ref),
      ...periods.docs.map(document => document.ref),
      ...uniqueKeyDocs.map(document => document.ref),
      ...idempotencyDocs.map(document => document.ref),
      slotRef,
    ];
    const paths = deleteRefs.map(ref => ref.path).sort();
    const approvalHash = createHash('sha256').update(canonicalJson({
      projectId, pilotId, slotId, marker, backupId: manifest.backupId, paths,
      summaries: summaryRestores.map(item => item.path),
    })).digest('hex');
    const apply = process.argv.includes('--apply');
    const report = {
      contractVersion: 'rental-pilot-cleanup-v1', projectId, pilotId, slotId,
      mode: apply ? 'apply' : 'plan', plannedAt: new Date().toISOString(), approvalHash,
      backupId: manifest.backupId, deleteCount: paths.length, deletePaths: paths,
      restoredSummaries: summaryRestores.map(item => item.path), auditLogsRetained: true,
    };
    output(reportPath, report);
    if (!apply) {
      console.log(`Rental pilot cleanup plan: documents=${paths.length} approvalHash=${approvalHash}`);
      return;
    }
    if (arg('--approve') !== approvalHash) throw new Error('Thiếu hoặc sai --approve; chạy plan ngay trước apply.');
    if (deleteRefs.length + summaryRestores.length + 1 > 450) throw new Error('Cleanup vượt giới hạn batch an toàn.');
    const batch = db.batch();
    deleteRefs.forEach(ref => batch.delete(ref));
    summaryRestores.forEach(item => batch.set(db.doc(item.path), item.data));
    batch.create(db.collection('auditLogs').doc(), {
      schemaVersion: 1, actorUid: 'rental-pilot-cleanup-cli', actorRole: 'owner',
      action: 'rental.pilotCleanup', entityType: 'rentalSlots', entityId: slotId,
      occurredAt: Timestamp.now(), resultCode: 'SUCCESS', source: 'pilot-cleanup-cli',
      pilotId, deletedDocumentCount: paths.length, restoredSummaries: summaryRestores.map(item => item.path),
    });
    await batch.commit();
    const [slotReadback, remainingPeriods, remainingPayments] = await Promise.all([
      slotRef.get(),
      db.collection('rentalPeriods').where('slotId', '==', slotId).get(),
      db.collection('rentalPayments').where('slotId', '==', slotId).get(),
    ]);
    const verified = !slotReadback.exists && remainingPeriods.empty && remainingPayments.empty;
    output(reportPath, { ...report, appliedAt: new Date().toISOString(), verified });
    console.log(`Rental pilot cleanup apply: verified=${verified}`);
    if (!verified) process.exitCode = 3;
  } finally {
    await deleteApp(app);
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Rental pilot cleanup failed.');
  process.exitCode = 1;
});
