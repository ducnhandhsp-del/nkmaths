/* Canonical status rule for migration, verification and smoke tooling.
 * Documents imported before the status field existed are legacy confirmed;
 * draft and voided documents never represent collected cash. */
function normalizedPaymentStatus(payment) {
  return String(payment?.status ?? '').trim().toLowerCase();
}

function isConfirmedPayment(payment) {
  const status = normalizedPaymentStatus(payment);
  return status === '' || status === 'confirmed';
}

module.exports = { normalizedPaymentStatus, isConfirmedPayment };
