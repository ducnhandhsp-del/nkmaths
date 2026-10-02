/* Guarded production migration for tuition business-month metadata only. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const admin = require('C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/functions/node_modules/firebase-admin');

const PROJECT = 'ltnk-prod-20260728';
const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--verify') ? 'verify' : 'dry-run';
const postApplyVerify = process.argv.includes('--post-apply');
const asOf = process.env.TUITION_MONTH_MIGRATION_AS_OF || new Date().toISOString().slice(0, 10);
const outputDir = path.resolve(process.env.TUITION_MONTH_MIGRATION_OUTPUT || 'docs/audits');
const stem = `TUITION_PERIOD_MONTH_MIGRATION_PRODUCTION_${asOf}`;
const planPath = path.resolve(process.env.TUITION_MONTH_MIGRATION_PLAN || path.join(outputDir, `${stem}.json`));
const mdPath = path.resolve(process.env.TUITION_MONTH_MIGRATION_MD || path.join(outputDir, `${stem}.md`));
const applyPath = path.resolve(process.env.TUITION_MONTH_MIGRATION_APPLY || path.join(outputDir, `${stem}_APPLY.json`));
const verifyPath = path.resolve(process.env.TUITION_MONTH_MIGRATION_VERIFY || path.join(outputDir, `${stem}_VERIFY.json`));
const backupPath = path.resolve(process.env.TUITION_MONTH_MIGRATION_BACKUP || path.join(outputDir, `${stem}_BACKUP.json`));
const reportArg = process.argv.includes('--plan') ? process.argv[process.argv.indexOf('--plan') + 1] : '';
const backupArg = process.argv.includes('--backup-report') ? process.argv[process.argv.indexOf('--backup-report') + 1] : '';
const ackArg = process.argv.includes('--ack') ? process.argv[process.argv.indexOf('--ack') + 1] : '';

const str = value => String(value ?? '').trim();
const num = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const isoDate = value => {
  if (value && typeof value.toDate === 'function') return isoDate(value.toDate());
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const raw = str(value);
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw)?.[1];
  if (iso) return iso;
  const dmy = /^(\d{1,2})[\\/.\-](\d{1,2})[\\/.\-](\d{4})/.exec(raw);
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : '';
};
const voided = payment => str(payment.status || 'confirmed').toLowerCase() === 'voided';
const amount = payment => num(payment.amount || payment.soTien || payment.SoTien);
const canonical = value => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
};
const hash = value => crypto.createHash('sha256').update(canonical(value)).digest('hex');
const businessMonth = period => {
  const end = isoDate(period.periodEndExclusive);
  if (!end) return null;
  const last = new Date(`${end}T00:00:00Z`);
  if (!Number.isFinite(last.getTime())) return null;
  last.setUTCDate(last.getUTCDate() - 1);
  return { tuitionMonth: last.getUTCMonth() + 1, tuitionYear: last.getUTCFullYear() };
};
const snapshotMonth = snapshot => ({ tuitionMonth: num(snapshot?.tuitionMonth), tuitionYear: num(snapshot?.tuitionYear) });
const sameMonth = (row, month) => num(row.tuitionMonth) === month.tuitionMonth && num(row.tuitionYear) === month.tuitionYear;
const fail = message => { throw new Error(message); };

async function readCollection(db, name) {
  const snapshot = await db.collection(name).get();
  return snapshot.docs.map(doc => ({ id: doc.id, path: doc.ref.path, ...doc.data() }));
}
async function readAllPeriods(db, students) {
  const groups = await Promise.all(students.filter(student => student.legacyTombstone !== true).map(async student => {
    const snapshot = await db.collection(`tuitionAccounts/${student.id}/periods`).get();
    return snapshot.docs.map(doc => ({ id: doc.id, path: doc.ref.path, studentId: student.id, ...doc.data() }));
  }));
  return groups.flat();
}
async function readPaths(db, paths) {
  const snapshots = [];
  for (let offset = 0; offset < paths.length; offset += 100) snapshots.push(...await db.getAll(...paths.slice(offset, offset + 100).map(item => db.doc(item))));
  return snapshots;
}

async function buildPlan(db) {
  const [students, payments] = await Promise.all([readCollection(db, 'students'), readCollection(db, 'payments')]);
  const periods = await readAllPeriods(db, students);
  const periodByKey = new Map(periods.map(period => [`${period.studentId}/${period.id}`, period]));
  const periodUpdates = periods.flatMap(period => {
    const target = businessMonth(period);
    if (!target || sameMonth(period, target)) return [];
    return [{
      path: period.path,
      studentId: period.studentId,
      periodId: period.id,
      periodStart: str(period.periodStart),
      periodEndExclusive: str(period.periodEndExclusive),
      before: { tuitionMonth: num(period.tuitionMonth), tuitionYear: num(period.tuitionYear) },
      target,
    }];
  });
  const receiptUpdates = payments.filter(payment => !voided(payment)).flatMap(payment => {
    const studentId = str(payment.studentId || payment.MaHS);
    const periodId = str(payment.tuitionPeriodId);
    const period = periodByKey.get(`${studentId}/${periodId}`);
    const target = period ? businessMonth(period) : null;
    if (!period || !target) return [];
    const before = { tuitionMonth: num(payment.tuitionMonth || payment.thangHP || payment.ThangHP), tuitionYear: num(payment.tuitionYear || payment.namHP || payment.NamHP) };
    if (before.tuitionMonth === target.tuitionMonth && before.tuitionYear === target.tuitionYear) return [];
    return [{
      path: payment.path || `payments/${payment.id}`,
      paymentId: payment.id,
      studentId,
      tuitionPeriodId: periodId,
      amount: amount(payment),
      before,
      beforeSnapshot: snapshotMonth(payment.documentSnapshot),
      target,
    }];
  });
  const confirmed = payments.filter(payment => !voided(payment));
  const baseline = {
    confirmedReceiptCount: confirmed.length,
    confirmedReceiptTotal: confirmed.reduce((sum, payment) => sum + amount(payment), 0),
    linkedReceiptCount: confirmed.filter(payment => str(payment.tuitionPeriodId)).length,
    linkedReceiptTotal: confirmed.filter(payment => str(payment.tuitionPeriodId)).reduce((sum, payment) => sum + amount(payment), 0),
  };
  const payload = { contractVersion: 'tuition-period-month-migration-v1', projectId: PROJECT, asOf, baseline, periodUpdates, receiptUpdates };
  return { ...payload, planHash: hash(payload), generatedAt: new Date().toISOString(), readOnly: true };
}

function writePlan(plan) {
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(planPath, `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
  const md = [
    `# Migration metadata tháng học phí production — ${asOf}`, '',
    `- Project: \`${PROJECT}\``,
    '- Chế độ: dry-run read-only; chưa ghi Firestore',
    `- Plan hash: \`${plan.planHash}\``, '',
    '## Phạm vi', '',
    `- Kỳ cần cập nhật metadata: **${plan.periodUpdates.length}**`,
    `- Phiếu cần cập nhật metadata: **${plan.receiptUpdates.length}**`,
    `- Phiếu hợp lệ: ${plan.baseline.confirmedReceiptCount}; tổng: ${plan.baseline.confirmedReceiptTotal.toLocaleString('vi-VN')}đ`,
    `- Phiếu không có kỳ (giữ nguyên, gồm HS045 nếu còn): ${plan.baseline.confirmedReceiptCount - plan.baseline.linkedReceiptCount}`,
    '', '## Quy tắc', '',
    '- Tháng nghiệp vụ = tháng của ngày dịch vụ cuối cùng (`periodEndExclusive - 1 ngày`).',
    '- Chỉ cập nhật `tuitionMonth/tuitionYear` của kỳ và phiếu đã có kỳ xác định.',
    '- Giữ nguyên số tiền, ngày thu, trạng thái, mã phiếu, `tuitionPeriodId` và lịch sử.',
    '- Cập nhật cùng metadata trong `documentSnapshot` của phiếu để biên lai truy nguyên nhất quán.',
    '', '## Điều kiện apply', '',
    '- Production phải khóa ghi toàn cục.',
    '- Count/tổng tiền live phải khớp baseline.',
    '- Mỗi bản ghi chỉ được ở trạng thái before hoặc target; trạng thái khác sẽ dừng job.',
    '- Có backup Firestore mới trong 24 giờ và có `gs://` URI.',
  ].join('\n');
  fs.writeFileSync(mdPath, `${md}\n`, 'utf8');
}

async function main() {
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId: PROJECT }, `tuition-period-month-migration-${Date.now()}`);
  const db = admin.firestore(app);
  try {
    if (mode === 'dry-run') {
      const plan = await buildPlan(db);
      writePlan(plan);
      console.log(`Tuition period-month migration dry-run: periods=${plan.periodUpdates.length} receipts=${plan.receiptUpdates.length} planHash=${plan.planHash} output=${planPath}`);
      return;
    }
    const sourcePath = path.resolve(reportArg || planPath);
    const plan = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
    if (plan.projectId !== PROJECT || plan.contractVersion !== 'tuition-period-month-migration-v1') fail('Plan không khớp production hoặc contract version.');
    const expectedAck = `CONFIRM-PRODUCTION-TUITION-MONTH-${plan.planHash.slice(0, 12).toUpperCase()}`;
    if (mode === 'apply' && ackArg !== expectedAck) fail(`Cần --ack ${expectedAck}`);
    const routing = (await db.doc('settings/backendRouting').get()).data() || {};
    if (mode === 'apply' && routing.globalWriteLocked !== true) fail('Production phải khóa ghi toàn cục trước apply.');
    if (mode === 'apply') {
      const backup = JSON.parse(fs.readFileSync(path.resolve(backupArg), 'utf8'));
      if (backup.project !== PROJECT || backup.completed !== true || backup.routingLocked !== true || !str(backup.uri).startsWith('gs://')) fail('Backup report không hợp lệ.');
      const backupAt = Date.parse(str(backup.completedAt));
      if (!Number.isFinite(backupAt) || Date.now() - backupAt > 24 * 60 * 60 * 1000 || backupAt > Date.now() + 5 * 60 * 1000) fail('Backup phải hoàn tất trong 24 giờ.');
    }
    const [students, payments] = await Promise.all([readCollection(db, 'students'), readCollection(db, 'payments')]);
    const periods = await readAllPeriods(db, students);
    const periodMap = new Map(periods.map(period => [period.path, period]));
    const paymentMap = new Map(payments.map(payment => [payment.path || `payments/${payment.id}`, payment]));
    const confirmed = payments.filter(payment => !voided(payment));
    const liveTotal = confirmed.reduce((sum, payment) => sum + amount(payment), 0);
    if (confirmed.length !== plan.baseline.confirmedReceiptCount || liveTotal !== plan.baseline.confirmedReceiptTotal) fail('Live payment count/tổng tiền lệch dry-run; chạy lại dry-run.');
    const periodWrites = [];
    for (const item of plan.periodUpdates) {
      const current = periodMap.get(item.path);
      if (!current) fail(`Thiếu kỳ ${item.path}.`);
      const target = item.target;
      if (sameMonth(current, target)) continue;
      if (num(current.tuitionMonth) !== item.before.tuitionMonth || num(current.tuitionYear) !== item.before.tuitionYear) fail(`Kỳ ${item.path} đã thay đổi ngoài plan.`);
      periodWrites.push({ path: item.path, target });
    }
    const paymentWrites = [];
    for (const item of plan.receiptUpdates) {
      const current = paymentMap.get(item.path);
      if (!current || voided(current)) fail(`Phiếu ${item.paymentId} không còn hợp lệ.`);
      if (str(current.tuitionPeriodId) !== item.tuitionPeriodId || amount(current) !== item.amount) fail(`Phiếu ${item.paymentId} đổi kỳ hoặc số tiền ngoài plan.`);
      if (sameMonth(current, item.target)) continue;
      const currentBefore = { tuitionMonth: num(current.tuitionMonth || current.thangHP || current.ThangHP), tuitionYear: num(current.tuitionYear || current.namHP || current.NamHP) };
      if (currentBefore.tuitionMonth !== item.before.tuitionMonth || currentBefore.tuitionYear !== item.before.tuitionYear) fail(`Phiếu ${item.paymentId} đã thay đổi ngoài plan.`);
      paymentWrites.push({ path: item.path, target: item.target, current });
    }
    if (mode === 'verify') {
      const result = { contractVersion: 'tuition-period-month-migration-verify-v1', projectId: PROJECT, planHash: plan.planHash, phase: postApplyVerify ? 'post_apply' : 'pre_apply', periods: { expected: plan.periodUpdates.length, remaining: periodWrites.length }, receipts: { expected: plan.receiptUpdates.length, remaining: paymentWrites.length }, ok: postApplyVerify ? periodWrites.length === 0 && paymentWrites.length === 0 : periodWrites.length === plan.periodUpdates.length && paymentWrites.length === plan.receiptUpdates.length, verifiedAt: new Date().toISOString() };
      fs.mkdirSync(path.dirname(verifyPath), { recursive: true });
      fs.writeFileSync(verifyPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
      if (!result.ok) fail(`Metadata verify chưa đạt; periods=${periodWrites.length} receipts=${paymentWrites.length}`);
      console.log(`Tuition period-month migration verify: OK periods=${plan.periodUpdates.length} receipts=${plan.receiptUpdates.length} output=${verifyPath}`);
      return;
    }
    const batchId = `tuition-period-month-migration-${plan.planHash.slice(0, 24)}`;
    await db.doc(`migrationBatches/${batchId}`).set({ contractVersion: 'tuition-period-month-migration-v1', projectId: PROJECT, planHash: plan.planHash, status: 'applying', startedAt: admin.firestore.Timestamp.now(), periodCount: plan.periodUpdates.length, receiptCount: plan.receiptUpdates.length }, { merge: true });
    let writes = 0;
    for (let offset = 0; offset < periodWrites.length; offset += 350) {
      const batch = db.batch(); let count = 0;
      periodWrites.slice(offset, offset + 350).forEach(item => { batch.update(db.doc(item.path), { tuitionMonth: item.target.tuitionMonth, tuitionYear: item.target.tuitionYear, tuitionMonthSource: 'period_end_exclusive', tuitionMonthMigrationPlanHash: plan.planHash, updatedAt: admin.firestore.Timestamp.now(), updatedBy: 'tuition-period-month-migration' }); count += 1; });
      if (count) { await batch.commit(); writes += count; }
    }
    for (let offset = 0; offset < paymentWrites.length; offset += 350) {
      const batch = db.batch(); let count = 0;
      paymentWrites.slice(offset, offset + 350).forEach(item => {
        const snapshot = item.current.documentSnapshot && typeof item.current.documentSnapshot === 'object' ? item.current.documentSnapshot : {};
        batch.update(db.doc(item.path), { tuitionMonth: item.target.tuitionMonth, tuitionYear: item.target.tuitionYear, documentSnapshot: { ...snapshot, tuitionMonth: item.target.tuitionMonth, tuitionYear: item.target.tuitionYear }, tuitionMonthSource: 'period_business_month', tuitionMonthMigrationPlanHash: plan.planHash, updatedAt: admin.firestore.Timestamp.now(), updatedBy: 'tuition-period-month-migration' });
        count += 1;
      });
      if (count) { await batch.commit(); writes += count; }
    }
    const result = { contractVersion: 'tuition-period-month-migration-apply-v1', projectId: PROJECT, planHash: plan.planHash, status: 'applied', writePerformed: true, batchId, periodCount: plan.periodUpdates.length, receiptCount: plan.receiptUpdates.length, writes, appliedAt: new Date().toISOString() };
    await db.doc(`migrationBatches/${batchId}`).set({ status: 'applied', completedAt: admin.firestore.Timestamp.now(), writes }, { merge: true });
    fs.mkdirSync(path.dirname(applyPath), { recursive: true });
    fs.writeFileSync(applyPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    console.log(`Tuition period-month migration: APPLIED periods=${plan.periodUpdates.length} receipts=${plan.receiptUpdates.length} writes=${writes} output=${applyPath}`);
  } finally { await app.delete(); }
}
main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
