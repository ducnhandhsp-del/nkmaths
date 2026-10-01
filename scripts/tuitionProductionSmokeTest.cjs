/* Read-only production smoke tests for date-anchored tuition and legacy parity. */
const fs = require('node:fs');
const path = require('node:path');
const admin = require('C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/functions/node_modules/firebase-admin');
const args = process.argv.slice(2);
const arg = name => { const i = args.indexOf(name); return i >= 0 ? String(args[i + 1] || '') : ''; };
const projectId = arg('--project') || 'ltnk-prod-20260728';
const reportPath = path.resolve(arg('--report') || 'docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.json');
const outputPath = path.resolve(arg('--output') || `docs/audits/TUITION_PRODUCTION_SMOKE_TEST_${new Date().toISOString().slice(0, 10)}.json`);
const str = value => String(value ?? '').trim();
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const amount = item => num(item.amount || item.soTien || item.SoTien);
const fail = message => { throw new Error(message); };
async function collection(db, name) { const s = await db.collection(name).get(); return s.docs.map(d => ({ id: d.id, path: d.ref.path, ...d.data() })); }
async function main() {
  if (projectId !== 'ltnk-prod-20260728') fail('Smoke test chỉ chạy trên production đã chốt.');
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId }, `tuition-smoke-${Date.now()}`);
  const db = admin.firestore(app);
  try {
    const [students, payments, periods] = await Promise.all([collection(db, 'students'), collection(db, 'payments'), collection(db, 'tuitionAccounts')]);
    const allPeriods = [];
    const allCycles = [];
    for (const student of students) {
      const [periodSnap, cycleSnap] = await Promise.all([db.collection(`tuitionAccounts/${student.id}/periods`).get(), db.collection(`tuitionAccounts/${student.id}/cycles`).get()]);
      periodSnap.docs.forEach(d => allPeriods.push({ id: d.id, path: d.ref.path, studentId: student.id, ...d.data() }));
      cycleSnap.docs.forEach(d => allCycles.push({ id: d.id, path: d.ref.path, studentId: student.id, ...d.data() }));
    }
    const periodByPath = new Map(allPeriods.map(item => [item.path, item]));
    const periodById = new Map(allPeriods.map(item => [`${item.studentId}/${item.id}`, item]));
    const closedIds = new Set((report.closedPaidNoCurrentDebt || []).map(item => item.studentId));
    const personalIds = new Set((report.personalRateProposals || []).map(item => item.studentId));
    const personalRateRows = [];
    for (const studentId of personalIds) {
      const agreementPlan = (report.agreementPlans || []).find(item => item.studentId === studentId);
      const agreement = agreementPlan ? (await db.doc(agreementPlan.path).get()).data() : null;
      const studentPeriods = allPeriods.filter(item => item.studentId === studentId);
      personalRateRows.push({ studentId, agreementAmount: num(agreement?.amount), rateScope: str(agreement?.rateScope), periodAmounts: studentPeriods.map(item => num(item.amountDue)), ok: Boolean(agreement && num(agreement.amount) === 500000 && agreement.rateScope === 'student' && studentPeriods.length > 0 && studentPeriods.every(item => num(item.amountDue) === 500000)) });
    }
    const dateCases = ['2026-08-10', '2026-06-15'].map(startDate => {
      const matches = students.filter(item => str(item.startDate) === startDate && !closedIds.has(item.id));
      return { startDate, students: matches.map(student => { const first = allPeriods.filter(p => p.studentId === student.id).sort((a, b) => str(a.periodStart).localeCompare(str(b.periodStart)))[0]; return { studentId: student.id, name: student.name, periodStart: first?.periodStart || '', periodEndExclusive: first?.periodEndExclusive || '', ok: Boolean(first && first.periodStart === startDate) }; }), present: matches.length > 0, ok: matches.length === 0 || matches.every(student => allPeriods.some(p => p.studentId === student.id && p.periodStart === startDate)) };
    });
    const priority = (report.priorityAugustT7 || []).map(row => { const payment = payments.find(item => item.id === row.paymentId); const period = payment ? periodById.get(`${payment.studentId || payment.MaHS}/${payment.tuitionPeriodId}`) : null; return { paymentId: row.paymentId, studentId: row.studentId, tuitionPeriodId: payment?.tuitionPeriodId || '', periodStart: period?.periodStart || '', ok: Boolean(payment?.tuitionPeriodId && period) }; });
    const grouped = new Map(); payments.filter(item => str(item.status || 'confirmed').toLowerCase() !== 'voided' && item.tuitionPeriodId).forEach(item => { const key = `${item.studentId || item.MaHS}/${item.tuitionPeriodId}`; const list = grouped.get(key) || []; list.push(item); grouped.set(key, list); });
    const multiReceiptPeriods = [...grouped.entries()].filter(([, list]) => list.length > 1).map(([key, list]) => ({ key, count: list.length, total: list.reduce((sum, item) => sum + amount(item), 0), amounts: list.map(amount) }));
    const invalidPaymentAmounts = payments.filter(item => str(item.status || 'confirmed').toLowerCase() !== 'voided' && (!Number.isSafeInteger(amount(item)) || amount(item) <= 0)).map(item => item.id);
    const duplicateDebtKeys = allPeriods.filter(period => allCycles.some(cycle => cycle.studentId === period.studentId && cycle.id === period.id)).map(item => `${item.studentId}/${item.id}`);
    const unlinkedPayments = payments.filter(item => str(item.status || 'confirmed').toLowerCase() !== 'voided' && item.tuitionPeriodId && !periodById.has(`${item.studentId || item.MaHS}/${item.tuitionPeriodId}`)).map(item => item.id);
    const liveConfirmed = payments.filter(item => str(item.status || 'confirmed').toLowerCase() !== 'voided');
    const result = { contractVersion: 'tuition-production-smoke-v1', projectId, reportPlanHash: report.planHash, testedAt: new Date().toISOString(), personalRates: { expected: personalRateRows.length, verified: personalRateRows.filter(item => item.ok).length, ok: personalRateRows.every(item => item.ok), rows: personalRateRows }, dateCases, augustT7: { expected: priority.length, linked: priority.filter(item => item.ok).length, ok: priority.every(item => item.ok), rows: priority }, arbitraryAndMultipleReceipts: { multiReceiptPeriods, invalidPaymentAmounts, ok: invalidPaymentAmounts.length === 0 }, noDuplicateLegacyDebt: { periodCount: allPeriods.length, cycleCount: allCycles.length, duplicateDebtKeys, unlinkedPayments, ok: duplicateDebtKeys.length === 0 && unlinkedPayments.length === 0 }, parity: { confirmedCount: liveConfirmed.length, expectedCount: report.totals.confirmedReceiptCount, confirmedTotal: liveConfirmed.reduce((sum, item) => sum + amount(item), 0), expectedTotal: report.totals.confirmedReceiptTotal }, warnings: dateCases.filter(item => !item.present).map(item => `Không có học sinh bắt đầu đúng ${item.startDate} trong production để test trực tiếp.`) };
    result.ok = result.personalRates.ok && result.dateCases.every(item => item.ok) && result.augustT7.ok && result.arbitraryAndMultipleReceipts.ok && result.noDuplicateLegacyDebt.ok && result.parity.confirmedCount === result.parity.expectedCount && result.parity.confirmedTotal === result.parity.expectedTotal;
    fs.mkdirSync(path.dirname(outputPath), { recursive: true }); fs.writeFileSync(outputPath, `${JSON.stringify(result, null, 2)}\n`);
    if (!result.ok) fail(`Smoke test FAILED; xem ${outputPath}`);
    console.log(`Tuition production smoke test: OK dateCases=${dateCases.length} augustT7=${priority.length} multiReceiptPeriods=${multiReceiptPeriods.length} periods=${allPeriods.length} cycles=${allCycles.length} output=${outputPath}`);
  } finally { await app.delete(); }
}
main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
