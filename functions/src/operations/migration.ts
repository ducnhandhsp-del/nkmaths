import { createHash } from 'node:crypto';

import { buildTrainingIdentityPlan, normalizeTrainingCode, normalizeTrainingName, stableTrainingDocumentId } from '../training/contracts';

export type GasOperationsSnapshot = {
  contractVersion: 'operations-gas-snapshot-v1';
  snapshotId: string;
  capturedAt: string;
  sourceChecksum: string;
  students: Array<Record<string, unknown>>;
  teachers: Array<Record<string, unknown>>;
  classes: Array<Record<string, unknown>>;
  enrollments: Array<Record<string, unknown>>;
  lessons: Array<Record<string, unknown>>;
  leaveRequests: Array<Record<string, unknown>>;
};

export type OperationsIssue = { severity: 'critical' | 'high' | 'warning'; code: string; refHash: string; field: string };
export type OperationsPlannedDocument = { path: string; data: Record<string, unknown> };
export type OperationsMigrationPlan = {
  contractVersion: 'operations-migration-plan-v1';
  transformerVersion: 'operations-transform-v1';
  snapshotId: string;
  sourceChecksum: string;
  planHash: string;
  documents: OperationsPlannedDocument[];
  issues: OperationsIssue[];
  reconciliation: {
    sourceLessonCount: number;
    sourceAttendanceCount: number;
    sourceLeaveRequestCount: number;
    historicalStudentTombstoneCount: number;
    targetLessonCount: number;
    targetAttendanceCount: number;
    targetLeaveRequestCount: number;
    recordedCount: number;
    scheduledCount: number;
    cancelledCount: number;
    presentCount: number;
    absentCount: number;
    excusedCount: number;
    resolvedClassLinks: number;
    resolvedTeacherLinks: number;
    resolvedStudentLinks: number;
    resolvedEnrollmentLinks: number;
    unresolvedEnrollmentLinks: number;
    duplicateAttendanceRowsCollapsed: number;
    criticalOrHigh: number;
    targetChecksum: string;
    canApply: boolean;
  };
};

const str = (value: unknown): string => String(value ?? '').normalize('NFC').trim();
const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
const ID_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,127}$/;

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

function stableId(entity: 'lesson' | 'leave', raw: unknown): { id: string; normalized: string } {
  const legacy = str(raw);
  const normalized = normalizeTrainingCode(legacy);
  return { id: ID_PATTERN.test(normalized) ? normalized : `${entity}-${hash(`${entity}:${legacy || '<missing>'}`).slice(0, 24)}`, normalized };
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

function localTime(value: unknown): string {
  const folded = str(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const match = /(?:^|\s)(\d{1,2})(?:h|:)(\d{2})?\b/.exec(folded);
  if (!match) return '';
  const hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  return hour <= 23 && minute <= 59 ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` : '';
}

function addMinutes(time: string, minutes: number): string {
  const [hour, minute] = time.split(':').map(Number);
  const total = hour * 60 + minute + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function isoTimestamp(value: unknown, fallback: string): string {
  const raw = str(value);
  return raw && !Number.isNaN(Date.parse(raw)) ? new Date(raw).toISOString() : fallback;
}

function atTimestamp(date: string, time: string): string {
  return new Date(`${date}T${time}:00+07:00`).toISOString();
}

function lessonStatus(value: unknown): 'scheduled' | 'recorded' | 'cancelled' {
  const normalized = str(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (['cancelled', 'canceled', 'huy'].includes(normalized)) return 'cancelled';
  if (['scheduled', 'planned', 'sap hoc'].includes(normalized)) return 'scheduled';
  return 'recorded';
}

function attendanceStatus(value: unknown): 'present' | 'absent' | 'excused' | '' {
  const normalized = str(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (['co mat', 'comat', 'present', 'muon', 'late'].includes(normalized)) return 'present';
  if (['vang', 'absent'].includes(normalized)) return 'absent';
  if (['co phep', 'nghi co phep', 'excused'].includes(normalized)) return 'excused';
  return '';
}

function leaveStatus(value: unknown): 'pending' | 'approved' | 'rejected' | '' {
  const normalized = str(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!normalized || ['pending', 'cho duyet'].includes(normalized)) return 'pending';
  if (['approved', 'da duyet'].includes(normalized)) return 'approved';
  if (['rejected', 'tu choi'].includes(normalized)) return 'rejected';
  return '';
}

type EnrollmentInterval = { id: string; studentId: string; classId: string; startDate: string; endDate: string };

export function buildOperationsMigrationPlan(snapshot: GasOperationsSnapshot): OperationsMigrationPlan {
  if (snapshot.contractVersion !== 'operations-gas-snapshot-v1') throw new Error('Snapshot Vận hành không đúng contract.');
  if (!snapshot.snapshotId || !snapshot.sourceChecksum || Number.isNaN(Date.parse(snapshot.capturedAt))) throw new Error('Snapshot Vận hành thiếu manifest.');
  const identity = buildTrainingIdentityPlan(snapshot);
  const issues: OperationsIssue[] = identity.issues.map(issue => ({ severity: issue.severity, code: issue.code, refHash: issue.refHash, field: issue.entity }));
  const documents: OperationsPlannedDocument[] = [];
  const studentIdByCode = new Map(identity.mappings.filter(item => item.entity === 'student').map(item => [item.normalizedCode, item.documentId]));
  const teacherIdByCode = new Map(identity.mappings.filter(item => item.entity === 'teacher').map(item => [item.normalizedCode, item.documentId]));
  const classIdByCode = new Map(identity.mappings.filter(item => item.entity === 'class').map(item => [item.normalizedCode, item.documentId]));
  const teacherIdsByName = new Map<string, string[]>();
  snapshot.teachers.forEach((row, index) => {
    const mapping = identity.mappings.find(item => item.entity === 'teacher' && item.sourceIndex === index);
    const key = normalizeTrainingName(first(row, ['HoTen', 'TenGV', 'GiaoVien', 'name']));
    if (mapping && key) teacherIdsByName.set(key, [...(teacherIdsByName.get(key) || []), mapping.documentId]);
  });
  const classTeacherId = new Map(identity.classTeacherLinks.map(item => [item.classId, item.teacherId]));
  const enrollmentMappings = new Map(identity.mappings.filter(item => item.entity === 'enrollment').map(item => [item.sourceIndex, item]));
  const enrollmentIntervals: EnrollmentInterval[] = [];
  identity.enrollmentLinks.forEach((link, sourceIndex) => {
    const mapping = enrollmentMappings.get(sourceIndex);
    const row = snapshot.enrollments[sourceIndex];
    if (!mapping || !link.studentId || !link.classId || !row) return;
    const startDate = businessDate(first(row, ['NgayVao', 'startDate']));
    const endDate = businessDate(first(row, ['NgayRa', 'endDate'])) || '9999-12-31';
    if (startDate) enrollmentIntervals.push({ id: mapping.documentId, studentId: link.studentId, classId: link.classId, startDate, endDate });
  });
  const findEnrollment = (studentId: string, classId: string, date: string, allowOtherClass: boolean): EnrollmentInterval | undefined => {
    const candidates = enrollmentIntervals.filter(item => item.studentId === studentId && item.startDate <= date && date <= item.endDate && (allowOtherClass || item.classId === classId));
    return candidates.length === 1 ? candidates[0] : undefined;
  };

  const historicalStudentEvidence = new Map<string, string[]>();
  snapshot.lessons.forEach(lesson => {
    const date = businessDate(first(lesson, ['rawDate', 'date', 'Ngay']));
    const rows = Array.isArray(lesson.attendanceList) ? lesson.attendanceList as Array<Record<string, unknown>> : [];
    rows.forEach(attendance => {
      const code = normalizeTrainingCode(first(attendance, ['maHS', 'MaHS', 'Mã HS', 'studentId']));
      if (code && !studentIdByCode.has(code) && date) historicalStudentEvidence.set(code, [...(historicalStudentEvidence.get(code) || []), date]);
    });
  });
  for (const [studentCode, evidenceDates] of historicalStudentEvidence) {
    const identityValue = stableTrainingDocumentId('student', studentCode);
    const sortedDates = [...evidenceDates].sort();
    studentIdByCode.set(studentCode, identityValue.documentId);
    const core = {
      schemaVersion: 1, version: 1, studentCode: identityValue.normalizedCode,
      name: identityValue.normalizedCode, normalizedName: normalizeTrainingName(identityValue.normalizedCode),
      status: 'inactive', startDate: sortedDates[0], endDate: sortedDates[sortedDates.length - 1],
      exitReason: 'legacy-reference-only', legacyTombstone: true, visibility: 'historical-only',
      createdAt: snapshot.capturedAt, createdBy: 'migration-gate-d', updatedAt: snapshot.capturedAt, updatedBy: 'migration-gate-d',
      migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('student', identityValue.normalizedCode),
    };
    documents.push({ path: `students/${identityValue.documentId}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } });
    issues.push({ severity: 'warning', code: 'HISTORICAL_STUDENT_TOMBSTONE_CREATED', refHash: refHash('student', identityValue.normalizedCode), field: 'studentId' });
  }

  const lessonIds = new Set<string>();
  const businessKeys = new Set<string>();
  const lessonPathByClassDate = new Map<string, string[]>();
  const sourceAttendanceCount = snapshot.lessons.reduce((sum, lesson) => sum + (Array.isArray(lesson.attendanceList) ? lesson.attendanceList.length : 0), 0);
  let targetAttendanceCount = 0;
  let recordedCount = 0;
  let scheduledCount = 0;
  let cancelledCount = 0;
  let presentCount = 0;
  let absentCount = 0;
  let excusedCount = 0;
  let resolvedClassLinks = 0;
  let resolvedTeacherLinks = 0;
  let resolvedStudentLinks = 0;
  let resolvedEnrollmentLinks = 0;
  let unresolvedEnrollmentLinks = 0;
  let duplicateAttendanceRowsCollapsed = 0;

  snapshot.lessons.forEach((row, sourceIndex) => {
    const rawLessonId = first(row, ['maBuoi', 'MaBuoi', 'id']);
    const identityValue = stableId('lesson', rawLessonId || `row:${sourceIndex}`);
    if (!rawLessonId) issues.push({ severity: 'critical', code: 'LESSON_ID_MISSING', refHash: refHash('lesson', `row:${sourceIndex}`), field: 'lessonId' });
    if (lessonIds.has(identityValue.id)) issues.push({ severity: 'critical', code: 'LESSON_ID_DUPLICATE', refHash: refHash('lesson', identityValue.normalized), field: 'lessonId' });
    lessonIds.add(identityValue.id);
    const attendanceRows = Array.isArray(row.attendanceList) ? row.attendanceList as Array<Record<string, unknown>> : [];
    const rawLessonType = first(row, ['lessonType', 'LoaiBuoiHoc']) === 'extra' ? 'extra' : 'regular';
    const derivedUnassignedExtra = attendanceRows.length > 0 && attendanceRows.every(attendance => first(attendance, ['loaiDiemDanh', 'LoaiDiemDanh', 'attendanceType']) === 'extra');
    const rawClassCode = normalizeTrainingCode(first(row, ['classId', 'MaLop', 'Mã Lớp']));
    const classId = classIdByCode.get(rawClassCode);
    const lessonType = rawLessonType === 'extra' || (!classId && derivedUnassignedExtra) ? 'extra' : 'regular';
    if (!classId && lessonType !== 'extra') {
      issues.push({ severity: 'critical', code: 'LESSON_CLASS_ORPHAN', refHash: refHash('lesson', identityValue.id), field: 'classId' });
      return;
    }
    if (classId) resolvedClassLinks += 1;
    if (!classId && lessonType === 'extra') issues.push({ severity: 'warning', code: 'UNASSIGNED_EXTRA_LESSON_PRESERVED', refHash: refHash('lesson', identityValue.id), field: 'classId' });
    const date = businessDate(first(row, ['rawDate', 'date', 'Ngay']));
    const startTime = localTime(first(row, ['caDay', 'CaDay', 'startTime']));
    if (!date || !startTime) {
      issues.push({ severity: 'critical', code: !date ? 'LESSON_DATE_INVALID' : 'LESSON_TIME_INVALID', refHash: refHash('lesson', identityValue.id), field: !date ? 'businessDate' : 'startTime' });
      return;
    }
    const endTime = addMinutes(startTime, 90);
    const businessKey = `${classId || 'UNASSIGNED_EXTRA'}|${date}|${startTime}|${endTime}`;
    if (businessKeys.has(businessKey)) issues.push({ severity: 'critical', code: 'LESSON_BUSINESS_KEY_DUPLICATE', refHash: refHash('lesson', identityValue.id), field: 'businessKey' });
    businessKeys.add(businessKey);
    const rawTeacher = first(row, ['maGV', 'MaGV', 'teacherId']);
    let teacherId = teacherIdByCode.get(normalizeTrainingCode(rawTeacher));
    if (!teacherId && rawTeacher) {
      const byName = teacherIdsByName.get(normalizeTrainingName(rawTeacher)) || [];
      if (byName.length === 1) teacherId = byName[0];
    }
    if (!teacherId) {
      const rawTeacherName = first(row, ['teacherName', 'GiaoVien', 'Giáo viên']);
      const byName = teacherIdsByName.get(normalizeTrainingName(rawTeacherName)) || [];
      if (byName.length === 1) teacherId = byName[0];
    }
    if (!teacherId && classId) teacherId = classTeacherId.get(classId);
    if (teacherId) resolvedTeacherLinks += 1;
    else if (classId || lessonType !== 'extra') issues.push({ severity: 'high', code: 'LESSON_TEACHER_UNRESOLVED', refHash: refHash('lesson', identityValue.id), field: 'teacherId' });
    const status = lessonStatus(first(row, ['status', 'TrangThai']));
    if (status === 'recorded') recordedCount += 1;
    else if (status === 'scheduled') scheduledCount += 1;
    else cancelledCount += 1;
    const seenStudents = new Map<string, string>();
    const attendanceDocuments: OperationsPlannedDocument[] = [];
    const attendanceCount = { present: 0, absent: 0, excused: 0, total: 0 };
    const collapsedDuplicateCount = { present: 0, absent: 0, excused: 0, total: 0 };
    attendanceRows.forEach((attendance, attendanceIndex) => {
      const studentCode = normalizeTrainingCode(first(attendance, ['maHS', 'MaHS', 'Mã HS', 'studentId']));
      const studentId = studentIdByCode.get(studentCode);
      if (!studentId) {
        issues.push({ severity: 'critical', code: 'ATTENDANCE_STUDENT_ORPHAN', refHash: refHash('attendance', `${identityValue.id}:${attendanceIndex}`), field: 'studentId' });
        return;
      }
      resolvedStudentLinks += 1;
      const normalizedStatus = attendanceStatus(first(attendance, ['trangThai', 'TrangThai', 'Trạng thái', 'status']));
      if (!normalizedStatus) {
        issues.push({ severity: 'critical', code: 'ATTENDANCE_STATUS_INVALID', refHash: refHash('attendance', `${identityValue.id}:${studentId}`), field: 'status' });
        return;
      }
      const attendanceType = first(attendance, ['loaiDiemDanh', 'LoaiDiemDanh', 'attendanceType']) === 'extra' ? 'extra' : 'regular';
      const fingerprint = canonicalJson({ normalizedStatus, attendanceType, note: first(attendance, ['ghiChu', 'GhiChu', 'Ghi chú', 'note']) });
      const previousFingerprint = seenStudents.get(studentId);
      if (previousFingerprint) {
        duplicateAttendanceRowsCollapsed += 1;
        collapsedDuplicateCount[normalizedStatus] += 1;
        collapsedDuplicateCount.total += 1;
        issues.push({
          severity: previousFingerprint === fingerprint ? 'warning' : 'critical',
          code: previousFingerprint === fingerprint ? 'ATTENDANCE_DUPLICATE_IDENTICAL_COLLAPSED' : 'ATTENDANCE_DUPLICATE_CONFLICT',
          refHash: refHash('attendance', `${identityValue.id}:${studentId}`), field: 'studentId',
        });
        return;
      }
      seenStudents.set(studentId, fingerprint);
      const enrollment = findEnrollment(studentId, classId || '', date, attendanceType === 'extra');
      if (enrollment) resolvedEnrollmentLinks += 1;
      else {
        unresolvedEnrollmentLinks += 1;
        issues.push({ severity: 'warning', code: 'ATTENDANCE_ENROLLMENT_UNRESOLVED', refHash: refHash('attendance', `${identityValue.id}:${studentId}`), field: 'enrollmentId' });
      }
      attendanceCount[normalizedStatus] += 1;
      attendanceCount.total += 1;
      if (normalizedStatus === 'present') presentCount += 1;
      else if (normalizedStatus === 'absent') absentCount += 1;
      else excusedCount += 1;
      const core = {
        schemaVersion: 1, version: 1, studentId,
        ...(enrollment ? { enrollmentId: enrollment.id } : {}),
        ...(!enrollment ? { legacyEnrollmentUnresolved: true } : {}),
        status: normalizedStatus, attendanceType,
        ...optional('note', first(attendance, ['ghiChu', 'GhiChu', 'Ghi chú', 'note'])),
        createdAt: isoTimestamp(first(row, ['createdAt', 'CreatedAt']), snapshot.capturedAt), createdBy: 'migration-gate-d',
        updatedAt: isoTimestamp(first(row, ['updatedAt', 'UpdatedAt']), snapshot.capturedAt), updatedBy: 'migration-gate-d',
        migrationBatchId: snapshot.snapshotId,
      };
      attendanceDocuments.push({ path: `lessonSessions/${identityValue.id}/attendance/${studentId}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } });
    });
    targetAttendanceCount += attendanceDocuments.length;
    const sourceCountsAfterIdenticalCollapse = {
      present: (Number(row.present) || 0) - collapsedDuplicateCount.present,
      absent: (Number(row.absent) || 0) - collapsedDuplicateCount.absent,
      excused: (Number(row.excused) || 0) - collapsedDuplicateCount.excused,
      total: attendanceRows.length - collapsedDuplicateCount.total,
    };
    if (canonicalJson(sourceCountsAfterIdenticalCollapse) !== canonicalJson(attendanceCount)) issues.push({ severity: 'critical', code: 'ATTENDANCE_COUNT_PARITY_MISMATCH', refHash: refHash('lesson', identityValue.id), field: 'attendanceCount' });
    const core = {
      schemaVersion: 1, version: 1, ...(classId ? { classId } : {}), ...(teacherId ? { teacherId } : {}), businessDate: date,
      startTime, endTime, startAt: atTimestamp(date, startTime), endAt: atTimestamp(date, endTime),
      lessonType, status,
      ...optional('content', first(row, ['content', 'NoiDung'])),
      ...optional('homework', first(row, ['homework', 'BaiTapVeNha'])),
      ...optional('teacherNote', first(row, ['teacherNote', 'GhiChuGV'])),
      businessKey, attendanceCount,
      createdAt: isoTimestamp(first(row, ['createdAt', 'CreatedAt']), snapshot.capturedAt), createdBy: 'migration-gate-d',
      updatedAt: isoTimestamp(first(row, ['updatedAt', 'UpdatedAt']), snapshot.capturedAt), updatedBy: 'migration-gate-d',
      migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('lesson', identityValue.normalized),
      scheduleEndTimeDerived: true, scheduleDurationMinutes: 90,
      ...(!classId ? { legacyClassUnassigned: true } : {}),
      ...(rawLessonType !== lessonType ? { legacyLessonType: rawLessonType, lessonTypeDerived: true } : {}),
    };
    documents.push({ path: `lessonSessions/${identityValue.id}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } }, ...attendanceDocuments);
    if (classId) lessonPathByClassDate.set(`${classId}|${date}`, [...(lessonPathByClassDate.get(`${classId}|${date}`) || []), identityValue.id]);
  });

  const leaveIds = new Set<string>();
  snapshot.leaveRequests.forEach((row, sourceIndex) => {
    const rawId = first(row, ['id', 'MaNghi']);
    const identityValue = stableId('leave', rawId || `row:${sourceIndex}`);
    if (!rawId) issues.push({ severity: 'critical', code: 'LEAVE_ID_MISSING', refHash: refHash('leave', `row:${sourceIndex}`), field: 'leaveRequestId' });
    if (leaveIds.has(identityValue.id)) issues.push({ severity: 'critical', code: 'LEAVE_ID_DUPLICATE', refHash: refHash('leave', identityValue.id), field: 'leaveRequestId' });
    leaveIds.add(identityValue.id);
    const studentCode = normalizeTrainingCode(first(row, ['studentId', 'MaHS']));
    const studentId = studentIdByCode.get(studentCode);
    const date = businessDate(first(row, ['date', 'Ngay']));
    if (!studentId || !date) {
      issues.push({ severity: 'critical', code: !studentId ? 'LEAVE_STUDENT_ORPHAN' : 'LEAVE_DATE_INVALID', refHash: refHash('leave', identityValue.id), field: !studentId ? 'studentId' : 'businessDate' });
      return;
    }
    let classId = classIdByCode.get(normalizeTrainingCode(first(row, ['classId', 'MaLop'])));
    if (!classId) classId = enrollmentIntervals.find(item => item.studentId === studentId && item.startDate <= date && date <= item.endDate)?.classId;
    const status = leaveStatus(first(row, ['status', 'TrangThai']));
    if (!status) {
      issues.push({ severity: 'critical', code: 'LEAVE_STATUS_INVALID', refHash: refHash('leave', identityValue.id), field: 'status' });
      return;
    }
    const matchingLessons = classId ? lessonPathByClassDate.get(`${classId}|${date}`) || [] : [];
    const core = {
      schemaVersion: 1, version: 1, studentId, ...(classId ? { classId } : {}),
      ...(matchingLessons.length === 1 ? { lessonSessionId: matchingLessons[0] } : {}),
      businessDate: date,
      ...optional('reason', first(row, ['reason', 'LyDo'])),
      status,
      ...optional('approvedBy', first(row, ['approvedBy', 'NguoiDuyet'])),
      ...(first(row, ['approvedAt']) ? { approvedAt: isoTimestamp(first(row, ['approvedAt']), snapshot.capturedAt) } : {}),
      createdAt: isoTimestamp(first(row, ['createdAt', 'CreatedAt']), snapshot.capturedAt), createdBy: 'migration-gate-d',
      updatedAt: isoTimestamp(first(row, ['updatedAt', 'UpdatedAt']), snapshot.capturedAt), updatedBy: 'migration-gate-d',
      migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('leave', identityValue.normalized),
    };
    documents.push({ path: `leaveRequests/${identityValue.id}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } });
  });

  const targetLessonCount = documents.filter(item => /^lessonSessions\/[^/]+$/.test(item.path)).length;
  const targetLeaveRequestCount = documents.filter(item => item.path.startsWith('leaveRequests/')).length;
  const criticalOrHigh = issues.filter(issue => issue.severity === 'critical' || issue.severity === 'high').length;
  const targetChecksum = hash(canonicalJson(documents));
  const reconciliation = {
    sourceLessonCount: snapshot.lessons.length, sourceAttendanceCount, sourceLeaveRequestCount: snapshot.leaveRequests.length,
    historicalStudentTombstoneCount: historicalStudentEvidence.size,
    targetLessonCount, targetAttendanceCount, targetLeaveRequestCount,
    recordedCount, scheduledCount, cancelledCount, presentCount, absentCount, excusedCount,
    resolvedClassLinks, resolvedTeacherLinks, resolvedStudentLinks, resolvedEnrollmentLinks, unresolvedEnrollmentLinks, duplicateAttendanceRowsCollapsed,
    criticalOrHigh, targetChecksum,
    canApply: criticalOrHigh === 0 && targetLessonCount === snapshot.lessons.length && targetAttendanceCount + duplicateAttendanceRowsCollapsed === sourceAttendanceCount && targetLeaveRequestCount === snapshot.leaveRequests.length,
  };
  const planInput = { snapshotId: snapshot.snapshotId, sourceChecksum: snapshot.sourceChecksum, documents, issues, reconciliation };
  return {
    contractVersion: 'operations-migration-plan-v1', transformerVersion: 'operations-transform-v1',
    snapshotId: snapshot.snapshotId, sourceChecksum: snapshot.sourceChecksum, planHash: hash(canonicalJson(planInput)),
    documents, issues, reconciliation,
  };
}

export function buildOperationsDeploymentApprovalHash(planHash: string, environment: 'dev' | 'staging', projectId: string): string {
  return hash(`operations-deployment-v1|${planHash}|${environment}|${projectId}`);
}

export function sanitizedOperationsReport(plan: OperationsMigrationPlan): Record<string, unknown> {
  return {
    contractVersion: plan.contractVersion, transformerVersion: plan.transformerVersion,
    snapshotId: plan.snapshotId, sourceChecksum: plan.sourceChecksum, planHash: plan.planHash,
    reconciliation: plan.reconciliation, issues: plan.issues,
  };
}
