import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Actor } from '../shared/contracts';
import { parseWriteCommand } from '../shared/mutations';
import { requireCapability } from '../shared/permissions';
import { runIdempotentCommand } from '../shared/idempotency';
import { hasConfirmedTuitionDebt, tuitionReviewSnapshot } from './tuitionReviewState';

export async function executeTuitionAccountReview(db: Firestore, actor: Actor, raw: Record<string, unknown>) {
  requireCapability(actor, 'finance.adjust');
  const command = parseWriteCommand<Record<string, unknown>>(raw.command);
  const { studentId, decision, snapshotKey } = command.payload;
  if (!/^[A-Z0-9_-]{1,128}$/.test(String(studentId)) || !['checked', 'open'].includes(String(decision))
    || typeof snapshotKey !== 'string' || command.expectedVersion == null) throw new HttpsError('invalid-argument', 'Tải lại hồ sơ để xác nhận kiểm tra.');
  return runIdempotentCommand({ db, actor, requestId: command.requestId, action: 'finance.setTuitionAccountReview',
    entityType: 'tuitionAccount', payload: { ...command.payload, expectedVersion: command.expectedVersion },
    execute: async transaction => {
      const ref = db.doc(`tuitionAccounts/${studentId}`);
      const [account, student, periods, agreements, payments, checker] = await Promise.all([
        transaction.get(ref), transaction.get(db.doc(`students/${studentId}`)),
        transaction.get(db.collection(`tuitionAccounts/${studentId}/periods`)),
        transaction.get(db.collection('tuitionAgreements').where('studentId', '==', studentId)),
        transaction.get(db.collection('payments').where('studentId', '==', studentId)),
        transaction.get(db.doc(`users/${actor.uid}`)),
      ]);
      if (!student.exists) throw new HttpsError('not-found', 'Không tìm thấy học sinh.');
      const rows = (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => docs.map(item => ({ ...item.data(), id: item.id }));
      const currentKey = tuitionReviewSnapshot({ ...student.data(), id: student.id }, rows(periods.docs), rows(agreements.docs), rows(payments.docs));
      const before = account.get('review') || {};
      if (Number(before.version || 1) !== command.expectedVersion || currentKey !== snapshotKey) throw new HttpsError('aborted', 'Hồ sơ đã thay đổi. Tải lại để kiểm tra.');
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      if (decision === 'checked' && hasConfirmedTuitionDebt(rows(periods.docs), today, student.data(), rows(agreements.docs))) throw new HttpsError('failed-precondition', 'Vẫn có khoản cần thu. Hãy xử lý từng kỳ trước.');
      const review = { status: decision, snapshotKey: currentKey, version: Number(before.version || 1) + 1, checkedBy: actor.uid,
        checkedByName: String(checker.get('displayName') || checker.get('name') || checker.get('email') || 'Quản trị viên'), checkedAt: Timestamp.now() };
      transaction.set(ref, { ...(!account.exists ? { studentId } : {}), review }, { merge: true });
      return { entityId: String(studentId), result: { id: studentId, reviewVersion: review.version }, audit: { before, after: review, changedFields: ['review'] } };
    },
  });
}
