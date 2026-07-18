import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  buildOperationsDeploymentApprovalHash,
  buildOperationsMigrationPlan,
  sanitizedOperationsReport,
  type GasOperationsSnapshot,
} from './migration';

const source = {
  students: [{ id: 'HS001', classId: 'L8-A', status: 'active' }],
  teachers: [{ MaGV: 'GV001', HoTen: 'Giáo viên A' }],
  classes: [{ MaLop: 'L8-A', TenLop: 'Lớp 8A', MaGV: 'GV001', Buoi1: 'T2 17h30', TrangThai: 'active' }],
  enrollments: [{ MaDangKy: 'DK001', MaHS: 'HS001', MaLop: 'L8-A', NgayVao: '01/06/2026', TrangThai: 'active' }],
  lessons: [{
    maBuoi: 'BH001', rawDate: '14/06/2026', classId: 'L8-A', caDay: '17h30', maGV: 'GV001',
    lessonType: 'regular', status: 'completed', content: 'Nội dung riêng', homework: 'Bài tập riêng',
    present: 1, absent: 0, excused: 0,
    attendanceList: [{ maHS: 'HS001', trangThai: 'Có mặt', loaiDiemDanh: 'regular', ghiChu: 'Ghi chú riêng' }],
  }],
  leaveRequests: [{ id: 'NP001', studentId: 'HS001', classId: 'L8-A', date: '14/06/2026', reason: 'Lý do riêng', status: 'approved' }],
};
const snapshot: GasOperationsSnapshot = {
  contractVersion: 'operations-gas-snapshot-v1', snapshotId: 'operations-fixture-001', capturedAt: '2026-07-18T00:00:00.000Z',
  sourceChecksum: createHash('sha256').update(JSON.stringify(source)).digest('hex'), ...source,
};
const plan = buildOperationsMigrationPlan(snapshot);
assert.equal(plan.reconciliation.canApply, true);
assert.equal(plan.reconciliation.targetLessonCount, 1);
assert.equal(plan.reconciliation.targetAttendanceCount, 1);
assert.equal(plan.reconciliation.targetLeaveRequestCount, 1);
assert.equal(plan.reconciliation.recordedCount, 1);
assert.equal(plan.reconciliation.presentCount, 1);
assert.equal(plan.reconciliation.resolvedClassLinks, 1);
assert.equal(plan.reconciliation.resolvedTeacherLinks, 1);
assert.equal(plan.reconciliation.resolvedStudentLinks, 1);
assert.equal(plan.reconciliation.resolvedEnrollmentLinks, 1);
const lesson = plan.documents.find(item => item.path === 'lessonSessions/BH001')!;
assert.equal(lesson.data.startTime, '17:30');
assert.equal(lesson.data.endTime, '19:00');
assert.equal(lesson.data.startAt, '2026-06-14T10:30:00.000Z');
assert.deepEqual(lesson.data.attendanceCount, { present: 1, absent: 0, excused: 0, total: 1 });
const attendance = plan.documents.find(item => item.path === 'lessonSessions/BH001/attendance/HS001')!;
assert.equal(attendance.data.enrollmentId, 'DK001');
const leave = plan.documents.find(item => item.path === 'leaveRequests/NP001')!;
assert.equal(leave.data.lessonSessionId, 'BH001');
assert.notEqual(
  buildOperationsDeploymentApprovalHash(plan.planHash, 'dev', 'ltnk-dev-20260715'),
  buildOperationsDeploymentApprovalHash(plan.planHash, 'staging', 'ltnk-staging-20260715'),
);
const sanitized = JSON.stringify(sanitizedOperationsReport(plan));
for (const pii of ['Giáo viên A', 'Nội dung riêng', 'Bài tập riêng', 'Lý do riêng', 'Ghi chú riêng']) assert.equal(sanitized.includes(pii), false);

const invalid = buildOperationsMigrationPlan({
  ...snapshot,
  snapshotId: 'operations-invalid',
  lessons: [{
    maBuoi: 'BH404', rawDate: '14/06/2026', classId: 'L404', caDay: '17h30', present: 2, absent: 0, excused: 0,
    attendanceList: [
      { maHS: 'HS001', trangThai: 'Có mặt' },
      { maHS: 'HS001', trangThai: 'Có mặt' },
    ],
  }],
  leaveRequests: [],
});
assert.equal(invalid.reconciliation.canApply, false);
assert.equal(invalid.issues.some(issue => issue.code === 'LESSON_CLASS_ORPHAN'), true);

const preservedLegacy = buildOperationsMigrationPlan({
  ...snapshot,
  snapshotId: 'operations-preserved-legacy',
  lessons: [
    {
      maBuoi: 'BH-EXTRA', rawDate: '10/06/2026', classId: '', caDay: '14h', lessonType: 'regular', status: 'completed',
      present: 1, absent: 0, excused: 0,
      attendanceList: [{ maHS: 'HS001', trangThai: 'Có mặt', loaiDiemDanh: 'extra' }],
    },
    {
      maBuoi: 'BH-HISTORY', rawDate: '10/06/2026', classId: 'L8-A', caDay: '17h30', lessonType: 'regular', status: 'completed',
      present: 2, absent: 0, excused: 0,
      attendanceList: [
        { maHS: 'HS029', trangThai: 'Có mặt', loaiDiemDanh: 'regular' },
        { maHS: 'HS029', trangThai: 'Có mặt', loaiDiemDanh: 'regular' },
      ],
    },
  ],
  leaveRequests: [],
});
assert.equal(preservedLegacy.reconciliation.canApply, true);
assert.equal(preservedLegacy.reconciliation.historicalStudentTombstoneCount, 1);
assert.equal(preservedLegacy.reconciliation.duplicateAttendanceRowsCollapsed, 1);
assert.equal(preservedLegacy.reconciliation.sourceAttendanceCount, 3);
assert.equal(preservedLegacy.reconciliation.targetAttendanceCount, 2);
assert.equal(preservedLegacy.documents.some(item => item.path === 'students/HS029' && item.data.legacyTombstone === true), true);
assert.equal(preservedLegacy.documents.find(item => item.path === 'lessonSessions/BH-EXTRA')?.data.lessonType, 'extra');
assert.equal(preservedLegacy.issues.some(issue => issue.code === 'ATTENDANCE_DUPLICATE_IDENTICAL_COLLAPSED'), true);
assert.equal(preservedLegacy.issues.some(issue => issue.code === 'ATTENDANCE_ENROLLMENT_UNRESOLVED'), true);

console.log('firebase operations migration tests ok');
