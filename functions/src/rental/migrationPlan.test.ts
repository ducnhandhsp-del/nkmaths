import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { buildRentalDeploymentApprovalHash, buildRentalMigrationPlan, sanitizedMigrationReport, type GasRentalSnapshot, type RentalMigrationResolution } from './migrationPlan';

const slots = [
  { MaSuatThue: 'ST-V6', TenSuat: 'Văn 6', NguoiThue: 'Fixture A', SDTNguoiThue: '0900000001', Phong: 'Phòng học', NgayBatDau: '23/06/2026', NgayKetThuc: '31/05/2027', QuyTacTuan: 'T3 09:15-10:45; T7 09:15-10:45', SoBuoiTuan: 2, DonGiaBuoi: 60000, TrangThai: 'active', GhiChu: '' },
  { MaSuatThue: 'ST-V10', TenSuat: 'Văn 10', NguoiThue: 'Fixture B', SDTNguoiThue: '0900000002', Phong: 'Phòng học', NgayBatDau: '06/07/2026', NgayKetThuc: '31/05/2027', QuyTacTuan: 'T2 13:30-15:00; T7 15:30-17:00', SoBuoiTuan: 2, DonGiaBuoi: 60000, TrangThai: 'active', GhiChu: '' },
  { MaSuatThue: 'ST-V9', TenSuat: 'Văn 9', NguoiThue: 'Fixture C', SDTNguoiThue: '0900000003', Phong: 'Phòng học', NgayBatDau: '07/07/2026', NgayKetThuc: '31/05/2027', QuyTacTuan: 'T3 07:30-09:00; T4 13:30-15:00; T5 07:30-09:00', SoBuoiTuan: 3, DonGiaBuoi: 60000, TrangThai: 'active', GhiChu: '' },
  { MaSuatThue: 'ST-H12', TenSuat: 'Hóa 12', NguoiThue: 'Fixture D', SDTNguoiThue: '0900000004', Phong: 'Phòng học', NgayBatDau: '04/07/2026', NgayKetThuc: '31/05/2027', QuyTacTuan: 'T3 19:30-21:00; T5 19:30-21:00; T7 13:45-15:15', SoBuoiTuan: 3, DonGiaBuoi: 60000, TrangThai: 'active', GhiChu: '' },
];
const period = (slotId: string, name: string, month: string, count: number, due: number, from: string, to: string, dueDate: string) => ({
  MaKyThueThang: `KTT-${slotId}-${month.replace('-', '')}`, MaSuatThue: slotId, TenSuat: name, Thang: month,
  TuNgay: from, DenNgay: to, SoBuoiKeHoach: count, DonGiaBuoi: 60000, PhaiThu: due, DaThu: 0,
  ConNo: due, TrangThai: 'unpaid', NgayDenHan: dueDate,
});
const months = [
  {
    month: '2026-06', slots: [slots[0]],
    monthlyPeriods: [period('ST-V6', 'Văn 6', '2026-06', 3, 180000, '23/06/2026', '30/06/2026', '30/06/2026')],
    payments: [], pricePlans: [{ MaBangGia: 'BG60', DonGia: 60000, TrangThai: 'active' }],
  },
  {
    month: '2026-07', slots,
    monthlyPeriods: [
      period('ST-V6', 'Văn 6', '2026-07', 8, 480000, '01/07/2026', '31/07/2026', '28/07/2026'),
      period('ST-V10', 'Văn 10', '2026-07', 7, 420000, '06/07/2026', '31/07/2026', '27/07/2026'),
      period('ST-V9', 'Văn 9', '2026-07', 12, 720000, '07/07/2026', '31/07/2026', '30/07/2026'),
      period('ST-H12', 'Hóa 12', '2026-07', 12, 720000, '04/07/2026', '31/07/2026', '30/07/2026'),
    ],
    payments: [], pricePlans: [{ MaBangGia: 'BG60', DonGia: 60000, TrangThai: 'active' }],
  },
];
const checksum = createHash('sha256').update(JSON.stringify(months)).digest('hex');
const snapshot: GasRentalSnapshot = {
  contractVersion: 'rental-gas-snapshot-v1', snapshotId: 'rental-fixture-001', capturedAt: '2026-07-16T00:00:00.000Z', sourceChecksum: checksum, months,
};

const plan = buildRentalMigrationPlan(snapshot);
assert.equal(plan.reconciliation.canApply, true);
assert.equal(plan.reconciliation.activeSlotCount, 4);
assert.equal(plan.reconciliation.slotCount, 4);
assert.equal(plan.reconciliation.ruleCount, 10);
assert.equal(plan.reconciliation.periodCount, 5);
assert.equal(plan.reconciliation.sourceTotalDue, 2_520_000);
assert.equal(plan.reconciliation.targetTotalDue, 2_520_000);
assert.equal(plan.reconciliation.moneyDifference, 0);
assert.equal(plan.reconciliation.sessionDocuments, 0);
assert.equal(plan.issues.length, 0);
assert.equal(plan.documents.some(item => item.path.includes('rentalPrivateProfiles')), false);
assert.equal(JSON.stringify(sanitizedMigrationReport(plan)).includes('0900000001'), false);

const varianceMonths = structuredClone(months);
const junePeriod = varianceMonths[0].monthlyPeriods[0];
junePeriod.SoBuoiKeHoach = 2;
junePeriod.PhaiThu = 120000;
junePeriod.ConNo = 120000;
const varianceSnapshot: GasRentalSnapshot = { ...snapshot, snapshotId: 'rental-fixture-resolution', months: varianceMonths };
const unresolvedPlan = buildRentalMigrationPlan(varianceSnapshot);
assert.equal(unresolvedPlan.reconciliation.canApply, false);
const resolution: RentalMigrationResolution = {
  refHash: unresolvedPlan.issues.find(item => item.code === 'SESSION_COUNT_MISMATCH')!.refHash,
  action: 'preserve-source-period',
  reason: 'Owner confirmed actual historical period and approved preserving the source snapshot.',
  approvedBy: 'owner',
  approvedAt: '2026-07-16T00:00:00.000+07:00',
};
const resolvedPlan = buildRentalMigrationPlan(varianceSnapshot, [resolution]);
assert.equal(resolvedPlan.reconciliation.canApply, true);
assert.equal(resolvedPlan.reconciliation.moneyDifference, 0);
assert.equal(resolvedPlan.issues.some(item => item.code === 'APPROVED_SOURCE_PERIOD_VARIANCE'), true);
const resolvedPeriod = resolvedPlan.documents.find(item => item.path.startsWith('rentalPeriods/') && item.data.monthKey === '2026-06')!;
assert.equal(resolvedPeriod.data.frozen, true);
assert.deepEqual(resolvedPeriod.data.migrationResolution, resolution);
assert.notEqual(
  buildRentalDeploymentApprovalHash(resolvedPlan.planHash, 'dev', 'ltnk-dev-20260715'),
  buildRentalDeploymentApprovalHash(resolvedPlan.planHash, 'staging', 'ltnk-staging-20260715'),
);

console.log('firebase rental migration plan tests ok');
