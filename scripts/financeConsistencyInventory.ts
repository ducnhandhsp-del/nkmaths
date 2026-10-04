import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

// Read-only: no set/update/delete or routing commands.
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, applicationDefault, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const projectId = 'ltnk-staging-20260715';
const app = initializeApp({ projectId, credential: applicationDefault() }, `finance-inventory-${Date.now()}`);
const db = getFirestore(app);
const read = async (path: string) => (await db.collection(path).get()).docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
try {
  const [students, agreements, payments, expenses, routing] = await Promise.all([read('students'), read('tuitionAgreements'), read('payments'), read('expenses'), db.doc('settings/backendRouting').get()]);
  const grouped = await Promise.all(students.map(async (student: any) => ({ studentId: student.id, periods: await read(`tuitionAccounts/${student.id}/periods`), cycles: await read(`tuitionAccounts/${student.id}/cycles`) })));
  const manifest = JSON.parse(readFileSync('docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.json', 'utf8'));
  const personalRateIds = (manifest.personalRateProposals || []).map((row: any) => row.studentId);
  const review = grouped.filter((row: any) => !row.periods.length).map((row: any) => ({ studentId: row.studentId, reason: 'No monthly periods', legacyCycleCount: row.cycles.length }));
  const periodIds = new Set(grouped.flatMap((row: any) => row.periods.map((p: any) => `${row.studentId}/${p.id}`)));
  const report = {
    projectId, layer: 'read-only Firestore inventory', checkedAt: new Date().toISOString(), writes: 0,
    globalWriteLocked: routing.data()?.globalWriteLocked,
    counts: { students: students.length, agreements: agreements.length, periods: periodIds.size, payments: payments.length, expenses: expenses.length },
    personalRates: personalRateIds.map((studentId: string) => ({ studentId, agreementAmounts: agreements.filter((row: any) => row.studentId === studentId && row.status === 'active').map((row: any) => row.amount), periodAmounts: grouped.find((row: any) => row.studentId === studentId)?.periods.map((row: any) => ({ id: row.id, amountDue: row.amountDue, originalAmountDue: row.originalAmountDue, version: row.version })) || [] })),
    review,
    unlinkedMonthlyPayments: payments.filter((p: any) => p.tuitionPeriodId && !periodIds.has(`${p.studentId}/${p.tuitionPeriodId}`)).map((p: any) => p.id),
    sourceHash: createHash('sha256').update(JSON.stringify({ agreements, grouped, payments, expenses })).digest('hex'),
  };
  const path = resolve('output/audits/finance-2026-10-03/monthly-consistency-staging-inventory.json');
  mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ projectId, counts: report.counts, reviewCount: review.length, personalRateCount: personalRateIds.length, globalWriteLocked: report.globalWriteLocked, writes: 0, report: path }));
} finally { await deleteApp(app); }
