import { isRecord, parseApiEnvelope, type ApiEnvelope } from './common';

export const RENTAL_FIREBASE_CONTRACT = 'rental-firebase-v1' as const;

export type FirebaseRentalSchedule = {
  id: string;
  version: number;
  weekday: number;
  startTime: string;
  endTime: string;
  activeFrom: string;
};

export type FirebaseRentalSlot = {
  id: string;
  version: number;
  name: string;
  renterName: string;
  renterPhone: string;
  roomName: string;
  startDate: string;
  endDate: string;
  pricePlanId: string;
  unitPrice: number;
  airConditioning: boolean;
  status: 'active' | 'inactive' | 'ended';
  note: string;
  scheduleRuleCount: 2 | 3;
  schedules: FirebaseRentalSchedule[];
};

export type FirebaseRentalPeriod = {
  id: string;
  version: number;
  slotId: string;
  name: string;
  monthKey: string;
  startDate: string;
  endDate: string;
  dueDate: string;
  plannedSessions: number;
  unitPrice: number;
  amountDue: number;
  amountPaid: number;
  balance: number;
  status: 'unpaid' | 'paid' | 'overdue';
  paymentId?: string;
  frozen: boolean;
  sourceFingerprint: string;
};

export type FirebaseRentalPricePlan = {
  id: string;
  name: string;
  unitPrice: number;
  airConditioning: boolean;
  durationMinutes: number;
  status: 'active' | 'inactive';
  order: number;
};

export type FirebaseRentalPayment = {
  id: string;
  version: number;
  receiptNumber?: string;
  slotId?: string;
  periodId: string;
  monthKey: string;
  paidDate: string;
  amount: number;
  method: 'cash' | 'bank';
  transactionType: 'collection' | 'void';
  status: 'confirmed' | 'voided';
  note: string;
  createdAt: string;
  createdBy?: string;
};

export type FirebaseRentalMonth = {
  contractVersion: typeof RENTAL_FIREBASE_CONTRACT;
  monthKey: string;
  slots: FirebaseRentalSlot[];
  periods: FirebaseRentalPeriod[];
  payments: FirebaseRentalPayment[];
  kpis: { totalSessions: number; amountDue: number; amountPaid: number; balance: number };
  pricePlans: FirebaseRentalPricePlan[];
  generatedAt: string;
  source: 'firebase';
};

const stringField = (value: unknown, name: string): string => {
  if (typeof value !== 'string') throw new Error(`Rental contract thiếu ${name}.`);
  return value;
};
const numberField = (value: unknown, name: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Rental contract thiếu ${name}.`);
  return value;
};

function parseSchedule(value: unknown): FirebaseRentalSchedule {
  if (!isRecord(value)) throw new Error('Rental schedule không hợp lệ.');
  return {
    id: stringField(value.id, 'schedule.id'), version: numberField(value.version, 'schedule.version'),
    weekday: numberField(value.weekday, 'schedule.weekday'), startTime: stringField(value.startTime, 'schedule.startTime'),
    endTime: stringField(value.endTime, 'schedule.endTime'), activeFrom: stringField(value.activeFrom, 'schedule.activeFrom'),
  };
}

function parseSlot(value: unknown): FirebaseRentalSlot {
  if (!isRecord(value) || !Array.isArray(value.schedules)) throw new Error('Rental slot không hợp lệ.');
  const status = stringField(value.status, 'slot.status');
  if (!['active', 'inactive', 'ended'].includes(status)) throw new Error('Rental slot status không hợp lệ.');
  const scheduleRuleCount = numberField(value.scheduleRuleCount, 'slot.scheduleRuleCount');
  if (scheduleRuleCount !== 2 && scheduleRuleCount !== 3) throw new Error('Rental slot rule count không hợp lệ.');
  return {
    id: stringField(value.id, 'slot.id'), version: numberField(value.version, 'slot.version'), name: stringField(value.name, 'slot.name'),
    renterName: stringField(value.renterName, 'slot.renterName'), renterPhone: stringField(value.renterPhone, 'slot.renterPhone'),
    roomName: stringField(value.roomName, 'slot.roomName'), startDate: stringField(value.startDate, 'slot.startDate'), endDate: stringField(value.endDate, 'slot.endDate'),
    pricePlanId: stringField(value.pricePlanId, 'slot.pricePlanId'), unitPrice: numberField(value.unitPrice, 'slot.unitPrice'),
    airConditioning: value.airConditioning === true, status: status as FirebaseRentalSlot['status'], note: stringField(value.note, 'slot.note'),
    scheduleRuleCount, schedules: value.schedules.map(parseSchedule),
  };
}

function parsePeriod(value: unknown): FirebaseRentalPeriod {
  if (!isRecord(value)) throw new Error('Rental period không hợp lệ.');
  const status = stringField(value.status, 'period.status');
  if (!['unpaid', 'paid', 'overdue'].includes(status)) throw new Error('Rental period status không hợp lệ.');
  return {
    id: stringField(value.id, 'period.id'), version: numberField(value.version, 'period.version'), slotId: stringField(value.slotId, 'period.slotId'),
    name: stringField(value.name, 'period.name'), monthKey: stringField(value.monthKey, 'period.monthKey'), startDate: stringField(value.startDate, 'period.startDate'),
    endDate: stringField(value.endDate, 'period.endDate'), dueDate: stringField(value.dueDate, 'period.dueDate'), plannedSessions: numberField(value.plannedSessions, 'period.plannedSessions'),
    unitPrice: numberField(value.unitPrice, 'period.unitPrice'), amountDue: numberField(value.amountDue, 'period.amountDue'), amountPaid: numberField(value.amountPaid, 'period.amountPaid'),
    balance: numberField(value.balance, 'period.balance'), status: status as FirebaseRentalPeriod['status'],
    paymentId: typeof value.paymentId === 'string' ? value.paymentId : undefined, frozen: value.frozen === true,
    sourceFingerprint: stringField(value.sourceFingerprint, 'period.sourceFingerprint'),
  };
}

function parsePricePlan(value: unknown): FirebaseRentalPricePlan {
  if (!isRecord(value)) throw new Error('Rental price plan không hợp lệ.');
  const status = stringField(value.status, 'pricePlan.status');
  if (status !== 'active' && status !== 'inactive') throw new Error('Rental price plan status không hợp lệ.');
  return {
    id: stringField(value.id, 'pricePlan.id'), name: stringField(value.name, 'pricePlan.name'), unitPrice: numberField(value.unitPrice, 'pricePlan.unitPrice'),
    airConditioning: value.airConditioning === true, durationMinutes: numberField(value.durationMinutes, 'pricePlan.durationMinutes'),
    status, order: numberField(value.order, 'pricePlan.order'),
  };
}

function parsePayment(value: unknown): FirebaseRentalPayment {
  if (!isRecord(value)) throw new Error('Rental payment không hợp lệ.');
  const method = stringField(value.method, 'payment.method');
  const transactionType = stringField(value.transactionType, 'payment.transactionType');
  const status = stringField(value.status, 'payment.status');
  if (method !== 'cash' && method !== 'bank') throw new Error('Rental payment method không hợp lệ.');
  if (transactionType !== 'collection' && transactionType !== 'void') throw new Error('Rental payment transaction type không hợp lệ.');
  if (status !== 'confirmed' && status !== 'voided') throw new Error('Rental payment status không hợp lệ.');
  return {
    id: stringField(value.id, 'payment.id'), version: numberField(value.version, 'payment.version'),
    receiptNumber: typeof value.receiptNumber === 'string' ? value.receiptNumber : stringField(value.id, 'payment.id'),
    slotId: typeof value.slotId === 'string' ? value.slotId : '',
    periodId: stringField(value.periodId, 'payment.periodId'),
    monthKey: stringField(value.monthKey, 'payment.monthKey'), paidDate: stringField(value.paidDate, 'payment.paidDate'),
    amount: numberField(value.amount, 'payment.amount'), method, transactionType, status,
    note: stringField(value.note, 'payment.note'), createdAt: stringField(value.createdAt, 'payment.createdAt'),
    createdBy: typeof value.createdBy === 'string' ? value.createdBy : '',
  };
}

export function parseRentalMonth(value: unknown): FirebaseRentalMonth {
  if (!isRecord(value) || !Array.isArray(value.slots) || !Array.isArray(value.periods) || !Array.isArray(value.payments) || !Array.isArray(value.pricePlans) || !isRecord(value.kpis)) {
    throw new Error('Rental month contract không hợp lệ.');
  }
  if (value.contractVersion !== RENTAL_FIREBASE_CONTRACT || value.source !== 'firebase') throw new Error('Rental month contract/source không khớp.');
  return {
    contractVersion: RENTAL_FIREBASE_CONTRACT, monthKey: stringField(value.monthKey, 'monthKey'),
    slots: value.slots.map(parseSlot), periods: value.periods.map(parsePeriod), payments: value.payments.map(parsePayment), pricePlans: value.pricePlans.map(parsePricePlan),
    kpis: {
      totalSessions: numberField(value.kpis.totalSessions, 'kpis.totalSessions'), amountDue: numberField(value.kpis.amountDue, 'kpis.amountDue'),
      amountPaid: numberField(value.kpis.amountPaid, 'kpis.amountPaid'), balance: numberField(value.kpis.balance, 'kpis.balance'),
    },
    generatedAt: stringField(value.generatedAt, 'generatedAt'), source: 'firebase',
  };
}

export function parseRentalMonthEnvelope(raw: unknown): ApiEnvelope<FirebaseRentalMonth> {
  return parseApiEnvelope(raw, RENTAL_FIREBASE_CONTRACT, parseRentalMonth);
}
