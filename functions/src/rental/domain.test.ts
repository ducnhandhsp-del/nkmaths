import assert from 'node:assert/strict';

import {
  calculateRentalPeriod,
  findRuleConflict,
  normalizeLegacyDate,
  parseLegacyWeeklyRule,
  rulesConflict,
  type RentalScheduleRule,
  type RentalSlotCore,
} from './domain';

const slot = (id: string, name: string, startDate: string, endDate: string, unitPrice = 60_000): RentalSlotCore => ({
  id, name, startDate, endDate, unitPrice, version: 1, status: 'active',
});

const fixtures = [
  { slot: slot('van-6', 'Văn 6', '2026-06-23', '2027-05-31'), rule: 'T3 09:15-10:45; T7 09:15-10:45', june: 3, july: 8 },
  { slot: slot('van-10', 'Văn 10', '2026-07-06', '2027-05-31'), rule: 'T2 13:30-15:00; T7 15:30-17:00', june: 0, july: 7 },
  { slot: slot('van-9', 'Văn 9', '2026-07-07', '2027-05-31'), rule: 'T3 07:30-09:00; T4 13:30-15:00; T5 07:30-09:00', june: 0, july: 12 },
  { slot: slot('hoa-12', 'Hóa 12', '2026-07-04', '2027-05-31'), rule: 'T3 19:30-21:00; T5 19:30-21:00; T7 13:45-15:15', june: 0, july: 12 },
];

let julySessions = 0;
let julyDue = 0;
for (const fixture of fixtures) {
  const rules = parseLegacyWeeklyRule(fixture.rule, fixture.slot.startDate);
  const june = calculateRentalPeriod({ slot: fixture.slot, rules, monthKey: '2026-06', today: '2026-06-01' });
  const july = calculateRentalPeriod({ slot: fixture.slot, rules, monthKey: '2026-07', today: '2026-07-01' });
  assert.equal(june?.plannedSessions || 0, fixture.june, `${fixture.slot.name} June count`);
  assert.equal(july?.plannedSessions || 0, fixture.july, `${fixture.slot.name} July count`);
  julySessions += july?.plannedSessions || 0;
  julyDue += july?.amountDue || 0;
}
assert.equal(julySessions, 39);
assert.equal(julyDue, 2_340_000);

const tuesdayMorning = parseLegacyWeeklyRule('T3 09:15-10:45', '2026-06-01')[0];
const overlapping: RentalScheduleRule = { ...tuesdayMorning, id: 'overlap', startTime: '10:30', endTime: '11:30' };
const adjacent: RentalScheduleRule = { ...tuesdayMorning, id: 'adjacent', startTime: '10:45', endTime: '12:00' };
assert.equal(rulesConflict(tuesdayMorning, overlapping), true);
assert.equal(rulesConflict(tuesdayMorning, adjacent), false);
const shortWindow = { ...overlapping, activeFrom: '2026-06-03', activeTo: '2026-06-08' };
assert.equal(rulesConflict(tuesdayMorning, shortWindow), false, 'Wed–Mon contains no Tuesday');
assert.equal(rulesConflict(tuesdayMorning, { ...shortWindow, activeTo: '2026-06-09' }), true, 'last service date counts');
assert.equal(rulesConflict(tuesdayMorning, { ...adjacent, startTime: '10:44' }), true, 'one minute overlap');
assert.deepEqual(findRuleConflict([overlapping], [{ slotId: 'other', slotName: 'Other', status: 'active', rules: [tuesdayMorning] }]), {
  slotId: 'other', slotName: 'Other', candidateRuleId: 'overlap', existingRuleId: 'rule-1',
});

const paid = calculateRentalPeriod({
  slot: fixtures[0].slot,
  rules: parseLegacyWeeklyRule(fixtures[0].rule, fixtures[0].slot.startDate),
  monthKey: '2026-07',
  today: '2026-08-01',
  frozen: {
    startDate: '2026-07-01', endDate: '2026-07-31', dueDate: '2026-07-28', plannedSessions: 8,
    billableSessions: 8, unitPrice: 60_000, amountDue: 480_000, amountPaid: 480_000, balance: 0,
    status: 'paid', paymentId: 'payment-1', sourceFingerprint: 'frozen-fingerprint',
  },
});
assert.equal(paid?.frozen, true);
assert.equal(paid?.amountDue, 480_000);
assert.equal(paid?.sourceFingerprint, 'frozen-fingerprint');
assert.equal(normalizeLegacyDate('23/06/2026'), '2026-06-23');
assert.equal(normalizeLegacyDate('2026-07-13T17:00:00.000Z'), '2026-07-14');
assert.deepEqual(parseLegacyWeeklyRule('T3,T5 07:30-09:00', '2026-07-01').map(rule => rule.weekday), [2, 4]);

console.log('firebase rental domain tests ok');
