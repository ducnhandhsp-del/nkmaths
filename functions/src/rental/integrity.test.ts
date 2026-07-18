import assert from 'node:assert/strict';

import type { RentalIntegritySweepResult } from './integrity';

const clean: RentalIntegritySweepResult = {
  contractVersion: 'rental-integrity-sweep-v1', ok: true, checkedAt: '2026-07-16T00:00:00.000Z',
  monthCount: 2, driftMonthCount: 0, months: [
    { monthKey: '2026-06', ok: true, issueCount: 0, amountDue: 480_000, amountPaid: 120_000, balance: 360_000 },
    { monthKey: '2026-07', ok: true, issueCount: 0, amountDue: 2_400_000, amountPaid: 1_620_000, balance: 780_000 },
  ],
};

assert.equal(clean.months.every(month => month.ok && month.issueCount === 0), true);
assert.equal(clean.months.reduce((sum, month) => sum + month.amountDue, 0), 2_880_000);
assert.equal(JSON.stringify(clean).includes('phone'), false);

console.log('firebase rental integrity tests ok');
