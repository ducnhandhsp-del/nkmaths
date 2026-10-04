/* Final read-only finance audit for staging. Never opens routing or writes Firestore. */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

if (process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Audit cuối chỉ đọc staging cloud, không chạy emulator.');

const projectId = 'ltnk-staging-20260715';
const app = initializeApp({ credential: applicationDefault(), projectId }, 'final-finance-audit-staging');
const db = getFirestore(app);
const output = resolve('output/audits/finance-2026-10-04/final-finance-data-audit-staging.json');

const statusOf = value => String(value ?? '').trim().toLowerCase();
const isConfirmed = value => ['', 'confirmed'].includes(statusOf(value));
const isDraft = value => statusOf(value) === 'draft';
const amountOf = value => Math.max(0, Number(value || 0));

try {
  const [routingSnapshot, studentsSnapshot, paymentsSnapshot] = await Promise.all([
    db.doc('settings/backendRouting').get(),
    db.collection('students').get(),
    db.collection('payments').get(),
  ]);
  const routing = routingSnapshot.data() || {};
  const students = studentsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  const payments = paymentsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  const periodsByStudent = await Promise.all(students.map(async student => {
    const snapshot = await db.collection(`tuitionAccounts/${student.id}/periods`).get();
    return snapshot.docs.map(doc => ({ id: doc.id, studentId: student.id, ...doc.data() }));
  }));
  const periods = periodsByStudent.flat();
  const confirmedByPeriod = new Map();
  for (const payment of payments) {
    if (!isConfirmed(payment.status) || !payment.tuitionPeriodId) continue;
    const key = `${payment.studentId}/${payment.tuitionPeriodId}`;
    confirmedByPeriod.set(key, (confirmedByPeriod.get(key) || 0) + amountOf(payment.amount));
  }
  const calculated = periods.map(period => {
    const due = amountOf(period.originalAmountDue ?? period.amountDue);
    const collected = confirmedByPeriod.get(`${period.studentId}/${period.id}`) || 0;
    const balance = Math.max(0, due - collected);
    return { id: period.id, studentId: period.studentId, due, collected, balance, storedStatus: period.status || '' };
  });
  const personalRatePaid = calculated.filter(row => row.due === 500000 && row.collected >= 500000 && row.balance === 0);
  const falseHundredThousandDebt = personalRatePaid.filter(row => row.balance === 100000);
  const hs041Period = calculated.find(row => row.studentId === 'HS041' && row.id === 'period-2026-08-29');
  const hs041Payment = payments.find(payment => payment.id === 'PT-260809-HS041-MS3M');
  const draftPayments = payments.filter(payment => isDraft(payment.status));
  const draftAmountsExcluded = draftPayments.every(payment => !payment.tuitionPeriodId || !isConfirmed(payment.status));
  const report = {
    contractVersion: 'final-finance-data-audit-staging-v1',
    projectId,
    readOnly: true,
    checkedAt: new Date().toISOString(),
    routing: {
      globalWriteLocked: routing.globalWriteLocked === true,
      readyMode: routing.readyRouting?.mode || null,
    },
    counts: { students: students.length, payments: payments.length, periods: periods.length, confirmedPayments: payments.filter(payment => isConfirmed(payment.status)).length, draftPayments: draftPayments.length },
    checks: {
      routingLocked: routing.globalWriteLocked === true && routing.readyRouting?.mode === 'locked',
      hs041ConfirmedAndPaid: hs041Payment?.status === 'confirmed' && hs041Payment?.tuitionPeriodId === 'period-2026-08-29' && hs041Period?.due === 600000 && hs041Period?.collected === 600000 && hs041Period?.balance === 0,
      personalRate500kExamplesFound: personalRatePaid.length > 0,
      personalRate500kNoFalse100kDebt: falseHundredThousandDebt.length === 0,
      draftReceiptsExcludedFromCollectedCash: draftAmountsExcluded,
    },
    evidence: {
      hs041: { paymentId: hs041Payment?.id || null, status: hs041Payment?.status || null, tuitionPeriodId: hs041Payment?.tuitionPeriodId || null, amount: amountOf(hs041Payment?.amount), paidDate: hs041Payment?.paidDate || null, period: hs041Period || null },
      personalRate500kExamples: personalRatePaid.slice(0, 10),
      falseHundredThousandDebt: falseHundredThousandDebt.slice(0, 10),
      draftPaymentIds: draftPayments.map(payment => payment.id).slice(0, 20),
    },
    verified: false,
    limitations: [
      'Không mở khóa staging và không tạo/sửa/hủy chứng từ.',
      'Audit dữ liệu không thay thế UI thao tác ghi; thao tác tạo phiếu/thu cần một pilot với routing mở theo runbook.',
    ],
  };
  report.verified = Object.values(report.checks).every(Boolean);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ output, checks: report.checks, counts: report.counts, verified: report.verified }, null, 2));
  if (!report.verified) process.exitCode = 3;
} finally {
  await deleteApp(app);
}
