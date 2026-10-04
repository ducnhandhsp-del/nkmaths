/* Guarded production rebuild. Preview is read-only; apply rebuilds all four
 * monthly summary domains through the reports contract. */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { executeReportsWrite } = require('./lib/reports/service.js');
const PROJECT_ID = 'ltnk-prod-20260728';
const args = process.argv.slice(2); const arg = name => { const index = args.indexOf(name); return index >= 0 ? String(args[index + 1] || '') : ''; };
const monthKey = arg('--month'); const mode = arg('--mode') || 'preview'; const backupPath = arg('--backup-report') ? resolve(arg('--backup-report')) : '';
const APPROVAL = `CONFIRM-PRODUCTION-MONTHLY-REBUILD-${monthKey}`;
if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey || '') || !['preview', 'apply', 'verify'].includes(mode)) throw new Error('Cần --month YYYY-MM và mode preview|apply|verify.');
if (mode === 'apply' && arg('--approval') !== APPROVAL) throw new Error(`Apply cần approval ${APPROVAL}.`);
const start = `${monthKey}-01`, next = new Date(`${start}T00:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 1); const end = next.toISOString().slice(0, 10);
const confirmed = status => !status || status === 'confirmed';
const sum = (docs, field) => docs.reduce((total, doc) => total + Number(doc.get(field) || 0), 0);
function backup() { if (!backupPath || !existsSync(backupPath)) throw new Error('Apply cần --backup-report tồn tại.'); const value = JSON.parse(readFileSync(backupPath, 'utf8')); const at = Date.parse(String(value.completedAt || '')); if (value.project !== PROJECT_ID || value.completed !== true || value.routingLocked !== true || !String(value.uri || '').startsWith('gs://ltnk-prod-20260728-firestore-backup/') || !Number.isFinite(at) || Date.now() - at > 24 * 60 * 60 * 1000) throw new Error('Backup production không hợp lệ hoặc quá 24 giờ.'); return value; }
const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID }, `rebuild-production-summary-${monthKey}-${mode}-${Date.now()}`); const db = getFirestore(app);
try {
  const routing = (await db.doc('settings/backendRouting').get()).data() || {};
  const [payments, expenses, adjustments, existing] = await Promise.all([db.collection('payments').where('paidDate', '>=', start).where('paidDate', '<', end).get(), db.collection('expenses').where('expenseDate', '>=', start).where('expenseDate', '<', end).get(), db.collection('financeAdjustments').where('effectiveDate', '>=', start).where('effectiveDate', '<', end).get(), db.doc(`monthlySummaries/${monthKey}-finance`).get()]);
  const refunds = adjustments.docs.filter(d => d.get('status') === 'confirmed' && d.get('type') === 'refund'); const reversals = adjustments.docs.filter(d => d.get('status') === 'confirmed' && d.get('type') === 'reversal' && d.get('originalType') === 'refund'); const confirmedPayments = payments.docs.filter(d => confirmed(d.get('status'))); const confirmedExpenses = expenses.docs.filter(d => confirmed(d.get('status')));
  const preview = { paymentCount: confirmedPayments.length, paymentTotal: sum(confirmedPayments, 'amount'), expenseCount: confirmedExpenses.length + refunds.length + reversals.length, expenseTotal: sum(confirmedExpenses, 'amount') + sum(refunds, 'amount') - sum(reversals, 'amount'), refundCount: refunds.length, refundReversalCount: reversals.length, refundTotal: sum(refunds, 'amount') - sum(reversals, 'amount') };
  let result = null, backupInfo = null;
  if (mode === 'apply') { if (routing.globalWriteLocked !== true) throw new Error('Production phải khóa ghi trước rebuild.'); backupInfo = backup(); result = await executeReportsWrite(db, { uid: 'owner-approved-monthly-rebuild-2026-10-04', role: 'owner', capabilities: ['reports.rebuild'] }, { action: 'rebuildMonthlySummaries', command: { requestId: randomUUID(), payload: { monthKey }, reason: `Owner-approved rebuild production monthly summaries ${monthKey}` } }, 'admin-web'); }
  const summaries = await Promise.all(['training', 'operations', 'finance', 'scores'].map(domain => db.doc(`monthlySummaries/${monthKey}-${domain}`).get())); const actual = summaries.find(d => d.id === `${monthKey}-finance`)?.data() || null;
  const verified = mode === 'preview' ? true : Boolean(actual && actual.paymentCount === preview.paymentCount && actual.paymentTotal === preview.paymentTotal && actual.expenseTotal === preview.expenseTotal && summaries.every(d => d.exists));
  const output = resolve(arg('--report') || `output/audits/finance-2026-10-04/rebuild-${monthKey}-${mode}.json`); mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, `${JSON.stringify({ contractVersion: 'production-monthly-summary-rebuild-v1', projectId: PROJECT_ID, monthKey, mode, routingLocked: routing.globalWriteLocked === true, backup: backupInfo ? { uri: backupInfo.uri, completedAt: backupInfo.completedAt } : null, beforeFinance: existing.exists ? existing.data() : null, previewFinance: preview, result, afterFinance: actual, summaryDomains: summaries.map(d => ({ path: d.ref.path, exists: d.exists })), verified, completedAt: new Date().toISOString() }, null, 2)}\n`); console.log(JSON.stringify({ mode, monthKey, output, preview, verified, routingLocked: routing.globalWriteLocked === true }, null, 2)); if (!verified) process.exitCode = 3;
} finally { await deleteApp(app); }
