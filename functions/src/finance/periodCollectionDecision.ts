import { HttpsError } from 'firebase-functions/v2/https';

/** No new persisted schema: decisions use the existing versioned period adjustment ledger. */
export function collectionDecisionAmount(decision: string, period: Record<string, unknown>, previousAmount?: number): number {
  if (!['waive', 'restore'].includes(decision)) throw new HttpsError('invalid-argument', 'Lựa chọn thu học phí không hợp lệ.');
  if (period.status === 'cancelled') throw new HttpsError('failed-precondition', 'Kỳ đã hủy không thể thay đổi khoản thu.');
  if (Number(period.amountPaid || 0) !== 0 || Number(period.refundedAmount || 0) !== 0) throw new HttpsError('failed-precondition', 'Kỳ đã có thu hoặc hoàn tiền; cần xử lý chứng từ trước.');
  if (decision === 'waive') {
    if (period.status === 'waived' || Number(period.amountDue) <= 0) throw new HttpsError('failed-precondition', 'Kỳ này đã không thu.');
    return 0;
  }
  if (period.status !== 'waived' || Number(period.amountDue) !== 0 || !Number.isSafeInteger(previousAmount) || Number(previousAmount) <= 0) throw new HttpsError('failed-precondition', 'Chưa đủ lịch sử để khôi phục mức thu.');
  return Number(previousAmount);
}
