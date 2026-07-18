import { createHash } from 'node:crypto';

export const TRAINING_CONTRACT_VERSION = 'training-v1' as const;
export const ENROLLMENT_CONTRACT_VERSION = 'enrollment-v1' as const;

export type BusinessDate = string;
export type LocalTime = string;
export type TrainingEntity = 'student' | 'teacher' | 'class' | 'enrollment';

export interface TrainingDocumentMeta {
  schemaVersion: 1;
  version: number;
  createdAt: unknown;
  createdBy: string;
  updatedAt: unknown;
  updatedBy: string;
}

export interface StudentDocument extends TrainingDocumentMeta {
  studentCode: string;
  name: string;
  normalizedName: string;
  dob?: BusinessDate;
  branch?: string;
  grade?: string;
  school?: string;
  parentName?: string;
  parentPhone?: string;
  studentPhone?: string;
  address?: string;
  mathLevel?: string;
  goal?: string;
  supportNeeds?: string;
  status: 'active' | 'inactive';
  startDate: BusinessDate;
  endDate?: BusinessDate;
  exitReason?: string;
  facebookUrl?: string;
  note?: string;
  currentClassId?: string;
  baseTuition?: number;
}

export interface TeacherDocument extends TrainingDocumentMeta {
  teacherCode: string;
  name: string;
  normalizedName: string;
  phone?: string;
  email?: string;
  status: 'active' | 'inactive';
  specialty?: string;
  perSessionRate?: number;
  baseSalary?: number;
  allowance?: number;
  note?: string;
}

export interface ClassScheduleRule {
  ruleId: string;
  weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startTime: LocalTime;
  endTime: LocalTime;
}

export interface ClassDocument extends TrainingDocumentMeta {
  classCode: string;
  name: string;
  normalizedName: string;
  schoolYear?: string;
  grade?: string;
  branch?: string;
  teacherId?: string;
  status: 'active' | 'inactive';
  defaultTuition?: number;
  sessionsPerWeek: 1 | 2 | 3;
  tuitionCycleTarget: 4 | 8 | 12;
  schedule: ClassScheduleRule[];
  startDate?: BusinessDate;
  endDate?: BusinessDate;
  note?: string;
}

export interface EnrollmentDocument extends TrainingDocumentMeta {
  studentId: string;
  classId: string;
  startDate: BusinessDate;
  endDate?: BusinessDate;
  status: 'active' | 'closed';
  tuitionTargetSnapshot?: 4 | 8 | 12;
  tuitionAmountSnapshot?: number;
  source: 'initial' | 'transfer' | 'reactivation' | 'migration';
  previousEnrollmentId?: string;
  note?: string;
}

export type LegacyTrainingSource = {
  students: Array<Record<string, unknown>>;
  teachers: Array<Record<string, unknown>>;
  classes: Array<Record<string, unknown>>;
  enrollments: Array<Record<string, unknown>>;
};

export type TrainingIdentityMapping = {
  entity: TrainingEntity;
  sourceIndex: number;
  legacyCode: string;
  normalizedCode: string;
  documentId: string;
  reusedLegacyCode: boolean;
};

export type TrainingIdentityIssue = {
  severity: 'critical' | 'high';
  code: 'ID_MISSING' | 'DUPLICATE_CODE' | 'DOCUMENT_ID_COLLISION' | 'CLASS_TEACHER_ORPHAN' |
    'TEACHER_NAME_NOT_FOUND' | 'TEACHER_NAME_AMBIGUOUS' | 'ENROLLMENT_STUDENT_ORPHAN' | 'ENROLLMENT_CLASS_ORPHAN';
  entity: TrainingEntity;
  refHash: string;
  detail: string;
};

export type TrainingIdentityPlan = {
  contractVersion: typeof TRAINING_CONTRACT_VERSION;
  enrollmentContractVersion: typeof ENROLLMENT_CONTRACT_VERSION;
  planHash: string;
  mappings: TrainingIdentityMapping[];
  classTeacherLinks: Array<{ classId: string; teacherId?: string; resolution: 'code' | 'name' | 'none' }>;
  enrollmentLinks: Array<{ enrollmentId: string; studentId?: string; classId?: string }>;
  counts: { students: number; teachers: number; classes: number; enrollments: number };
  issues: TrainingIdentityIssue[];
  canProceed: boolean;
};

const ID_PREFIX: Record<TrainingEntity, string> = {
  student: 'student', teacher: 'teacher', class: 'class', enrollment: 'enrollment',
};

const LEGACY_ID_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,127}$/;

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function firstString(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = String(row[key] ?? '').trim();
    if (value) return value;
  }
  return '';
}

export function normalizeTrainingCode(raw: unknown): string {
  return String(raw ?? '').normalize('NFC').trim().toUpperCase();
}

export function normalizeTrainingName(raw: unknown): string {
  return String(raw ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .trim().replace(/\s+/g, ' ').toLowerCase();
}

export function stableTrainingDocumentId(entity: TrainingEntity, rawCode: unknown): { documentId: string; normalizedCode: string; reusedLegacyCode: boolean } {
  const legacyCode = String(rawCode ?? '').normalize('NFC').trim();
  const normalizedCode = normalizeTrainingCode(legacyCode);
  if (LEGACY_ID_PATTERN.test(normalizedCode)) return { documentId: normalizedCode, normalizedCode, reusedLegacyCode: true };
  const fingerprint = hash(`${entity}:${legacyCode || '<missing>'}`).slice(0, 24);
  return { documentId: `${ID_PREFIX[entity]}-${fingerprint}`, normalizedCode, reusedLegacyCode: false };
}

export function deterministicEnrollmentId(studentId: string, classId: string, startDateOrLegacyCode: string): string {
  return `enrollment-${hash(`${studentId}|${classId}|${startDateOrLegacyCode}`).slice(0, 24)}`;
}

function issue(issues: TrainingIdentityIssue[], input: Omit<TrainingIdentityIssue, 'refHash'> & { reference: string }): void {
  issues.push({ ...input, refHash: hash(`${input.entity}:${input.reference}`).slice(0, 16) });
}

const CODE_KEYS: Record<Exclude<TrainingEntity, 'enrollment'>, string[]> = {
  student: ['MaHS', 'Mã HS', 'studentId', 'id'],
  teacher: ['MaGV', 'teacherId', 'id'],
  class: ['MaLop', 'Ma Lop', 'Mã Lớp', 'classId', 'id'],
};

function buildMappings(
  entity: Exclude<TrainingEntity, 'enrollment'>,
  rows: Array<Record<string, unknown>>,
  issues: TrainingIdentityIssue[],
): TrainingIdentityMapping[] {
  const mappings: TrainingIdentityMapping[] = [];
  const byCode = new Map<string, number>();
  const byDocumentId = new Map<string, string>();
  rows.forEach((row, sourceIndex) => {
    const legacyCode = firstString(row, CODE_KEYS[entity]);
    if (!legacyCode) {
      issue(issues, { severity: 'critical', code: 'ID_MISSING', entity, reference: `row:${sourceIndex}`, detail: `${entity} row ${sourceIndex} thiếu mã legacy.` });
      return;
    }
    const identity = stableTrainingDocumentId(entity, legacyCode);
    if (byCode.has(identity.normalizedCode)) {
      issue(issues, { severity: 'critical', code: 'DUPLICATE_CODE', entity, reference: identity.normalizedCode, detail: `Mã ${identity.normalizedCode} bị trùng.` });
    }
    const collision = byDocumentId.get(identity.documentId);
    if (collision && collision !== identity.normalizedCode) {
      issue(issues, { severity: 'critical', code: 'DOCUMENT_ID_COLLISION', entity, reference: identity.documentId, detail: `Document ID ${identity.documentId} bị collision.` });
    }
    byCode.set(identity.normalizedCode, sourceIndex);
    byDocumentId.set(identity.documentId, identity.normalizedCode);
    mappings.push({ entity, sourceIndex, legacyCode, ...identity });
  });
  return mappings;
}

export function buildTrainingIdentityPlan(source: LegacyTrainingSource): TrainingIdentityPlan {
  const issues: TrainingIdentityIssue[] = [];
  const students = buildMappings('student', source.students, issues);
  const teachers = buildMappings('teacher', source.teachers, issues);
  const classes = buildMappings('class', source.classes, issues);
  const mappings: TrainingIdentityMapping[] = [...students, ...teachers, ...classes];
  const studentByCode = new Map(students.map(item => [item.normalizedCode, item]));
  const teacherByCode = new Map(teachers.map(item => [item.normalizedCode, item]));
  const classByCode = new Map(classes.map(item => [item.normalizedCode, item]));
  const teachersByName = new Map<string, TrainingIdentityMapping[]>();
  source.teachers.forEach((row, index) => {
    const mapping = teachers.find(item => item.sourceIndex === index);
    if (!mapping) return;
    const nameKey = normalizeTrainingName(firstString(row, ['HoTen', 'TenGV', 'GiaoVien', 'name', 'teacherName']));
    if (!nameKey) return;
    teachersByName.set(nameKey, [...(teachersByName.get(nameKey) || []), mapping]);
  });

  const classTeacherLinks = classes.map(classMapping => {
    const row = source.classes[classMapping.sourceIndex];
    const teacherCode = normalizeTrainingCode(firstString(row, ['MaGV', 'teacherId']));
    if (teacherCode) {
      const teacher = teacherByCode.get(teacherCode);
      if (teacher) return { classId: classMapping.documentId, teacherId: teacher.documentId, resolution: 'code' as const };
      // Legacy getData may place the teacher display name in MaGV. Only accept it
      // when normalized-name resolution is unique; arbitrary missing codes remain blocked.
      const legacyNameCandidates = teachersByName.get(normalizeTrainingName(firstString(row, ['MaGV', 'teacherId']))) || [];
      if (legacyNameCandidates.length === 1) {
        return { classId: classMapping.documentId, teacherId: legacyNameCandidates[0].documentId, resolution: 'name' as const };
      }
      if (legacyNameCandidates.length > 1) {
        issue(issues, { severity: 'high', code: 'TEACHER_NAME_AMBIGUOUS', entity: 'class', reference: classMapping.legacyCode, detail: `Tên giáo viên legacy của lớp ${classMapping.legacyCode} không duy nhất.` });
      } else {
        issue(issues, { severity: 'high', code: 'CLASS_TEACHER_ORPHAN', entity: 'class', reference: classMapping.legacyCode, detail: `Lớp ${classMapping.legacyCode} tham chiếu giáo viên ${teacherCode} không tồn tại.` });
      }
      return { classId: classMapping.documentId, resolution: 'name' as const };
    }
    const teacherName = firstString(row, ['GiaoVien', 'TenGV', 'Giáo viên', 'teacherName']);
    if (!teacherName) return { classId: classMapping.documentId, resolution: 'none' as const };
    const candidates = teachersByName.get(normalizeTrainingName(teacherName)) || [];
    if (candidates.length === 0) issue(issues, { severity: 'high', code: 'TEACHER_NAME_NOT_FOUND', entity: 'class', reference: classMapping.legacyCode, detail: `Không tìm thấy giáo viên theo tên cho lớp ${classMapping.legacyCode}.` });
    if (candidates.length > 1) issue(issues, { severity: 'high', code: 'TEACHER_NAME_AMBIGUOUS', entity: 'class', reference: classMapping.legacyCode, detail: `Tên giáo viên của lớp ${classMapping.legacyCode} không duy nhất.` });
    return { classId: classMapping.documentId, teacherId: candidates.length === 1 ? candidates[0].documentId : undefined, resolution: 'name' as const };
  });

  const enrollmentIdentityByDocumentId = new Map<string, string>();
  const enrollmentLinks = source.enrollments.map((row, sourceIndex) => {
    const studentCode = normalizeTrainingCode(firstString(row, ['MaHS', 'Mã HS', 'studentId']));
    const classCode = normalizeTrainingCode(firstString(row, ['MaLop', 'Ma Lop', 'Mã Lớp', 'classId']));
    const student = studentByCode.get(studentCode);
    const classItem = classByCode.get(classCode);
    if (!student) issue(issues, { severity: 'critical', code: 'ENROLLMENT_STUDENT_ORPHAN', entity: 'enrollment', reference: `${sourceIndex}:${studentCode}`, detail: `Đăng ký ${sourceIndex} tham chiếu học sinh không tồn tại.` });
    if (!classItem) issue(issues, { severity: 'critical', code: 'ENROLLMENT_CLASS_ORPHAN', entity: 'enrollment', reference: `${sourceIndex}:${classCode}`, detail: `Đăng ký ${sourceIndex} tham chiếu lớp không tồn tại.` });
    const legacyCode = firstString(row, ['MaDangKy', 'enrollmentId', 'id']);
    const startDate = firstString(row, ['NgayVao', 'startDate']) || `row:${sourceIndex}`;
    const enrollmentId = legacyCode
      ? stableTrainingDocumentId('enrollment', legacyCode).documentId
      : deterministicEnrollmentId(student?.documentId || studentCode, classItem?.documentId || classCode, startDate);
    const normalizedEnrollmentCode = normalizeTrainingCode(legacyCode);
    const enrollmentIdentity = normalizedEnrollmentCode || `${studentCode}|${classCode}|${startDate}`;
    const previousIdentity = enrollmentIdentityByDocumentId.get(enrollmentId);
    if (previousIdentity) {
      const duplicateLegacyCode = Boolean(normalizedEnrollmentCode && previousIdentity === normalizedEnrollmentCode);
      issue(issues, {
        severity: 'critical',
        code: duplicateLegacyCode ? 'DUPLICATE_CODE' : 'DOCUMENT_ID_COLLISION',
        entity: 'enrollment',
        reference: enrollmentId,
        detail: duplicateLegacyCode ? `Mã đăng ký ${normalizedEnrollmentCode} bị trùng.` : `Document ID đăng ký ${enrollmentId} bị trùng.`,
      });
    } else {
      enrollmentIdentityByDocumentId.set(enrollmentId, enrollmentIdentity);
    }
    mappings.push({ entity: 'enrollment', sourceIndex, legacyCode, normalizedCode: normalizedEnrollmentCode, documentId: enrollmentId, reusedLegacyCode: Boolean(legacyCode && LEGACY_ID_PATTERN.test(normalizedEnrollmentCode)) });
    return { enrollmentId, studentId: student?.documentId, classId: classItem?.documentId };
  });

  const counts = { students: students.length, teachers: teachers.length, classes: classes.length, enrollments: enrollmentLinks.length };
  const planInput = { mappings, classTeacherLinks, enrollmentLinks, counts, issues };
  return {
    contractVersion: TRAINING_CONTRACT_VERSION,
    enrollmentContractVersion: ENROLLMENT_CONTRACT_VERSION,
    planHash: hash(canonicalJson(planInput)),
    ...planInput,
    canProceed: issues.length === 0,
  };
}
