import { createHash } from 'node:crypto';

export type CutoverAgreement = {
  id: string;
  studentId: string;
  amount: number;
  label: string;
  effectiveFrom: string;
  effectiveUntil?: string;
  anchorDay: number;
  status: string;
};
export type CutoverStudent = { id: string; status: string; startDate?: string; endDate?: string; classId?: string; currentClassId?: string };
export type CutoverPeriod = { path: string; data: Record<string, unknown> };
export type CutoverConflict = { studentId: string; periodStart: string; code: string };

const canonicalJson = (value: unknown): string => Array.isArray(value)
  ? `[${value.map(canonicalJson).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value as Record<string, unknown>).sort().map(key => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`).join(',')}}`
    : JSON.stringify(value) ?? 'null';
const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex');

export function normalizeCutoverDate(value: unknown): string {
  const raw = String(value ?? '').trim();
  const iso = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(raw)?.[1];
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const date = iso || (dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : '');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : '';
}

export function cutoverAnchoredDate(anchorDate: string, anchorDay: number, monthOffset: number): string {
  const [year, month] = anchorDate.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(anchorDay, last)).padStart(2, '0')}`;
}

export function planMonthlyTuitionCutover(input: {
  cutoverDate: string;
  asOfDate: string;
  agreements: CutoverAgreement[];
  students: CutoverStudent[];
  classNames?: Record<string, string>;
}): { documents: CutoverPeriod[]; excluded: Array<{ studentId: string; reason: string }>; conflicts: CutoverConflict[]; planHash: string } {
  const cutoverDate = normalizeCutoverDate(input.cutoverDate);
  const asOfDate = normalizeCutoverDate(input.asOfDate);
  const students = new Map(input.students.map(student => [student.id, student]));
  const excluded: Array<{ studentId: string; reason: string }> = [];
  const documents: CutoverPeriod[] = [];
  const conflicts: CutoverConflict[] = [];
  if (!cutoverDate || !asOfDate || asOfDate < cutoverDate) conflicts.push({ studentId: '', periodStart: '', code: 'CUTOVER_DATE_RANGE_INVALID' });
  for (const agreement of input.agreements) {
    if (!['active', 'closed'].includes(agreement.status)) continue;
    const student = students.get(agreement.studentId);
    if (!student || student.status !== 'active') { excluded.push({ studentId: agreement.studentId, reason: 'student_not_active_or_missing' }); continue; }
    const effectiveFrom = normalizeCutoverDate(agreement.effectiveFrom);
    const effectiveUntil = agreement.effectiveUntil ? normalizeCutoverDate(agreement.effectiveUntil) : '';
    const studentStartDate = student.startDate ? normalizeCutoverDate(student.startDate) : '';
    const studentEndDate = student.endDate ? normalizeCutoverDate(student.endDate) : '';
    if (!Number.isSafeInteger(agreement.amount) || agreement.amount <= 0 || !effectiveFrom || (agreement.status === 'closed' && !effectiveUntil) || (agreement.effectiveUntil && !effectiveUntil)
      || (student.startDate && !studentStartDate) || (student.endDate && !studentEndDate)
      || !Number.isInteger(agreement.anchorDay) || agreement.anchorDay < 1 || agreement.anchorDay > 31) {
      conflicts.push({ studentId: agreement.studentId, periodStart: '', code: 'AGREEMENT_FIELDS_INVALID' });
      continue;
    }
    if (effectiveUntil && effectiveUntil <= effectiveFrom) {
      conflicts.push({ studentId: agreement.studentId, periodStart: '', code: 'AGREEMENT_EFFECTIVE_RANGE_INVALID' });
      continue;
    }
    if (studentStartDate && effectiveFrom < studentStartDate) {
      conflicts.push({ studentId: agreement.studentId, periodStart: effectiveFrom, code: 'AGREEMENT_PRECEDES_ENROLLMENT' });
      continue;
    }
    const documentsBeforeAgreement = documents.length;
    const lowerBound = [cutoverDate, effectiveFrom, studentStartDate].filter(Boolean).sort().at(-1) || cutoverDate;
    let offset = Math.max(0, (Number(lowerBound.slice(0, 4)) - Number(effectiveFrom.slice(0, 4))) * 12
      + Number(lowerBound.slice(5, 7)) - Number(effectiveFrom.slice(5, 7)));
    while (offset > 0 && cutoverAnchoredDate(effectiveFrom, agreement.anchorDay, offset) > lowerBound) offset -= 1;
    while (cutoverAnchoredDate(effectiveFrom, agreement.anchorDay, offset) < lowerBound) offset += 1;
    let periodStart = cutoverAnchoredDate(effectiveFrom, agreement.anchorDay, offset);
    for (let guard = 0; periodStart <= asOfDate && guard < 720; guard += 1, offset += 1) {
      const periodEndExclusive = cutoverAnchoredDate(effectiveFrom, agreement.anchorDay, offset + 1);
      if (periodStart >= effectiveFrom && (!effectiveUntil || periodStart < effectiveUntil)) {
        if (studentEndDate && studentEndDate <= periodStart) break;
      const reviewRequired = Boolean((studentEndDate && studentEndDate < periodEndExclusive) || (effectiveUntil && effectiveUntil < periodEndExclusive));
        const lastServiceDate = new Date(`${periodEndExclusive}T00:00:00Z`);
        lastServiceDate.setUTCDate(lastServiceDate.getUTCDate() - 1);
        const tuitionMonth = lastServiceDate.getUTCMonth() + 1;
        const tuitionYear = lastServiceDate.getUTCFullYear();
        const classId = student.currentClassId || student.classId || '';
        const className = input.classNames?.[classId] || classId;
        const id = `period-${periodStart}`;
        documents.push({ path: `tuitionAccounts/${student.id}/periods/${id}`, data: {
          schemaVersion: 1,
          version: 1,
          studentId: student.id,
          agreementId: agreement.id,
          periodStart,
          periodEndExclusive,
          tuitionMonth,
          tuitionYear,
          dueDate: periodEndExclusive,
          originalAmountDue: agreement.amount,
          adjustmentTotal: 0,
          amountDue: agreement.amount,
          amountPaid: 0,
          refundedAmount: 0,
          balance: agreement.amount,
          status: reviewRequired ? 'reviewRequired' : periodStart > asOfDate ? 'upcoming' : 'unpaid',
          classId,
          className,
          agreementSnapshot: { id: agreement.id, amount: agreement.amount, label: agreement.label, anchorDay: agreement.anchorDay },
          classSnapshot: { classId, className },
          reviewRequired,
          reviewReason: reviewRequired ? 'enrollment_or_agreement_ends_inside_period' : '',
          cutoverGenerated: true,
          cutoverDate,
        } });
      }
      periodStart = cutoverAnchoredDate(agreement.effectiveFrom, agreement.anchorDay, offset + 1);
    }
    if (documents.length === documentsBeforeAgreement) {
      const reason = studentStartDate && studentStartDate > asOfDate ? 'enrollment_not_started_by_as_of_date'
        : studentEndDate && studentEndDate <= cutoverDate ? 'enrollment_ended_before_cutover'
          : effectiveUntil && effectiveUntil <= cutoverDate ? 'agreement_not_effective_at_cutover'
            : 'no_anchored_period_at_or_after_cutover_by_as_of_date';
      excluded.push({ studentId: student.id, reason });
    }
  }
  documents.sort((a, b) => a.path.localeCompare(b.path));
  const uniqueDocuments: CutoverPeriod[] = [];
  const paths = new Set<string>();
  for (const document of documents) {
    if (paths.has(document.path)) {
      conflicts.push({ studentId: String(document.data.studentId), periodStart: String(document.data.periodStart), code: 'OVERLAPPING_ACTIVE_AGREEMENTS' });
      continue;
    }
    paths.add(document.path);
    uniqueDocuments.push(document);
  }
  const latestEndByStudent = new Map<string, { end: string; agreementId: string }>();
  for (const document of uniqueDocuments) {
    const studentId = String(document.data.studentId || '');
    const start = String(document.data.periodStart || '');
    const end = String(document.data.periodEndExclusive || '');
    const previous = latestEndByStudent.get(studentId);
    if (previous && start < previous.end && String(document.data.agreementId) !== previous.agreementId) {
      conflicts.push({ studentId, periodStart: start, code: 'OVERLAPPING_SERVICE_PERIODS' });
    }
    if (!previous || end > previous.end) latestEndByStudent.set(studentId, { end, agreementId: String(document.data.agreementId || '') });
  }
  excluded.sort((a, b) => a.studentId.localeCompare(b.studentId) || a.reason.localeCompare(b.reason));
  conflicts.sort((a, b) => a.studentId.localeCompare(b.studentId) || a.periodStart.localeCompare(b.periodStart) || a.code.localeCompare(b.code));
  const sourceFingerprint = {
    agreements: input.agreements.map(item => ({
      id: item.id, studentId: item.studentId, amount: item.amount, label: item.label,
      effectiveFrom: normalizeCutoverDate(item.effectiveFrom), effectiveUntil: normalizeCutoverDate(item.effectiveUntil),
      anchorDay: item.anchorDay, status: item.status,
    })).sort((a, b) => a.id.localeCompare(b.id)),
    students: input.students.map(item => ({
      id: item.id, status: item.status, startDate: normalizeCutoverDate(item.startDate), endDate: normalizeCutoverDate(item.endDate),
      classId: item.currentClassId || item.classId || '',
    })).sort((a, b) => a.id.localeCompare(b.id)),
    classNames: Object.fromEntries(Object.entries(input.classNames || {}).sort(([a], [b]) => a.localeCompare(b))),
  };
  return { documents: uniqueDocuments, excluded, conflicts, planHash: hash({ cutoverDate, asOfDate, sourceFingerprint, documents: uniqueDocuments, excluded, conflicts }) };
}

export function financeDocumentChecksum(docs: Array<{ path: string; data: Record<string, unknown> }>): string {
  return hash(docs.map(item => ({ path: item.path, data: item.data })).sort((a, b) => a.path.localeCompare(b.path)));
}

export type FinanceDocumentFingerprint = { path: string; hash: string };
export function financeDocumentFingerprints(docs: Array<{ path: string; data: Record<string, unknown> }>): FinanceDocumentFingerprint[] {
  return docs.map(item => ({ path: item.path, hash: hash(item.data) })).sort((a, b) => a.path.localeCompare(b.path));
}

export function compareFinanceDocumentFingerprints(expected: FinanceDocumentFingerprint[], actual: FinanceDocumentFingerprint[]) {
  const expectedByPath = new Map(expected.map(item => [item.path, item.hash]));
  const actualByPath = new Map(actual.map(item => [item.path, item.hash]));
  const missing = expected.filter(item => !actualByPath.has(item.path)).map(item => item.path);
  const added = actual.filter(item => !expectedByPath.has(item.path)).map(item => item.path);
  const changed = expected.filter(item => actualByPath.has(item.path) && actualByPath.get(item.path) !== item.hash).map(item => item.path);
  return { missing, added, changed, matched: expected.length - missing.length - changed.length, expectedCount: expected.length, actualCount: actual.length };
}

export function cutoverDocumentMatches(planned: Record<string, unknown>, actual: Record<string, unknown>): boolean {
  const mutableFields = new Set(['version', 'amountPaid', 'refundedAmount', 'balance', 'status']);
  return Object.keys(planned).filter(key => !mutableFields.has(key))
    .every(key => canonicalJson(planned[key]) === canonicalJson(actual[key]));
}
