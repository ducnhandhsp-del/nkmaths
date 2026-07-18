import { createHash } from 'node:crypto';

import { buildTrainingIdentityPlan, normalizeTrainingCode } from '../training/contracts';

export type GasFinanceSnapshot = {
  contractVersion: 'finance-gas-snapshot-v1';
  snapshotId: string;
  capturedAt: string;
  sourceChecksum: string;
  baseTuition: number;
  baseTuitionSource: 'class-consensus';
  students: Array<Record<string, unknown>>;
  teachers: Array<Record<string, unknown>>;
  classes: Array<Record<string, unknown>>;
  enrollments: Array<Record<string, unknown>>;
  lessons: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  expenses: Array<Record<string, unknown>>;
};

export type FinanceIssue = { severity: 'critical' | 'high' | 'warning'; code: string; refHash: string; field: string };
export type FinancePlannedDocument = { path: string; data: Record<string, unknown> };
export type FinanceMigrationPlan = {
  contractVersion: 'finance-migration-plan-v1';
  transformerVersion: 'finance-transform-v1';
  calculationVersion: 'tuition-cycle-v1-2026-07-11';
  snapshotId: string;
  sourceChecksum: string;
  planHash: string;
  documents: FinancePlannedDocument[];
  issues: FinanceIssue[];
  reconciliation: {
    sourcePaymentCount: number; targetPaymentCount: number; sourceExpenseCount: number; targetExpenseCount: number;
    tuitionAccountCount: number; tuitionCycleCount: number; confirmedPaymentCount: number; voidedPaymentCount: number;
    confirmedExpenseCount: number; voidedExpenseCount: number; dueAccountCount: number; overdueAccountCount: number;
    needsReviewAccountCount: number; noScheduleAccountCount: number; inactiveAccountCount: number; notStartedAccountCount: number;
    paidCycleCount: number; collectibleCycleCount: number; attendanceSessionCount: number;
    sourcePaymentTotal: number; targetPaymentTotal: number; sourceExpenseTotal: number; targetExpenseTotal: number;
    outstandingTotal: number; baseTuition: number; resolvedStudentLinks: number; resolvedClassLinks: number; resolvedTeacherLinks: number;
    criticalOrHigh: number; targetChecksum: string; canApply: boolean;
  };
};

type PaymentRecord = { sourceIndex: number; rawId: string; id: string; studentId: string; classId?: string; paidDate: string; amount: number; method: 'cash' | 'bank'; status: 'confirmed' | 'voided'; tuitionMonth?: number; tuitionYear?: number; createdAt: string; updatedAt: string; row: Record<string, unknown>; cycleId?: string };

const CALCULATION_VERSION = 'tuition-cycle-v1-2026-07-11' as const;
const str = (value: unknown): string => String(value ?? '').normalize('NFC').trim();
const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
const ID_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,127}$/;

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') { const record = value as Record<string, unknown>; return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`; }
  return JSON.stringify(value) ?? 'null';
}

function first(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) { const value = str(row[key]); if (value) return value; }
  return '';
}

function optional(field: string, value: unknown): Record<string, string> { const normalized = str(value); return normalized ? { [field]: normalized } : {}; }
function refHash(entity: string, reference: string): string { return hash(`${entity}:${reference}`).slice(0, 16); }

function stableId(entity: 'payment' | 'expense', raw: unknown, index: number): { id: string; normalized: string } {
  const legacy = str(raw); const normalized = normalizeTrainingCode(legacy);
  return { id: ID_PATTERN.test(normalized) ? normalized : `${entity}-${hash(`${entity}:${legacy || `row:${index}`}`).slice(0, 24)}`, normalized };
}

function businessDate(value: unknown): string {
  const raw = str(value); if (!raw) return '';
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : /^(\d{4}-\d{2}-\d{2})/.exec(raw)?.[1] || '';
  if (!iso) return ''; const parsed = new Date(`${iso}T00:00:00Z`); return parsed.toISOString().slice(0, 10) === iso ? iso : '';
}

function isoTimestamp(value: unknown, fallback: string): string {
  const raw = str(value);
  if (!raw) return fallback;
  const legacy = /^(\d{1,2}):(\d{2}):(\d{2})\s*-\s*(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (legacy) return new Date(`${legacy[6]}-${legacy[5].padStart(2, '0')}-${legacy[4].padStart(2, '0')}T${legacy[1].padStart(2, '0')}:${legacy[2]}:${legacy[3]}+07:00`).toISOString();
  const parsed = new Date(raw); return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString();
}

function dateAt(value: string): string { return new Date(`${value}T00:00:00+07:00`).toISOString(); }
function integerMoney(value: unknown): number | null { if (value === '' || value == null) return null; const parsed = Number(value); return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null; }
function fold(value: unknown): string { return str(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

function paymentMethod(value: unknown): 'cash' | 'bank' | '' {
  const normalized = fold(value);
  if (['bank', 'chuyen khoan', 'ck', 'transfer'].includes(normalized)) return 'bank';
  if (['cash', 'tien mat', 'tm'].includes(normalized)) return 'cash';
  return '';
}

function isLessonOff(row: Record<string, unknown>): boolean {
  const teacherNote = first(row, ['teacherNote', 'GhiChuGV']);
  const content = fold(first(row, ['content', 'NoiDung']));
  return teacherNote.includes('[NGHI_BUOI]') || content === 'lop nghi' || content === 'nghi buoi';
}

function financialStatus(value: unknown, defaultValue: 'confirmed'): 'confirmed' | 'voided' | '' {
  const normalized = fold(value);
  if (!normalized) return defaultValue;
  if (['paid', 'confirmed', 'active', 'da dong', 'da thu', 'hoan tat'].includes(normalized)) return 'confirmed';
  if (['voided', 'void', 'cancelled', 'canceled', 'huy', 'da huy'].includes(normalized)) return 'voided';
  return '';
}

function sourceChecksum(snapshot: GasFinanceSnapshot): string {
  return hash(JSON.stringify({ baseTuition: snapshot.baseTuition, baseTuitionSource: snapshot.baseTuitionSource, students: snapshot.students, teachers: snapshot.teachers, classes: snapshot.classes, enrollments: snapshot.enrollments, lessons: snapshot.lessons, payments: snapshot.payments, expenses: snapshot.expenses }));
}

function classTarget(row: Record<string, unknown> | undefined): 0 | 4 | 8 | 12 {
  if (!row) return 0; const count = [first(row, ['Buoi1', 'Buổi 1']), first(row, ['Buoi2', 'Buổi 2']), first(row, ['Buoi3', 'Buổi 3'])].filter(Boolean).length;
  return count >= 3 ? 12 : count === 2 ? 8 : count === 1 ? 4 : 0;
}

export function buildFinanceMigrationPlan(snapshot: GasFinanceSnapshot): FinanceMigrationPlan {
  const issues: FinanceIssue[] = []; const documents: FinancePlannedDocument[] = [];
  if (snapshot.contractVersion !== 'finance-gas-snapshot-v1') issues.push({ severity: 'critical', code: 'SNAPSHOT_CONTRACT_INVALID', refHash: refHash('snapshot', snapshot.snapshotId), field: 'contractVersion' });
  if (sourceChecksum(snapshot) !== snapshot.sourceChecksum) issues.push({ severity: 'critical', code: 'SOURCE_CHECKSUM_MISMATCH', refHash: refHash('snapshot', snapshot.snapshotId), field: 'sourceChecksum' });
  if (!Number.isSafeInteger(snapshot.baseTuition) || snapshot.baseTuition <= 0) issues.push({ severity: 'critical', code: 'BASE_TUITION_INVALID', refHash: refHash('snapshot', snapshot.snapshotId), field: 'baseTuition' });
  if (snapshot.baseTuitionSource === 'class-consensus') issues.push({ severity: 'warning', code: 'BASE_TUITION_CLASS_CONSENSUS', refHash: refHash('snapshot', snapshot.snapshotId), field: 'baseTuition' });
  const identity = buildTrainingIdentityPlan(snapshot);
  identity.issues.forEach(item => issues.push({ severity: item.severity, code: `TRAINING_${item.code}`, refHash: item.refHash, field: item.entity }));
  const mapFor = (entity: 'student' | 'teacher' | 'class') => new Map(identity.mappings.filter(item => item.entity === entity).map(item => [item.normalizedCode, item.documentId]));
  const studentIdByCode = mapFor('student'), teacherIdByCode = mapFor('teacher'), classIdByCode = mapFor('class');
  const classRowsById = new Map<string, Record<string, unknown>>();
  snapshot.classes.forEach(row => { const id = classIdByCode.get(normalizeTrainingCode(first(row, ['MaLop', 'Mã Lớp', 'classId']))); if (id) classRowsById.set(id, row); });
  const studentRowsById = new Map<string, Record<string, unknown>>();
  snapshot.students.forEach(row => { const id = studentIdByCode.get(normalizeTrainingCode(first(row, ['MaHS', 'Mã HS', 'studentId', 'id']))); if (id) studentRowsById.set(id, row); });
  const asOfDate = new Date(new Date(snapshot.capturedAt).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let resolvedStudentLinks = 0, resolvedClassLinks = 0, resolvedTeacherLinks = 0;

  const paymentIds = new Set<string>(); const paymentRecords: PaymentRecord[] = [];
  snapshot.payments.forEach((row, sourceIndex) => {
    const rawId = first(row, ['MaPhieuThu', 'id', 'docNum']); const identityValue = stableId('payment', rawId, sourceIndex);
    if (!rawId) issues.push({ severity: 'critical', code: 'PAYMENT_ID_MISSING', refHash: refHash('payment', `row:${sourceIndex}`), field: 'paymentId' });
    if (paymentIds.has(identityValue.id)) issues.push({ severity: 'critical', code: 'PAYMENT_ID_DUPLICATE', refHash: refHash('payment', identityValue.id), field: 'paymentId' }); paymentIds.add(identityValue.id);
    const studentId = studentIdByCode.get(normalizeTrainingCode(first(row, ['MaHS', 'studentId'])));
    if (!studentId) { issues.push({ severity: 'critical', code: 'PAYMENT_STUDENT_ORPHAN', refHash: refHash('payment', identityValue.id), field: 'studentId' }); return; } resolvedStudentLinks += 1;
    const rawClassId = first(row, ['MaLop', 'maLop', 'classId']); const classId = rawClassId ? classIdByCode.get(normalizeTrainingCode(rawClassId)) : undefined;
    if (rawClassId && !classId) issues.push({ severity: 'high', code: 'PAYMENT_CLASS_ORPHAN', refHash: refHash('payment', identityValue.id), field: 'classId' }); else if (classId) resolvedClassLinks += 1;
    const paidDate = businessDate(first(row, ['NgayThu', 'date'])); const amount = integerMoney(row.SoTien ?? row.amount); const method = paymentMethod(first(row, ['HinhThuc', 'method'])); const status = financialStatus(first(row, ['TrangThai', 'status']), 'confirmed');
    if (!paidDate) issues.push({ severity: 'critical', code: 'PAYMENT_DATE_INVALID', refHash: refHash('payment', identityValue.id), field: 'paidDate' });
    if (amount == null) issues.push({ severity: 'critical', code: 'PAYMENT_AMOUNT_INVALID', refHash: refHash('payment', identityValue.id), field: 'amount' });
    if (!method) issues.push({ severity: 'critical', code: 'PAYMENT_METHOD_INVALID', refHash: refHash('payment', identityValue.id), field: 'method' });
    if (!status) issues.push({ severity: 'critical', code: 'PAYMENT_STATUS_INVALID', refHash: refHash('payment', identityValue.id), field: 'status' });
    const tuitionMonth = Number(row.ThangHP ?? row.thangHP); const tuitionYear = Number(row.NamHP ?? row.namHP);
    if (!(tuitionMonth >= 1 && tuitionMonth <= 12 && tuitionYear >= 2000)) issues.push({ severity: 'warning', code: 'PAYMENT_TUITION_PERIOD_MISSING', refHash: refHash('payment', identityValue.id), field: 'tuitionMonth' });
    if (paidDate && amount != null && method && status) paymentRecords.push({ sourceIndex, rawId, id: identityValue.id, studentId, ...(classId ? { classId } : {}), paidDate, amount, method, status, ...(tuitionMonth >= 1 && tuitionMonth <= 12 ? { tuitionMonth } : {}), ...(tuitionYear >= 2000 ? { tuitionYear } : {}), createdAt: isoTimestamp(first(row, ['CreatedAt', 'createdAt']), snapshot.capturedAt), updatedAt: isoTimestamp(first(row, ['UpdatedAt', 'updatedAt']), snapshot.capturedAt), row });
  });

  const attendanceByStudent = new Map<string, Array<{ id: string; date: string }>>();
  snapshot.lessons.forEach((lesson, lessonIndex) => {
    if (isLessonOff(lesson)) return;
    const lessonDate = businessDate(first(lesson, ['rawDate', 'date', 'Ngay'])); const rawLessonId = first(lesson, ['maBuoi', 'MaBuoi', 'id']) || `row:${lessonIndex}`;
    if (!lessonDate) return;
    const seen = new Set<string>(); const attendance = Array.isArray(lesson.attendanceList) ? lesson.attendanceList as Array<Record<string, unknown>> : [];
    attendance.forEach(entry => {
      if (!['co mat', 'comat', 'present', 'muon', 'late'].includes(fold(first(entry, ['trangThai', 'TrangThai', 'Trạng thái', 'status'])))) return;
      const studentId = studentIdByCode.get(normalizeTrainingCode(first(entry, ['maHS', 'MaHS', 'Mã HS', 'studentId']))); if (!studentId || seen.has(studentId)) return; seen.add(studentId);
      attendanceByStudent.set(studentId, [...(attendanceByStudent.get(studentId) || []), { id: normalizeTrainingCode(rawLessonId), date: lessonDate }]);
    });
  });

  let paidCycleCount = 0, collectibleCycleCount = 0, attendanceSessionCount = 0, outstandingTotal = 0;
  let dueAccountCount = 0, overdueAccountCount = 0, needsReviewAccountCount = 0, noScheduleAccountCount = 0, inactiveAccountCount = 0, notStartedAccountCount = 0;
  for (const [studentId, student] of studentRowsById) {
    const studentCode = normalizeTrainingCode(first(student, ['MaHS', 'Mã HS', 'studentId', 'id']));
    const classId = classIdByCode.get(normalizeTrainingCode(first(student, ['classId', 'Mã Lớp', 'MaLop']))); const target = classTarget(classId ? classRowsById.get(classId) : undefined); const threshold = target ? Math.ceil(target / 2) : 0;
    const startDate = businessDate(first(student, ['startDate', 'Ngày bắt đầu', 'NgayBatDau'])); const endDate = businessDate(first(student, ['endDate', 'Ngày kết thúc', 'NgayKetThuc'])); const inactiveWithoutEnd = fold(first(student, ['status', 'Trạng thái', 'TrangThai'])) === 'inactive' && !endDate; const ended = Boolean(endDate && endDate <= asOfDate); const notStarted = Boolean(startDate && startDate > asOfDate);
    const attendance = [...new Map((attendanceByStudent.get(studentId) || []).filter(item => (!startDate || item.date >= startDate) && (!endDate || item.date <= endDate) && item.date <= asOfDate).map(item => [item.id, item])).values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    attendanceSessionCount += target > 0 && !notStarted ? attendance.length : 0;
    const payments = paymentRecords.filter(item => item.studentId === studentId && item.status === 'confirmed' && (!startDate || item.paidDate >= startDate) && item.paidDate <= asOfDate).sort((a, b) => a.paidDate.localeCompare(b.paidDate) || a.createdAt.localeCompare(b.createdAt) || a.sourceIndex - b.sourceIndex);
    const reviewReasons: string[] = [];
    for (let i = 1; i < payments.length; i += 1) if (payments[i - 1].paidDate === payments[i].paidDate && payments[i - 1].createdAt === payments[i].createdAt) { reviewReasons.push('same_day_receipt_order'); break; }
    const attendanceCycleIndex = target > 0 ? Math.max(1, Math.ceil(attendance.length / target)) : 1; const cycleCount = Math.max(1, attendanceCycleIndex, payments.length); const cycles: FinancePlannedDocument[] = [];
    for (let offset = 0; offset < cycleCount; offset += 1) {
      const ordinal = offset + 1; const sessions = target > 0 ? attendance.slice(offset * target, ordinal * target) : []; const done = sessions.length; const payment = payments[offset];
      let status: 'not_started' | 'not_due' | 'due' | 'overdue' | 'paid' | 'needs_review' | 'inactive' | 'no_schedule';
      if (notStarted) status = 'not_started'; else if (target <= 0) status = inactiveWithoutEnd || ended ? 'inactive' : 'no_schedule'; else if (payment) status = 'paid'; else if (inactiveWithoutEnd) status = 'inactive'; else if (ended && ordinal === attendanceCycleIndex && done < target) status = done > 0 ? 'needs_review' : 'inactive'; else if (ordinal < attendanceCycleIndex) status = 'overdue'; else if (ordinal === attendanceCycleIndex && done >= threshold) status = 'due'; else status = 'not_due';
      const cycleId = `cycle-${String(ordinal).padStart(3, '0')}`; if (payment) { payment.cycleId = cycleId; paidCycleCount += 1; } if (status === 'due' || status === 'overdue') { collectibleCycleCount += 1; outstandingTotal += snapshot.baseTuition; }
      const fingerprint = hash(canonicalJson({ studentCode, ordinal, target, sessions: sessions.map(item => item.id), paymentId: payment?.id || '', baseTuition: snapshot.baseTuition, asOfDate }));
      const core = { schemaVersion: 1, version: 1, studentId, ordinal, target, collectionThreshold: threshold, attendanceSessionIds: sessions.map(item => item.id), progress: done, amountDue: snapshot.baseTuition, ...(payment ? { paymentId: payment.id, actualPaidAmount: payment.amount } : {}), status, calculationVersion: CALCULATION_VERSION, sourceFingerprint: fingerprint, createdAt: snapshot.capturedAt, createdBy: 'migration-gate-f', updatedAt: snapshot.capturedAt, updatedBy: 'migration-gate-f', migrationBatchId: snapshot.snapshotId };
      cycles.push({ path: `tuitionAccounts/${studentId}/cycles/${cycleId}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } });
    }
    const cycleData = cycles.map(item => item.data); const current = cycleData[Math.max(0, attendanceCycleIndex - 1)] || cycleData[0]; const collectible = cycleData.filter(item => item.status === 'due' || item.status === 'overdue');
    let accountStatus = notStarted ? 'not_started' : inactiveWithoutEnd ? 'inactive' : target <= 0 ? (ended ? 'inactive' : 'no_schedule') : cycleData.some(item => item.status === 'overdue') ? 'overdue' : cycleData.some(item => item.status === 'due') ? 'due' : String(current?.status || 'not_due');
    if (accountStatus === 'due') dueAccountCount += 1; else if (accountStatus === 'overdue') overdueAccountCount += 1; else if (accountStatus === 'needs_review') needsReviewAccountCount += 1; else if (accountStatus === 'no_schedule') noScheduleAccountCount += 1; else if (accountStatus === 'inactive') inactiveAccountCount += 1; else if (accountStatus === 'not_started') notStartedAccountCount += 1;
    const lastPayment = payments[payments.length - 1]; const accountFingerprint = hash(canonicalJson({ studentCode, target, cycles: cycleData.map(item => item.sourceFingerprint), asOfDate }));
    const core = { schemaVersion: 1, version: 1, studentId, status: accountStatus, ...(cycles.length ? { currentCycleId: cycles[Math.max(0, attendanceCycleIndex - 1)].path.split('/').pop(), currentCycleOrdinal: attendanceCycleIndex } : {}), currentProgress: Number(current?.progress || 0), ...(target ? { cycleTarget: target } : {}), paidCycleCount: cycleData.filter(item => item.status === 'paid').length, collectibleCycleCount: collectible.length, outstandingAmount: collectible.length * snapshot.baseTuition, ...(collectible.length ? { oldestUnpaidCycleId: cycles[cycleData.indexOf(collectible[0])].path.split('/').pop() } : {}), ...(lastPayment ? { lastPaymentAt: dateAt(lastPayment.paidDate) } : {}), calculationVersion: CALCULATION_VERSION, sourceFingerprint: accountFingerprint, computedAt: snapshot.capturedAt, ...(reviewReasons.length ? { reviewReasons } : {}), createdAt: snapshot.capturedAt, createdBy: 'migration-gate-f', updatedAt: snapshot.capturedAt, updatedBy: 'migration-gate-f', migrationBatchId: snapshot.snapshotId };
    documents.push({ path: `tuitionAccounts/${studentId}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } }, ...cycles);
  }

  let confirmedPaymentCount = 0, voidedPaymentCount = 0, targetPaymentTotal = 0;
  paymentRecords.forEach(item => { if (item.status === 'confirmed') { confirmedPaymentCount += 1; targetPaymentTotal += item.amount; } else voidedPaymentCount += 1; const core = { schemaVersion: 1, version: 1, receiptNumber: item.rawId, studentId: item.studentId, ...(item.classId ? { classId: item.classId } : {}), ...(item.cycleId ? { tuitionCycleId: item.cycleId } : {}), paidDate: item.paidDate, paidAt: dateAt(item.paidDate), ...(item.tuitionMonth ? { tuitionMonth: item.tuitionMonth } : {}), ...(item.tuitionYear ? { tuitionYear: item.tuitionYear } : {}), amount: item.amount, method: item.method, ...optional('payerName', first(item.row, ['NguoiNop', 'payer'])), ...optional('collectorName', first(item.row, ['NguoiThu', 'collector'])), status: item.status, ...optional('note', first(item.row, ['GhiChu', 'note'])), createdAt: item.createdAt, createdBy: 'migration-gate-f', updatedAt: item.updatedAt, updatedBy: 'migration-gate-f', migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('payment', item.rawId), paidTimeDerived: true }; documents.push({ path: `payments/${item.id}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } }); });

  const expenseIds = new Set<string>(); let confirmedExpenseCount = 0, voidedExpenseCount = 0, targetExpenseTotal = 0;
  snapshot.expenses.forEach((row, sourceIndex) => { const rawId = first(row, ['MaPhieuChi', 'id', 'docNum']); const identityValue = stableId('expense', rawId, sourceIndex); if (!rawId) issues.push({ severity: 'critical', code: 'EXPENSE_ID_MISSING', refHash: refHash('expense', `row:${sourceIndex}`), field: 'expenseId' }); if (expenseIds.has(identityValue.id)) issues.push({ severity: 'critical', code: 'EXPENSE_ID_DUPLICATE', refHash: refHash('expense', identityValue.id), field: 'expenseId' }); expenseIds.add(identityValue.id);
    const date = businessDate(first(row, ['NgayChi', 'date'])); const amount = integerMoney(row.SoTien ?? row.amount); const status = financialStatus(first(row, ['TrangThai', 'status']), 'confirmed'); const category = first(row, ['HangMuc', 'category']) || 'Khác'; if (!date) issues.push({ severity: 'critical', code: 'EXPENSE_DATE_INVALID', refHash: refHash('expense', identityValue.id), field: 'expenseDate' }); if (amount == null) issues.push({ severity: 'critical', code: 'EXPENSE_AMOUNT_INVALID', refHash: refHash('expense', identityValue.id), field: 'amount' }); if (!status) issues.push({ severity: 'critical', code: 'EXPENSE_STATUS_INVALID', refHash: refHash('expense', identityValue.id), field: 'status' }); const rawClass = first(row, ['MaLop', 'classId', 'maLop']); const classId = rawClass ? classIdByCode.get(normalizeTrainingCode(rawClass)) : undefined; if (rawClass && !classId) issues.push({ severity: 'high', code: 'EXPENSE_CLASS_ORPHAN', refHash: refHash('expense', identityValue.id), field: 'classId' }); else if (classId) resolvedClassLinks += 1; const rawTeacher = first(row, ['MaGV', 'teacherId']); const teacherId = rawTeacher ? teacherIdByCode.get(normalizeTrainingCode(rawTeacher)) : undefined; if (rawTeacher && !teacherId) issues.push({ severity: 'high', code: 'EXPENSE_TEACHER_ORPHAN', refHash: refHash('expense', identityValue.id), field: 'teacherId' }); else if (teacherId) resolvedTeacherLinks += 1;
    if (date && amount != null && status) { if (status === 'confirmed') { confirmedExpenseCount += 1; targetExpenseTotal += amount; } else voidedExpenseCount += 1; const createdAt = isoTimestamp(first(row, ['CreatedAt', 'createdAt']), snapshot.capturedAt), updatedAt = isoTimestamp(first(row, ['UpdatedAt', 'updatedAt']), snapshot.capturedAt); const core = { schemaVersion: 1, version: 1, voucherNumber: rawId, expenseDate: date, expenseAt: dateAt(date), ...optional('spenderName', first(row, ['NguoiChi', 'spender'])), category, amount, ...optional('content', first(row, ['NoiDung', 'description'])), ...(classId ? { classId } : {}), ...(teacherId ? { teacherId } : {}), status, ...optional('note', first(row, ['GhiChu', 'note'])), createdAt, createdBy: 'migration-gate-f', updatedAt, updatedBy: 'migration-gate-f', migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('expense', rawId), expenseTimeDerived: true }; documents.push({ path: `expenses/${identityValue.id}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } }); }
  });

  const targetPaymentCount = documents.filter(item => /^payments\/[^/]+$/.test(item.path)).length, targetExpenseCount = documents.filter(item => /^expenses\/[^/]+$/.test(item.path)).length, tuitionAccountCount = documents.filter(item => /^tuitionAccounts\/[^/]+$/.test(item.path)).length, tuitionCycleCount = documents.filter(item => item.path.includes('/cycles/')).length;
  const sourcePaymentTotal = snapshot.payments.reduce((sum, row) => sum + (financialStatus(first(row, ['TrangThai', 'status']), 'confirmed') === 'confirmed' ? Number(row.SoTien ?? row.amount) || 0 : 0), 0), sourceExpenseTotal = snapshot.expenses.reduce((sum, row) => sum + (financialStatus(first(row, ['TrangThai', 'status']), 'confirmed') === 'confirmed' ? Number(row.SoTien ?? row.amount) || 0 : 0), 0);
  const criticalOrHigh = issues.filter(item => item.severity === 'critical' || item.severity === 'high').length, targetChecksum = hash(canonicalJson(documents));
  const reconciliation = { sourcePaymentCount: snapshot.payments.length, targetPaymentCount, sourceExpenseCount: snapshot.expenses.length, targetExpenseCount, tuitionAccountCount, tuitionCycleCount, confirmedPaymentCount, voidedPaymentCount, confirmedExpenseCount, voidedExpenseCount, dueAccountCount, overdueAccountCount, needsReviewAccountCount, noScheduleAccountCount, inactiveAccountCount, notStartedAccountCount, paidCycleCount, collectibleCycleCount, attendanceSessionCount, sourcePaymentTotal, targetPaymentTotal, sourceExpenseTotal, targetExpenseTotal, outstandingTotal, baseTuition: snapshot.baseTuition, resolvedStudentLinks, resolvedClassLinks, resolvedTeacherLinks, criticalOrHigh, targetChecksum, canApply: criticalOrHigh === 0 && targetPaymentCount === snapshot.payments.length && targetExpenseCount === snapshot.expenses.length && tuitionAccountCount === snapshot.students.length && sourcePaymentTotal === targetPaymentTotal && sourceExpenseTotal === targetExpenseTotal };
  const planInput = { snapshotId: snapshot.snapshotId, sourceChecksum: snapshot.sourceChecksum, documents, issues, reconciliation };
  return { contractVersion: 'finance-migration-plan-v1', transformerVersion: 'finance-transform-v1', calculationVersion: CALCULATION_VERSION, snapshotId: snapshot.snapshotId, sourceChecksum: snapshot.sourceChecksum, planHash: hash(canonicalJson(planInput)), documents, issues, reconciliation };
}

export function buildFinanceDeploymentApprovalHash(planHash: string, environment: 'dev' | 'staging', projectId: string): string { return hash(`finance-deployment-v1|${planHash}|${environment}|${projectId}`); }
export function sanitizedFinanceReport(plan: FinanceMigrationPlan): Record<string, unknown> { return { contractVersion: plan.contractVersion, transformerVersion: plan.transformerVersion, calculationVersion: plan.calculationVersion, snapshotId: plan.snapshotId, sourceChecksum: plan.sourceChecksum, planHash: plan.planHash, reconciliation: plan.reconciliation, issues: plan.issues }; }
