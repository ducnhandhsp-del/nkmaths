/* Exact, guarded repair for the owner-confirmed HS041 receipt.
 * Preview is read-only. Apply changes one draft receipt to confirmed without
 * changing paidDate, amount, student, period linkage, or period aggregates. */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');

const PROJECT_ID = 'ltnk-prod-20260728';
const PAYMENT_PATH = 'payments/PT-260809-HS041-MS3M';
const PERIOD_PATH = 'tuitionAccounts/HS041/periods/period-2026-08-29';
const APPROVAL = 'CONFIRM-PRODUCTION-HS041-RECEIPT-REPAIR';
const ACTOR = 'owner-approved-hs041-receipt-repair-2026-10-04';
const args = process.argv.slice(2);
const arg = name => { const index = args.indexOf(name); return index >= 0 ? String(args[index + 1] || '') : ''; };
const mode = arg('--mode') || 'preview';
const reportPath = resolve(arg('--report') || `output/audits/finance-2026-10-04/hs041-repair-${mode}.json`);
const backupPath = arg('--backup-report') ? resolve(arg('--backup-report')) : '';
if (!['preview', 'apply', 'verify'].includes(mode)) throw new Error('Mode chỉ hỗ trợ preview|apply|verify.');
if (mode === 'apply' && arg('--approval') !== APPROVAL) throw new Error(`Apply cần approval ${APPROVAL}.`);
const fixed = value => Number(value || 0);
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
function publicPayment(data) {
  return { status: data.status || null, version: fixed(data.version), amount: fixed(data.amount), paidDate: data.paidDate || null, paidAt: data.paidAt || null, confirmedAt: data.confirmedAt || null, studentId: data.studentId || null, tuitionPeriodId: data.tuitionPeriodId || null, documentStatus: data.documentSnapshot?.status || null };
}
function publicPeriod(data) {
  return { status: data.status || null, version: fixed(data.version), amountDue: fixed(data.amountDue), amountPaid: fixed(data.amountPaid), balance: fixed(data.balance), studentId: data.studentId || null, agreementId: data.agreementId || null };
}
function assertBefore(payment, period) {
  const expectedPayment = { status: 'draft', version: 1, amount: 600000, paidDate: '2026-08-09', studentId: 'HS041', tuitionPeriodId: 'period-2026-08-29', documentStatus: 'draft' };
  const actualPayment = publicPayment(payment);
  for (const [field, expected] of Object.entries(expectedPayment)) if (actualPayment[field] !== expected) throw new Error(`${PAYMENT_PATH}.${field} đã thay đổi; expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actualPayment[field])}`);
  const expectedPeriod = { status: 'paid', version: 1, amountDue: 600000, amountPaid: 600000, balance: 0, studentId: 'HS041', agreementId: 'migration-HS041-2026-06-29' };
  const actualPeriod = publicPeriod(period);
  for (const [field, expected] of Object.entries(expectedPeriod)) if (actualPeriod[field] !== expected) throw new Error(`${PERIOD_PATH}.${field} đã thay đổi; expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actualPeriod[field])}`);
}
function readBackup() {
  if (!backupPath || !existsSync(backupPath)) throw new Error('Apply cần --backup-report tồn tại.');
  const backup = JSON.parse(readFileSync(backupPath, 'utf8'));
  const completedAt = Date.parse(String(backup.completedAt || ''));
  if (backup.project !== PROJECT_ID || backup.completed !== true || backup.routingLocked !== true || !String(backup.uri || '').startsWith('gs://ltnk-prod-20260728-firestore-backup/') || !Number.isFinite(completedAt) || Date.now() - completedAt > 24 * 60 * 60 * 1000) throw new Error('Backup production không đúng project/không khóa/không mới trong 24 giờ.');
  return backup;
}
const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID }, `repair-hs041-${mode}-${Date.now()}`);
const db = getFirestore(app);
try {
  const routing = (await db.doc('settings/backendRouting').get()).data() || {};
  const [paymentSnap, periodSnap, augustSummary] = await db.getAll(db.doc(PAYMENT_PATH), db.doc(PERIOD_PATH), db.doc('monthlySummaries/2026-08-finance'));
  if (!paymentSnap.exists || !periodSnap.exists) throw new Error('Thiếu phiếu hoặc kỳ HS041.');
  const beforePayment = paymentSnap.data(), beforePeriod = periodSnap.data();
  assertBefore(beforePayment, beforePeriod);
  let auditId = null;
  let backup = null;
  if (mode === 'apply') {
    if (routing.globalWriteLocked !== true) throw new Error('Production phải khóa ghi trước repair.');
    backup = readBackup();
    auditId = await db.runTransaction(async transaction => {
      const [payment, period] = await Promise.all([transaction.get(db.doc(PAYMENT_PATH)), transaction.get(db.doc(PERIOD_PATH))]);
      if (!payment.exists || !period.exists) throw new Error('Target biến mất trong transaction.');
      assertBefore(payment.data(), period.data());
      const now = Timestamp.now();
      const snapshot = { ...(payment.get('documentSnapshot') || {}), status: 'confirmed' };
      transaction.update(payment.ref, { status: 'confirmed', paidAt: now, confirmedAt: now, confirmedBy: ACTOR, documentSnapshot: snapshot, version: 2, updatedAt: now, updatedBy: ACTOR });
      const audit = db.collection('auditLogs').doc();
      transaction.create(audit, { schemaVersion: 2, actorUid: ACTOR, actorRole: 'owner-approved-maintenance', action: 'repairConfirmOwnerVerifiedReceipt', entityType: 'payment', entityId: 'PT-260809-HS041-MS3M', requestId: randomUUID(), occurredAt: now, resultCode: 'SUCCESS', source: 'maintenance-cli', reason: 'Owner xác nhận HS041 đã nộp; xác nhận phiếu nháp đã bị migration cộng số dư.', backupUri: backup.uri, changedFields: ['status', 'paidAt', 'confirmedAt', 'confirmedBy', 'documentSnapshot.status', 'version'], previousVersion: 1, nextVersion: 2, periodReadBack: publicPeriod(period.data()) });
      return audit.id;
    });
  }
  const [paymentAfter, periodAfter, auditAfter] = await Promise.all([db.doc(PAYMENT_PATH).get(), db.doc(PERIOD_PATH).get(), auditId ? db.doc(`auditLogs/${auditId}`).get() : Promise.resolve(null)]);
  const afterPayment = paymentAfter.data(), afterPeriod = periodAfter.data();
  const expectedConfirmed = mode !== 'preview';
  const verified = expectedConfirmed
    ? afterPayment?.status === 'confirmed' && fixed(afterPayment.version) === 2 && afterPayment?.tuitionPeriodId === 'period-2026-08-29' && fixed(afterPayment.amount) === 600000 && afterPeriod?.status === 'paid' && fixed(afterPeriod.amountPaid) === 600000 && fixed(afterPeriod.balance) === 0 && auditAfter?.exists
    : same(publicPayment(afterPayment), publicPayment(beforePayment)) && same(publicPeriod(afterPeriod), publicPeriod(beforePeriod));
  const report = { contractVersion: 'hs041-owner-confirmed-receipt-repair-v1', projectId: PROJECT_ID, mode, ownerEvidence: 'owner confirmed receipt paid in chat 2026-10-04', routing: { globalWriteLocked: routing.globalWriteLocked === true, readyMode: routing.readyRouting?.mode || null }, backup: backup ? { uri: backup.uri, completedAt: backup.completedAt } : null, targets: { payment: PAYMENT_PATH, period: PERIOD_PATH, impactedCashMonth: '2026-08', unchangedPeriodAggregate: true }, before: { payment: publicPayment(beforePayment), period: publicPeriod(beforePeriod), augustFinanceSummaryExists: augustSummary.exists }, after: { payment: publicPayment(afterPayment), period: publicPeriod(afterPeriod) }, auditId, verified, completedAt: new Date().toISOString() };
  mkdirSync(dirname(reportPath), { recursive: true }); writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ mode, reportPath, verified, routingLocked: report.routing.globalWriteLocked, auditId, impactedCashMonth: '2026-08' }, null, 2));
  if (!verified) process.exitCode = 3;
} finally { await deleteApp(app); }
