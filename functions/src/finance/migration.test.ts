import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { buildFinanceDeploymentApprovalHash, buildFinanceMigrationPlan, sanitizedFinanceReport, type GasFinanceSnapshot } from './migration';
import { tuitionCycleIdFromOrdinal, tuitionCycleOrdinal } from './tuitionCycles';

assert.equal(tuitionCycleIdFromOrdinal(1), 'cycle-001');
assert.equal(tuitionCycleIdFromOrdinal(12), 'cycle-012');
assert.equal(tuitionCycleOrdinal('cycle-012'), 12);
assert.equal(tuitionCycleOrdinal('cycle-000'), null);

const attendanceList = [{ maHS: 'HS001', trangThai: 'Có mặt' }, { maHS: 'HS002', trangThai: 'Có mặt' }];
const source = {
  baseTuition: 600000, baseTuitionSource: 'class-consensus' as const,
  students: [
    { id: 'HS001', name: 'Học sinh riêng 1', classId: 'L8-A', startDate: '01/06/2026', status: 'active' },
    { id: 'HS002', name: 'Học sinh riêng 2', classId: 'L8-A', startDate: '01/06/2026', status: 'active' },
  ],
  teachers: [{ MaGV: 'GV001', HoTen: 'Giáo viên riêng' }],
  classes: [{ MaLop: 'L8-A', TenLop: 'Lớp 8A', MaGV: 'GV001', Buoi1: 'T2', Buoi2: 'T5', HocPhiMacDinh: 600000 }],
  enrollments: [{ MaDangKy: 'DK001', MaHS: 'HS001', MaLop: 'L8-A', NgayVao: '01/06/2026' }, { MaDangKy: 'DK002', MaHS: 'HS002', MaLop: 'L8-A', NgayVao: '01/06/2026' }],
  lessons: [
    ...Array.from({ length: 9 }, (_, index) => ({ maBuoi: `BH${String(index + 1).padStart(3, '0')}`, rawDate: `${String(index + 1).padStart(2, '0')}/06/2026`, attendanceList })),
    { maBuoi: 'BH-OFF', rawDate: '10/06/2026', content: 'Lớp nghỉ', teacherNote: '[NGHI_BUOI] lý do riêng', attendanceList },
  ],
  payments: [{ id: 'PT001', date: '05/06/2026', studentId: 'HS001', maLop: 'L8-A', thangHP: 6, namHP: 2026, amount: 600000, method: 'Chuyển khoản', payer: 'Người nộp riêng', status: 'paid', note: 'Ghi chú riêng' }],
  expenses: [{ id: 'PC001', date: '06/06/2026', spender: 'Người chi riêng', category: 'Văn phòng', amount: 100000, description: 'Nội dung riêng', maLop: 'L8-A', maGV: 'GV001', status: 'active' }],
};
const snapshot: GasFinanceSnapshot = { contractVersion: 'finance-gas-snapshot-v1', snapshotId: 'finance-fixture-001', capturedAt: '2026-07-18T00:00:00.000Z', sourceChecksum: createHash('sha256').update(JSON.stringify(source)).digest('hex'), ...source };
const plan = buildFinanceMigrationPlan(snapshot);
assert.equal(plan.reconciliation.canApply, true);
assert.equal(plan.reconciliation.targetPaymentCount, 1);
assert.equal(plan.reconciliation.targetExpenseCount, 1);
assert.equal(plan.reconciliation.tuitionAccountCount, 2);
assert.equal(plan.reconciliation.tuitionCycleCount, 4);
assert.equal(plan.reconciliation.sourcePaymentTotal, 600000);
assert.equal(plan.reconciliation.targetPaymentTotal, 600000);
assert.equal(plan.reconciliation.sourceExpenseTotal, 100000);
assert.equal(plan.reconciliation.targetExpenseTotal, 100000);
assert.equal(plan.reconciliation.overdueAccountCount, 1);
assert.equal(plan.reconciliation.outstandingTotal, 600000);
assert.equal(plan.reconciliation.attendanceSessionCount, 18);
assert.equal(plan.documents.find(item => item.path === 'payments/PT001')?.data.tuitionCycleId, 'cycle-001');
assert.equal(plan.documents.find(item => item.path === 'tuitionAccounts/HS002')?.data.status, 'overdue');
assert.notEqual(buildFinanceDeploymentApprovalHash(plan.planHash, 'dev', 'ltnk-dev-20260715'), buildFinanceDeploymentApprovalHash(plan.planHash, 'staging', 'ltnk-staging-20260715'));
const sanitized = JSON.stringify(sanitizedFinanceReport(plan));
for (const pii of ['Học sinh riêng', 'Giáo viên riêng', 'Người nộp riêng', 'Người chi riêng', 'Nội dung riêng', 'Ghi chú riêng']) assert.equal(sanitized.includes(pii), false);

const badSource = { ...source, payments: [{ ...source.payments[0], amount: -1 }] };
const invalid = buildFinanceMigrationPlan({ ...snapshot, snapshotId: 'finance-invalid', sourceChecksum: createHash('sha256').update(JSON.stringify(badSource)).digest('hex'), ...badSource });
assert.equal(invalid.reconciliation.canApply, false);
assert.equal(invalid.issues.some(issue => issue.code === 'PAYMENT_AMOUNT_INVALID'), true);

console.log('firebase finance migration tests ok');
