import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { buildScoresDeploymentApprovalHash, buildScoresMigrationPlan, sanitizedScoresReport, type GasScoresSnapshot } from './migration';

const source = {
  students: [{ id: 'HS001', name: 'Học sinh riêng', status: 'active' }],
  teachers: [{ MaGV: 'GV001', HoTen: 'Giáo viên riêng' }],
  classes: [{ MaLop: 'L8-A', TenLop: 'Lớp 8A', MaGV: 'GV001' }],
  enrollments: [{ MaDangKy: 'DK001', MaHS: 'HS001', MaLop: 'L8-A', NgayVao: '01/06/2026', TrangThai: 'active' }],
  lessons: [{ maBuoi: 'BH001' }],
  assessments: [{ MaBaiKT: 'KT001', TenBaiKT: 'Bài riêng', MaLop: 'L8-A', MaBuoi: 'BH001', NgayKiemTra: '14/06/2026', LoaiBaiKT: 'quick', ChuyenDe: 'Chủ đề riêng', DiemToiDa: 10, TrongSo: 1, MaGV: 'GV001', TrangThai: 'finalized', GhiChu: 'Ghi chú riêng', CreatedAt: '2026-06-14T00:00:00Z', UpdatedAt: '2026-06-14T01:00:00Z' }],
  scores: [{ MaKetQua: 'KT001_HS001', MaBaiKT: 'KT001', MaHS: 'HS001', Diem: 8.5, TrangThai: 'scored', NhanXet: 'Nhận xét riêng' }],
  rosters: { KT001: ['HS001'] }, versions: { KT001: 'version-fixture' },
};
const snapshot: GasScoresSnapshot = { contractVersion: 'scores-gas-snapshot-v1', snapshotId: 'scores-fixture-001', capturedAt: '2026-07-18T00:00:00.000Z', sourceChecksum: createHash('sha256').update(JSON.stringify(source)).digest('hex'), ...source };
const plan = buildScoresMigrationPlan(snapshot);
assert.equal(plan.reconciliation.canApply, true);
assert.equal(plan.reconciliation.targetAssessmentCount, 1);
assert.equal(plan.reconciliation.targetScoreCount, 1);
assert.equal(plan.reconciliation.finalizedCount, 1);
assert.equal(plan.reconciliation.scoredCount, 1);
assert.equal(plan.reconciliation.missingCount, 0);
assert.equal(plan.reconciliation.resolvedClassLinks, 1);
assert.equal(plan.reconciliation.resolvedLessonLinks, 1);
assert.equal(plan.reconciliation.resolvedTeacherLinks, 1);
assert.equal(plan.reconciliation.resolvedStudentLinks, 1);
assert.equal(plan.documents.find(item => item.path === 'assessments/KT001')?.data.scoreCount && true, true);
assert.equal(plan.documents.find(item => item.path === 'assessments/KT001/scores/HS001')?.data.score, 8.5);
assert.notEqual(buildScoresDeploymentApprovalHash(plan.planHash, 'dev', 'ltnk-dev-20260715'), buildScoresDeploymentApprovalHash(plan.planHash, 'staging', 'ltnk-staging-20260715'));
const sanitized = JSON.stringify(sanitizedScoresReport(plan));
for (const pii of ['Học sinh riêng', 'Giáo viên riêng', 'Bài riêng', 'Chủ đề riêng', 'Ghi chú riêng', 'Nhận xét riêng']) assert.equal(sanitized.includes(pii), false);

const invalid = buildScoresMigrationPlan({ ...snapshot, snapshotId: 'scores-invalid', sourceChecksum: '', assessments: [{ ...source.assessments[0], DiemToiDa: 5 }], scores: [{ ...source.scores[0], Diem: 8.5 }] });
assert.equal(invalid.reconciliation.canApply, false);
assert.equal(invalid.issues.some(issue => issue.code === 'SCORE_VALUE_INVALID'), true);

const duplicateSource = { ...source, scores: [source.scores[0], { ...source.scores[0] }] };
const duplicate = buildScoresMigrationPlan({ ...snapshot, snapshotId: 'scores-duplicate', sourceChecksum: createHash('sha256').update(JSON.stringify(duplicateSource)).digest('hex'), ...duplicateSource });
assert.equal(duplicate.reconciliation.canApply, true);
assert.equal(duplicate.reconciliation.duplicateScoreRowsCollapsed, 1);
assert.equal(duplicate.issues.some(issue => issue.code === 'SCORE_DUPLICATE_IDENTICAL_COLLAPSED'), true);

console.log('firebase scores migration tests ok');
