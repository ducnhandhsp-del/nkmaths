const assert = require('node:assert/strict');
const test = require('node:test');
const { isConfirmedPayment } = require('../scripts/tuitionPaymentStatus.cjs');

test('only confirmed or legacy status-less payments contribute to cash', () => {
  assert.equal(isConfirmedPayment({ status: 'confirmed' }), true);
  assert.equal(isConfirmedPayment({}), true);
  assert.equal(isConfirmedPayment({ status: ' draft ' }), false);
  assert.equal(isConfirmedPayment({ status: 'voided' }), false);
  assert.equal(isConfirmedPayment({ status: 'cancelled' }), false);
});
