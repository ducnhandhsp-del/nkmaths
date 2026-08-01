import assert from 'node:assert/strict';
import test from 'node:test';

import { monthEndRequestId, previousLocalMonthKey } from './monthEnd';

test('resolves the previous month in the business timezone', () => {
  assert.equal(previousLocalMonthKey(new Date('2026-07-31T17:10:00.000Z')), '2026-07');
  assert.equal(previousLocalMonthKey(new Date('2026-01-31T17:10:00.000Z')), '2026-01');
});

test('creates a stable UUID-shaped request id per month', () => {
  assert.match(monthEndRequestId('2026-07'), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(monthEndRequestId('2026-07'), monthEndRequestId('2026-07'));
  assert.notEqual(monthEndRequestId('2026-07'), monthEndRequestId('2026-08'));
});
