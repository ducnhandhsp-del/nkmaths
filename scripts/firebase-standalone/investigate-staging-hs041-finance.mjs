// Fixed-scope, read-only staging check for the owner-confirmed HS041 receipt
// and monthly finance snapshots. It never opens routing or mutates Firestore.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

if (process.argv.length !== 2 || process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('Chi ho tro read-only cloud staging, khong dung emulator hay tham so.');
}

const projectId = 'ltnk-staging-20260715';
const paymentPath = 'payments/PT-260809-HS041-MS3M';
const periodPath = 'tuitionAccounts/HS041/periods/period-2026-08-29';
const app = initializeApp({ credential: applicationDefault(), projectId }, 'staging-hs041-finance-investigation');
const db = getFirestore(app);

function normalize(value) {
  if (value === null || typeof value !== 'object') return value;
  if (typeof value.toMillis === 'function') return { timestamp: value.toMillis(), iso: value.toDate().toISOString() };
  if (Array.isArray(value)) return value.map(normalize);
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])]));
}
function compact(snapshot) {
  return snapshot.docs.map(doc => ({ path: doc.ref.path, data: normalize(doc.data()) })).sort((a, b) => a.path.localeCompare(b.path));
}
function isConfirmed(payment) {
  const status = String(payment?.status ?? '').trim().toLowerCase();
  return status === '' || status === 'confirmed';
}
function cashSummary(rows) {
  const confirmed = rows.filter(row => isConfirmed(row.data));
  return {
    paymentCount: confirmed.length,
    paymentTotal: confirmed.reduce((total, row) => total + Number(row.data.amount || row.data.soTien || 0), 0),
    draftCount: rows.filter(row => String(row.data.status || '').toLowerCase() === 'draft').length,
    voidedCount: rows.filter(row => String(row.data.status || '').toLowerCase() === 'voided').length,
  };
}

try {
  const read = await db.runTransaction(async transaction => {
    const [routing, student, payment, period, julySummary, augustSummary] = await transaction.getAll(
      db.doc('settings/backendRouting'),
      db.doc('students/HS041'),
      db.doc(paymentPath),
      db.doc(periodPath),
      db.doc('monthlySummaries/2026-07-finance'),
      db.doc('monthlySummaries/2026-08-finance'),
    );
    const [hsPayments, julyPayments, augustPayments, receiptAudit] = await Promise.all([
      transaction.get(db.collection('payments').where('studentId', '==', 'HS041')),
      transaction.get(db.collection('payments').where('paidDate', '>=', '2026-07-01').where('paidDate', '<', '2026-08-01')),
      transaction.get(db.collection('payments').where('paidDate', '>=', '2026-08-01').where('paidDate', '<', '2026-09-01')),
      transaction.get(db.collection('auditLogs').where('entityId', '==', 'PT-260809-HS041-MS3M')),
    ]);
    return {
      routing: routing.exists ? normalize(routing.data()) : null,
      student: student.exists ? normalize(student.data()) : null,
      payment: payment.exists ? normalize(payment.data()) : null,
      period: period.exists ? normalize(period.data()) : null,
      julySummary: julySummary.exists ? normalize(julySummary.data()) : null,
      augustSummary: augustSummary.exists ? normalize(augustSummary.data()) : null,
      hsPayments: compact(hsPayments),
      julyPayments: compact(julyPayments),
      augustPayments: compact(augustPayments),
      receiptAudit: compact(receiptAudit),
    };
  }, { readOnly: true });

  const report = {
    contractVersion: 'staging-hs041-finance-readonly-check-v1',
    projectId,
    readOnly: true,
    checkedAt: new Date().toISOString(),
    routing: {
      globalWriteLocked: read.routing?.globalWriteLocked ?? null,
      readyMode: read.routing?.readyRouting?.mode ?? null,
    },
    targets: {
      studentExists: read.student !== null,
      paymentPath,
      payment: read.payment,
      periodPath,
      period: read.period,
      receiptAuditCount: read.receiptAudit.length,
    },
    months: {
      july: { live: cashSummary(read.julyPayments), snapshot: read.julySummary },
      august: { live: cashSummary(read.augustPayments), snapshot: read.augustSummary },
    },
    hsPaymentCount: read.hsPayments.length,
    hsPayments: read.hsPayments.map(row => ({
      path: row.path,
      status: row.data.status ?? null,
      amount: Number(row.data.amount || row.data.soTien || 0),
      paidDate: row.data.paidDate || row.data.date || row.data.ngayThu || null,
      tuitionPeriodId: row.data.tuitionPeriodId || null,
      version: row.data.version ?? null,
    })),
    verified: true,
    limitations: [
      'Chi đọc Firestore staging; không xác nhận tiền thực tế và không thay đổi routing.',
      'So sánh snapshot với live cash dùng paidDate và status confirmed/legacy không status.',
      'Thiếu target trên staging là kết quả so sánh dữ liệu, không phải lỗi tự động repair.',
    ],
  };
  const output = resolve('output/audits/finance-2026-10-04/staging-hs041-finance-readonly-check.json');
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ output, routing: report.routing, targets: { studentExists: report.targets.studentExists, paymentExists: read.payment !== null, periodExists: read.period !== null }, july: report.months.july.live, august: report.months.august.live, verified: report.verified }, null, 2));
} finally {
  await deleteApp(app);
}
