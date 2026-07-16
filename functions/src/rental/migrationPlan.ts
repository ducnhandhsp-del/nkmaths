import { createHash } from 'node:crypto';

import {
  RENTAL_CALCULATION_VERSION,
  RENTAL_ROOM_NAME,
  calculateRentalPeriod,
  normalizeLegacyDate,
  normalizePhone,
  normalizedText,
  parseLegacyWeeklyRule,
  type RentalScheduleRule,
  type RentalSlotCore,
  type RentalSlotStatus,
} from './domain';

export type GasRentalMonth = {
  month: string;
  slots: Array<Record<string, unknown>>;
  monthlyPeriods: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  pricePlans: Array<Record<string, unknown>>;
};

export type GasRentalSnapshot = {
  contractVersion: 'rental-gas-snapshot-v1';
  snapshotId: string;
  capturedAt: string;
  sourceChecksum: string;
  months: GasRentalMonth[];
};

export type MigrationIssue = {
  severity: 'critical' | 'high' | 'medium' | 'low';
  code: string;
  refHash: string;
  detail: string;
};

export type RentalMigrationResolution = {
  refHash: string;
  action: 'preserve-source-period';
  reason: string;
  approvedBy: 'owner';
  approvedAt: string;
};

export type PlannedDocument = { path: string; data: Record<string, unknown> };

export type RentalMigrationPlan = {
  contractVersion: 'rental-migration-plan-v1';
  transformerVersion: 'rental-transform-v1';
  calculationVersion: typeof RENTAL_CALCULATION_VERSION;
  snapshotId: string;
  sourceChecksum: string;
  planHash: string;
  generatedAt: string;
  documents: PlannedDocument[];
  mappings: Array<{ sourceType: string; sourceRefHash: string; targetPath: string }>;
  issues: MigrationIssue[];
  reconciliation: {
    activeSlotCount: number;
    slotCount: number;
    ruleCount: number;
    periodCount: number;
    paymentCount: number;
    sourceTotalDue: number;
    targetTotalDue: number;
    sourceTotalPaid: number;
    targetTotalPaid: number;
    moneyDifference: number;
    sessionDocuments: 0;
    criticalOrHigh: number;
    canApply: boolean;
  };
};

const str = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value) || 0;
const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
const refHash = (type: string, id: string): string => hash(`${type}:${id}`).slice(0, 16);
const targetId = (type: string, id: string): string => `${type}-${hash(`${type}:${id}`).slice(0, 24)}`;

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const item = value as Record<string, unknown>;
    return `{${Object.keys(item).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(item[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function uniqueBy<T>(items: T[], keyOf: (item: T) => string): T[] {
  const result = new Map<string, T>();
  for (const item of items) {
    const key = keyOf(item);
    if (key && !result.has(key)) result.set(key, item);
  }
  return [...result.values()];
}

function legacySlotId(slot: Record<string, unknown>): string {
  return str(slot.MaSuatThue || slot.id);
}

function legacyPeriodId(period: Record<string, unknown>): string {
  return str(period.MaKyThueThang || period.id);
}

function legacyPaymentId(payment: Record<string, unknown>): string {
  return str(payment.MaThuThue || payment.id);
}

function normalizeStatus(raw: unknown): RentalSlotStatus {
  const value = str(raw).toLowerCase();
  if (value === 'ended') return 'ended';
  if (value === 'paused' || value === 'inactive') return 'inactive';
  return 'active';
}

function pricePlanId(unitPrice: number): string {
  if (unitPrice === 60_000) return 'standard-90';
  if (unitPrice === 70_000) return 'ac-90';
  return `legacy-${hash(String(unitPrice)).slice(0, 12)}`;
}

function paymentMethod(raw: unknown): 'cash' | 'bank' {
  const value = str(raw).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return value.includes('chuyen') || value === 'bank' ? 'bank' : 'cash';
}

function issue(issues: MigrationIssue[], severity: MigrationIssue['severity'], code: string, type: string, id: string, detail: string): void {
  issues.push({ severity, code, refHash: refHash(type, id), detail });
}

export function buildRentalMigrationPlan(snapshot: GasRentalSnapshot, resolutions: RentalMigrationResolution[] = []): RentalMigrationPlan {
  if (snapshot.contractVersion !== 'rental-gas-snapshot-v1') throw new Error('Snapshot contract không hợp lệ.');
  if (!snapshot.snapshotId || !snapshot.sourceChecksum || !Array.isArray(snapshot.months)) throw new Error('Snapshot thiếu manifest.');
  const issues: MigrationIssue[] = [];
  const documents: PlannedDocument[] = [];
  const mappings: RentalMigrationPlan['mappings'] = [];
  const rawSlots = uniqueBy(snapshot.months.flatMap(month => month.slots || []), legacySlotId);
  const rawPeriods = uniqueBy(snapshot.months.flatMap(month => month.monthlyPeriods || []), legacyPeriodId);
  const rawPayments = uniqueBy(snapshot.months.flatMap(month => month.payments || []), legacyPaymentId);
  const rawPlans = uniqueBy(snapshot.months.flatMap(month => month.pricePlans || []), plan => str(plan.MaBangGia || plan.id || plan.DonGia || plan.amount));
  const slotMap = new Map<string, { targetId: string; slot: RentalSlotCore; rules: RentalScheduleRule[]; document: Record<string, unknown> }>();
  const resolutionMap = new Map(resolutions.map(item => [item.refHash, item]));

  for (const resolution of resolutions) {
    if (!resolution.refHash || resolution.action !== 'preserve-source-period' || resolution.approvedBy !== 'owner' || !resolution.reason || Number.isNaN(Date.parse(resolution.approvedAt))) {
      throw new Error('Migration resolution khong hop le.');
    }
  }

  for (const raw of rawSlots) {
    const legacyId = legacySlotId(raw);
    if (!legacyId) { issue(issues, 'critical', 'SLOT_ID_MISSING', 'slot', canonicalJson(raw), 'Suất thuê thiếu ID legacy.'); continue; }
    try {
      const id = targetId('slot', legacyId);
      const startDate = normalizeLegacyDate(raw.NgayBatDau || raw.startDate);
      const endDate = normalizeLegacyDate(raw.NgayKetThuc || raw.endDate);
      const unitPrice = num(raw.DonGiaBuoi ?? raw.unitPrice);
      if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0) throw new Error('Đơn giá không hợp lệ.');
      if (unitPrice !== 60_000 && unitPrice !== 70_000) issue(issues, 'high', 'UNAPPROVED_PRICE', 'slot', legacyId, `Đơn giá ${unitPrice} chưa nằm trong hai bảng giá pilot.`);
      const status = normalizeStatus(raw.TrangThai || raw.status);
      const slot: RentalSlotCore = { id, version: 1, name: normalizedText(raw.TenSuat || raw.name, 'Tên suất', 100, true), startDate, endDate, unitPrice, status };
      const rules = parseLegacyWeeklyRule(raw.QuyTacTuan || raw.weeklyRule, startDate).map((rule, index) => ({ ...rule, id: targetId('rule', `${legacyId}:${index + 1}`) }));
      if (rules.length !== 2 && rules.length !== 3) throw new Error('Suất thuê không có đúng 2 hoặc 3 lịch tuần.');
      const planId = pricePlanId(unitPrice);
      const document = {
        schemaVersion: 1, id, version: 1, name: slot.name, normalizedName: slot.name.toLocaleLowerCase('vi'),
        renterName: normalizedText(raw.NguoiThue || raw.renterName, 'Người thuê', 100, true),
        phone: normalizePhone(raw.SDTNguoiThue || raw.renterPhone), roomName: RENTAL_ROOM_NAME,
        startDate, endDate, pricePlanId: planId, unitPrice, airConditioning: unitPrice === 70_000,
        status, note: normalizedText(raw.GhiChu || raw.note, 'Ghi chú', 500), scheduleRuleCount: rules.length,
        migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('slot', legacyId),
        createdAt: snapshot.capturedAt, createdBy: 'migration-r1-dev', updatedAt: snapshot.capturedAt, updatedBy: 'migration-r1-dev',
      };
      slotMap.set(legacyId, { targetId: id, slot, rules, document });
      documents.push({ path: `rentalSlots/${id}`, data: document });
      mappings.push({ sourceType: 'TP_Suat', sourceRefHash: refHash('slot', legacyId), targetPath: `rentalSlots/${id}` });
      for (const rule of rules) {
        documents.push({ path: `rentalSlots/${id}/scheduleRules/${rule.id}`, data: {
          schemaVersion: 1, version: 1, slotId: id, slotName: slot.name, slotStatus: status, roomName: RENTAL_ROOM_NAME,
          weekday: rule.weekday, startTime: rule.startTime, endTime: rule.endTime, activeFrom: rule.activeFrom, activeTo: null,
          migrationBatchId: snapshot.snapshotId, createdAt: snapshot.capturedAt, createdBy: 'migration-r1-dev', updatedAt: snapshot.capturedAt, updatedBy: 'migration-r1-dev',
        } });
      }
    } catch (error) {
      issue(issues, 'critical', 'SLOT_TRANSFORM_FAILED', 'slot', legacyId, error instanceof Error ? error.message : 'Không transform được suất thuê.');
    }
  }

  const activeSlotCount = [...slotMap.values()].filter(item => item.slot.status === 'active').length;
  if (activeSlotCount !== 4) issue(issues, 'high', 'ACTIVE_SLOT_BASELINE_MISMATCH', 'snapshot', snapshot.snapshotId, `Baseline pilot cần 4 suất active, snapshot có ${activeSlotCount}.`);

  const approvedPlans = new Map<string, Record<string, unknown>>([
    ['standard-90', { schemaVersion: 1, name: '90 phút - không điều hòa', unitPrice: 60_000, airConditioning: false, durationMinutes: 90, status: 'active', order: 1 }],
    ['ac-90', { schemaVersion: 1, name: '90 phút - có điều hòa', unitPrice: 70_000, airConditioning: true, durationMinutes: 90, status: 'active', order: 2 }],
  ]);
  for (const raw of rawPlans) {
    const amount = num(raw.DonGia ?? raw.amount);
    if (amount && amount !== 60_000 && amount !== 70_000) issue(issues, 'high', 'UNAPPROVED_PRICE_PLAN', 'price', str(raw.MaBangGia || amount), `Bảng giá ${amount} chưa được duyệt cho pilot.`);
  }
  for (const [id, data] of approvedPlans) documents.push({ path: `rentalPricePlans/${id}`, data: { ...data, migrationBatchId: snapshot.snapshotId, updatedAt: snapshot.capturedAt } });

  const paymentsByPeriod = new Map<string, Array<Record<string, unknown>>>();
  for (const payment of rawPayments) {
    const periodId = str(payment.MaKyThueThang || payment.monthlyPeriodId);
    const list = paymentsByPeriod.get(periodId) || [];
    list.push(payment);
    paymentsByPeriod.set(periodId, list);
  }

  let sourceTotalDue = 0;
  let targetTotalDue = 0;
  let sourceTotalPaid = 0;
  let targetTotalPaid = 0;
  const targetPeriods = new Map<string, Record<string, unknown>>();
  for (const raw of rawPeriods) {
    const legacyId = legacyPeriodId(raw);
    const legacySlot = str(raw.MaSuatThue || raw.slotId);
    const mapped = slotMap.get(legacySlot);
    const monthKey = str(raw.Thang || raw.monthKey);
    if (!mapped) { issue(issues, 'critical', 'ORPHAN_PERIOD', 'period', legacyId, 'Kỳ thuê không map được suất.'); continue; }
    try {
      const calculation = calculateRentalPeriod({ slot: mapped.slot, rules: mapped.rules, monthKey, today: monthKey + '-01' });
      if (!calculation) throw new Error('Calculator không tạo kỳ tương ứng.');
      const sourceCount = num(raw.SoBuoiKeHoach ?? raw.plannedSessions);
      const sourceDue = num(raw.PhaiThu ?? raw.due);
      const sourcePaid = num(raw.DaThu ?? raw.paid);
      sourceTotalDue += sourceDue;
      sourceTotalPaid += sourcePaid;
      const paymentRows = paymentsByPeriod.get(legacyId) || [];
      if (paymentRows.length > 1) issue(issues, 'critical', 'DUPLICATE_PERIOD_PAYMENT', 'period', legacyId, `Kỳ có ${paymentRows.length} phiếu thu.`);
      const paymentAmount = paymentRows.reduce((sum, payment) => sum + num(payment.SoTien ?? payment.amount), 0);
      if (paymentAmount !== sourcePaid) issue(issues, 'critical', 'PAYMENT_AMOUNT_MISMATCH', 'period', legacyId, `DaThu=${sourcePaid}, tổng phiếu=${paymentAmount}.`);
      if (sourcePaid !== 0 && sourcePaid !== sourceDue) issue(issues, 'critical', 'PARTIAL_PAYMENT_UNSUPPORTED', 'period', legacyId, 'Pilot không cho phép thu thiếu.');
      const frozenPaidSnapshot = sourcePaid > 0 && sourcePaid === sourceDue;
      const approvedResolution = resolutionMap.get(refHash('period', legacyId));
      const preserveSourceSnapshot = frozenPaidSnapshot || approvedResolution?.action === 'preserve-source-period';
      if ((calculation.plannedSessions !== sourceCount || calculation.amountDue !== sourceDue) && !approvedResolution) {
        if (frozenPaidSnapshot) {
          issue(issues, 'medium', 'PAID_PERIOD_FROZEN_VARIANCE', 'period', legacyId, `Giữ snapshot đã thu: source=${sourceCount} buổi/${sourceDue}, calculator=${calculation.plannedSessions} buổi/${calculation.amountDue}.`);
        } else {
          if (calculation.plannedSessions !== sourceCount) issue(issues, 'critical', 'SESSION_COUNT_MISMATCH', 'period', legacyId, `Số buổi source=${sourceCount}, target=${calculation.plannedSessions}.`);
          if (calculation.amountDue !== sourceDue) issue(issues, 'critical', 'AMOUNT_DUE_MISMATCH', 'period', legacyId, `Phải thu source=${sourceDue}, target=${calculation.amountDue}.`);
        }
      }
      if ((calculation.plannedSessions !== sourceCount || calculation.amountDue !== sourceDue) && approvedResolution) {
        issue(issues, 'low', 'APPROVED_SOURCE_PERIOD_VARIANCE', 'period', legacyId, `Owner approved source snapshot: source=${sourceCount} sessions/${sourceDue}, calculator=${calculation.plannedSessions} sessions/${calculation.amountDue}.`);
      }
      const targetPeriodId = `${mapped.targetId}_${monthKey}`;
      const payment = paymentRows[0];
      const targetPaymentId = payment ? targetId('payment', legacyPaymentId(payment)) : undefined;
      const status = sourcePaid === sourceDue && sourceDue > 0 ? 'paid' : str(raw.TrangThai || raw.status) === 'overdue' ? 'overdue' : 'unpaid';
      const targetCount = preserveSourceSnapshot ? sourceCount : calculation.plannedSessions;
      const targetDue = preserveSourceSnapshot ? sourceDue : calculation.amountDue;
      const data = {
        schemaVersion: 1, version: 1, slotId: mapped.targetId, slotNameSnapshot: mapped.slot.name, monthKey,
        startDate: preserveSourceSnapshot ? normalizeLegacyDate(raw.TuNgay || raw.startDate) : calculation.startDate,
        endDate: preserveSourceSnapshot ? normalizeLegacyDate(raw.DenNgay || raw.endDate) : calculation.endDate,
        dueDate: preserveSourceSnapshot ? normalizeLegacyDate(raw.NgayDenHan || raw.dueDate) : calculation.dueDate,
        plannedSessions: targetCount, billableSessions: targetCount,
        unitPrice: calculation.unitPrice, amountDue: targetDue, amountPaid: sourcePaid,
        balance: Math.max(targetDue - sourcePaid, 0), status, paymentId: targetPaymentId || null,
        frozen: preserveSourceSnapshot, calculationVersion: RENTAL_CALCULATION_VERSION,
        sourceFingerprint: preserveSourceSnapshot ? hash(`frozen:${legacyId}:${sourceCount}:${sourceDue}:${sourcePaid}`) : calculation.sourceFingerprint,
        ...(approvedResolution ? { migrationResolution: approvedResolution } : {}),
        migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('period', legacyId),
        computedAt: snapshot.capturedAt, createdAt: snapshot.capturedAt, updatedAt: snapshot.capturedAt,
      };
      documents.push({ path: `rentalPeriods/${targetPeriodId}`, data });
      targetPeriods.set(targetPeriodId, data);
      mappings.push({ sourceType: 'TP_Ky', sourceRefHash: refHash('period', legacyId), targetPath: `rentalPeriods/${targetPeriodId}` });
      targetTotalDue += targetDue;
      targetTotalPaid += sourcePaid;
    } catch (error) {
      issue(issues, 'critical', 'PERIOD_TRANSFORM_FAILED', 'period', legacyId, error instanceof Error ? error.message : 'Không transform được kỳ thuê.');
    }
  }

  for (const raw of rawPayments) {
    const legacyId = legacyPaymentId(raw);
    const legacyPeriod = str(raw.MaKyThueThang || raw.monthlyPeriodId);
    const sourcePeriod = rawPeriods.find(period => legacyPeriodId(period) === legacyPeriod);
    const mapped = sourcePeriod ? slotMap.get(str(sourcePeriod.MaSuatThue || sourcePeriod.slotId)) : undefined;
    const monthKey = sourcePeriod ? str(sourcePeriod.Thang || sourcePeriod.monthKey) : '';
    const targetPeriodId = mapped && monthKey ? `${mapped.targetId}_${monthKey}` : '';
    if (!legacyId || !targetPeriodId || !targetPeriods.has(targetPeriodId)) { issue(issues, 'critical', 'ORPHAN_PAYMENT', 'payment', legacyId || canonicalJson(raw), 'Phiếu thu không map được kỳ.'); continue; }
    const amount = num(raw.SoTien ?? raw.amount);
    const id = targetId('payment', legacyId);
    documents.push({ path: `rentalPayments/${id}`, data: {
      schemaVersion: 1, version: 1, receiptNumber: `RNT-MIG-${refHash('payment', legacyId).toUpperCase()}`,
      slotId: mapped!.targetId, periodId: targetPeriodId, monthKey,
      paidDate: normalizeLegacyDate(raw.NgayThu || raw.date), paidAt: snapshot.capturedAt,
      amount, method: paymentMethod(raw.HinhThuc || raw.method), transactionType: 'collection', status: 'confirmed',
      note: normalizedText(raw.GhiChu || raw.note, 'Ghi chú', 500), requestId: `migration:${snapshot.snapshotId}:${refHash('payment', legacyId)}`,
      migrationBatchId: snapshot.snapshotId, legacyRefHash: refHash('payment', legacyId), createdAt: snapshot.capturedAt, createdBy: 'migration-r1-dev',
    } });
    mappings.push({ sourceType: 'ThuThuePhong', sourceRefHash: refHash('payment', legacyId), targetPath: `rentalPayments/${id}` });
  }

  for (const month of snapshot.months) {
    const periodDocs = [...targetPeriods.values()].filter(item => item.monthKey === month.month);
    if (!periodDocs.length) continue;
    const totals = periodDocs.reduce<{ totalSessions: number; amountDue: number; amountPaid: number; balance: number }>((sum, item) => ({
      totalSessions: sum.totalSessions + num(item.plannedSessions), amountDue: sum.amountDue + num(item.amountDue),
      amountPaid: sum.amountPaid + num(item.amountPaid), balance: sum.balance + num(item.balance),
    }), { totalSessions: 0, amountDue: 0, amountPaid: 0, balance: 0 });
    documents.push({ path: `monthlySummaries/rental_${month.month}`, data: { schemaVersion: 1, domain: 'rental', monthKey: month.month, ...totals, calculationVersion: RENTAL_CALCULATION_VERSION, migrationBatchId: snapshot.snapshotId, updatedAt: snapshot.capturedAt } });
  }

  const criticalOrHigh = issues.filter(item => item.severity === 'critical' || item.severity === 'high').length;
  const moneyDifference = (targetTotalDue - sourceTotalDue) + (targetTotalPaid - sourceTotalPaid);
  const reconciliation = {
    activeSlotCount, slotCount: slotMap.size, ruleCount: [...slotMap.values()].reduce((sum, item) => sum + item.rules.length, 0),
    periodCount: targetPeriods.size, paymentCount: rawPayments.length,
    sourceTotalDue, targetTotalDue, sourceTotalPaid, targetTotalPaid, moneyDifference,
    sessionDocuments: 0 as const, criticalOrHigh, canApply: criticalOrHigh === 0 && moneyDifference === 0,
  };
  const planCore = {
    contractVersion: 'rental-migration-plan-v1' as const, transformerVersion: 'rental-transform-v1' as const,
    calculationVersion: RENTAL_CALCULATION_VERSION, snapshotId: snapshot.snapshotId, sourceChecksum: snapshot.sourceChecksum,
    generatedAt: new Date().toISOString(), documents: documents.sort((a, b) => a.path.localeCompare(b.path)), mappings, issues, reconciliation,
  };
  return { ...planCore, planHash: hash(canonicalJson({ ...planCore, generatedAt: undefined })) };
}

export function sanitizedMigrationReport(plan: RentalMigrationPlan): Record<string, unknown> {
  return {
    contractVersion: plan.contractVersion, transformerVersion: plan.transformerVersion, calculationVersion: plan.calculationVersion,
    snapshotId: plan.snapshotId, sourceChecksum: plan.sourceChecksum, planHash: plan.planHash, generatedAt: plan.generatedAt,
    targetDocumentCount: plan.documents.length, mappings: plan.mappings, issues: plan.issues, reconciliation: plan.reconciliation,
  };
}

export function buildRentalDeploymentApprovalHash(planHash: string, environment: 'dev' | 'staging', projectId: string): string {
  return hash(canonicalJson({ domain: 'rental', environment, planHash, projectId }));
}
