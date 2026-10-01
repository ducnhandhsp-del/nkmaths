/* Build a review/approval manifest from an existing production dry-run report. */
const fs = require('node:fs');
const path = require('node:path');

const reportPath = path.resolve(process.env.TUITION_REVIEW_REPORT || 'docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.json');
const outputPath = path.resolve(process.env.TUITION_REVIEW_OUTPUT || 'docs/audits/TUITION_MIGRATION_PRODUCTION_REVIEW_MANIFEST_2026-10-01.json');
const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));

const classOutliers = (report.classRateProposals || []).filter(item => item.outlierCount > 0).map(item => ({
  classId: item.classId,
  className: item.className,
  approvedBaseAmount: item.currentConfiguredAmount || item.proposedAmount,
  outlierCount: item.outlierCount,
  decision: 'approve_class_base_only',
  note: 'Không biến outlier thành mức cá nhân; giữ ở legacyCycleOverride cho tới khi có thỏa thuận hiệu lực.',
}));
const missingCore = (report.studentPlans || []).filter(item => item.reviewReasons?.some(reason => ['missing_student_start_date', 'missing_resolved_rate'].includes(reason))).map(item => ({
  studentId: item.studentId,
  name: item.name,
  startDate: item.startDate,
  classId: item.classId,
  required: ['classId', 'agreedAmount'],
  decision: 'blocked_missing_owner_input',
}));
const closedPaid = report.closedPaidNoCurrentDebt || [];
const blockers = [];
if (missingCore.length) blockers.push('missingCoreStudents_need_class_and_agreedAmount');
if (report.totals?.unresolvedReceiptCount) blockers.push('unresolved_receipts_must_be_resolved_before_payment_linking');
const manifest = {
  contractVersion: 'tuition-production-review-manifest-v1',
  generatedAt: new Date().toISOString(),
  sourceReport: path.relative(process.cwd(), reportPath).replaceAll('\\', '/'),
  projectId: report.projectId,
  asOf: report.asOf,
  planHash: report.planHash,
  readOnlyReview: true,
  decisions: {
    augustT7Receipts: {
      status: 'approved_candidate_mapping',
      count: report.priorityAugustT7?.length || 0,
      paymentIds: (report.priorityAugustT7 || []).map(item => item.paymentId),
      rule: 'Chỉ chấp nhận candidatePeriodId duy nhất từ metadata T7/2026; chưa ghi tuitionPeriodId.',
    },
    classBaseRates: {
      status: 'approved_base_only',
      count: classOutliers.length,
      items: classOutliers,
    },
    historical500k: {
      status: 'approved_preserve_period_override',
      count: report.personalRateProposals?.length || 0,
      rule: 'Giữ 500.000đ đúng cycle/kỳ lịch sử có legacy_manual; không kéo thành agreement toàn kỳ.',
    },
    closedPaidNoCurrentDebt: {
      status: 'approved_exclude_from_new_debt',
      count: closedPaid.length,
      students: closedPaid,
      rule: 'Đã nộp đủ và nghỉ học; giữ phiếu lịch sử, không tạo agreement/kỳ/công nợ mới.',
    },
    studentRateOutliers: {
      status: 'approved_preserve_historical_override',
      count: report.studentRateOutliers?.length || 0,
      students: (report.studentRateOutliers || []).map(item => ({ studentId: item.studentId, name: item.name, classId: item.classId, expectedAmount: item.expectedAmount, observations: item.observations })),
      rule: 'Giữ amount đúng kỳ legacyCycleOverride; không yêu cầu duyệt riêng từng phiếu và không thay đổi agreement lớp.',
    },
    missingCoreStudents: {
      status: 'blocked_missing_owner_input',
      count: missingCore.length,
      students: missingCore,
    },
  },
  applyEligibility: blockers.length === 0,
  blockers,
};
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Tuition production review manifest: approvedAugustT7=${manifest.decisions.augustT7Receipts.count} approvedClassBases=${classOutliers.length} historicalOutlierStudents=${manifest.decisions.studentRateOutliers.count} blockedMissingCore=${missingCore.length} applyEligibility=${manifest.applyEligibility} output=${outputPath}`);
