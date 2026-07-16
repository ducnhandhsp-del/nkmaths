import { createHash } from 'node:crypto';

import { Timestamp, type DocumentData, type Firestore } from 'firebase-admin/firestore';

import { buildRentalMigrationPlan, type GasRentalSnapshot, type RentalMigrationResolution } from './migrationPlan';

export type RentalBackupDocument = { path: string; data: unknown };

export type RentalBackupManifest = {
  contractVersion: 'rental-recovery-backup-v1';
  backupId: string;
  capturedAt: string;
  source: { projectId: string; databaseId: '(default)' };
  scope: { domain: 'rental'; includesRouting: true; includesAudit: true; includesIdempotency: true };
  controls: { globalWriteLocked: true; rentalWriteLocked: true; rentalState: string; migrationBatchId: string };
  documentCount: number;
  contentChecksum: string;
  documents: RentalBackupDocument[];
};

export type RentalBackupVerification = {
  checked: number;
  matched: number;
  mismatches: Array<{ path: string; code: 'MISSING' | 'CONTENT_MISMATCH' }>;
  verified: boolean;
};

export type RentalShadowReport = {
  contractVersion: 'rental-shadow-report-v1';
  projectId: string;
  snapshotId: string;
  sourceChecksum: string;
  planHash: string;
  checkedAt: string;
  checked: number;
  matched: number;
  mismatches: Array<{ path: string; code: 'MISSING' | 'CONTENT_MISMATCH' }>;
  sourceTotalDue: number;
  firebaseTotalDue: number;
  sourceTotalPaid: number;
  firebaseTotalPaid: number;
  moneyDifference: number;
  criticalOrHigh: number;
  verified: boolean;
};

type TaggedValue = { __firestoreType: 'timestamp' | 'bytes'; value: string };

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function checksumDocuments(documents: RentalBackupDocument[]): string {
  return createHash('sha256').update(canonicalJson(documents)).digest('hex');
}

export function encodeFirestoreValue(value: unknown): unknown {
  if (value instanceof Timestamp) return { __firestoreType: 'timestamp', value: value.toDate().toISOString() } satisfies TaggedValue;
  if (value instanceof Date) return { __firestoreType: 'timestamp', value: value.toISOString() } satisfies TaggedValue;
  if (Buffer.isBuffer(value)) return { __firestoreType: 'bytes', value: value.toString('base64') } satisfies TaggedValue;
  if (Array.isArray(value)) return value.map(encodeFirestoreValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, encodeFirestoreValue(item)]));
  }
  return value;
}

export function decodeFirestoreValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeFirestoreValue);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (record.__firestoreType === 'timestamp' && typeof record.value === 'string') return Timestamp.fromDate(new Date(record.value));
    if (record.__firestoreType === 'bytes' && typeof record.value === 'string') return Buffer.from(record.value, 'base64');
    return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, decodeFirestoreValue(item)]));
  }
  return value;
}

function normalizeComparison(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('base64');
  if (Array.isArray(value)) return value.map(normalizeComparison);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, normalizeComparison(item)]));
  }
  return value;
}

function actionBelongsToRental(data: DocumentData): boolean {
  const action = String(data.action || '').toLowerCase();
  const entityType = String(data.entityType || '').toLowerCase();
  const resultRef = String(data.resultRef || '').toLowerCase();
  return action.includes('rental') || entityType.includes('rental') || resultRef.startsWith('rental');
}

async function collectionDocuments(db: Firestore, collection: string): Promise<RentalBackupDocument[]> {
  const snapshot = await db.collection(collection).get();
  return snapshot.docs.map(document => ({ path: document.ref.path, data: encodeFirestoreValue(document.data()) }));
}

export async function captureRentalBackup(db: Firestore, projectId: string, capturedAt = new Date().toISOString()): Promise<RentalBackupManifest> {
  const routingSnapshot = await db.doc('settings/backendRouting').get();
  if (!routingSnapshot.exists) throw new Error('Thiếu settings/backendRouting.');
  const routing = routingSnapshot.data() || {};
  const domains = routing.domains && typeof routing.domains === 'object' ? routing.domains as Record<string, unknown> : {};
  const rental = domains.rental && typeof domains.rental === 'object' ? domains.rental as Record<string, unknown> : {};
  if (routing.globalWriteLocked !== true || rental.writesEnabled !== false || rental.writeSource !== 'locked') {
    throw new Error('Chỉ backup rehearsal khi global/rental write đang khóa.');
  }

  const [slots, periods, payments, pricePlans, summaries, batches, auditLogs, idempotencyKeys] = await Promise.all([
    db.collection('rentalSlots').get(),
    collectionDocuments(db, 'rentalPeriods'),
    collectionDocuments(db, 'rentalPayments'),
    collectionDocuments(db, 'rentalPricePlans'),
    db.collection('monthlySummaries').where('domain', '==', 'rental').get(),
    db.collection('migrationBatches').where('domain', '==', 'rental').get(),
    db.collection('auditLogs').get(),
    db.collection('idempotencyKeys').get(),
  ]);
  const documents: RentalBackupDocument[] = [
    { path: routingSnapshot.ref.path, data: encodeFirestoreValue(routing) },
    ...slots.docs.map(document => ({ path: document.ref.path, data: encodeFirestoreValue(document.data()) })),
    ...periods,
    ...payments,
    ...pricePlans,
    ...summaries.docs.map(document => ({ path: document.ref.path, data: encodeFirestoreValue(document.data()) })),
    ...batches.docs.map(document => ({ path: document.ref.path, data: encodeFirestoreValue(document.data()) })),
    ...auditLogs.docs.filter(document => actionBelongsToRental(document.data())).map(document => ({ path: document.ref.path, data: encodeFirestoreValue(document.data()) })),
    ...idempotencyKeys.docs.filter(document => actionBelongsToRental(document.data())).map(document => ({ path: document.ref.path, data: encodeFirestoreValue(document.data()) })),
  ];
  for (const slot of slots.docs) {
    const rules = await slot.ref.collection('scheduleRules').get();
    documents.push(...rules.docs.map(document => ({ path: document.ref.path, data: encodeFirestoreValue(document.data()) })));
  }
  documents.sort((a, b) => a.path.localeCompare(b.path));
  const contentChecksum = checksumDocuments(documents);
  return {
    contractVersion: 'rental-recovery-backup-v1',
    backupId: `rental-backup-${capturedAt.replace(/[:.]/g, '-')}-${contentChecksum.slice(0, 12)}`,
    capturedAt,
    source: { projectId, databaseId: '(default)' },
    scope: { domain: 'rental', includesRouting: true, includesAudit: true, includesIdempotency: true },
    controls: {
      globalWriteLocked: true,
      rentalWriteLocked: true,
      rentalState: String(rental.state || ''),
      migrationBatchId: String(rental.migrationBatchId || ''),
    },
    documentCount: documents.length,
    contentChecksum,
    documents,
  };
}

export function parseRentalBackup(value: unknown): RentalBackupManifest {
  if (!value || typeof value !== 'object') throw new Error('Backup manifest không hợp lệ.');
  const manifest = value as RentalBackupManifest;
  if (manifest.contractVersion !== 'rental-recovery-backup-v1' || !Array.isArray(manifest.documents)) throw new Error('Backup contract không hợp lệ.');
  if (manifest.documentCount !== manifest.documents.length || manifest.contentChecksum !== checksumDocuments(manifest.documents)) throw new Error('Backup checksum/document count không khớp.');
  if (!manifest.controls?.globalWriteLocked || !manifest.controls?.rentalWriteLocked) throw new Error('Backup không chứng minh write lock.');
  for (const document of manifest.documents) {
    if (!document?.path || document.path.startsWith('/') || document.path.split('/').length % 2 !== 0) throw new Error('Backup chứa document path không hợp lệ.');
  }
  return manifest;
}

export async function restoreRentalBackup(db: Firestore, manifest: RentalBackupManifest): Promise<number> {
  const refs = manifest.documents.map(document => db.doc(document.path));
  for (let offset = 0; offset < refs.length; offset += 100) {
    const existing = await db.getAll(...refs.slice(offset, offset + 100));
    if (existing.some(snapshot => snapshot.exists)) throw new Error('Restore target không cô lập hoặc đã có document trùng.');
  }
  for (let offset = 0; offset < manifest.documents.length; offset += 400) {
    const batch = db.batch();
    for (const document of manifest.documents.slice(offset, offset + 400)) {
      batch.create(db.doc(document.path), decodeFirestoreValue(document.data) as DocumentData);
    }
    await batch.commit();
  }
  return manifest.documents.length;
}

export async function verifyRentalBackup(db: Firestore, manifest: RentalBackupManifest): Promise<RentalBackupVerification> {
  let matched = 0;
  const mismatches: RentalBackupVerification['mismatches'] = [];
  for (let offset = 0; offset < manifest.documents.length; offset += 100) {
    const expected = manifest.documents.slice(offset, offset + 100);
    const actual = await db.getAll(...expected.map(document => db.doc(document.path)));
    actual.forEach((snapshot, index) => {
      if (!snapshot.exists) { mismatches.push({ path: expected[index].path, code: 'MISSING' }); return; }
      const encoded = encodeFirestoreValue(snapshot.data());
      if (canonicalJson(encoded) === canonicalJson(expected[index].data)) matched += 1;
      else mismatches.push({ path: expected[index].path, code: 'CONTENT_MISMATCH' });
    });
  }
  return { checked: manifest.documentCount, matched, mismatches, verified: matched === manifest.documentCount && mismatches.length === 0 };
}

export async function shadowCompareRental(db: Firestore, projectId: string, snapshot: GasRentalSnapshot, resolutions: RentalMigrationResolution[]): Promise<RentalShadowReport> {
  const plan = buildRentalMigrationPlan(snapshot, resolutions);
  let matched = 0;
  const mismatches: RentalShadowReport['mismatches'] = [];
  let firebaseTotalDue = 0;
  let firebaseTotalPaid = 0;
  for (let offset = 0; offset < plan.documents.length; offset += 100) {
    const expected = plan.documents.slice(offset, offset + 100);
    const actual = await db.getAll(...expected.map(document => db.doc(document.path)));
    actual.forEach((document, index) => {
      if (!document.exists) { mismatches.push({ path: expected[index].path, code: 'MISSING' }); return; }
      if (expected[index].path.startsWith('rentalPeriods/')) {
        firebaseTotalDue += Number(document.get('amountDue') || 0);
        firebaseTotalPaid += Number(document.get('amountPaid') || 0);
      }
      if (canonicalJson(normalizeComparison(document.data())) === canonicalJson(expected[index].data)) matched += 1;
      else mismatches.push({ path: expected[index].path, code: 'CONTENT_MISMATCH' });
    });
  }
  const moneyDifference = (firebaseTotalDue - plan.reconciliation.sourceTotalDue) + (firebaseTotalPaid - plan.reconciliation.sourceTotalPaid);
  return {
    contractVersion: 'rental-shadow-report-v1', projectId, snapshotId: plan.snapshotId, sourceChecksum: plan.sourceChecksum,
    planHash: plan.planHash, checkedAt: new Date().toISOString(), checked: plan.documents.length, matched, mismatches,
    sourceTotalDue: plan.reconciliation.sourceTotalDue, firebaseTotalDue,
    sourceTotalPaid: plan.reconciliation.sourceTotalPaid, firebaseTotalPaid,
    moneyDifference, criticalOrHigh: plan.reconciliation.criticalOrHigh,
    verified: plan.reconciliation.canApply && moneyDifference === 0 && mismatches.length === 0 && matched === plan.documents.length,
  };
}
