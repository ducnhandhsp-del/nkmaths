import { createHash } from 'node:crypto';

import { normalizeTrainingName, stableTrainingDocumentId, type StudentDocument } from './contracts';

export type GasStudentSnapshot = {
  contractVersion: 'student-gas-snapshot-v1';
  snapshotId: string;
  capturedAt: string;
  sourceChecksum: string;
  students: Array<Record<string, unknown>>;
};

export type StudentMigrationIssue = {
  severity: 'critical' | 'high';
  code: 'ID_MISSING' | 'DUPLICATE_ID' | 'NAME_MISSING' | 'START_DATE_INVALID' | 'DATE_INVALID' | 'INACTIVE_END_DATE_MISSING';
  refHash: string;
  field: string;
};

export type StudentPlannedDocument = { path: string; data: Record<string, unknown> };

export type StudentMigrationPlan = {
  contractVersion: 'student-migration-plan-v1';
  transformerVersion: 'student-transform-v1';
  snapshotId: string;
  sourceChecksum: string;
  planHash: string;
  documents: StudentPlannedDocument[];
  mappings: Array<{ sourceRefHash: string; targetPath: string }>;
  issues: StudentMigrationIssue[];
  reconciliation: {
    sourceRowCount: number;
    targetDocumentCount: number;
    activeCount: number;
    inactiveCount: number;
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

function refHash(code: string): string {
  return hash(`student:${code}`).slice(0, 16);
}

function businessDate(value: unknown): string {
  const raw = str(value);
  if (!raw) return '';
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (dmy) {
    const [, day, month, year] = dmy;
    const result = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    const date = new Date(`${result}T00:00:00Z`);
    if (date.toISOString().slice(0, 10) === result) return result;
    return '';
  }
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw)?.[1] || '';
  if (!iso) return '';
  const date = new Date(`${iso}T00:00:00Z`);
  return date.toISOString().slice(0, 10) === iso ? iso : '';
}

function isoTimestamp(value: unknown, fallback: string): string {
  const raw = str(value);
  return raw && !Number.isNaN(Date.parse(raw)) ? new Date(raw).toISOString() : fallback;
}

function statusOf(value: unknown): 'active' | 'inactive' {
  const normalized = str(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return ['inactive', 'ended', 'nghi', 'da nghi', 'tam nghi'].includes(normalized) ? 'inactive' : 'active';
}

function optional(field: string, value: unknown): Record<string, string> {
  const normalized = str(value);
  return normalized ? { [field]: normalized } : {};
}

export function buildStudentMigrationPlan(snapshot: GasStudentSnapshot): StudentMigrationPlan {
  if (snapshot.contractVersion !== 'student-gas-snapshot-v1') throw new Error('Snapshot Học sinh không đúng contract.');
  if (!snapshot.snapshotId || !snapshot.sourceChecksum || Number.isNaN(Date.parse(snapshot.capturedAt)) || !Array.isArray(snapshot.students)) {
    throw new Error('Snapshot Học sinh thiếu manifest.');
  }
  const issues: StudentMigrationIssue[] = [];
  const documents: StudentPlannedDocument[] = [];
  const mappings: StudentMigrationPlan['mappings'] = [];
  const documentIds = new Set<string>();
  let activeCount = 0;
  let inactiveCount = 0;

  snapshot.students.forEach((row, sourceIndex) => {
    const legacyCode = first(row, ['Mã HS', 'MaHS', 'studentCode', 'id']);
    const reference = legacyCode || `row:${sourceIndex}`;
    if (!legacyCode) {
      issues.push({ severity: 'critical', code: 'ID_MISSING', refHash: refHash(reference), field: 'studentCode' });
      return;
    }
    const identity = stableTrainingDocumentId('student', legacyCode);
    if (documentIds.has(identity.documentId)) {
      issues.push({ severity: 'critical', code: 'DUPLICATE_ID', refHash: refHash(identity.normalizedCode), field: 'studentCode' });
      return;
    }
    documentIds.add(identity.documentId);
    const name = first(row, ['Họ và tên học sinh', 'HoTen', 'name']);
    if (!name) {
      issues.push({ severity: 'critical', code: 'NAME_MISSING', refHash: refHash(identity.normalizedCode), field: 'name' });
      return;
    }
    const rawStartDate = first(row, ['Ngày bắt đầu', 'NgayBatDau', 'startDate']);
    const startDate = businessDate(rawStartDate);
    if (!startDate) {
      issues.push({ severity: 'critical', code: 'START_DATE_INVALID', refHash: refHash(identity.normalizedCode), field: 'startDate' });
      return;
    }
    const rawDob = first(row, ['Ngày tháng năm sinh', 'NgaySinh', 'dob']);
    const rawEndDate = first(row, ['Ngày kết thúc', 'NgayKetThuc', 'endDate']);
    const dob = businessDate(rawDob);
    const endDate = businessDate(rawEndDate);
    if ((rawDob && !dob) || (rawEndDate && !endDate)) {
      issues.push({ severity: 'critical', code: 'DATE_INVALID', refHash: refHash(identity.normalizedCode), field: rawDob && !dob ? 'dob' : 'endDate' });
      return;
    }
    const status = statusOf(first(row, ['Trạng thái', 'TrangThai', 'status']));
    if (status === 'inactive' && !endDate) {
      issues.push({ severity: 'high', code: 'INACTIVE_END_DATE_MISSING', refHash: refHash(identity.normalizedCode), field: 'endDate' });
      return;
    }
    status === 'active' ? activeCount += 1 : inactiveCount += 1;
    const rawClassCode = first(row, ['Mã Lớp', 'MaLop', 'classId']);
    const currentClassId = rawClassCode ? stableTrainingDocumentId('class', rawClassCode).documentId : '';
    const core: StudentDocument & Record<string, unknown> = {
      schemaVersion: 1,
      version: 1,
      studentCode: identity.normalizedCode,
      name,
      normalizedName: normalizeTrainingName(name),
      ...optional('dob', dob),
      ...optional('branch', first(row, ['Cơ sở học tập', 'CoSo', 'branch'])),
      ...optional('grade', first(row, ['Khối lớp hiện tại', 'Khoi', 'grade'])),
      ...optional('school', first(row, ['Trường đang học', 'Truong', 'school'])),
      ...optional('parentName', first(row, ['Họ và tên phụ huynh', 'TenPhuHuynh', 'parentName'])),
      ...optional('parentPhone', first(row, ['Số điện thoại phụ huynh (Zalo)', 'SDTPhuHuynh', 'parentPhone'])),
      ...optional('studentPhone', first(row, ['Số điện thoại học sinh', 'SDTHocSinh', 'studentPhone'])),
      ...optional('address', first(row, ['Địa chỉ thường trú', 'DiaChi', 'address'])),
      ...optional('mathLevel', first(row, ['Học lực môn Toán hiện tại', 'HocLucToan', 'academicLevel'])),
      ...optional('goal', first(row, ['Mục tiêu điểm số học kỳ tới', 'MucTieu', 'goal'])),
      ...optional('supportNeeds', first(row, ['Kiến thức em cần hỗ trợ thêm', 'CanHoTro', 'supportNeeded'])),
      status,
      startDate,
      ...optional('endDate', endDate),
      ...optional('exitReason', first(row, ['LyDoNghi', 'exitReason'])),
      ...optional('facebookUrl', first(row, ['FacebookURL', 'facebookUrl'])),
      ...optional('note', first(row, ['GhiChu', 'notes', 'note'])),
      ...optional('currentClassId', currentClassId),
      createdAt: isoTimestamp(first(row, ['CreatedAt', 'createdAt']), snapshot.capturedAt),
      createdBy: 'migration-gate-b',
      updatedAt: isoTimestamp(first(row, ['UpdatedAt', 'updatedAt']), snapshot.capturedAt),
      updatedBy: 'migration-gate-b',
      migrationBatchId: snapshot.snapshotId,
      legacyRefHash: refHash(identity.normalizedCode),
    };
    const data = { ...core, sourceContentHash: hash(canonicalJson(core)) };
    const path = `students/${identity.documentId}`;
    documents.push({ path, data });
    mappings.push({ sourceRefHash: refHash(identity.normalizedCode), targetPath: path });
  });

  const criticalOrHigh = issues.length;
  const targetChecksum = hash(canonicalJson(documents));
  const reconciliation = {
    sourceRowCount: snapshot.students.length,
    targetDocumentCount: documents.length,
    activeCount,
    inactiveCount,
    criticalOrHigh,
    targetChecksum,
    canApply: criticalOrHigh === 0 && documents.length === snapshot.students.length,
  };
  const planInput = { snapshotId: snapshot.snapshotId, sourceChecksum: snapshot.sourceChecksum, documents, mappings, issues, reconciliation };
  return {
    contractVersion: 'student-migration-plan-v1',
    transformerVersion: 'student-transform-v1',
    snapshotId: snapshot.snapshotId,
    sourceChecksum: snapshot.sourceChecksum,
    planHash: hash(canonicalJson(planInput)),
    documents,
    mappings,
    issues,
    reconciliation,
  };
}

export function buildStudentDeploymentApprovalHash(planHash: string, environment: 'dev' | 'staging', projectId: string): string {
  return hash(`student-deployment-v1|${planHash}|${environment}|${projectId}`);
}

export function sanitizedStudentMigrationReport(plan: StudentMigrationPlan): Record<string, unknown> {
  return {
    contractVersion: plan.contractVersion,
    transformerVersion: plan.transformerVersion,
    snapshotId: plan.snapshotId,
    sourceChecksum: plan.sourceChecksum,
    planHash: plan.planHash,
    reconciliation: plan.reconciliation,
    issues: plan.issues.map(({ severity, code, refHash, field }) => ({ severity, code, refHash, field })),
  };
}
