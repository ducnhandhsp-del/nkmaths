/*
 * Production tuition migration dry-run.
 *
 * This command is intentionally read-only. It proposes class/personal rates,
 * generates anchored monthly periods, and proposes legacy receipt mappings.
 * It never writes Firestore and never edits historical payments or cycles.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const admin = require('C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/functions/node_modules/firebase-admin');
const { isConfirmedPayment } = require('./tuitionPaymentStatus.cjs');

const projectId = process.env.MIGRATION_PROJECT || 'ltnk-prod-20260728';
const asOf = process.env.MIGRATION_AS_OF || '2026-10-01';
const outputDir = path.resolve(process.env.MIGRATION_OUTPUT || 'docs/audits');
const outputStem = `TUITION_MIGRATION_PRODUCTION_DRY_RUN_${asOf}`;
const jsonPath = path.join(outputDir, `${outputStem}.json`);
const mdPath = path.join(outputDir, `${outputStem}.md`);
const overridePath = path.resolve(process.env.MIGRATION_OVERRIDE_FILE || 'scripts/tuitionProductionReviewOverrides.json');
const migrationOverrides = fs.existsSync(overridePath) ? JSON.parse(fs.readFileSync(overridePath, 'utf8')) : {};
const closedPaidByStudent = new Map((migrationOverrides.closedPaidNoCurrentDebt || []).map(item => [str(item.studentId), item]));

function str(value) { return String(value ?? '').trim(); }
function num(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }
function money(value) { return `${Math.round(num(value)).toLocaleString('vi-VN')}đ`; }
function isoDate(value) {
  if (!value) return '';
  if (value && typeof value.toDate === 'function') return isoDate(value.toDate());
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const raw = str(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})[\\/.\-](\d{1,2})[\\/.\-](\d{4})/.exec(raw);
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : '';
}
function displayDate(value) { const date = isoDate(value); return date ? date.split('-').reverse().join('/') : '—'; }
function validDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value; }
function active(row) { return str(row.status || 'active').toLowerCase() !== 'inactive' && row.legacyTombstone !== true; }
function studentClassId(student) { return str(student.currentClassId || student.classId || student.MaLop); }
function periodId(periodStart) { return `period-${periodStart}`; }
function periodBusinessMonth(periodEndExclusive) {
  const end = new Date(`${periodEndExclusive}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  return { tuitionMonth: end.getUTCMonth() + 1, tuitionYear: end.getUTCFullYear() };
}
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
function hash(value) { return crypto.createHash('sha256').update(canonical(value)).digest('hex'); }
function addMonthsAnchored(anchorDate, monthOffset) {
  const [year, month, day] = anchorDate.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}
function periodContains(period, date) { return Boolean(date && period.periodStart <= date && date < period.periodEndExclusive); }
function paymentDate(payment) { return isoDate(payment.date || payment.paidDate || payment.ngayThu || payment.NgayThu); }
function paymentAmount(payment) { return num(payment.amount || payment.soTien || payment.SoTien); }
function legacyServiceMonth(payment) { return num(payment.thangHP || payment.tuitionMonth || payment.ThangHP || payment['Tháng HP']); }
function legacyServiceYear(payment) { return num(payment.namHP || payment.tuitionYear || payment.NamHP || payment['Năm HP']); }
function legacyOrdinal(payment) {
  const direct = num(payment.tuitionCycleOrdinal || payment.cycleOrdinal || payment.CycleOrdinal);
  if (direct > 0) return Math.floor(direct);
  const match = /(?:cycle|chu-ky|kỳ)[-_ ]*0*(\d+)/i.exec(str(payment.tuitionCycleId || payment.cycleId || payment.CycleId));
  return match ? Number(match[1]) : 0;
}
function cycleOrdinal(cycle) {
  const direct = num(cycle.tuitionCycleOrdinal || cycle.cycleOrdinal || cycle.ordinal || cycle.ordinalNumber || cycle.CycleOrdinal);
  if (direct > 0) return Math.floor(direct);
  const match = /(?:cycle|chu-ky|kỳ)[-_ ]*0*(\d+)/i.exec(str(cycle.id || cycle.tuitionCycleId || cycle.cycleId));
  return match ? Number(match[1]) : 0;
}
function classNameOf(item, id) { return str(item?.name || item?.classCode || item?.TenLop || item?.['Tên Lớp'] || id); }
function classRate(item) { return num(item?.defaultTuition || item?.HocPhiMacDinh || item?.baseTuition); }

async function readCollection(db, name) {
  const snapshot = await db.collection(name).get();
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}
async function readSubcollection(db, studentId, child) {
  const snapshot = await db.collection(`tuitionAccounts/${studentId}/${child}`).get();
  return snapshot.docs.map(doc => ({ id: doc.id, studentId, ...doc.data() }));
}

function rateFrequency(items) {
  const counts = new Map();
  items.forEach(item => { const amount = num(item.amount); if (amount > 0) counts.set(amount, (counts.get(amount) || 0) + 1); });
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([amount, count]) => ({ amount, count }));
}

function makePeriods(student, rate, startDate, endDate) {
  if (!startDate || !rate || rate <= 0) return [];
  const periods = [];
  let offset = 0;
  let periodStart = addMonthsAnchored(startDate, offset);
  while (periodStart <= endDate && offset < 240) {
    const periodEndExclusive = addMonthsAnchored(startDate, offset + 1);
    periods.push({
      id: periodId(periodStart),
      path: `tuitionAccounts/${student.id}/periods/${periodId(periodStart)}`,
      studentId: student.id,
      periodStart,
      periodEndExclusive,
      ...periodBusinessMonth(periodEndExclusive),
      amountDue: rate,
      classId: studentClassId(student),
      className: student.className,
      source: 'migration_dry_run',
    });
    offset += 1;
    periodStart = addMonthsAnchored(startDate, offset);
  }
  return periods;
}

function table(rows, headers) {
  if (!rows.length) return '_Không có trường hợp._';
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map(row => `| ${row.map(value => str(value).replaceAll('|', '\\|')).join(' | ')} |`),
  ].join('\n');
}

async function main() {
  if (!validDate(asOf)) throw new Error(`MIGRATION_AS_OF không hợp lệ: ${asOf}`);
  fs.mkdirSync(outputDir, { recursive: true });
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId }, `tuition-migration-dry-run-${Date.now()}`);
  const db = admin.firestore(app);
  try {
    const [rawStudents, rawClasses, rawAgreements, rawPayments, settingsSnapshot] = await Promise.all([
      readCollection(db, 'students'), readCollection(db, 'classes'), readCollection(db, 'tuitionAgreements'), readCollection(db, 'payments'), db.doc('settings/app').get(),
    ]);
    // Keep inactive students that still have historical cycles/receipts.
    const students = rawStudents.filter(item => item.legacyTombstone !== true);
    const activeStudents = students.filter(active);
    const classesById = new Map(rawClasses.map(item => [str(item.id || item.classCode || item.MaLop), item]));
    const cycleGroups = await Promise.all(students.map(student => readSubcollection(db, student.id, 'cycles')));
    const cycles = cycleGroups.flat();
    const agreements = rawAgreements;
    const cycleByStudent = new Map();
    cycles.forEach(cycle => { const list = cycleByStudent.get(cycle.studentId) || []; list.push(cycle); cycleByStudent.set(cycle.studentId, list); });
    const paymentsByStudent = new Map();
    rawPayments.forEach(payment => { const id = str(payment.studentId || payment.MaHS); const list = paymentsByStudent.get(id) || []; list.push(payment); paymentsByStudent.set(id, list); });

    const studentRows = students.map(student => {
      const classId = studentClassId(student);
      const classDoc = classesById.get(classId) || {};
      const className = classNameOf(classDoc, classId);
      const studentCycles = cycleByStudent.get(student.id) || [];
      const cycleRates = studentCycles.map(cycle => ({
        amount: num(cycle.adjustedAmountDue ?? cycle.amountDue),
        rawAmount: num(cycle.baseAmount || cycle.amountDue),
        source: str(cycle.adjustmentType || cycle.adjustmentSource),
        cycleId: cycle.id,
        ordinal: cycleOrdinal(cycle),
      })).filter(item => item.amount > 0);
      const manual500 = cycleRates.some(item => item.amount === 500000 && /legacy_manual/i.test(item.source));
      return { student, classId, className, classDoc, studentCycles, cycleRates, manual500, payments: paymentsByStudent.get(student.id) || [] };
    });

    const classRows = [...new Set([...studentRows.map(row => row.classId), ...rawClasses.map(item => str(item.id || item.classCode || item.MaLop))].filter(Boolean))].sort().map(classId => {
      const classDoc = classesById.get(classId) || {};
      const rows = studentRows.filter(row => row.classId === classId);
      const observations = rows.flatMap(row => row.cycleRates.map(rate => ({ ...rate, studentId: row.student.id })));
      const frequencies = rateFrequency(observations);
      const explicit = classRate(classDoc);
      const proposal = explicit > 0 ? explicit : (frequencies[0]?.amount || 0);
      const outlierCount = observations.filter(item => proposal > 0 && item.amount !== proposal).length;
      return {
        classId,
        className: classNameOf(classDoc, classId),
        currentConfiguredAmount: explicit,
        proposedAmount: proposal,
        source: explicit > 0 ? 'existing_class_configuration' : 'legacy_cycle_mode',
        observationCount: observations.length,
        frequency: frequencies,
        outlierCount,
        status: proposal > 0 && outlierCount === 0 ? 'proposed' : proposal > 0 ? 'proposed_with_outliers' : 'needs_manual_rate',
      };
    });
    const classProposalById = new Map(classRows.map(row => [row.classId, row]));

    const personalRows = studentRows.filter(row => row.manual500).map(row => ({
      studentId: row.student.id,
      name: str(row.student.name || row.student.HoTen),
      classId: row.classId,
      className: row.className,
      proposedAmount: 500000,
      source: 'legacy_manual_adjustment',
      preserved: true,
      status: 'proposed_personal_rate',
    }));
    const personalByStudent = new Map(personalRows.map(row => [row.studentId, row]));
    const studentRateOutliers = studentRows.flatMap(row => {
      const personal = personalByStudent.get(row.student.id);
      const classProposal = classProposalById.get(row.classId);
      const expected = classProposal?.proposedAmount || 0;
      const outliers = row.cycleRates.filter(rate => expected > 0 && rate.amount !== expected);
      return outliers.length ? [{
        studentId: row.student.id,
        name: str(row.student.name || row.student.HoTen),
        classId: row.classId,
        className: row.className,
        expectedAmount: expected,
        expectedSource: 'class_proposal',
        knownPersonalHistory: Boolean(personal),
        observations: outliers,
        status: 'historical_override_preserved',
      }] : [];
    });

    const periodRows = [];
    const studentPlans = [];
    const agreementPlans = [];
    const unresolvedStudents = [];
    for (const row of studentRows) {
      const startDate = isoDate(row.student.startDate);
      const endDate = isoDate(row.student.endDate) || asOf;
      const classProposal = classProposalById.get(row.classId);
      const personal = personalByStudent.get(row.student.id);
      const closedPaid = closedPaidByStudent.get(row.student.id);
      // A legacy 500k adjustment is a period-scoped historical fact. It must
      // not silently become a 500k agreement for the student's whole history.
      const rate = closedPaid ? 0 : classProposal?.proposedAmount || 0;
      const rateSource = closedPaid ? 'closed_paid_no_current_debt' : classProposal?.proposedAmount ? 'class_proposal' : 'missing';
      const reviewReasons = [];
      if (!startDate) reviewReasons.push('missing_student_start_date');
      if (!rate && !closedPaid) reviewReasons.push('missing_resolved_rate');
      const periods = makePeriods({ ...row.student, className: row.className }, rate, startDate, endDate);
      const outlier = studentRateOutliers.find(item => item.studentId === row.student.id);
      periods.forEach((period, index) => {
        const override = row.cycleRates.find(item => item.ordinal === index + 1);
        if (override) {
          period.amountDue = override.amount;
          period.legacyCycleOverride = { cycleId: override.cycleId, ordinal: override.ordinal, amount: override.amount, source: override.source || 'legacy_cycle' };
        }
      });
      if (reviewReasons.length) unresolvedStudents.push({ studentId: row.student.id, name: str(row.student.name || row.student.HoTen), classId: row.classId, reasons: reviewReasons, startDate, rate, rateSource });
      periodRows.push(...periods.map(period => ({ ...period, rateSource, reviewRequired: reviewReasons.length > 0, reviewReasons })));
      studentPlans.push({ studentId: row.student.id, name: str(row.student.name || row.student.HoTen), classId: row.classId, className: row.className, startDate, endDate, rate, rateSource, generatedPeriodCount: periods.length, legacyOverrideCount: row.cycleRates.filter(item => item.ordinal > 0 && item.amount !== rate).length, reviewReasons, migrationDisposition: closedPaid ? 'closed_paid_no_current_debt' : 'migrate_to_monthly' });
      if (rate > 0 && startDate && !closedPaid) agreementPlans.push({
        path: `tuitionAgreements/migration-${row.student.id}-${startDate}`,
        agreementId: `migration-${row.student.id}-${startDate}`,
        studentId: row.student.id,
        amount: rate,
        label: `Mức lớp đề xuất · ${row.className}`,
        effectiveFrom: startDate,
        anchorDay: Number(startDate.slice(8, 10)),
        proposedStatus: reviewReasons.length ? 'review_required' : 'proposed',
        source: rateSource,
        legacyOverrideCount: row.cycleRates.filter(item => item.ordinal > 0 && item.amount !== rate).length,
        reviewReasons,
      });
    }
    const periodsByStudent = new Map();
    periodRows.forEach(period => { const list = periodsByStudent.get(period.studentId) || []; list.push(period); periodsByStudent.set(period.studentId, list); });

    const mappings = [];
    for (const payment of rawPayments) {
      if (!isConfirmedPayment(payment)) {
        mappings.push({
          paymentId: str(payment.id), studentId: str(payment.studentId || payment.MaHS), receiptDate: paymentDate(payment), amount: paymentAmount(payment),
          legacyMonth: legacyServiceMonth(payment) || null, legacyYear: legacyServiceYear(payment) || null, legacyCycleId: str(payment.tuitionCycleId || payment.cycleId),
          candidatePeriodId: '', candidatePeriodStart: '', candidates: [], method: 'excluded_unconfirmed', status: 'excluded_unconfirmed',
          reason: `payment_status_${str(payment.status || 'missing').toLowerCase()}`, warning: 'Phiếu chưa ghi nhận hoặc đã hủy không được cộng vào kỳ/thực thu.', priority: 'normal',
        });
        continue;
      }
      const studentId = str(payment.studentId || payment.MaHS);
      const student = studentRows.find(row => row.student.id === studentId);
      const closedPaid = closedPaidByStudent.get(studentId);
      if (closedPaid) {
        mappings.push({
          paymentId: str(payment.id), studentId, studentName: str(payment.studentName || student?.student.name || student?.student.HoTen), receiptDate: paymentDate(payment),
          amount: paymentAmount(payment), legacyMonth: legacyServiceMonth(payment) || null, legacyYear: legacyServiceYear(payment) || null, legacyCycleId: str(payment.tuitionCycleId || payment.cycleId),
          candidatePeriodId: '', candidatePeriodStart: '', candidates: [], method: 'closed_paid_no_current_debt', status: 'excluded_closed_paid', reason: closedPaid.reason || 'owner_confirmed_paid_and_left', priority: 'normal',
        });
        continue;
      }
      const candidates = periodsByStudent.get(studentId) || [];
      const month = legacyServiceMonth(payment);
      const year = legacyServiceYear(payment);
      const ordinal = legacyOrdinal(payment);
      let matches = [];
      let method = '';
      if (month >= 1 && month <= 12 && year >= 2000) {
        matches = candidates.filter(period => period.periodStart.slice(0, 7) === `${year}-${String(month).padStart(2, '0')}`);
        method = 'legacy_tuition_month_metadata';
      }
      if (!matches.length && ordinal > 0) {
        matches = candidates.filter(period => period.id === periodId(addMonthsAnchored(str(student?.startDate), ordinal - 1)));
        method = 'legacy_cycle_ordinal';
      }
      const receiptDate = paymentDate(payment);
      const dateMatches = candidates.filter(period => periodContains(period, receiptDate));
      if (!matches.length && dateMatches.length === 1) { matches = dateMatches; method = 'receipt_date_period_containment'; }
      const augustT7 = receiptDate.startsWith('2026-08-') && month === 7 && year === 2026;
      const reason = !student ? 'student_not_found' : !matches.length ? 'no_unambiguous_period_candidate' : augustT7 ? 'august_receipt_tagged_t7_priority_review' : '';
      const warning = method === 'receipt_date_period_containment' ? 'legacy_month_does_not_match_period_start_month' : '';
      const status = !student || !matches.length ? 'unresolved' : reason ? 'review_required' : 'proposed';
      mappings.push({
        paymentId: str(payment.id), studentId, studentName: str(payment.studentName || student?.student.name || student?.student.HoTen), receiptDate,
        amount: paymentAmount(payment), legacyMonth: month || null, legacyYear: year || null, legacyCycleId: str(payment.tuitionCycleId || payment.cycleId),
        candidatePeriodId: matches.length === 1 ? matches[0].id : '', candidatePeriodStart: matches.length === 1 ? matches[0].periodStart : '', candidates: matches.map(item => item.id),
        method, status, reason, warning, priority: augustT7 ? 'high' : status === 'unresolved' ? 'high' : 'normal',
      });
    }

    const confirmedPayments = rawPayments.filter(isConfirmedPayment);
    const proposedMappings = mappings.filter(item => ['proposed', 'review_required'].includes(item.status));
    const excludedClosedPayments = mappings.filter(item => item.status === 'excluded_closed_paid');
    const mappingByPeriod = new Map();
    proposedMappings.forEach(item => { if (!item.candidatePeriodId) return; const key = `${item.studentId}/${item.candidatePeriodId}`; mappingByPeriod.set(key, (mappingByPeriod.get(key) || 0) + item.amount); });
    const periodMetadata = new Map();
    mappings.forEach(item => {
      if (!item.candidatePeriodId || !item.legacyMonth || !item.legacyYear) return;
      const key = `${item.studentId}/${item.candidatePeriodId}`;
      const list = periodMetadata.get(key) || [];
      list.push({ month: item.legacyMonth, year: item.legacyYear, paymentId: item.paymentId, receiptDate: item.receiptDate, amount: item.amount, priority: item.priority });
      periodMetadata.set(key, list);
    });
    periodRows.forEach(period => { period.legacyMetadata = periodMetadata.get(`${period.studentId}/${period.id}`) || []; });
    const reconciliation = studentPlans.map(plan => {
      const studentMappings = mappings.filter(item => item.studentId === plan.studentId);
      const studentPayments = confirmedPayments.filter(item => str(item.studentId || item.MaHS) === plan.studentId);
      const mappedAmount = studentMappings.filter(item => ['proposed', 'review_required'].includes(item.status)).reduce((sum, item) => sum + item.amount, 0);
      const excludedClosedAmount = studentMappings.filter(item => item.status === 'excluded_closed_paid').reduce((sum, item) => sum + item.amount, 0);
      const unresolvedAmount = studentMappings.filter(item => item.status === 'unresolved').reduce((sum, item) => sum + item.amount, 0);
      const legacyAmount = studentPayments.reduce((sum, item) => sum + paymentAmount(item), 0);
      const generatedDue = (periodsByStudent.get(plan.studentId) || []).filter(period => period.periodStart <= asOf).reduce((sum, item) => sum + item.amountDue, 0);
      return { studentId: plan.studentId, name: plan.name, legacyReceiptCount: studentPayments.length, legacyReceiptTotal: legacyAmount, proposedMappedTotal: mappedAmount, excludedClosedPaidTotal: excludedClosedAmount, unresolvedReceiptCount: studentMappings.filter(item => item.status === 'unresolved').length, unresolvedReceiptTotal: unresolvedAmount, generatedPeriodCount: plan.generatedPeriodCount, generatedDue, reviewRequired: unresolvedAmount > 0 || plan.reviewReasons.length > 0 };
    });
    const totals = {
      confirmedReceiptCount: confirmedPayments.length,
      confirmedReceiptTotal: confirmedPayments.reduce((sum, item) => sum + paymentAmount(item), 0),
      mappedReceiptCount: proposedMappings.length,
      mappedReceiptTotal: proposedMappings.reduce((sum, item) => sum + item.amount, 0),
      excludedClosedReceiptCount: excludedClosedPayments.length,
      excludedClosedReceiptTotal: excludedClosedPayments.reduce((sum, item) => sum + item.amount, 0),
      unresolvedReceiptCount: mappings.filter(item => item.status === 'unresolved').length,
      unresolvedReceiptTotal: mappings.filter(item => item.status === 'unresolved').reduce((sum, item) => sum + item.amount, 0),
      reviewRequiredReceiptCount: mappings.filter(item => item.status === 'review_required').length,
      reviewRequiredReceiptTotal: mappings.filter(item => item.status === 'review_required').reduce((sum, item) => sum + item.amount, 0),
      generatedPeriodCount: periodRows.length,
      generatedDueTotal: periodRows.filter(period => period.periodStart <= asOf).reduce((sum, period) => sum + period.amountDue, 0),
    };
    const augustT7 = mappings.filter(item => item.priority === 'high' && item.reason === 'august_receipt_tagged_t7_priority_review');
    const classOutliers = classRows.filter(row => row.outlierCount > 0);
    const missingCoreDataStudentCount = unresolvedStudents.filter(row => row.reasons.some(reason => ['missing_student_start_date', 'missing_resolved_rate'].includes(reason))).length;
    const missingCore = unresolvedStudents.filter(row => row.reasons.some(reason => ['missing_student_start_date', 'missing_resolved_rate'].includes(reason)));
    const status = totals.unresolvedReceiptCount || missingCore.length || classRows.some(row => row.status === 'needs_manual_rate') ? 'blocked_for_review' : 'ready_for_apply_manifest';
    const report = {
      contractVersion: 'tuition-production-migration-dry-run-v1',
      mode: 'dry-run', readOnly: true, applyPerformed: false, historyModified: false,
      projectId, asOf, generatedAt: new Date().toISOString(), status,
      sourceCounts: { students: students.length, activeStudents: activeStudents.length, classes: rawClasses.length, agreements: agreements.length, periods: 0, cycles: cycles.length, payments: rawPayments.length, activePayments: confirmedPayments.length, closedPaidNoCurrentDebt: closedPaidByStudent.size },
      policy: {
        defaultSuggestion: num(settingsSnapshot.data()?.defaultTuition),
        classRatePolicy: 'keep configured class amount; if absent, propose the mode of legacy cycle amounts; outliers require review',
        personalRatePolicy: 'preserve explicit legacy_manual 500000 VND as a historical period override; do not extend it across all periods without approval',
        periodPolicy: 'monthly periods anchored to student startDate, clamped at month end, generated through asOf',
        paymentPolicy: 'candidate mapping only; no receipt is edited and no tuitionPeriodId is written; closed paid students remain historical-only',
      },
      classRateProposals: classRows,
      personalRateProposals: personalRows,
      studentRateOutliers,
      agreementPlans,
      studentPlans,
      unresolvedStudents,
      periods: periodRows,
      receiptMappings: mappings,
      priorityAugustT7: augustT7,
      closedPaidNoCurrentDebt: [...closedPaidByStudent.values()],
      reconciliation,
      totals,
      review: { studentPlansRequiringReview: unresolvedStudents.length, studentsMissingStartDateOrRate: missingCoreDataStudentCount, classesWithLegacyOutliers: classOutliers.length, studentsWithRateOutliers: studentRateOutliers.length },
      parity: {
        legacyConfirmedCount: totals.confirmedReceiptCount,
        legacyConfirmedTotal: totals.confirmedReceiptTotal,
        candidateMappingTotal: totals.mappedReceiptTotal + totals.unresolvedReceiptTotal + totals.excludedClosedReceiptTotal,
        amountParity: totals.confirmedReceiptTotal === totals.mappedReceiptTotal + totals.unresolvedReceiptTotal + totals.excludedClosedReceiptTotal,
        requiresManualReview: Boolean(missingCore.length || totals.unresolvedReceiptCount),
        noHistoricalWrites: true,
      },
      planHash: hash({ projectId, asOf, migrationOverrides, classRateProposals: classRows, personalRateProposals: personalRows, studentRateOutliers, agreementPlans, studentPlans, periods: periodRows, receiptMappings: mappings }),
    };
    fs.writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    const classTable = classRows.map(row => [row.classId, row.className, money(row.currentConfiguredAmount), money(row.proposedAmount), row.frequency.map(item => `${money(item.amount)}×${item.count}`).join(', '), row.status]);
    const personalTable = personalRows.map(row => [row.studentId, row.name, row.classId, money(row.proposedAmount), 'Giữ nguyên']);
    const reviewTable = reconciliation.filter(row => row.reviewRequired).slice(0, 80).map(row => [row.studentId, row.name, row.legacyReceiptCount, money(row.legacyReceiptTotal), row.unresolvedReceiptCount, money(row.unresolvedReceiptTotal), row.generatedPeriodCount]);
    const md = [
      `# Dry-run migration học phí production — ${asOf}`,
      '', `- Project: \`${projectId}\``, '- Chế độ: **read-only**; không ghi Firestore, không sửa phiếu/cycle lịch sử.', `- Trạng thái: **${status}**`, `- Plan hash: \`${report.planHash}\``,
      '', '## Quy mô và chính sách', '', table([
        ['Học sinh', students.length], ['Học sinh active', activeStudents.length], ['Lớp', rawClasses.length], ['Cycle cũ', cycles.length], ['Phiếu thu đọc được', rawPayments.length], ['Phiếu thu còn hiệu lực', confirmedPayments.length], ['Thỏa thuận hiện có', agreements.length], ['Kỳ tháng hiện có', 0],
      ], ['Chỉ số', 'Số lượng']),
      '', '- Mức 600.000đ không phải mức chuẩn bắt buộc; chỉ xuất hiện khi đang là mức lớp đã cấu hình hoặc mức chiếm ưu thế trong cycle cũ.',
      '- 18 học sinh có cycle `legacy_manual` 500.000đ được giữ ở đúng kỳ lịch sử; chưa kéo mức 500.000đ sang toàn bộ các kỳ khác nếu chưa có thỏa thuận hiệu lực.',
      '- Các mức lệch khỏi mức lớp chiếm ưu thế được giữ ở danh sách review, không tự điều chỉnh.',
      '', '## 1. Đề xuất mức theo lớp', '', table(classTable, ['Mã lớp', 'Lớp', 'Đang cấu hình', 'Đề xuất', 'Quan sát cycle', 'Trạng thái']),
      '', '## 2. Đề xuất mức cá nhân', '', table(personalTable, ['Mã HS', 'Học sinh', 'Lớp', 'Mức cá nhân', 'Xử lý']),
      '', '## 3. Mức cá nhân/thỏa thuận và kỳ ngày', '', `- Thỏa thuận đề xuất: **${agreementPlans.length}**; kỳ đề xuất: **${totals.generatedPeriodCount}**; tổng phải thu theo kỳ đến ${displayDate(asOf)}: **${money(totals.generatedDueTotal)}**.`, `- Học sinh đã nộp đủ và nghỉ, không tạo công nợ mới: **${closedPaidByStudent.size}**.`, `- Học sinh thiếu ngày bắt đầu hoặc mức sau khi loại nhóm đã nghỉ: **${missingCoreDataStudentCount}**; tổng số hồ sơ cần review do outlier/thiếu dữ liệu: **${unresolvedStudents.length}**.`,
      '', '## 4. Mapping 170 phiếu cũ', '', `- Phiếu còn hiệu lực: **${totals.confirmedReceiptCount}**, tổng **${money(totals.confirmedReceiptTotal)}**.`, `- Candidate mapping: **${totals.mappedReceiptCount}**, tổng **${money(totals.mappedReceiptTotal)}**.`, `- Được loại khỏi công nợ mới vì đã nộp đủ/nghỉ: **${totals.excludedClosedReceiptCount}**, tổng **${money(totals.excludedClosedReceiptTotal)}**.`, `- Chưa có kỳ ứng viên: **${totals.unresolvedReceiptCount}**, tổng **${money(totals.unresolvedReceiptTotal)}**.`, `- Cần review thủ công: **${totals.reviewRequiredReceiptCount}**, tổng **${money(totals.reviewRequiredReceiptTotal)}**.`, `- Nhóm ưu tiên tháng 8/T7: **${augustT7.length}** phiếu (metadata thực tế được ghi là T7/2026).`,
      '', '## 5. Đối soát tiền trước apply', '', `- Parity số tiền: **${report.parity.amountParity ? 'ĐẠT' : 'LỖI'}** (candidate + unresolved + nhóm đã nghỉ phải bằng tổng phiếu legacy).`, '- Không tự động sửa lịch sử: **ĐẠT**.',
      '', '### Học sinh cần review', '', table(reviewTable, ['Mã HS', 'Học sinh', 'SL phiếu', 'Tổng phiếu', 'Chưa map', 'Tiền chưa map', 'SL kỳ']),
      '', '## 6. Quy trình apply bị chặn', '', '1. Duyệt bảng mức lớp và mức cá nhân; xác nhận các outlier.', '2. Duyệt riêng nhóm phiếu tháng 8/T7 trong `priorityAugustT7`.', '3. Chốt kỳ ứng viên cho các phiếu `unresolved` hoặc `review_required`.', '4. Chạy lại dry-run, đối soát parity và tạo backup.', '5. Chỉ sau phê duyệt owner mới viết agreement/period hoặc cập nhật `tuitionPeriodId` bằng job apply idempotent riêng.', '', 'Report JSON chứa đầy đủ `classRateProposals`, `personalRateProposals`, `agreementPlans`, `periods`, `receiptMappings`, `priorityAugustT7` và `reconciliation`.',
    ].join('\n');
    fs.writeFileSync(mdPath, `${md}\n`, 'utf8');
    console.log(`Tuition production dry-run: ${status} students=${students.length} classes=${rawClasses.length} periods=${periodRows.length} receipts=${confirmedPayments.length} mapped=${totals.mappedReceiptCount} unresolved=${totals.unresolvedReceiptCount} priorityAugustT7=${augustT7.length} planHash=${report.planHash} json=${jsonPath} md=${mdPath}`);
  } finally {
    await app.delete();
  }
}

main().catch(error => { console.error(error instanceof Error ? error.stack || error.message : error); process.exitCode = 1; });
