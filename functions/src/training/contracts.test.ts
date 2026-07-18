import assert from 'node:assert/strict';

import {
  buildTrainingIdentityPlan,
  deterministicEnrollmentId,
  normalizeTrainingCode,
  normalizeTrainingName,
  stableTrainingDocumentId,
} from './contracts';

assert.equal(normalizeTrainingCode(' hs053 '), 'HS053');
assert.equal(normalizeTrainingName(' Nguyễn  Văn Định '), 'nguyen van dinh');
assert.deepEqual(stableTrainingDocumentId('student', 'HS053'), { documentId: 'HS053', normalizedCode: 'HS053', reusedLegacyCode: true });
const unsafeClass = stableTrainingDocumentId('class', 'Lớp 12/1');
assert.equal(unsafeClass.reusedLegacyCode, false);
assert.match(unsafeClass.documentId, /^class-[a-f0-9]{24}$/);
assert.equal(unsafeClass.documentId, stableTrainingDocumentId('class', 'Lớp 12/1').documentId);
assert.equal(
  deterministicEnrollmentId('HS053', 'L12-A', '2026-06-14'),
  deterministicEnrollmentId('HS053', 'L12-A', '2026-06-14'),
);

const clean = buildTrainingIdentityPlan({
  students: [{ MaHS: 'HS053' }, { MaHS: 'HS054' }],
  teachers: [{ MaGV: 'GV0001', HoTen: 'Nguyễn Văn Định' }],
  classes: [
    { MaLop: 'L12-A', MaGV: 'GV0001' },
    { MaLop: 'L11-A', GiaoVien: 'Nguyen Van Dinh' },
    { MaLop: 'L10-A', MaGV: 'Nguyễn Văn Định' },
  ],
  enrollments: [
    { MaDangKy: 'DK001', MaHS: 'HS053', MaLop: 'L12-A', NgayVao: '2026-06-14' },
    { MaHS: 'HS054', MaLop: 'L11-A', NgayVao: '2026-07-01' },
  ],
});
assert.equal(clean.canProceed, true);
assert.equal(clean.issues.length, 0);
assert.equal(clean.counts.students, 2);
assert.equal(clean.classTeacherLinks.every(item => item.teacherId === 'GV0001'), true);
assert.equal(clean.classTeacherLinks.find(item => item.classId === 'L10-A')?.resolution, 'name');
assert.equal(clean.enrollmentLinks.every(item => item.studentId && item.classId), true);
assert.match(clean.planHash, /^[a-f0-9]{64}$/);

const invalid = buildTrainingIdentityPlan({
  students: [{ MaHS: 'HS001' }, { MaHS: 'hs001' }],
  teachers: [{ MaGV: 'GV0001', HoTen: 'Trùng Tên' }, { MaGV: 'GV0002', HoTen: 'Trung Ten' }],
  classes: [{ MaLop: 'L12-A', MaGV: 'GV9999' }, { MaLop: 'L11-A', GiaoVien: 'Trùng Tên' }],
  enrollments: [
    { MaDangKy: 'DK001', MaHS: 'HS404', MaLop: 'L404' },
    { MaDangKy: 'dk001', MaHS: 'HS001', MaLop: 'L12-A' },
  ],
});
assert.equal(invalid.canProceed, false);
assert.equal(invalid.issues.some(item => item.code === 'DUPLICATE_CODE'), true);
assert.equal(invalid.issues.some(item => item.code === 'CLASS_TEACHER_ORPHAN'), true);
assert.equal(invalid.issues.some(item => item.code === 'TEACHER_NAME_AMBIGUOUS'), true);
assert.equal(invalid.issues.some(item => item.code === 'ENROLLMENT_STUDENT_ORPHAN'), true);
assert.equal(invalid.issues.some(item => item.code === 'ENROLLMENT_CLASS_ORPHAN'), true);
assert.equal(invalid.issues.some(item => item.entity === 'enrollment' && item.code === 'DUPLICATE_CODE'), true);

const duplicateDeterministicEnrollment = buildTrainingIdentityPlan({
  students: [{ MaHS: 'HS001' }],
  teachers: [],
  classes: [{ MaLop: 'L12-A' }],
  enrollments: [
    { MaHS: 'HS001', MaLop: 'L12-A', NgayVao: '2026-06-14' },
    { MaHS: 'HS001', MaLop: 'L12-A', NgayVao: '2026-06-14' },
  ],
});
assert.equal(duplicateDeterministicEnrollment.canProceed, false);
assert.equal(duplicateDeterministicEnrollment.issues.some(item => item.code === 'DOCUMENT_ID_COLLISION'), true);

console.log('firebase training identity contract tests ok');
