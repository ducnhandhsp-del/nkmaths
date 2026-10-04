/* Guarded staging pilot repair for the copied, owner-confirmed HS041 receipt. */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const PROJECT_ID = 'ltnk-staging-20260715';
const PAYMENT_PATH = 'payments/PT-260809-HS041-MS3M';
const PERIOD_PATH = 'tuitionAccounts/HS041/periods/period-2026-08-29';
const APPROVAL = 'CONFIRM-STAGING-HS041-RECEIPT-REPAIR';
const ACTOR = 'staging-pilot-hs041-receipt-repair-2026-10-04';
const args = process.argv.slice(2); const arg = name => { const i = args.indexOf(name); return i >= 0 ? String(args[i + 1] || '') : ''; };
const mode = arg('--mode') || 'preview'; const reportPath = resolve(arg('--report') || `output/audits/finance-2026-10-04/staging-hs041-repair-${mode}.json`); const backupPath = arg('--backup-report') ? resolve(arg('--backup-report')) : '';
if (!['preview', 'apply', 'verify'].includes(mode)) throw new Error('Mode chỉ hỗ trợ preview|apply|verify.');
if (mode === 'apply' && arg('--approval') !== APPROVAL) throw new Error(`Apply cần approval ${APPROVAL}.`);
const num = value => Number(value || 0);
const publicPayment = data => ({ status: data.status || null, version: num(data.version), amount: num(data.amount), paidDate: data.paidDate || null, paidAt: data.paidAt || null, confirmedAt: data.confirmedAt || null, studentId: data.studentId || null, tuitionPeriodId: data.tuitionPeriodId || null, documentStatus: data.documentSnapshot?.status || null });
const publicPeriod = data => ({ status: data.status || null, version: num(data.version), amountDue: num(data.amountDue), amountPaid: num(data.amountPaid), balance: num(data.balance), studentId: data.studentId || null, agreementId: data.agreementId || null });
function assertBefore(payment, period) {
  const expectedPayment = { status: 'draft', version: 1, amount: 600000, paidDate: '2026-08-09', studentId: 'HS041', tuitionPeriodId: 'period-2026-08-29', documentStatus: 'draft' };
  const actualPayment = publicPayment(payment); for (const [field, expected] of Object.entries(expectedPayment)) if (actualPayment[field] !== expected) throw new Error(`${PAYMENT_PATH}.${field} expected=${JSON.stringify(expected)} actual=${JSON.stringify(actualPayment[field])}`);
  const expectedPeriod = { status: 'paid', version: 1, amountDue: 600000, amountPaid: 600000, balance: 0, studentId: 'HS041', agreementId: 'migration-HS041-2026-06-29' };
  const actualPeriod = publicPeriod(period); for (const [field, expected] of Object.entries(expectedPeriod)) if (actualPeriod[field] !== expected) throw new Error(`${PERIOD_PATH}.${field} expected=${JSON.stringify(expected)} actual=${JSON.stringify(actualPeriod[field])}`);
}
function readBackup() {
  if (!backupPath || !existsSync(backupPath)) throw new Error('Apply cần --backup-report tồn tại.');
  const backup = JSON.parse(readFileSync(backupPath, 'utf8')); const at = Date.parse(String(backup.completedAt || ''));
  if (backup.project !== PROJECT_ID || backup.completed !== true || backup.routingLocked !== true || !String(backup.uri || '').startsWith('gs://ltnk-staging-20260715-firestore-backup/') || !Number.isFinite(at) || Date.now() - at > 2 * 60 * 60 * 1000) throw new Error('Backup staging không hợp lệ hoặc quá 2 giờ.');
  return backup;
}
const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID }, `repair-staging-hs041-${mode}-${Date.now()}`); const db = getFirestore(app);
try {
  const routing = (await db.doc('settings/backendRouting').get()).data() || {};
  const [paymentSnap, periodSnap, augustSummary] = await db.getAll(db.doc(PAYMENT_PATH), db.doc(PERIOD_PATH), db.doc('monthlySummaries/2026-08-finance'));
  if (!paymentSnap.exists || !periodSnap.exists) throw new Error('Thiếu phiếu hoặc kỳ HS041 trên staging.');
  const beforePayment = paymentSnap.data(); const beforePeriod = periodSnap.data(); assertBefore(beforePayment, beforePeriod);
  let auditId = null; let backup = null;
  if (mode === 'apply') {
    if (routing.globalWriteLocked !== false || routing.readyRouting?.mode !== 'pilot') throw new Error('Staging phải ở pilot mode trước repair.');
    backup = readBackup();
    auditId = await db.runTransaction(async transaction => {
      const [payment, period] = await Promise.all([transaction.get(db.doc(PAYMENT_PATH)), transaction.get(db.doc(PERIOD_PATH))]);
      if (!payment.exists || !period.exists) throw new Error('Target biến mất trong transaction.');
      assertBefore(payment.data(), period.data());
      const now = Timestamp.now(); const snapshot = { ...(payment.get('documentSnapshot') || {}), status: 'confirmed' };
      transaction.update(payment.ref, { status: 'confirmed', paidAt: now, confirmedAt: now, confirmedBy: ACTOR, documentSnapshot: snapshot, version: 2, updatedAt: now, updatedBy: ACTOR });
      const audit = db.collection('auditLogs').doc();
      transaction.create(audit, { schemaVersion: 2, actorUid: ACTOR, actorRole: 'staging-pilot', action: 'repairConfirmOwnerVerifiedReceipt', entityType: 'payment', entityId: 'PT-260809-HS041-MS3M', requestId: randomUUID(), occurredAt: now, resultCode: 'SUCCESS', source: 'staging-pilot-cli', reason: 'Pilot xác nhận phiếu HS041 đã nộp theo owner evidence.', backupUri: backup.uri, changedFields: ['status', 'paidAt', 'confirmedAt', 'confirmedBy', 'documentSnapshot.status', 'version'], previousVersion: 1, nextVersion: 2, periodReadBack: publicPeriod(period.data()) });
      return audit.id;
    });
  }
  const [paymentAfter, periodAfter, auditAfter] = await Promise.all([db.doc(PAYMENT_PATH).get(), db.doc(PERIOD_PATH).get(), auditId ? db.doc(`auditLogs/${auditId}`).get() : Promise.resolve(null)]);
  const afterPayment = paymentAfter.data(); const afterPeriod = periodAfter.data();
  const verified = mode === 'preview' ? JSON.stringify(publicPayment(afterPayment)) === JSON.stringify(publicPayment(beforePayment)) && JSON.stringify(publicPeriod(afterPeriod)) === JSON.stringify(publicPeriod(beforePeriod)) : afterPayment?.status === 'confirmed' && num(afterPayment.version) === 2 && afterPayment?.tuitionPeriodId === 'period-2026-08-29' && num(afterPayment.amount) === 600000 && afterPeriod?.status === 'paid' && num(afterPeriod.amountPaid) === 600000 && num(afterPeriod.balance) === 0 && auditAfter?.exists;
  const report = { contractVersion: 'staging-hs041-receipt-repair-v1', projectId: PROJECT_ID, mode, ownerEvidence: 'owner confirmed receipt paid in chat 2026-10-04', routing: { globalWriteLocked: routing.globalWriteLocked === true, readyMode: routing.readyRouting?.mode || null }, backup: backup ? { uri: backup.uri, completedAt: backup.completedAt } : null, targets: { payment: PAYMENT_PATH, period: PERIOD_PATH, impactedCashMonth: '2026-08', unchangedPeriodAggregate: true }, before: { payment: publicPayment(beforePayment), period: publicPeriod(beforePeriod), augustFinanceSummaryExists: augustSummary.exists }, after: { payment: publicPayment(afterPayment), period: publicPeriod(afterPeriod) }, auditId, verified, completedAt: new Date().toISOString() };
  mkdirSync(dirname(reportPath), { recursive: true }); writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`); console.log(JSON.stringify({ mode, reportPath, verified, routingLocked: report.routing.globalWriteLocked, auditId }, null, 2)); if (!verified) process.exitCode = 3;
} finally { await deleteApp(app); }
