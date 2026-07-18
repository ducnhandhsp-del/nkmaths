import { createHash } from 'node:crypto';

import { buildTrainingIdentityPlan, normalizeTrainingCode } from '../training/contracts';

export type GasScoresSnapshot = {
  contractVersion: 'scores-gas-snapshot-v1';
  snapshotId: string;
  capturedAt: string;
  sourceChecksum: string;
  students: Array<Record<string, unknown>>;
  teachers: Array<Record<string, unknown>>;
  classes: Array<Record<string, unknown>>;
  enrollments: Array<Record<string, unknown>>;
  lessons: Array<Record<string, unknown>>;
  assessments: Array<Record<string, unknown>>;
  scores: Array<Record<string, unknown>>;
  rosters: Record<string, unknown>;
  versions: Record<string, unknown>;
};

export type ScoresIssue = { severity: 'critical' | 'high' | 'warning'; code: string; refHash: string; field: string };
export type ScoresPlannedDocument = { path: string; data: Record<string, unknown> };
export type ScoresMigrationPlan = {
  contractVersion: 'scores-migration-plan-v1';
  transformerVersion: 'scores-transform-v1';
  snapshotId: string;
  sourceChecksum: string;
  planHash: string;
  documents: ScoresPlannedDocument[];
  issues: ScoresIssue[];
  reconciliation: {
    sourceAssessmentCount: number;
    sourceScoreCount: number;
    targetAssessmentCount: number;
    targetScoreCount: number;
    draftCount: number;
    enteringCount: number;
    finalizedCount: number;
    scoredCount: number;
    absentCount: number;
    exemptCount: number;
    missingCount: number;
    rosterStudentCount: number;
    resolvedClassLinks: number;
    resolvedLessonLinks: number;
    resolvedTeacherLinks: number;
    resolvedStudentLinks: number;
    duplicateScoreRowsCollapsed: number;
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

function stableAssessmentId(raw: unknown): { id: string; normalized: string } {
  const legacy = str(raw);
  const normalized = normalizeTrainingCode(legacy);
  return { id: ID_PATTERN.test(normalized) ? normalized : `assessment-${hash(`assessment:${legacy || '<missing>'}`).slice(0, 24)}`, normalized };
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
  const parsed = raw ? new Date(raw) : new Date(fallback);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString();
}

function finitePositive(value: unknown): number | null {
  if (value === '' || value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function dateInRange(date: string, start: unknown, end: unknown): boolean {
  const normalizedStart = businessDate(start) || '0000-01-01';
  const normalizedEnd = businessDate(end) || '9999-12-31';
  return normalizedStart <= date && date <= normalizedEnd;
}

function sourceChecksum(snapshot: GasScoresSnapshot): string {
  return hash(JSON.stringify({
    students: snapshot.students, teachers: snapshot.teachers, classes: snapshot.classes,
    enrollments: snapshot.enrollments, lessons: snapshot.lessons, assessments: snapshot.assessments,
    scores: snapshot.scores, rosters: snapshot.rosters, versions: snapshot.versions,
  }));
}

export function buildScoresMigrationPlan(snapshot: GasScoresSnapshot): ScoresMigrationPlan {
  const documents: ScoresPlannedDocument[] = [];
  const issues: ScoresIssue[] = [];
  const trainingPlan = buildTrainingIdentityPlan(snapshot);
  const mapping = (entity: 'student' | 'teacher' | 'class') => new Map(trainingPlan.mappings.filter(item => item.entity === entity).map(item => [item.normalizedCode, item.documentId]));
  const studentIdByCode = mapping('student');
  const teacherIdByCode = mapping('teacher');
  const classIdByCode = mapping('class');
  const lessonIdByCode = new Map(snapshot.lessons.map((row, index) => {
    const raw = first(row, ['maBuoi', 'MaBuoi', 'id']) || `row:${index}`;
    return [normalizeTrainingCode(raw), ID_PATTERN.test(normalizeTrainingCode(raw)) ? normalizeTrainingCode(raw) : `lesson-${hash(`lesson:${raw}`).slice(0, 24)}`];
  }));
  const studentRowsByCode = new Map(snapshot.students.map(row => [normalizeTrainingCode(first(row, ['MaHS', 'Mã HS', 'studentId', 'id'])), row]));
  if (snapshot.contractVersion !== 'scores-gas-snapshot-v1') issues.push({ severity: 'critical', code: 'SNAPSHOT_CONTRACT_INVALID', refHash: refHash('snapshot', snapshot.snapshotId), field: 'contractVersion' });
  if (sourceChecksum(snapshot) !== snapshot.sourceChecksum) issues.push({ severity: 'critical', code: 'SOURCE_CHECKSUM_MISMATCH', refHash: refHash('snapshot', snapshot.snapshotId), field: 'sourceChecksum' });
  trainingPlan.issues.forEach(item => issues.push({ severity: item.severity, code: `TRAINING_${item.code}`, refHash: item.refHash, field: item.entity }));

  const assessmentIds = new Set<string>();
  const assessmentMeta = new Map<string, { id: string; classId: string; date: string; scale: number; status: string; roster: string[] }>();
  let resolvedClassLinks = 0, resolvedLessonLinks = 0, resolvedTeacherLinks = 0;
  let draftCount = 0, enteringCount = 0, finalizedCount = 0, rosterStudentCount = 0;

  snapshot.assessments.forEach((row, index) => {
    const rawId = first(row, ['MaBaiKT', 'id']);
    const identity = stableAssessmentId(rawId || `row:${index}`);
    if (!rawId) issues.push({ severity: 'critical', code: 'ASSESSMENT_ID_MISSING', refHash: refHash('assessment', `row:${index}`), field: 'assessmentId' });
    if (assessmentIds.has(identity.id)) issues.push({ severity: 'critical', code: 'ASSESSMENT_ID_DUPLICATE', refHash: refHash('assessment', identity.id), field: 'assessmentId' });
    assessmentIds.add(identity.id);
    const title = first(row, ['TenBaiKT', 'name', 'title']);
    const classId = classIdByCode.get(normalizeTrainingCode(first(row, ['MaLop', 'classId'])));
    const date = businessDate(first(row, ['NgayKiemTra', 'date', 'assessmentDate']));
    const scale = finitePositive(row.DiemToiDa ?? row.maxScore ?? row.scale);
    const weight = finitePositive(row.TrongSo ?? row.weight);
    const rawStatus = first(row, ['TrangThai', 'status']) || 'draft';
    const status = ['draft', 'entering', 'finalized'].includes(rawStatus) ? rawStatus : '';
    if (!title) issues.push({ severity: 'critical', code: 'ASSESSMENT_TITLE_MISSING', refHash: refHash('assessment', identity.id), field: 'title' });
    if (!classId) issues.push({ severity: 'critical', code: 'ASSESSMENT_CLASS_ORPHAN', refHash: refHash('assessment', identity.id), field: 'classId' }); else resolvedClassLinks += 1;
    if (!date) issues.push({ severity: 'critical', code: 'ASSESSMENT_DATE_INVALID', refHash: refHash('assessment', identity.id), field: 'assessmentDate' });
    if (scale == null) issues.push({ severity: 'critical', code: 'ASSESSMENT_SCALE_INVALID', refHash: refHash('assessment', identity.id), field: 'scale' });
    if (weight == null) issues.push({ severity: 'critical', code: 'ASSESSMENT_WEIGHT_INVALID', refHash: refHash('assessment', identity.id), field: 'weight' });
    if (!status) issues.push({ severity: 'critical', code: 'ASSESSMENT_STATUS_INVALID', refHash: refHash('assessment', identity.id), field: 'status' });
    const rosterRaw = snapshot.rosters[rawId];
    if (!Array.isArray(rosterRaw)) issues.push({ severity: 'critical', code: 'ASSESSMENT_ROSTER_MISSING', refHash: refHash('assessment', identity.id), field: 'rosterStudentIds' });
    const roster: string[] = [];
    const rosterSeen = new Set<string>();
    (Array.isArray(rosterRaw) ? rosterRaw : []).forEach(rawStudentId => {
      const studentId = studentIdByCode.get(normalizeTrainingCode(rawStudentId));
      if (!studentId) { issues.push({ severity: 'critical', code: 'ROSTER_STUDENT_ORPHAN', refHash: refHash('assessment-roster', `${identity.id}:${str(rawStudentId)}`), field: 'rosterStudentIds' }); return; }
      if (rosterSeen.has(studentId)) { issues.push({ severity: 'critical', code: 'ROSTER_STUDENT_DUPLICATE', refHash: refHash('assessment-roster', `${identity.id}:${studentId}`), field: 'rosterStudentIds' }); return; }
      rosterSeen.add(studentId); roster.push(studentId);
    });
    roster.sort(); rosterStudentCount += roster.length;
    if (classId && date) {
      const rawClassCode = normalizeTrainingCode(first(row, ['MaLop', 'classId']));
      const recomputed = [...new Set(snapshot.enrollments.filter(enrollment => {
        if (normalizeTrainingCode(first(enrollment, ['MaLop', 'classId'])) !== rawClassCode) return false;
        if (!dateInRange(date, first(enrollment, ['NgayVao', 'startDate']), first(enrollment, ['NgayRa', 'endDate']))) return false;
        const studentCode = normalizeTrainingCode(first(enrollment, ['MaHS', 'studentId']));
        const student = studentRowsByCode.get(studentCode);
        if (!student) return false;
        const status = first(student, ['TrangThai', 'status']).toLowerCase();
        const studentEnd = first(student, ['NgayKetThuc', 'endDate']);
        if (status === 'inactive' && !studentEnd) return false;
        return dateInRange(date, first(student, ['NgayBatDau', 'startDate']), studentEnd);
      }).map(enrollment => studentIdByCode.get(normalizeTrainingCode(first(enrollment, ['MaHS', 'studentId'])))).filter((id): id is string => Boolean(id)))].sort();
      if (canonicalJson(recomputed) !== canonicalJson(roster)) issues.push({ severity: 'critical', code: 'ROSTER_RECOMPUTE_MISMATCH', refHash: refHash('assessment', identity.id), field: 'rosterStudentIds' });
    }
    const resultVersion = str(snapshot.versions[rawId]);
    if (!resultVersion) issues.push({ severity: 'critical', code: 'ASSESSMENT_VERSION_MISSING', refHash: refHash('assessment', identity.id), field: 'resultVersion' });
    const rawLessonId = first(row, ['MaBuoi', 'lessonId', 'lessonSessionId']);
    const lessonSessionId = rawLessonId ? lessonIdByCode.get(normalizeTrainingCode(rawLessonId)) : undefined;
    if (rawLessonId && !lessonSessionId) issues.push({ severity: 'high', code: 'ASSESSMENT_LESSON_ORPHAN', refHash: refHash('assessment', identity.id), field: 'lessonSessionId' }); else if (lessonSessionId) resolvedLessonLinks += 1;
    const rawTeacherId = first(row, ['MaGV', 'teacherId']);
    const teacherId = rawTeacherId ? teacherIdByCode.get(normalizeTrainingCode(rawTeacherId)) : undefined;
    if (rawTeacherId && !teacherId) issues.push({ severity: 'high', code: 'ASSESSMENT_TEACHER_ORPHAN', refHash: refHash('assessment', identity.id), field: 'teacherId' }); else if (teacherId) resolvedTeacherLinks += 1;
    if (status === 'draft') draftCount += 1; else if (status === 'entering') enteringCount += 1; else if (status === 'finalized') finalizedCount += 1;
    if (classId && date && scale != null && weight != null && status) assessmentMeta.set(rawId, { id: identity.id, classId, date, scale, status, roster });
  });

  const scoreDocsByAssessment = new Map<string, ScoresPlannedDocument[]>();
  const countByAssessment = new Map<string, { scored: number; absent: number; exempt: number }>();
  const seenScore = new Map<string, string>();
  let scoredCount = 0, absentCount = 0, exemptCount = 0, resolvedStudentLinks = 0, duplicateScoreRowsCollapsed = 0;
  snapshot.scores.forEach((row, index) => {
    const rawAssessmentId = first(row, ['MaBaiKT', 'assessmentId']);
    const assessment = assessmentMeta.get(rawAssessmentId);
    if (!assessment) { issues.push({ severity: 'critical', code: 'SCORE_ASSESSMENT_ORPHAN', refHash: refHash('score', `row:${index}`), field: 'assessmentId' }); return; }
    const rawStudentId = first(row, ['MaHS', 'studentId']);
    const studentId = studentIdByCode.get(normalizeTrainingCode(rawStudentId));
    if (!studentId) { issues.push({ severity: 'critical', code: 'SCORE_STUDENT_ORPHAN', refHash: refHash('score', `${rawAssessmentId}:${rawStudentId}`), field: 'studentId' }); return; }
    resolvedStudentLinks += 1;
    if (!assessment.roster.includes(studentId)) { issues.push({ severity: 'critical', code: 'SCORE_OUTSIDE_ROSTER', refHash: refHash('score', `${rawAssessmentId}:${studentId}`), field: 'studentId' }); return; }
    const status = first(row, ['TrangThai', 'status']) || 'scored';
    if (!['scored', 'absent', 'exempt'].includes(status)) { issues.push({ severity: 'critical', code: 'SCORE_STATUS_INVALID', refHash: refHash('score', `${rawAssessmentId}:${studentId}`), field: 'status' }); return; }
    const rawScore = row.Diem ?? row.score;
    const score = rawScore === '' || rawScore == null ? null : Number(rawScore);
    if (status === 'scored' && (score == null || !Number.isFinite(score) || score < 0 || score > assessment.scale)) { issues.push({ severity: 'critical', code: 'SCORE_VALUE_INVALID', refHash: refHash('score', `${rawAssessmentId}:${studentId}`), field: 'score' }); return; }
    if (status !== 'scored' && score != null) { issues.push({ severity: 'critical', code: 'NON_SCORED_HAS_VALUE', refHash: refHash('score', `${rawAssessmentId}:${studentId}`), field: 'score' }); return; }
    const key = `${assessment.id}:${studentId}`;
    const fingerprint = canonicalJson({ status, score, comment: first(row, ['NhanXet', 'comment']) });
    const previous = seenScore.get(key);
    if (previous) {
      duplicateScoreRowsCollapsed += 1;
      issues.push({ severity: previous === fingerprint ? 'warning' : 'critical', code: previous === fingerprint ? 'SCORE_DUPLICATE_IDENTICAL_COLLAPSED' : 'SCORE_DUPLICATE_CONFLICT', refHash: refHash('score', key), field: 'studentId' });
      return;
    }
    seenScore.set(key, fingerprint);
    const core = {
      schemaVersion: 1, version: 1, studentId, status, ...(status === 'scored' ? { score } : {}),
      ...optional('comment', first(row, ['NhanXet', 'comment'])),
      createdAt: isoTimestamp(first(row, ['CreatedAt', 'createdAt']), snapshot.capturedAt), createdBy: 'migration-gate-e',
      updatedAt: isoTimestamp(first(row, ['UpdatedAt', 'updatedAt']), snapshot.capturedAt), updatedBy: 'migration-gate-e',
      migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('score', first(row, ['MaKetQua', 'id']) || key),
    };
    const document = { path: `assessments/${assessment.id}/scores/${studentId}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } };
    scoreDocsByAssessment.set(rawAssessmentId, [...(scoreDocsByAssessment.get(rawAssessmentId) || []), document]);
    const counts = countByAssessment.get(rawAssessmentId) || { scored: 0, absent: 0, exempt: 0 };
    counts[status as 'scored' | 'absent' | 'exempt'] += 1; countByAssessment.set(rawAssessmentId, counts);
    if (status === 'scored') scoredCount += 1; else if (status === 'absent') absentCount += 1; else exemptCount += 1;
  });

  let missingCount = 0;
  snapshot.assessments.forEach((row, index) => {
    const rawId = first(row, ['MaBaiKT', 'id']);
    const assessment = assessmentMeta.get(rawId);
    if (!assessment) return;
    const counts = countByAssessment.get(rawId) || { scored: 0, absent: 0, exempt: 0 };
    const entered = counts.scored + counts.absent + counts.exempt;
    const missing = assessment.roster.length - entered;
    if (missing < 0) issues.push({ severity: 'critical', code: 'ASSESSMENT_SCORE_COUNT_EXCEEDS_ROSTER', refHash: refHash('assessment', assessment.id), field: 'scoreCount' });
    if (assessment.status === 'finalized' && missing !== 0) issues.push({ severity: 'critical', code: 'FINALIZED_ASSESSMENT_INCOMPLETE', refHash: refHash('assessment', assessment.id), field: 'scoreCount.missing' });
    missingCount += Math.max(0, missing);
    const rosterFingerprint = hash(canonicalJson(assessment.roster));
    const core = {
      schemaVersion: 1, version: 1, title: first(row, ['TenBaiKT', 'name', 'title']), classId: assessment.classId,
      ...(first(row, ['MaBuoi', 'lessonId', 'lessonSessionId']) && lessonIdByCode.get(normalizeTrainingCode(first(row, ['MaBuoi', 'lessonId', 'lessonSessionId']))) ? { lessonSessionId: lessonIdByCode.get(normalizeTrainingCode(first(row, ['MaBuoi', 'lessonId', 'lessonSessionId']))) } : {}),
      assessmentDate: assessment.date, type: first(row, ['LoaiBaiKT', 'type']) || 'quick', ...optional('topic', first(row, ['ChuyenDe', 'topic'])),
      scale: assessment.scale, weight: finitePositive(row.TrongSo ?? row.weight)!,
      ...(first(row, ['MaGV', 'teacherId']) && teacherIdByCode.get(normalizeTrainingCode(first(row, ['MaGV', 'teacherId']))) ? { teacherId: teacherIdByCode.get(normalizeTrainingCode(first(row, ['MaGV', 'teacherId']))) } : {}),
      status: assessment.status, ...optional('note', first(row, ['GhiChu', 'note'])),
      rosterStudentIds: assessment.roster, rosterFingerprint, resultVersion: str(snapshot.versions[rawId]),
      scoreCount: { ...counts, missing: Math.max(0, missing) },
      ...(assessment.status === 'finalized' ? { finalizedAt: isoTimestamp(first(row, ['UpdatedAt', 'updatedAt']), snapshot.capturedAt), finalizedBy: 'migration-gate-e' } : {}),
      createdAt: isoTimestamp(first(row, ['CreatedAt', 'createdAt']), snapshot.capturedAt), createdBy: 'migration-gate-e',
      updatedAt: isoTimestamp(first(row, ['UpdatedAt', 'updatedAt']), snapshot.capturedAt), updatedBy: 'migration-gate-e',
      migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('assessment', rawId || `row:${index}`),
    };
    documents.push({ path: `assessments/${assessment.id}`, data: { ...core, sourceContentHash: hash(canonicalJson(core)) } }, ...(scoreDocsByAssessment.get(rawId) || []));
  });

  const targetAssessmentCount = documents.filter(item => /^assessments\/[^/]+$/.test(item.path)).length;
  const targetScoreCount = documents.filter(item => item.path.includes('/scores/')).length;
  const criticalOrHigh = issues.filter(item => item.severity === 'critical' || item.severity === 'high').length;
  const targetChecksum = hash(canonicalJson(documents));
  const reconciliation = {
    sourceAssessmentCount: snapshot.assessments.length, sourceScoreCount: snapshot.scores.length,
    targetAssessmentCount, targetScoreCount, draftCount, enteringCount, finalizedCount,
    scoredCount, absentCount, exemptCount, missingCount, rosterStudentCount,
    resolvedClassLinks, resolvedLessonLinks, resolvedTeacherLinks, resolvedStudentLinks, duplicateScoreRowsCollapsed,
    criticalOrHigh, targetChecksum,
    canApply: criticalOrHigh === 0 && targetAssessmentCount === snapshot.assessments.length && targetScoreCount + duplicateScoreRowsCollapsed === snapshot.scores.length,
  };
  const planInput = { snapshotId: snapshot.snapshotId, sourceChecksum: snapshot.sourceChecksum, documents, issues, reconciliation };
  return { contractVersion: 'scores-migration-plan-v1', transformerVersion: 'scores-transform-v1', snapshotId: snapshot.snapshotId, sourceChecksum: snapshot.sourceChecksum, planHash: hash(canonicalJson(planInput)), documents, issues, reconciliation };
}

export function buildScoresDeploymentApprovalHash(planHash: string, environment: 'dev' | 'staging', projectId: string): string {
  return hash(`scores-deployment-v1|${planHash}|${environment}|${projectId}`);
}

export function sanitizedScoresReport(plan: ScoresMigrationPlan): Record<string, unknown> {
  return { contractVersion: plan.contractVersion, transformerVersion: plan.transformerVersion, snapshotId: plan.snapshotId, sourceChecksum: plan.sourceChecksum, planHash: plan.planHash, reconciliation: plan.reconciliation, issues: plan.issues };
}
