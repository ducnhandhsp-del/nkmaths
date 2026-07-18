import { createHash } from 'node:crypto';

import {
  buildTrainingIdentityPlan,
  normalizeTrainingCode,
  normalizeTrainingName,
  type ClassDocument,
  type EnrollmentDocument,
  type TeacherDocument,
} from './contracts';

export type GasTrainingRosterSnapshot = {
  contractVersion: 'training-roster-gas-snapshot-v1';
  snapshotId: string;
  capturedAt: string;
  sourceChecksum: string;
  students: Array<Record<string, unknown>>;
  teachers: Array<Record<string, unknown>>;
  classes: Array<Record<string, unknown>>;
  enrollments: Array<Record<string, unknown>>;
};

export type RosterMigrationIssue = {
  severity: 'critical' | 'high';
  code: string;
  refHash: string;
  field: string;
};

export type RosterPlannedDocument = { path: string; data: Record<string, unknown> };

export type RosterMigrationPlan = {
  contractVersion: 'training-roster-migration-plan-v1';
  transformerVersion: 'training-roster-transform-v1';
  snapshotId: string;
  sourceChecksum: string;
  planHash: string;
  documents: RosterPlannedDocument[];
  issues: RosterMigrationIssue[];
  reconciliation: {
    sourceTeacherCount: number;
    sourceClassCount: number;
    sourceEnrollmentCount: number;
    targetTeacherCount: number;
    targetClassCount: number;
    targetEnrollmentCount: number;
    activeEnrollmentCount: number;
    closedEnrollmentCount: number;
    resolvedTeacherLinks: number;
    resolvedStudentLinks: number;
    resolvedClassLinks: number;
    criticalOrHigh: number;
    targetChecksum: string;
    canApply: boolean;
  };
};

const str = (value: unknown): string => String(value ?? '').normalize('NFC').trim();
const hash = (value: string): string => createHash('sha256').update(value).digest('hex');

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function first(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = str(row[key]);
    if (value) return value;
  }
  return '';
}

function optional(field: string, value: unknown): Record<string, string> {
  const normalized = str(value);
  return normalized ? { [field]: normalized } : {};
}

function refHash(entity: string, reference: string): string {
  return hash(`${entity}:${reference}`).slice(0, 16);
}

function businessDate(value: unknown): string {
  const raw = str(value);
  if (!raw) return '';
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : /^(\d{4}-\d{2}-\d{2})/.exec(raw)?.[1] || '';
  if (!iso) return '';
  const parsed = new Date(`${iso}T00:00:00Z`);
  return parsed.toISOString().slice(0, 10) === iso ? iso : '';
}

function isoTimestamp(value: unknown, fallback: string): string {
  const raw = str(value);
  return raw && !Number.isNaN(Date.parse(raw)) ? new Date(raw).toISOString() : fallback;
}

function inactiveStatus(value: unknown): boolean {
  const normalized = str(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return ['inactive', 'ended', 'finished', 'paused', 'closed', 'transferred', 'nghi', 'da nghi', 'tam nghi'].includes(normalized);
}

function safeMoney(value: unknown): number | undefined {
  const raw = str(value).replace(/[.,\s]/g, '');
  if (!raw) return undefined;
  const amount = Number(raw);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : undefined;
}

function addMinutes(time: string, minutes: number): string {
  const [hour, minute] = time.split(':').map(Number);
  const total = hour * 60 + minute + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function parseLegacyClassSchedule(raw: unknown): { weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7; startTime: string; endTime: string } | null {
  const value = str(raw);
  if (!value) return null;
  const folded = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const dayMatch = /(?:^|\s)(?:T|THU\s*)([2-7])\b/.exec(folded);
  const weekday = folded.includes('CN') ? 7 : dayMatch ? Number(dayMatch[1]) - 1 : 0;
  const timeMatch = /(?:^|\s)(\d{1,2})(?:H|:)(\d{2})?\b/.exec(folded);
  if (weekday < 1 || weekday > 7 || !timeMatch) return null;
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2] || 0);
  if (hour > 23 || minute > 59) return null;
  const startTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return { weekday: weekday as 1 | 2 | 3 | 4 | 5 | 6 | 7, startTime, endTime: addMinutes(startTime, 90) };
}

export function buildRosterMigrationPlan(snapshot: GasTrainingRosterSnapshot): RosterMigrationPlan {
  if (snapshot.contractVersion !== 'training-roster-gas-snapshot-v1') throw new Error('Snapshot Lớp/Đăng ký không đúng contract.');
  if (!snapshot.snapshotId || !snapshot.sourceChecksum || Number.isNaN(Date.parse(snapshot.capturedAt))) throw new Error('Snapshot Lớp/Đăng ký thiếu manifest.');
  const identity = buildTrainingIdentityPlan(snapshot);
  const issues: RosterMigrationIssue[] = identity.issues.map(item => ({ severity: item.severity, code: item.code, refHash: item.refHash, field: item.entity }));
  const documents: RosterPlannedDocument[] = [];
  const teacherMappings = new Map(identity.mappings.filter(item => item.entity === 'teacher').map(item => [item.sourceIndex, item]));
  const classMappings = new Map(identity.mappings.filter(item => item.entity === 'class').map(item => [item.sourceIndex, item]));
  const classIdByNormalizedCode = new Map(identity.mappings.filter(item => item.entity === 'class').map(item => [item.normalizedCode, item.documentId]));
  const enrollmentMappings = new Map(identity.mappings.filter(item => item.entity === 'enrollment').map(item => [item.sourceIndex, item]));
  const classLinks = new Map(identity.classTeacherLinks.map(item => [item.classId, item]));
  const enrollmentLinks = new Map(identity.enrollmentLinks.map((item, index) => [index, item]));
  const classInfo = new Map<string, { target: 4 | 8 | 12; amount?: number }>();

  snapshot.teachers.forEach((row, sourceIndex) => {
    const mapping = teacherMappings.get(sourceIndex);
    if (!mapping) return;
    const name = first(row, ['HoTen', 'TenGV', 'GiaoVien', 'name']);
    if (!name) {
      issues.push({ severity: 'critical', code: 'TEACHER_NAME_MISSING', refHash: refHash('teacher', mapping.normalizedCode), field: 'name' });
      return;
    }
    const perSessionRate = safeMoney(first(row, ['DonGiaMoiBuoi', 'hourlyRate']));
    const baseSalary = safeMoney(first(row, ['LuongCoBan', 'baseSalary']));
    const allowance = safeMoney(first(row, ['PhuCap', 'allowance']));
    const core: TeacherDocument & Record<string, unknown> = {
      schemaVersion: 1,
      version: 1,
      teacherCode: mapping.normalizedCode,
      name,
      normalizedName: normalizeTrainingName(name),
      ...optional('phone', first(row, ['SDT', 'phone'])),
      ...optional('email', first(row, ['Email', 'email'])),
      status: inactiveStatus(first(row, ['TrangThai', 'status'])) ? 'inactive' : 'active',
      ...optional('specialty', first(row, ['ChuyenMon', 'specialization'])),
      ...(perSessionRate == null ? {} : { perSessionRate }),
      ...(baseSalary == null ? {} : { baseSalary }),
      ...(allowance == null ? {} : { allowance }),
      ...optional('note', first(row, ['GhiChu', 'notes', 'note'])),
      createdAt: isoTimestamp(first(row, ['CreatedAt', 'createdAt']), snapshot.capturedAt),
      createdBy: 'migration-gate-c',
      updatedAt: isoTimestamp(first(row, ['UpdatedAt', 'updatedAt']), snapshot.capturedAt),
      updatedBy: 'migration-gate-c',
      migrationBatchId: snapshot.snapshotId,
      legacyRefHash: refHash('teacher', mapping.normalizedCode),
    };
    documents.push({ path: `teachers/${mapping.documentId}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } });
  });

  snapshot.classes.forEach((row, sourceIndex) => {
    const mapping = classMappings.get(sourceIndex);
    if (!mapping) return;
    const name = first(row, ['TenLop', 'Tên Lớp', 'name']);
    if (!name) {
      issues.push({ severity: 'critical', code: 'CLASS_NAME_MISSING', refHash: refHash('class', mapping.normalizedCode), field: 'name' });
      return;
    }
    const schedule = [first(row, ['Buoi1', 'Buổi 1']), first(row, ['Buoi2', 'Buổi 2']), first(row, ['Buoi3', 'Buổi 3'])]
      .filter(Boolean)
      .map((value, index) => {
        const parsed = parseLegacyClassSchedule(value);
        if (!parsed) issues.push({ severity: 'critical', code: 'CLASS_SCHEDULE_INVALID', refHash: refHash('class', `${mapping.normalizedCode}:${index}`), field: `schedule${index + 1}` });
        return parsed;
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    const uniqueSchedules = new Set(schedule.map(item => `${item.weekday}|${item.startTime}`));
    if (uniqueSchedules.size !== schedule.length) issues.push({ severity: 'critical', code: 'CLASS_SCHEDULE_DUPLICATE', refHash: refHash('class', mapping.normalizedCode), field: 'schedule' });
    if (schedule.length < 1 || schedule.length > 3) issues.push({ severity: 'critical', code: 'CLASS_SCHEDULE_COUNT_INVALID', refHash: refHash('class', mapping.normalizedCode), field: 'schedule' });
    if (schedule.length < 1 || schedule.length > 3) return;
    const target = (schedule.length === 3 ? 12 : schedule.length === 2 ? 8 : 4) as 4 | 8 | 12;
    const amount = safeMoney(first(row, ['HocPhiMacDinh', 'defaultTuition']));
    const link = classLinks.get(mapping.documentId);
    const rawStart = first(row, ['NgayBatDau', 'startDate']);
    const rawEnd = first(row, ['NgayKetThuc', 'endDate']);
    const startDate = businessDate(rawStart);
    const endDate = businessDate(rawEnd);
    if ((rawStart && !startDate) || (rawEnd && !endDate)) {
      issues.push({ severity: 'critical', code: 'CLASS_DATE_INVALID', refHash: refHash('class', mapping.normalizedCode), field: rawStart && !startDate ? 'startDate' : 'endDate' });
      return;
    }
    const core: ClassDocument & Record<string, unknown> = {
      schemaVersion: 1,
      version: 1,
      classCode: mapping.normalizedCode,
      name,
      normalizedName: normalizeTrainingName(name),
      ...optional('schoolYear', first(row, ['NamHoc', 'schoolYear'])),
      ...optional('grade', first(row, ['Khoi', 'Khối', 'grade'])),
      ...optional('branch', first(row, ['CoSo', 'Cơ sở', 'branch'])),
      ...(link?.teacherId ? { teacherId: link.teacherId } : {}),
      status: inactiveStatus(first(row, ['TrangThai', 'status'])) ? 'inactive' : 'active',
      ...(amount == null ? {} : { defaultTuition: amount }),
      sessionsPerWeek: schedule.length as 1 | 2 | 3,
      tuitionCycleTarget: target,
      schedule: schedule.map(item => ({ ...item, ruleId: `rule-${hash(`${mapping.documentId}|${item.weekday}|${item.startTime}`).slice(0, 24)}` })),
      ...optional('startDate', startDate),
      ...optional('endDate', endDate),
      ...optional('note', first(row, ['GhiChu', 'note'])),
      createdAt: isoTimestamp(first(row, ['CreatedAt', 'createdAt']), snapshot.capturedAt),
      createdBy: 'migration-gate-c',
      updatedAt: isoTimestamp(first(row, ['UpdatedAt', 'updatedAt']), snapshot.capturedAt),
      updatedBy: 'migration-gate-c',
      migrationBatchId: snapshot.snapshotId,
      legacyRefHash: refHash('class', mapping.normalizedCode),
      scheduleEndTimeDerived: true,
      scheduleDurationMinutes: 90,
    };
    classInfo.set(mapping.documentId, { target, amount });
    documents.push({ path: `classes/${mapping.documentId}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } });
  });

  const activeByStudent = new Map<string, string>();
  const intervalsByStudent = new Map<string, Array<{ start: string; end: string; enrollmentId: string }>>();
  let activeEnrollmentCount = 0;
  let closedEnrollmentCount = 0;
  snapshot.enrollments.forEach((row, sourceIndex) => {
    const mapping = enrollmentMappings.get(sourceIndex);
    const link = enrollmentLinks.get(sourceIndex);
    if (!mapping || !link?.studentId || !link.classId) return;
    const rawStart = first(row, ['NgayVao', 'startDate']);
    const rawEnd = first(row, ['NgayRa', 'endDate']);
    const startDate = businessDate(rawStart);
    const endDate = businessDate(rawEnd);
    if (!startDate || (rawEnd && !endDate)) {
      issues.push({ severity: 'critical', code: 'ENROLLMENT_DATE_INVALID', refHash: refHash('enrollment', mapping.documentId), field: !startDate ? 'startDate' : 'endDate' });
      return;
    }
    const rawStatus = first(row, ['TrangThai', 'status']);
    const active = !inactiveStatus(rawStatus);
    if (!active && !endDate) {
      issues.push({ severity: 'high', code: 'CLOSED_ENROLLMENT_END_DATE_MISSING', refHash: refHash('enrollment', mapping.documentId), field: 'endDate' });
      return;
    }
    if (active) {
      activeEnrollmentCount += 1;
      if (activeByStudent.has(link.studentId)) issues.push({ severity: 'critical', code: 'MULTIPLE_ACTIVE_ENROLLMENTS', refHash: refHash('student', link.studentId), field: 'studentId' });
      activeByStudent.set(link.studentId, link.classId);
    } else closedEnrollmentCount += 1;
    const classSnapshot = classInfo.get(link.classId);
    const core: EnrollmentDocument & Record<string, unknown> = {
      schemaVersion: 1,
      version: 1,
      studentId: link.studentId,
      classId: link.classId,
      startDate,
      ...optional('endDate', endDate),
      status: active ? 'active' : 'closed',
      ...(classSnapshot ? { tuitionTargetSnapshot: classSnapshot.target } : {}),
      ...(classSnapshot?.amount == null ? {} : { tuitionAmountSnapshot: classSnapshot.amount }),
      source: 'migration',
      ...optional('note', first(row, ['GhiChu', 'note'])),
      createdAt: isoTimestamp(first(row, ['CreatedAt', 'createdAt']), snapshot.capturedAt),
      createdBy: 'migration-gate-c',
      updatedAt: isoTimestamp(first(row, ['UpdatedAt', 'updatedAt']), snapshot.capturedAt),
      updatedBy: 'migration-gate-c',
      migrationBatchId: snapshot.snapshotId,
      legacyRefHash: refHash('enrollment', mapping.normalizedCode || mapping.documentId),
      legacyStatus: rawStatus,
    };
    documents.push({ path: `enrollments/${mapping.documentId}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } });
    intervalsByStudent.set(link.studentId, [...(intervalsByStudent.get(link.studentId) || []), { start: startDate, end: endDate || '9999-12-31', enrollmentId: mapping.documentId }]);
  });

  for (const [studentId, intervals] of intervalsByStudent) {
    const sorted = [...intervals].sort((a, b) => a.start.localeCompare(b.start));
    for (let index = 1; index < sorted.length; index += 1) {
      if (sorted[index].start <= sorted[index - 1].end) issues.push({ severity: 'critical', code: 'ENROLLMENT_INTERVAL_OVERLAP', refHash: refHash('student', studentId), field: 'dateRange' });
    }
  }

  snapshot.students.forEach(row => {
    const studentId = normalizeTrainingCode(first(row, ['Mã HS', 'MaHS', 'id']));
    if (!studentId) return;
    const currentClassCode = normalizeTrainingCode(first(row, ['Mã Lớp', 'MaLop', 'classId']));
    const currentClassId = currentClassCode ? classIdByNormalizedCode.get(currentClassCode) || currentClassCode : '';
    const activeClassId = activeByStudent.get(studentId) || '';
    if (inactiveStatus(first(row, ['Trạng thái', 'TrangThai', 'status'])) && activeClassId) issues.push({ severity: 'critical', code: 'INACTIVE_STUDENT_ACTIVE_ENROLLMENT', refHash: refHash('student', studentId), field: 'status' });
    if (currentClassId !== activeClassId) issues.push({ severity: 'critical', code: 'CURRENT_CLASS_PARITY_MISMATCH', refHash: refHash('student', studentId), field: 'currentClassId' });
  });

  const targetTeacherCount = documents.filter(item => item.path.startsWith('teachers/')).length;
  const targetClassCount = documents.filter(item => item.path.startsWith('classes/')).length;
  const targetEnrollmentCount = documents.filter(item => item.path.startsWith('enrollments/')).length;
  const criticalOrHigh = issues.length;
  const targetChecksum = hash(canonicalJson(documents));
  const reconciliation = {
    sourceTeacherCount: snapshot.teachers.length,
    sourceClassCount: snapshot.classes.length,
    sourceEnrollmentCount: snapshot.enrollments.length,
    targetTeacherCount,
    targetClassCount,
    targetEnrollmentCount,
    activeEnrollmentCount,
    closedEnrollmentCount,
    resolvedTeacherLinks: identity.classTeacherLinks.filter(item => Boolean(item.teacherId)).length,
    resolvedStudentLinks: identity.enrollmentLinks.filter(item => Boolean(item.studentId)).length,
    resolvedClassLinks: identity.enrollmentLinks.filter(item => Boolean(item.classId)).length,
    criticalOrHigh,
    targetChecksum,
    canApply: criticalOrHigh === 0 && targetTeacherCount === snapshot.teachers.length && targetClassCount === snapshot.classes.length && targetEnrollmentCount === snapshot.enrollments.length,
  };
  const planInput = { snapshotId: snapshot.snapshotId, sourceChecksum: snapshot.sourceChecksum, documents, issues, reconciliation };
  return {
    contractVersion: 'training-roster-migration-plan-v1',
    transformerVersion: 'training-roster-transform-v1',
    snapshotId: snapshot.snapshotId,
    sourceChecksum: snapshot.sourceChecksum,
    planHash: hash(canonicalJson(planInput)),
    documents,
    issues,
    reconciliation,
  };
}

export function buildRosterDeploymentApprovalHash(planHash: string, environment: 'dev' | 'staging', projectId: string): string {
  return hash(`training-roster-deployment-v1|${planHash}|${environment}|${projectId}`);
}

export function sanitizedRosterMigrationReport(plan: RosterMigrationPlan): Record<string, unknown> {
  return {
    contractVersion: plan.contractVersion,
    transformerVersion: plan.transformerVersion,
    snapshotId: plan.snapshotId,
    sourceChecksum: plan.sourceChecksum,
    planHash: plan.planHash,
    reconciliation: plan.reconciliation,
    issues: plan.issues,
  };
}
