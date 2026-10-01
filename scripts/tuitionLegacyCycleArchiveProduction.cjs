/* Guarded production archive for legacy tuition cycles.
 * Cycles are retained for history; this script only marks them historicalOnly
 * and never edits or deletes payments. Default mode is read-only dry-run.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const admin = require('C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/functions/node_modules/firebase-admin');

const args = process.argv.slice(2);
const arg = name => { const i = args.indexOf(name); return i >= 0 ? String(args[i + 1] || '') : ''; };
const projectId = arg('--project') || 'ltnk-prod-20260728';
const reportPath = path.resolve(arg('--report') || `docs/audits/TUITION_LEGACY_CYCLE_ARCHIVE_DRY_RUN_${new Date().toISOString().slice(0, 10)}.json`);
const outputPath = path.resolve(arg('--output') || `docs/audits/TUITION_LEGACY_CYCLE_ARCHIVE_APPLY_${new Date().toISOString().slice(0, 10)}.json`);
const backupPath = arg('--backup-report') ? path.resolve(arg('--backup-report')) : '';
const isApply = args.includes('--apply');
const approvePlan = arg('--approve-plan');
const ack = arg('--ack');
const expectedProject = 'ltnk-prod-20260728';

const str = value => String(value ?? '').trim();
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const paymentAmount = payment => num(payment.amount ?? payment.soTien ?? payment.SoTien);
const isVoided = payment => str(payment.status || 'confirmed').toLowerCase() === 'voided';
const canonical = value => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
};
const hash = value => crypto.createHash('sha256').update(canonical(value)).digest('hex');
const isoDate = value => {
  if (value && typeof value.toDate === 'function') return isoDate(value.toDate());
  const raw = str(value);
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (iso) return iso[1];
  const dmy = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(raw);
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : '';
};
const fail = message => { throw new Error(message); };

async function readCollection(db, name) {
  const snapshot = await db.collection(name).get();
  return snapshot.docs.map(doc => ({ id: doc.id, path: doc.ref.path, ...doc.data() }));
}
async function readChild(db, studentId, child) {
  const snapshot = await db.collection(`tuitionAccounts/${studentId}/${child}`).get();
  return snapshot.docs.map(doc => ({ id: doc.id, path: doc.ref.path, studentId, ...doc.data() }));
}

async function loadState(db) {
  const [students, payments, adjustments] = await Promise.all([
    readCollection(db, 'students'),
    readCollection(db, 'payments'),
    readCollection(db, 'financeAdjustments'),
  ]);
  const liveStudents = students.filter(student => student.legacyTombstone !== true);
  const groups = await Promise.all(liveStudents.map(async student => {
    const [cycles, periods] = await Promise.all([readChild(db, student.id, 'cycles'), readChild(db, student.id, 'periods')]);
    return { student, cycles, periods };
  }));
  const cycles = groups.flatMap(item => item.cycles);
  const periods = groups.flatMap(item => item.periods);
  const periodsByStudent = new Map();
  periods.forEach(period => periodsByStudent.set(period.studentId, (periodsByStudent.get(period.studentId) || 0) + 1));
  const paymentsByCycle = new Map();
  payments.forEach(payment => {
    if (isVoided(payment)) return;
    const cycleId = str(payment.tuitionCycleId || payment.effectiveTuitionCycleId);
    if (!cycleId) return;
    const key = `${str(payment.studentId || payment.MaHS)}/${cycleId}`;
    paymentsByCycle.set(key, (paymentsByCycle.get(key) || 0) + 1);
  });
  const adjustmentsByCycle = new Set();
  adjustments.forEach(adjustment => {
    [adjustment.sourceCycleId, adjustment.targetCycleId, adjustment.tuitionCycleId].map(str).filter(Boolean).forEach(cycleId => adjustmentsByCycle.add(`${str(adjustment.studentId)}/${cycleId}`));
  });
  const studentById = new Map(liveStudents.map(student => [student.id, student]));
  const targets = cycles.map(cycle => {
    const student = studentById.get(cycle.studentId) || {};
    const hasMonthlyPeriods = (periodsByStudent.get(cycle.studentId) || 0) > 0;
    const outstandingAmount = Math.max(0, num(cycle.outstandingAmount || cycle.balance || 0));
    const hasOutstandingStatus = ['due', 'overdue', 'partial'].includes(str(cycle.status).toLowerCase()) && outstandingAmount > 0;
    const referencedPayments = paymentsByCycle.get(`${cycle.studentId}/${cycle.id}`) || 0;
    const referencedAdjustments = adjustmentsByCycle.has(`${cycle.studentId}/${cycle.id}`);
    const alreadyArchived = cycle.historicalOnly === true || str(cycle.archiveState).toLowerCase() === 'archived';
    const eligible = !alreadyArchived && (hasMonthlyPeriods || (!hasOutstandingStatus && str(student.status).toLowerCase() === 'inactive'));
    const blockedReason = !eligible && !alreadyArchived
      ? hasOutstandingStatus ? 'legacy_cycle_has_outstanding_balance' : 'no_monthly_period_or_closed_paid_guard'
      : '';
    return {
      path: cycle.path,
      studentId: cycle.studentId,
      cycleId: cycle.id,
      status: str(cycle.status),
      outstandingAmount,
      hasMonthlyPeriods,
      studentStatus: str(student.status || 'active'),
      referencedPayments,
      referencedAdjustments,
      alreadyArchived,
      eligible,
      blockedReason,
      version: num(cycle.version || 0),
      fingerprint: hash({ path: cycle.path, studentId: cycle.studentId, cycleId: cycle.id, status: cycle.status || '', amountDue: cycle.amountDue || 0, outstandingAmount, paymentId: cycle.paymentId || '', paymentIds: cycle.paymentIds || [] }),
    };
  });
  const livePayments = payments.filter(payment => !isVoided(payment));
  const paymentParity = {
    count: livePayments.length,
    total: livePayments.reduce((sum, payment) => sum + paymentAmount(payment), 0),
    digest: hash(livePayments.map(payment => ({ id: payment.id, amount: paymentAmount(payment), status: payment.status || 'confirmed', tuitionPeriodId: payment.tuitionPeriodId || '', tuitionCycleId: payment.tuitionCycleId || '' })).sort((a, b) => a.id.localeCompare(b.id))),
  };
  const plan = {
    contractVersion: 'tuition-legacy-cycle-archive-v1',
    projectId,
    generatedAt: new Date().toISOString(),
    policy: { action: 'mark historicalOnly/archiveState; never delete cycle or edit payment', preserveReferencedHistory: true, monthlyStudentsOnly: true },
    sourceCounts: { students: liveStudents.length, cycles: cycles.length, periods: periods.length, payments: payments.length, adjustments: adjustments.length },
    paymentParity,
    targets: targets.filter(item => item.eligible),
    alreadyArchived: targets.filter(item => item.alreadyArchived),
    blocked: targets.filter(item => item.blockedReason),
  };
  plan.planHash = hash({ policy: plan.policy, sourceCounts: plan.sourceCounts, paymentParity: plan.paymentParity, targets: plan.targets, blocked: plan.blocked });
  return plan;
}

async function main() {
  if (projectId !== expectedProject) fail('Chỉ cho phép archive cycle trên production project đã chốt.');
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId }, `tuition-cycle-archive-${Date.now()}`);
  const db = admin.firestore(app);
  try {
    if (isApply) {
      if (!fs.existsSync(reportPath)) fail(`Không tìm thấy dry-run report: ${reportPath}`);
      const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      if (report.projectId !== expectedProject || report.contractVersion !== 'tuition-legacy-cycle-archive-v1') fail('Dry-run report không đúng production hoặc contract.');
      if (approvePlan !== report.planHash) fail(`Cần --approve-plan ${report.planHash}.`);
      if (ack !== `CONFIRM-PRODUCTION-TUITION-CYCLE-ARCHIVE-${report.planHash.slice(0, 12).toUpperCase()}`) fail(`Cần --ack CONFIRM-PRODUCTION-TUITION-CYCLE-ARCHIVE-${report.planHash.slice(0, 12).toUpperCase()}.`);
      if (!backupPath) fail('Apply production cần --backup-report.');
      const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
      const backupAt = Date.parse(str(backup.completedAt));
      if (backup.project !== expectedProject || backup.completed !== true || backup.routingLocked !== true || !str(backup.uri).startsWith('gs://') || !Number.isFinite(backupAt) || Date.now() - backupAt > 24 * 60 * 60 * 1000) fail('Backup report không hợp lệ, không khớp production hoặc đã quá 24 giờ.');
      const routing = (await db.doc('settings/backendRouting').get()).data() || {};
      if (routing.globalWriteLocked !== true) fail('Production phải khóa ghi trước archive.');
      const fresh = await loadState(db);
      if (fresh.planHash !== report.planHash) fail(`Dữ liệu production đã thay đổi sau dry-run; hash mới ${fresh.planHash}.`);
      const batchId = `tuition-legacy-cycle-archive-${report.planHash.slice(0, 24)}`;
      await db.doc(`migrationBatches/${batchId}`).set({ schemaVersion: 1, domain: 'finance', contractVersion: 'tuition-legacy-cycle-archive-v1', projectId, status: 'applying', planHash: report.planHash, backupUri: backup.uri, startedAt: admin.firestore.Timestamp.now(), targetCount: report.targets.length }, { merge: true });
      let writes = 0;
      for (let offset = 0; offset < report.targets.length; offset += 350) {
        const batch = db.batch();
        let count = 0;
        report.targets.slice(offset, offset + 350).forEach(target => {
          const ref = db.doc(target.path);
          batch.set(ref, { historicalOnly: true, archiveState: 'archived', archiveReason: 'monthly_tuition_cutover', archiveBatchId: batchId, archivedAt: admin.firestore.Timestamp.now(), archivedBy: 'tuition-legacy-cycle-archive', updatedAt: admin.firestore.Timestamp.now(), updatedBy: 'tuition-legacy-cycle-archive', version: num(target.version || 0) + 1 }, { merge: true });
          count += 1;
        });
        if (count) { await batch.commit(); writes += count; }
      }
      const after = await loadState(db);
      const archivedAfter = after.targets.length === 0 && after.alreadyArchived.length >= report.targets.length;
      const parityOk = after.paymentParity.count === report.paymentParity.count && after.paymentParity.total === report.paymentParity.total && after.paymentParity.digest === report.paymentParity.digest;
      const result = { ...report, mode: 'apply', status: archivedAfter && parityOk ? 'applied' : 'failed', writePerformed: writes > 0, batchId, writes, appliedAt: new Date().toISOString(), postApply: { archivedAfter, paymentParity: after.paymentParity, parityOk } };
      await db.doc(`migrationBatches/${batchId}`).set({ status: result.status, completedAt: admin.firestore.Timestamp.now(), writes, postApply: result.postApply }, { merge: true });
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
      if (result.status !== 'applied') fail(`Archive parity failed; xem ${outputPath}`);
      console.log(`Tuition legacy cycle archive: APPLIED targets=${report.targets.length} writes=${writes} parity=${parityOk} batchId=${batchId} output=${outputPath}`);
      return;
    }
    const report = await loadState(db);
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify({ ...report, status: 'ready_for_apply' }, null, 2)}\n`, 'utf8');
    console.log(`Tuition legacy cycle archive dry-run: READY cycles=${report.sourceCounts.cycles} targets=${report.targets.length} blocked=${report.blocked.length} alreadyArchived=${report.alreadyArchived.length} payments=${report.paymentParity.count} planHash=${report.planHash} report=${reportPath}`);
  } finally { await app.delete(); }
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
