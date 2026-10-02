/* Guarded production tuition migration apply.
 * Default mode is preflight only. Firestore writes require --apply, an
 * unchanged dry-run/manifest hash, a completed recent backup, locked routing,
 * and an exact acknowledgement token.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const admin = require('C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/functions/node_modules/firebase-admin');

const args = process.argv.slice(2);
const arg = name => { const index = args.indexOf(name); return index >= 0 ? String(args[index + 1] || '') : ''; };
const projectId = arg('--project') || 'ltnk-prod-20260728';
const reportPath = path.resolve(arg('--report') || 'docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.json');
const manifestPath = path.resolve(arg('--manifest') || 'docs/audits/TUITION_MIGRATION_PRODUCTION_REVIEW_MANIFEST_2026-10-01.json');
const backupPath = arg('--backup-report') ? path.resolve(arg('--backup-report')) : '';
const outputPath = path.resolve(arg('--output') || `docs/audits/TUITION_MIGRATION_PRODUCTION_APPLY_${new Date().toISOString().slice(0, 10)}.json`);
const isApply = args.includes('--apply');
const acknowledge = arg('--ack');
const approvePlan = arg('--approve-plan');
const expectedProject = 'ltnk-prod-20260728';

function str(value) { return String(value ?? '').trim(); }
function num(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }
function isoDate(value) {
  if (!value) return '';
  if (value && typeof value.toDate === 'function') return isoDate(value.toDate());
  const raw = str(value);
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (iso) return iso[1];
  const dmy = /^(\d{1,2})[\\/.\-](\d{1,2})[\\/.\-](\d{4})/.exec(raw);
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : '';
}
function addDays(value, days) { const date = new Date(`${value}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); }
function paymentAmount(payment) { return num(payment.amount || payment.soTien || payment.SoTien); }
function paymentVoided(payment) { return str(payment.status || 'confirmed').toLowerCase() === 'voided'; }
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
function hash(value) { return crypto.createHash('sha256').update(canonical(value)).digest('hex'); }
function normalizedComparable(value) {
  if (Array.isArray(value)) return value.map(normalizedComparable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => !['createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'version', 'amountPaid', 'refundedAmount', 'balance', 'status'].includes(key)).map(([key, child]) => [key, normalizedComparable(child)]));
  return value;
}
function sameImmutable(expected, actual) { return canonical(normalizedComparable(expected)) === canonical(normalizedComparable(actual)); }
async function readCollection(db, name) { const snapshot = await db.collection(name).get(); return snapshot.docs.map(doc => ({ id: doc.id, path: `${name}/${doc.id}`, ...doc.data() })); }
async function readPaths(db, paths) { const snapshots = []; for (let offset = 0; offset < paths.length; offset += 100) snapshots.push(...await db.getAll(...paths.slice(offset, offset + 100).map(item => db.doc(item)))); return snapshots; }
function fail(message) { throw new Error(message); }

async function main() {
  if (projectId !== expectedProject) fail('Chỉ cho phép apply migration học phí trên production project đã chốt.');
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (report.projectId !== expectedProject || report.status !== 'ready_for_apply_manifest') fail('Dry-run report không đúng production hoặc chưa ở trạng thái ready_for_apply_manifest.');
  if (manifest.projectId !== expectedProject || manifest.planHash !== report.planHash || manifest.applyEligibility !== true) fail('Review manifest không khớp plan hash hoặc chưa đủ điều kiện apply.');
  if (approvePlan !== report.planHash) fail(`Cần --approve-plan ${report.planHash}.`);
  if (isApply && acknowledge !== `CONFIRM-PRODUCTION-TUITION-MIGRATION-${report.planHash.slice(0, 12).toUpperCase()}`) fail(`Cần --ack CONFIRM-PRODUCTION-TUITION-MIGRATION-${report.planHash.slice(0, 12).toUpperCase()}.`);
  if (isApply && !backupPath) fail('Apply production cần --backup-report.');
  const mappingRows = (report.receiptMappings || []).filter(item => ['proposed', 'review_required'].includes(item.status) && item.candidatePeriodId);
  const priorityIds = new Set(manifest.decisions?.augustT7Receipts?.paymentIds || []);
  const expectedPriorityIds = new Set((report.priorityAugustT7 || []).map(item => item.paymentId));
  if (priorityIds.size !== expectedPriorityIds.size || [...expectedPriorityIds].some(id => !priorityIds.has(id))) fail('Manifest không bao phủ đúng 33 phiếu tháng 8/T7 trong report.');
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId }, `tuition-migration-apply-${Date.now()}`);
  const db = admin.firestore(app);
  try {
    const routing = (await db.doc('settings/backendRouting').get()).data() || {};
    if (isApply && routing.globalWriteLocked !== true) fail('Production phải khóa ghi toàn cục trước backup/apply.');
    let backup = null;
    if (backupPath) {
      backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
      if (backup.project !== expectedProject || backup.completed !== true || backup.routingLocked !== true || !str(backup.uri).startsWith('gs://')) fail('Backup report không hợp lệ hoặc không khớp production.');
      const backupAt = Date.parse(str(backup.completedAt));
      if (!Number.isFinite(backupAt) || Date.now() - backupAt > 24 * 60 * 60 * 1000 || backupAt > Date.now() + 5 * 60 * 1000) fail('Backup phải hoàn tất trong vòng 24 giờ và không ở tương lai.');
    }
    const [payments, agreements] = await Promise.all([readCollection(db, 'payments'), readCollection(db, 'tuitionAgreements')]);
    const livePayments = new Map(payments.map(item => [item.id, item]));
    const liveConfirmed = payments.filter(item => !paymentVoided(item));
    const liveTotal = liveConfirmed.reduce((sum, item) => sum + paymentAmount(item), 0);
    if (liveConfirmed.length !== report.totals.confirmedReceiptCount || liveTotal !== report.totals.confirmedReceiptTotal) fail('Live payment count/total differs from dry-run; run dry-run again.');
    const periodPaths = (report.periods || []).map(item => item.path);
    const agreementPaths = (report.agreementPlans || []).map(item => item.path);
    const [existingPeriods, existingAgreements] = await Promise.all([readPaths(db, periodPaths), readPaths(db, agreementPaths)]);
    const existingPeriodByPath = new Map(existingPeriods.map(snapshot => [snapshot.ref.path, snapshot]));
    const existingAgreementByPath = new Map(existingAgreements.map(snapshot => [snapshot.ref.path, snapshot]));
    const periodByStudentAndId = new Map();
    (report.periods || []).forEach(period => periodByStudentAndId.set(`${period.studentId}/${period.id}`, period));
    const paidByPeriod = new Map();
    const paymentUpdates = [];
    for (const mapping of mappingRows) {
      const payment = livePayments.get(mapping.paymentId);
      if (!payment) fail(`Không tìm thấy phiếu ${mapping.paymentId} trong production.`);
      if (paymentVoided(payment)) fail(`Phiếu ${mapping.paymentId} đã voided sau dry-run.`);
      if (paymentAmount(payment) !== num(mapping.amount)) fail(`Số tiền phiếu ${mapping.paymentId} thay đổi sau dry-run.`);
      const expectedPath = `tuitionAccounts/${mapping.studentId}/periods/${mapping.candidatePeriodId}`;
      if (!periodByStudentAndId.has(`${mapping.studentId}/${mapping.candidatePeriodId}`)) fail(`Mapping ${mapping.paymentId} trỏ tới kỳ không có trong plan.`);
      const currentPeriodId = str(payment.tuitionPeriodId);
      if (currentPeriodId && currentPeriodId !== mapping.candidatePeriodId) fail(`Phiếu ${mapping.paymentId} đã gắn kỳ khác (${currentPeriodId}).`);
      const key = `${mapping.studentId}/${mapping.candidatePeriodId}`;
      paidByPeriod.set(key, (paidByPeriod.get(key) || 0) + num(mapping.amount));
      if (!currentPeriodId) paymentUpdates.push({ paymentId: mapping.paymentId, path: `payments/${mapping.paymentId}`, tuitionPeriodId: mapping.candidatePeriodId, tuitionPeriodPath: expectedPath, mappingMethod: mapping.method, migrationPlanHash: report.planHash });
    }
    const studentPlanById = new Map((report.studentPlans || []).map(item => [item.studentId, item]));
    const agreementData = (report.agreementPlans || []).map(plan => {
      const student = studentPlanById.get(plan.studentId) || {};
      const closed = Boolean(student.endDate && student.endDate < report.asOf);
      return { path: plan.path, data: { schemaVersion: 1, version: 1, studentId: plan.studentId, amount: num(plan.amount), label: plan.label, effectiveFrom: plan.effectiveFrom, effectiveUntil: closed ? addDays(student.endDate, 1) : null, anchorDay: num(plan.anchorDay), cadence: 'monthly', status: closed ? 'closed' : 'active', source: 'production_tuition_migration', migrationPlanHash: report.planHash } };
    });
    const periodData = (report.periods || []).map(period => {
      const plan = studentPlanById.get(period.studentId) || {};
      const agreementId = `migration-${period.studentId}-${plan.startDate}`;
      const amountPaid = paidByPeriod.get(`${period.studentId}/${period.id}`) || 0;
      const balance = Math.max(0, num(period.amountDue) - amountPaid);
      const status = balance === 0 ? 'paid' : amountPaid > 0 ? 'partial' : period.periodStart > report.asOf ? 'upcoming' : 'unpaid';
      const end = new Date(`${period.periodEndExclusive}T00:00:00Z`);
      end.setUTCDate(end.getUTCDate() - 1);
      return { path: period.path, data: { schemaVersion: 1, version: 1, studentId: period.studentId, agreementId, periodStart: period.periodStart, periodEndExclusive: period.periodEndExclusive, tuitionMonth: end.getUTCMonth() + 1, tuitionYear: end.getUTCFullYear(), dueDate: period.periodEndExclusive, originalAmountDue: num(period.amountDue), adjustmentTotal: 0, amountDue: num(period.amountDue), amountPaid, refundedAmount: 0, balance, status, classId: period.classId || '', className: period.className || '', agreementSnapshot: { id: agreementId, amount: num(plan.rate), label: `Mức lớp đề xuất · ${period.className || period.classId || ''}`, anchorDay: num(plan.startDate?.slice(8, 10)) }, classSnapshot: { classId: period.classId || '', className: period.className || '' }, legacyCycleOverride: period.legacyCycleOverride || null, legacyMetadata: period.legacyMetadata || [], migrationGenerated: true, migrationPlanHash: report.planHash } };
    });
    const conflicts = [];
    agreementData.forEach(item => { const existing = existingAgreementByPath.get(item.path); if (existing?.exists && !sameImmutable(item.data, existing.data())) conflicts.push({ path: item.path, code: 'AGREEMENT_IMMUTABLE_MISMATCH' }); });
    periodData.forEach(item => { const existing = existingPeriodByPath.get(item.path); if (existing?.exists && !sameImmutable(item.data, existing.data())) conflicts.push({ path: item.path, code: 'PERIOD_IMMUTABLE_MISMATCH' }); });
    if (conflicts.length) fail(`Phát hiện ${conflicts.length} conflict immutable; không apply.`);
    const existingAgreementCount = agreementData.filter(item => existingAgreementByPath.get(item.path)?.exists).length;
    const existingPeriodCount = periodData.filter(item => existingPeriodByPath.get(item.path)?.exists).length;
    const plan = { contractVersion: 'tuition-production-apply-v1', mode: isApply ? 'apply' : 'preflight', projectId: expectedProject, reportPath, manifestPath, backupPath: backupPath || null, planHash: report.planHash, agreementCount: agreementData.length, periodCount: periodData.length, paymentMappingCount: mappingRows.length, paymentUpdateCount: paymentUpdates.length, existingAgreementCount, existingPeriodCount, closedPaidNoCurrentDebtCount: report.closedPaidNoCurrentDebt?.length || 0, financialParity: { count: liveConfirmed.length, total: liveTotal, expectedCount: report.totals.confirmedReceiptCount, expectedTotal: report.totals.confirmedReceiptTotal }, conflicts, writePerformed: false, generatedAt: new Date().toISOString() };
    if (!isApply) {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, `${JSON.stringify({ ...plan, status: 'preflight_ready' }, null, 2)}\n`, 'utf8');
      console.log(`Tuition production apply preflight: READY agreements=${agreementData.length} periods=${periodData.length} paymentMappings=${mappingRows.length} paymentUpdates=${paymentUpdates.length} existingAgreements=${existingAgreementCount} existingPeriods=${existingPeriodCount} planHash=${report.planHash} output=${outputPath}`);
      return;
    }
    const batchId = `tuition-production-migration-${report.planHash.slice(0, 24)}`;
    await db.doc(`migrationBatches/${batchId}`).set({ schemaVersion: 1, domain: 'finance', contractVersion: 'tuition-production-apply-v1', projectId: expectedProject, status: 'applying', planHash: report.planHash, backupUri: backup.uri, startedAt: admin.firestore.Timestamp.now(), agreementCount: agreementData.length, periodCount: periodData.length, paymentMappingCount: mappingRows.length, closedPaidNoCurrentDebt: report.closedPaidNoCurrentDebt || [] }, { merge: true });
    let writes = 0;
    for (let offset = 0; offset < agreementData.length; offset += 350) {
      const batch = db.batch(); let count = 0;
      agreementData.slice(offset, offset + 350).forEach(item => { if (!existingAgreementByPath.get(item.path)?.exists) { batch.create(db.doc(item.path), { ...item.data, createdAt: admin.firestore.Timestamp.now(), updatedAt: admin.firestore.Timestamp.now(), createdBy: 'tuition-production-apply', updatedBy: 'tuition-production-apply' }); count += 1; } });
      if (count) { await batch.commit(); writes += count; }
    }
    for (let offset = 0; offset < periodData.length; offset += 350) {
      const batch = db.batch(); let count = 0;
      periodData.slice(offset, offset + 350).forEach(item => { if (!existingPeriodByPath.get(item.path)?.exists) { batch.create(db.doc(item.path), { ...item.data, createdAt: admin.firestore.Timestamp.now(), updatedAt: admin.firestore.Timestamp.now(), createdBy: 'tuition-production-apply', updatedBy: 'tuition-production-apply' }); count += 1; } });
      if (count) { await batch.commit(); writes += count; }
    }
    for (let offset = 0; offset < paymentUpdates.length; offset += 350) {
      const batch = db.batch(); let count = 0;
      paymentUpdates.slice(offset, offset + 350).forEach(item => { batch.update(db.doc(item.path), { tuitionPeriodId: item.tuitionPeriodId, tuitionPeriodPath: item.tuitionPeriodPath, migrationMappingMethod: item.mappingMethod, migrationPlanHash: item.migrationPlanHash, updatedAt: admin.firestore.Timestamp.now(), updatedBy: 'tuition-production-apply' }); count += 1; });
      if (count) { await batch.commit(); writes += count; }
    }
    await db.doc(`migrationBatches/${batchId}`).set({ status: 'applied', completedAt: admin.firestore.Timestamp.now(), writes, existingAgreementCount, existingPeriodCount, paymentUpdateCount: paymentUpdates.length }, { merge: true });
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, `${JSON.stringify({ ...plan, status: 'applied', writePerformed: true, batchId, writes, appliedAt: new Date().toISOString() }, null, 2)}\n`, 'utf8');
    console.log(`Tuition production apply: APPLIED agreements=${agreementData.length} periods=${periodData.length} paymentUpdates=${paymentUpdates.length} writes=${writes} batchId=${batchId} output=${outputPath}`);
  } finally { await app.delete(); }
}
main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
