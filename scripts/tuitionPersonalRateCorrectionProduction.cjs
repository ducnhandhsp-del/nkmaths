/* Guarded correction: promote owner-confirmed 500,000đ legacy student rates to current agreements. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const admin = require('C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/functions/node_modules/firebase-admin');

const args = process.argv.slice(2);
const arg = name => { const i = args.indexOf(name); return i >= 0 ? String(args[i + 1] || '') : ''; };
const projectId = arg('--project') || 'ltnk-prod-20260728';
const baseReportPath = path.resolve(arg('--base-report') || 'docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.json');
const backupPath = arg('--backup-report') ? path.resolve(arg('--backup-report')) : '';
const outputPath = path.resolve(arg('--output') || `docs/audits/TUITION_PERSONAL_RATE_CORRECTION_${new Date().toISOString().slice(0, 10)}.json`);
const isApply = args.includes('--apply');
const approvePlan = arg('--approve-plan');
const ack = arg('--ack');
const expectedProject = 'ltnk-prod-20260728';
const amount = 500000;
const str = value => String(value ?? '').trim();
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const canonical = value => Array.isArray(value) ? `[${value.map(canonical).join(',')}]` : value && typeof value === 'object' ? `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}` : JSON.stringify(value) ?? 'null';
const hash = value => crypto.createHash('sha256').update(canonical(value)).digest('hex');
const fail = message => { throw new Error(message); };
async function readCollection(db, name) { const s = await db.collection(name).get(); return s.docs.map(d => ({ id: d.id, path: d.ref.path, ...d.data() })); }
async function readPaths(db, paths) { const out = []; for (let i = 0; i < paths.length; i += 100) out.push(...await db.getAll(...paths.slice(i, i + 100).map(item => db.doc(item)))); return out; }

async function main() {
  if (projectId !== expectedProject) fail('Chỉ cho phép correction trên production project đã chốt.');
  const report = JSON.parse(fs.readFileSync(baseReportPath, 'utf8'));
  const personalRates = Object.fromEntries((report.personalRateProposals || []).map(item => [item.studentId, amount]));
  const correctionPlanHash = hash({ contractVersion: 'tuition-personal-rate-correction-v1', basePlanHash: report.planHash, personalRates });
  if (approvePlan !== correctionPlanHash) fail(`Cần --approve-plan ${correctionPlanHash}.`);
  const expectedAck = `CONFIRM-PRODUCTION-TUITION-PERSONAL-RATE-${correctionPlanHash.slice(0, 12).toUpperCase()}`;
  if (isApply && ack !== expectedAck) fail(`Cần --ack ${expectedAck}.`);
  if (isApply && !backupPath) fail('Apply correction cần --backup-report.');
  const studentIds = Object.keys(personalRates);
  const periods = (report.periods || []).filter(item => studentIds.includes(item.studentId));
  const agreements = (report.agreementPlans || []).filter(item => studentIds.includes(item.studentId));
  if (agreements.length !== studentIds.length) fail('Không tìm đủ agreement plan cho 18 mức cá nhân.');
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId }, `tuition-personal-correction-${Date.now()}`);
  const db = admin.firestore(app);
  try {
    const routing = (await db.doc('settings/backendRouting').get()).data() || {};
    if (isApply && routing.globalWriteLocked !== true) fail('Production phải khóa ghi trước correction.');
    if (backupPath) {
      const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
      const at = Date.parse(str(backup.completedAt));
      if (backup.project !== expectedProject || backup.completed !== true || backup.routingLocked !== true || !str(backup.uri).startsWith('gs://') || !Number.isFinite(at) || Date.now() - at > 24 * 60 * 60 * 1000) fail('Backup correction không hợp lệ hoặc đã quá 24 giờ.');
    }
    const [agreementSnaps, periodSnaps] = await Promise.all([readPaths(db, agreements.map(item => item.path)), readPaths(db, periods.map(item => item.path))]);
    const agreementMap = new Map(agreementSnaps.map(s => [s.ref.path, s]));
    const periodMap = new Map(periodSnaps.map(s => [s.ref.path, s]));
    const agreementUpdates = [];
    agreements.forEach(plan => {
      const snap = agreementMap.get(plan.path);
      if (!snap?.exists || snap.get('migrationPlanHash') !== report.planHash || snap.get('amount') === undefined) fail(`Agreement ${plan.path} không còn đúng base migration.`);
      agreementUpdates.push({ path: plan.path, data: { amount, rateScope: 'student', rateSource: 'owner_confirmed_personal_rate', personalRateAmount: amount, migrationCorrectionPlanHash: correctionPlanHash, version: num(snap.get('version')) + 1 } });
    });
    const periodUpdates = [];
    periods.forEach(plan => {
      const snap = periodMap.get(plan.path);
      if (!snap?.exists || snap.get('migrationPlanHash') !== report.planHash) fail(`Period ${plan.path} không còn đúng base migration.`);
      const current = snap.data();
      const paid = num(current.amountPaid);
      const balance = Math.max(0, amount - paid + num(current.refundedAmount));
      const status = balance === 0 ? 'paid' : paid > 0 ? 'partial' : plan.periodStart > report.asOf ? 'upcoming' : 'unpaid';
      periodUpdates.push({ path: plan.path, data: { originalAmountDue: amount, amountDue: amount, balance, status, agreementSnapshot: { ...(current.agreementSnapshot || {}), amount, rateScope: 'student', rateSource: 'owner_confirmed_personal_rate' }, personalRateAmount: amount, rateScope: 'student', rateSource: 'owner_confirmed_personal_rate', migrationCorrectionPlanHash: correctionPlanHash, version: num(current.version) + 1 } });
    });
    const plan = { contractVersion: 'tuition-personal-rate-correction-v1', mode: isApply ? 'apply' : 'preflight', projectId, basePlanHash: report.planHash, correctionPlanHash, personalStudentCount: studentIds.length, agreementUpdateCount: agreementUpdates.length, periodUpdateCount: periodUpdates.length, writePerformed: false, generatedAt: new Date().toISOString() };
    if (!isApply) { fs.mkdirSync(path.dirname(outputPath), { recursive: true }); fs.writeFileSync(outputPath, `${JSON.stringify({ ...plan, status: 'preflight_ready' }, null, 2)}\n`); console.log(`Personal rate correction preflight: READY students=${studentIds.length} agreements=${agreementUpdates.length} periods=${periodUpdates.length} correctionPlanHash=${correctionPlanHash} output=${outputPath}`); return; }
    const batchId = `tuition-personal-rate-correction-${correctionPlanHash.slice(0, 24)}`;
    await db.doc(`migrationBatches/${batchId}`).set({ contractVersion: plan.contractVersion, domain: 'finance', projectId, status: 'applying', basePlanHash: report.planHash, correctionPlanHash, startedAt: admin.firestore.Timestamp.now(), personalStudentCount: studentIds.length }, { merge: true });
    let writes = 0;
    for (const updates of [agreementUpdates, periodUpdates]) for (let i = 0; i < updates.length; i += 350) { const batch = db.batch(); updates.slice(i, i + 350).forEach(item => { batch.update(db.doc(item.path), { ...item.data, updatedAt: admin.firestore.Timestamp.now(), updatedBy: 'tuition-personal-rate-correction' }); }); await batch.commit(); writes += Math.min(350, updates.length - i); }
    await db.doc(`migrationBatches/${batchId}`).set({ status: 'applied', completedAt: admin.firestore.Timestamp.now(), writes }, { merge: true });
    fs.mkdirSync(path.dirname(outputPath), { recursive: true }); fs.writeFileSync(outputPath, `${JSON.stringify({ ...plan, status: 'applied', writePerformed: true, batchId, writes, appliedAt: new Date().toISOString() }, null, 2)}\n`); console.log(`Personal rate correction: APPLIED students=${studentIds.length} agreements=${agreementUpdates.length} periods=${periodUpdates.length} writes=${writes} output=${outputPath}`);
  } finally { await app.delete(); }
}
main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
