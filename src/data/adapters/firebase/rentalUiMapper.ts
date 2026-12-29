import { formatDate } from '../../../helpers';
import type { RentalMonthlyPeriod, RentalPayment, RentalPricePlan, RentalSlot } from '../../../../legacy/room-rental/types';
import type { FirebaseRentalMonth } from '../../contracts/rental';

export type RentalUiSnapshot = {
  month: string;
  slots: RentalSlot[];
  monthlyPeriods: RentalMonthlyPeriod[];
  payments: RentalPayment[];
  pricePlans: RentalPricePlan[];
  cachedAt: number;
};

const weeklyRule = (slot: FirebaseRentalMonth['slots'][number]): string => slot.schedules
  .map(rule => `T${rule.weekday + 1} ${rule.startTime}-${rule.endTime}`)
  .join('; ');

export function mapFirebaseRentalMonthToUi(month: FirebaseRentalMonth, cachedAt = Date.now()): RentalUiSnapshot {
  return {
    month: month.monthKey,
    slots: month.slots.map(slot => ({
      id: slot.id,
      version: slot.version,
      name: slot.name,
      customerId: '',
      renterName: slot.renterName,
      renterPhone: slot.renterPhone,
      roomName: slot.roomName,
      startDate: formatDate(slot.startDate),
      endDate: formatDate(slot.endDate),
      weeklyRule: weeklyRule(slot),
      weeklySessions: slot.schedules.length,
      unitPrice: slot.unitPrice,
      status: slot.status === 'inactive' ? 'paused' : slot.status,
      note: slot.note,
    })),
    monthlyPeriods: month.periods.map(period => ({
      id: period.id,
      version: period.version,
      slotId: period.slotId,
      name: period.name,
      startDate: formatDate(period.startDate),
      endDate: formatDate(period.endDate),
      plannedSessions: period.plannedSessions,
      completedSessions: 0,
      absentSessions: 0,
      makeupSessions: 0,
      unitPrice: period.unitPrice,
      estimate: period.amountDue,
      due: period.amountDue,
      paid: period.amountPaid,
      balance: period.balance,
      status: period.status,
      monthKey: period.monthKey,
      lastSessionDate: formatDate(period.dueDate),
    })),
    payments: month.payments
      .filter(payment => payment.status === 'confirmed')
      .map(payment => ({
        id: payment.id,
        version: payment.version,
        receiptNumber: payment.receiptNumber,
        slotId: payment.slotId,
        bookingId: '',
        monthlyPeriodId: payment.periodId,
        date: formatDate(payment.paidDate),
        amount: payment.amount,
        transactionType: 'collection',
        method: payment.method,
        note: payment.note,
        createdAt: payment.createdAt,
        createdBy: payment.createdBy,
      })),
    pricePlans: month.pricePlans.map(plan => ({
      id: plan.id,
      name: plan.name,
      amount: plan.unitPrice,
      durationMinutes: plan.durationMinutes,
      airConditioning: plan.airConditioning,
      status: plan.status,
      order: plan.order,
      note: '',
    })),
    cachedAt,
  };
}
