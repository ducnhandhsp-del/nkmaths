import { getAdminFirestore } from '../../../firebase/firestore';
import { doc, getDocFromServer } from 'firebase/firestore';
import type { TuitionPeriodRecord } from '../../../types';

/** A historical reporting balance is never an instruction to collect again. */
export async function readCollectibleTuitionPeriod(studentId: string, periodId: string): Promise<TuitionPeriodRecord> {
  const db = await getAdminFirestore();
  const snapshot = await getDocFromServer(doc(db, 'tuitionAccounts', studentId, 'periods', periodId));
  if (!snapshot.exists()) throw new Error('Không tìm thấy kỳ học phí. Vui lòng tải lại dữ liệu.');
  const data = snapshot.data();
  const balance = Math.max(0, Number(data.balance));
  if (!Number.isFinite(balance) || balance <= 0) throw new Error('Kỳ này không còn khoản cần thu. Vui lòng tải lại để xem phiếu liên quan.');
  if (!['unpaid', 'partial', 'overdue'].includes(data.status)) throw new Error('Kỳ này chưa đủ điều kiện thu. Vui lòng kiểm tra lại.');
  if (data.studentId && data.studentId !== studentId) throw new Error('Liên kết học sinh của kỳ không hợp lệ.');
  return { ...data, id: snapshot.id, studentId, balance } as TuitionPeriodRecord;
}
