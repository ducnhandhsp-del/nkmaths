import { createHash } from 'node:crypto';
import { reviewed } from './health-reviewed-20261229';
import type { Data, Issue, Row } from './health-data';

const reasons = {
  STUDENT_360_ROSTER_MISMATCH: 'Giữ lịch sử ngoài đăng ký, không mở lại đợt học.',
  STUDENT_360_TRANSFER_DATE_MISMATCH: 'Giữ mốc chuyển lớp đã đối chiếu và điểm danh gốc.',
  STUDENT_360_HISTORICAL_CLASS_DRIFT: 'Giữ lớp đã xác nhận theo quyết định đăng ký V2 và lịch sử nhập.',
  AGREEMENT_SNAPSHOT_MISMATCH: 'Giữ mức phí lịch sử đã thu đủ, không áp lại giá thỏa thuận.',
  MISSING_FEE_HISTORY: 'Kỳ đã thu đủ, điều chỉnh bằng 0. Giữ ghi chú xác nhận mức phí.',
  PERIOD_STATUS_MISMATCH: 'Trạng thái lưu cũ. Vẫn tính quá hạn và giữ nguyên khoản phải thu đã duyệt.',
};

function ordered(rows: Row[]) {
  return [...rows].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

// Bind the full finding and its projected evidence. Never match by student, code or date alone.
export function evidenceHash(issue: Issue, data: Data) {
  let evidence: unknown;
  if (issue.group === 'CORE') {
    const mark = data.attendance.find(m => m.path === issue.path);
    const lesson = mark && data.lessonSessions.find(l => l.path === mark.path.split('/attendance/')[0]);
    if (!mark || !lesson || mark.attendanceType !== 'regular') return;
    evidence = [mark, lesson, ordered(data.enrollments.filter(e => e.studentId === mark.studentId))];
  } else {
    const period = data.periods.find(p => p.path === issue.path);
    if (!period) return;
    const agreement = data.tuitionAgreements.find(a => a.id === period.agreementId);
    const receipts = data.payments.filter(r => r.studentId === period.studentId && r.tuitionPeriodId === period.id);
    const changes = data.financeAdjustments.filter(a => receipts.some(r => r.id === a.paymentId)
      || (a.studentId === period.studentId && a.sourcePeriodId === period.id));
    evidence = [{ ...period, adjustments: ordered(period.adjustments) }, agreement, ordered(receipts), ordered(changes)];
  }
  // Firestore does not guarantee map key order.
  const canonical = JSON.stringify([issue, evidence], (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
  return createHash('sha256').update(canonical).digest('hex');
}

export function classifyHistory(issues: Issue[], data: Data,
  options: { projectId?: string; emulator?: boolean; strict?: boolean },
  registry: Readonly<Record<string, readonly string[]>> = reviewed) {
  const pending: Issue[] = [];
  const exceptions: (Issue & { fingerprint: string; reason: string })[] = [];
  const used = new Set<string>();
  const enabled = options.projectId === 'ltnk-prod-20260728' && !options.emulator && !options.strict;
  for (const issue of issues) {
    const fingerprint = enabled && Object.hasOwn(reasons, issue.code) && registry[issue.code]?.length
      ? evidenceHash(issue, data) : undefined;
    if (fingerprint && !used.has(fingerprint) && registry[issue.code].includes(fingerprint)) {
      exceptions.push({ ...issue, fingerprint, reason: reasons[issue.code as keyof typeof reasons] });
      used.add(fingerprint);
    } else pending.push(issue);
  }
  return { pending, exceptions };
}
