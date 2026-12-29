import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { mapFirebaseRentalMonthToUi } from '../../../src/data/adapters/firebase/rentalUiMapper';
import { parseRentalMonth, type FirebaseRentalMonth } from '../../../src/data/contracts/rental';

const firebaseMonth: FirebaseRentalMonth = {
  contractVersion: 'rental-firebase-v1',
  monthKey: '2026-07',
  slots: [{
    id: 'slot-1', version: 1, name: 'Hóa 12', renterName: 'Fixture', renterPhone: '0900000000',
    roomName: 'Phòng học', startDate: '2026-06-14', endDate: '2027-05-31', pricePlanId: 'standard-90',
    unitPrice: 60_000, airConditioning: false, status: 'active', note: '', scheduleRuleCount: 3,
    schedules: [
      { id: 'rule-1', version: 1, weekday: 2, startTime: '19:30', endTime: '21:00', activeFrom: '2026-06-14' },
      { id: 'rule-2', version: 1, weekday: 4, startTime: '19:30', endTime: '21:00', activeFrom: '2026-06-14' },
      { id: 'rule-3', version: 1, weekday: 6, startTime: '13:45', endTime: '15:15', activeFrom: '2026-06-14' },
    ],
  }],
  periods: [{
    id: 'slot-1_2026-07', version: 1, slotId: 'slot-1', name: 'Hóa 12', monthKey: '2026-07',
    startDate: '2026-07-01', endDate: '2026-07-31', dueDate: '2026-07-30', plannedSessions: 13,
    unitPrice: 60_000, amountDue: 780_000, amountPaid: 780_000, balance: 0, status: 'paid',
    paymentId: 'payment-1', frozen: true, sourceFingerprint: 'fixture',
  }],
  payments: [{
    id: 'payment-1', version: 1, periodId: 'slot-1_2026-07', monthKey: '2026-07', paidDate: '2026-07-16',
    amount: 780_000, method: 'bank', transactionType: 'collection', status: 'confirmed', note: '',
    createdAt: '2026-07-16T00:00:00.000Z',
  }],
  kpis: { totalSessions: 13, amountDue: 780_000, amountPaid: 780_000, balance: 0 },
  pricePlans: [{ id: 'standard-90', name: '90 phút - không điều hòa', unitPrice: 60_000, airConditioning: false, durationMinutes: 90, status: 'active', order: 1 }],
  generatedAt: '2026-07-16T00:00:00.000Z', source: 'firebase',
};

const parsed = parseRentalMonth(firebaseMonth);
const ui = mapFirebaseRentalMonthToUi(parsed, 123);

assert.equal(ui.month, '2026-07');
assert.equal(ui.cachedAt, 123);
assert.equal(ui.slots[0].weeklyRule, 'T3 19:30-21:00; T5 19:30-21:00; T7 13:45-15:15');
assert.equal(ui.slots[0].startDate, '14/06/2026');
assert.equal(ui.monthlyPeriods[0].plannedSessions, firebaseMonth.kpis.totalSessions);
assert.equal(ui.monthlyPeriods[0].due, firebaseMonth.kpis.amountDue);
assert.equal(ui.monthlyPeriods[0].paid, firebaseMonth.kpis.amountPaid);
assert.equal(ui.monthlyPeriods[0].balance, firebaseMonth.kpis.balance);
assert.equal(ui.payments[0].monthlyPeriodId, ui.monthlyPeriods[0].id);
assert.equal(ui.payments[0].amount, ui.monthlyPeriods[0].paid);
assert.equal(ui.pricePlans[0].amount, ui.slots[0].unitPrice);

const rentalUiSource = readFileSync(new URL('../../../legacy/room-rental/RoomRentalTab.tsx', import.meta.url), 'utf8');
assert.match(rentalUiSource, /RentalReceiptImageTemplate/, 'rental receipt uses a dedicated export template');
assert.match(rentalUiSource, /Lưu ảnh biên lai/, 'rental receipt exposes the PNG save action');
assert.doesNotMatch(rentalUiSource, /window\.print\(\)|Tải PDF|In biên lai/, 'rental receipt no longer exposes misleading print/PDF actions');
console.log('firebase rental UI parity tests ok');
