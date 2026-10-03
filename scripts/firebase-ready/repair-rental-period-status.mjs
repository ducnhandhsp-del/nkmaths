import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const PROJECT_ID = 'ltnk-staging-20260715';
const ACTOR = 'codex-controlled-rental-period-repair-2026-10-03';
const APPROVAL = 'CONFIRM-STAGING-RENTAL-PERIOD-REPAIR';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { parseRentalBackup } = require('./lib/rental/recovery.js');

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const mode = args.includes('--apply') ? 'apply' : 'plan';
const projectId = arg('--project');
const periodId = arg('--period-id');
const expectedVersion = Number(arg('--expected-version'));
const expectedStatus = arg('--expected-status');
const nextStatus = arg('--next-status');
const asOf = arg('--as-of');
const backupPath = resolve(arg('--backup'));
const reportPath = resolve(arg('--report') || `output/rental-repair/period-status-${mode}.json`);

if (projectId !== PROJECT_ID) throw new Error('Repair chỉ được chạy trên staging đã duyệt.');
if (!/^[A-Za-z0-9-]+_\d{4}-\d{2}$/.test(periodId)) throw new Error('period-id không hợp lệ.');
if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new Error('expected-version không hợp lệ.');
if (expectedStatus !== 'unpaid' || nextStatus !== 'overdue') throw new Error('Repair này chỉ cho phép unpaid -> overdue.');
if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error('as-of phải là YYYY-MM-DD.');
if (!backupPath || !backupPath.startsWith(resolve('output'))) throw new Error('Backup phải nằm trong output/.');
if (!reportPath.startsWith(resolve('output'))) throw new Error('Report phải nằm trong output/.');
if (mode === 'apply' && arg('--approval') !== APPROVAL) throw new Error(`Apply cần approval chính xác: ${APPROVAL}`);

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function writeReport(value) {
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

const backup = parseRentalBackup(JSON.parse(readFileSync(backupPath, 'utf8')));
if (backup.source.projectId !== PROJECT_ID) throw new Error('Backup không thuộc staging mục tiêu.');
if (!backup.controls.globalWriteLocked || !backup.controls.rentalWriteLocked) throw new Error('Backup không chứng minh rental/global write đã khóa.');
if (!backup.documents.some(document => document.path === `rentalPeriods/${periodId}`)) throw new Error('Backup không chứa period mục tiêu.');

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID }, `rental-period-repair-${Date.now()}`);
const db = getFirestore(app);

try {
  const routingSnapshot = await db.doc('settings/backendRouting').get();
  const routing = routingSnapshot.data() || {};
  const rental = routing.domains?.rental || {};
  if (routing.globalWriteLocked !== true || rental.writeSource !== 'locked' || rental.writesEnabled !== false) {
    throw new Error('Phải khóa global/rental write trước repair.');
  }

  const periodRef = db.doc(`rentalPeriods/${periodId}`);
  const periodSnapshot = await periodRef.get();
  if (!periodSnapshot.exists) throw new Error('Không tìm thấy period mục tiêu.');
  const before = periodSnapshot.data() || {};
  const paymentSnapshot = await db.collection('rentalPayments').where('periodId', '==', periodId).get();
  if (paymentSnapshot.docs.some(document => document.get('status') === 'confirmed')) throw new Error('Period đã có payment confirmed; dừng repair.');
  if (before.status !== expectedStatus || Number(before.version) !== expectedVersion) throw new Error('Guard status/version không khớp snapshot đã duyệt.');
  if (Number(before.amountPaid) !== 0 || Number(before.balance) !== Number(before.amountDue) || before.paymentId) throw new Error('Guard amount/payment không khớp period chưa thu.');
  if (String(before.dueDate || '') >= asOf) throw new Error('dueDate chưa quá hạn tại mốc as-of; không được repair overdue.');

  const approvalHash = createHash('sha256').update(canonical({
    projectId: PROJECT_ID, periodId, expectedVersion, expectedStatus, nextStatus, asOf,
    backupId: backup.backupId, before: { status: before.status, version: before.version, amountDue: before.amountDue, amountPaid: before.amountPaid, balance: before.balance, paymentId: before.paymentId ?? null },
  })).digest('hex');
  const baseReport = {
    contractVersion: 'firebase-controlled-rental-period-repair-v1', mode, projectId: PROJECT_ID, periodId,
    backupId: backup.backupId, backupChecksum: backup.contentChecksum, expectedVersion, expectedStatus, nextStatus, asOf,
    actor: ACTOR, approval: APPROVAL, approvalHash, plannedAt: new Date().toISOString(),
    guard: { status: before.status, version: before.version, amountDue: before.amountDue, amountPaid: before.amountPaid, balance: before.balance, paymentId: before.paymentId ?? null, confirmedPayments: 0 },
    changedFields: ['status'],
  };
  if (mode === 'plan') {
    writeReport({ ...baseReport, verified: true });
    console.log(JSON.stringify({ mode, periodId, approvalHash, verified: true }));
  } else {
    if (arg('--approve') !== approvalHash) throw new Error('Thiếu hoặc sai --approve; chạy plan ngay trước apply.');

    const requestId = randomUUID();
    const occurredAt = Timestamp.now();
    await db.runTransaction(async transaction => {
      const currentSnapshot = await transaction.get(periodRef);
      const current = currentSnapshot.data() || {};
      if (current.status !== expectedStatus || Number(current.version) !== expectedVersion) throw new Error('Period đã thay đổi sau plan; không apply.');
      transaction.update(periodRef, { status: nextStatus, version: expectedVersion + 1, updatedAt: occurredAt, updatedBy: ACTOR });
      transaction.create(db.collection('auditLogs').doc(), {
        schemaVersion: 1, actorUid: ACTOR, actorRole: 'owner', action: 'rental.repairPeriodStatus', entityType: 'rentalPeriods', entityId: periodId,
        requestId, occurredAt, resultCode: 'SUCCESS', source: 'controlled-rental-repair', reason: 'Period quá hạn chưa thu nhưng status còn unpaid',
        beforeVersion: expectedVersion, afterVersion: expectedVersion + 1, expectedVersion, changedFields: ['status'], beforeStatus: expectedStatus, afterStatus: nextStatus,
      });
    });
    const afterSnapshot = await periodRef.get();
    const after = afterSnapshot.data() || {};
    const verified = after.status === nextStatus && Number(after.version) === expectedVersion + 1
      && Number(after.amountPaid) === 0 && Number(after.balance) === Number(after.amountDue) && !after.paymentId;
    const report = { ...baseReport, appliedAt: new Date().toISOString(), requestId, after: { status: after.status, version: after.version, amountDue: after.amountDue, amountPaid: after.amountPaid, balance: after.balance, paymentId: after.paymentId ?? null }, verified };
    writeReport(report);
    console.log(JSON.stringify({ mode, periodId, requestId, verified, beforeStatus: expectedStatus, afterStatus: after.status, beforeVersion: expectedVersion, afterVersion: after.version }));
    if (!verified) process.exitCode = 3;
  }
} finally {
  await deleteApp(app);
}
