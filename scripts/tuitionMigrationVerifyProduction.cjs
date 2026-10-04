/* Read-only post-apply verifier for the guarded production tuition migration. */
const fs = require('node:fs');
const path = require('node:path');
const admin = require('C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/functions/node_modules/firebase-admin');
const { isConfirmedPayment } = require('./tuitionPaymentStatus.cjs');

const args = process.argv.slice(2);
const arg = name => { const index = args.indexOf(name); return index >= 0 ? String(args[index + 1] || '') : ''; };
const projectId = arg('--project') || 'ltnk-prod-20260728';
const reportPath = path.resolve(arg('--report') || 'docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.json');
const applyPath = path.resolve(arg('--apply-report') || 'docs/audits/TUITION_MIGRATION_PRODUCTION_APPLY_2026-10-01.json');
const outputPath = path.resolve(arg('--output') || `docs/audits/TUITION_MIGRATION_PRODUCTION_VERIFY_${new Date().toISOString().slice(0, 10)}.json`);
const expectedProject = 'ltnk-prod-20260728';
const str = value => String(value ?? '').trim();
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const paymentAmount = payment => num(payment.amount || payment.soTien || payment.SoTien);
const fail = message => { throw new Error(message); };

async function readCollection(db, name) {
  const snapshot = await db.collection(name).get();
  return snapshot.docs.map(doc => ({ id: doc.id, path: doc.ref.path, ...doc.data() }));
}
async function readPaths(db, paths) {
  const snapshots = [];
  for (let offset = 0; offset < paths.length; offset += 100) snapshots.push(...await db.getAll(...paths.slice(offset, offset + 100).map(item => db.doc(item))));
  return snapshots;
}

async function main() {
  if (projectId !== expectedProject) fail('Chỉ cho phép verify migration trên production project đã chốt.');
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const apply = JSON.parse(fs.readFileSync(applyPath, 'utf8'));
  if (report.projectId !== expectedProject || apply.projectId !== expectedProject || apply.status !== 'applied') fail('Report verify không khớp production hoặc apply chưa ở trạng thái applied.');
  if (apply.planHash !== report.planHash || apply.writePerformed !== true) fail('Apply report không khớp plan hash hoặc chưa xác nhận đã ghi.');
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId }, `tuition-migration-verify-${Date.now()}`);
  const db = admin.firestore(app);
  try {
    const [payments, batches] = await Promise.all([readCollection(db, 'payments'), db.doc(`migrationBatches/tuition-production-migration-${report.planHash.slice(0, 24)}`).get()]);
    const liveConfirmed = payments.filter(isConfirmedPayment);
    const liveTotal = liveConfirmed.reduce((sum, item) => sum + paymentAmount(item), 0);
    const mappingRows = (report.receiptMappings || []).filter(item => ['proposed', 'review_required'].includes(item.status) && item.candidatePeriodId);
    const closedRows = (report.receiptMappings || []).filter(item => item.status === 'excluded_closed_paid');
    const paymentById = new Map(payments.map(item => [item.id, item]));
    const paymentChecks = mappingRows.map(mapping => {
      const payment = paymentById.get(mapping.paymentId);
      return { paymentId: mapping.paymentId, expectedPeriodId: mapping.candidatePeriodId, actualPeriodId: str(payment?.tuitionPeriodId), actualStatus: str(payment?.status || 'legacy-confirmed'), ok: Boolean(payment && isConfirmedPayment(payment) && payment.tuitionPeriodId === mapping.candidatePeriodId && payment.migrationPlanHash === report.planHash && paymentAmount(payment) === num(mapping.amount)) };
    });
    const closedChecks = closedRows.map(mapping => ({ paymentId: mapping.paymentId, actualPeriodId: str(paymentById.get(mapping.paymentId)?.tuitionPeriodId), ok: Boolean(paymentById.get(mapping.paymentId) && !paymentById.get(mapping.paymentId).tuitionPeriodId) }));
    const agreementPaths = (report.agreementPlans || []).map(item => item.path);
    const periodPaths = (report.periods || []).map(item => item.path);
    const [agreements, periods] = await Promise.all([readPaths(db, agreementPaths), readPaths(db, periodPaths)]);
    const agreementMap = new Map(agreements.filter(item => item.exists).map(item => [item.ref.path, item.data()]));
    const periodMap = new Map(periods.filter(item => item.exists).map(item => [item.ref.path, item.data()]));
    const agreementChecks = agreementPaths.map(item => ({ path: item, ok: agreementMap.has(item) && agreementMap.get(item).migrationPlanHash === report.planHash }));
    const periodChecks = periodPaths.map(item => ({ path: item, ok: periodMap.has(item) && periodMap.get(item).migrationPlanHash === report.planHash }));
    const result = {
      contractVersion: 'tuition-production-verify-v1', projectId, planHash: report.planHash, verifiedAt: new Date().toISOString(),
      batch: { exists: batches.exists, status: batches.get('status'), writes: num(batches.get('writes')), ok: batches.exists && batches.get('status') === 'applied' },
      financialParity: { liveConfirmedCount: liveConfirmed.length, expectedConfirmedCount: report.totals.confirmedReceiptCount, liveConfirmedTotal: liveTotal, expectedConfirmedTotal: report.totals.confirmedReceiptTotal, ok: liveConfirmed.length === report.totals.confirmedReceiptCount && liveTotal === report.totals.confirmedReceiptTotal },
      agreements: { expected: agreementPaths.length, found: agreementMap.size, ok: agreementChecks.every(item => item.ok) },
      periods: { expected: periodPaths.length, found: periodMap.size, ok: periodChecks.every(item => item.ok) },
      paymentLinks: { expected: mappingRows.length, linked: paymentChecks.filter(item => item.ok).length, ok: paymentChecks.every(item => item.ok) },
      closedPaidReceipts: { expected: closedChecks.length, preserved: closedChecks.filter(item => item.ok).length, ok: closedChecks.every(item => item.ok) },
      ok: batches.exists && batches.get('status') === 'applied' && liveConfirmed.length === report.totals.confirmedReceiptCount && liveTotal === report.totals.confirmedReceiptTotal && agreementChecks.every(item => item.ok) && periodChecks.every(item => item.ok) && paymentChecks.every(item => item.ok) && closedChecks.every(item => item.ok),
      failures: [...agreementChecks.filter(item => !item.ok), ...periodChecks.filter(item => !item.ok), ...paymentChecks.filter(item => !item.ok), ...closedChecks.filter(item => !item.ok)],
    };
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    if (!result.ok) fail(`Post-apply verify FAILED; xem ${outputPath}`);
    console.log(`Tuition production verify: OK agreements=${result.agreements.found} periods=${result.periods.found} paymentLinks=${result.paymentLinks.linked} closedPaidPreserved=${result.closedPaidReceipts.preserved} output=${outputPath}`);
  } finally { await app.delete(); }
}
main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
