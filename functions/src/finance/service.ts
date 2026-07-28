import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { parseWriteCommand } from '../shared/mutations';

export const FINANCE_WRITE_CONTRACT = 'finance-write-v1' as const;
type Row = Record<string, unknown>;
type FinanceAction = 'savePayment' | 'voidPayment' | 'saveExpense' | 'voidExpense';

const row = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const str = (value: unknown) => String(value ?? '').normalize('NFC').trim();
const id = (value: unknown, label: string) => { const result = str(value).toUpperCase(); if (!/^[A-Z0-9][A-Z0-9_-]{0,127}$/.test(result)) throw new HttpsError('invalid-argument', `${label} không hợp lệ.`); return result; };
const amount = (value: unknown) => { const result = Number(value); if (!Number.isSafeInteger(result) || result <= 0) throw new HttpsError('invalid-argument', 'Số tiền phải là số nguyên dương.'); return result; };
const date = (value: unknown) => { const raw = str(value); const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw); const iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2,'0')}-${dmy[1].padStart(2,'0')}` : /^(\d{4}-\d{2}-\d{2})/.exec(raw)?.[1] || ''; if (!iso || new Date(`${iso}T00:00:00Z`).toISOString().slice(0,10) !== iso) throw new HttpsError('invalid-argument', 'Ngày nghiệp vụ không hợp lệ.'); return iso; };
const paymentMethod = (value: unknown) => { const normalized = str(value).toLocaleLowerCase('vi'); if (['bank','chuyển khoản','chuyen khoan'].includes(normalized)) return 'bank'; if (['cash','tiền mặt','tien mat'].includes(normalized)) return 'cash'; throw new HttpsError('invalid-argument', 'Phương thức thanh toán không hợp lệ.'); };

async function versioned(transaction: Transaction, ref: FirebaseFirestore.DocumentReference, expected?: number) {
  const snap = await transaction.get(ref); const current = snap.exists ? Number(snap.get('version') || 0) : 0;
  if (expected != null && current !== expected) throw new HttpsError('aborted', 'Dữ liệu đã thay đổi, hãy tải lại.');
  return { snap, current, next: current + 1 };
}

export async function executeFinanceWrite(db: Firestore, actor: Actor, raw: unknown) {
  const input = row(raw); const action = str(input.action) as FinanceAction;
  if (!['savePayment','voidPayment','saveExpense','voidExpense'].includes(action)) throw new HttpsError('invalid-argument', 'Thao tác tài chính không hợp lệ.');
  const command = parseWriteCommand<Row>(input.command); const payload = command.payload;
  return runIdempotentCommand<Record<string, unknown>>({ db, actor, requestId: command.requestId, action: `finance.${action}`, payload, entityType: action.toLowerCase().includes('payment') ? 'payment' : 'expense', execute: async transaction => {
    const now = Timestamp.now();
    if (action === 'savePayment') {
      const paymentId = id(payload.id || payload.receiptNumber, 'Mã phiếu thu'); const studentId = id(payload.studentId, 'Mã học sinh');
      const studentSnap = await transaction.get(db.doc(`students/${studentId}`)); if (!studentSnap.exists) throw new HttpsError('not-found', 'Không tìm thấy học sinh.');
      const ref = db.doc(`payments/${paymentId}`), state = await versioned(transaction, ref, command.expectedVersion);
      if (state.snap.exists && state.snap.get('status') === 'voided') throw new HttpsError('failed-precondition', 'Phiếu thu đã hủy không thể sửa.');
      const paidDate = date(payload.paidDate || payload.date); const tuitionMonth = Number(payload.tuitionMonth || payload.thangHP); const tuitionYear = Number(payload.tuitionYear || payload.namHP);
      if (!Number.isInteger(tuitionMonth) || tuitionMonth < 1 || tuitionMonth > 12 || !Number.isInteger(tuitionYear) || tuitionYear < 2000 || tuitionYear > 2200) throw new HttpsError('invalid-argument', 'Tháng/năm học phí không hợp lệ.');
      const cycleId = str(payload.tuitionCycleId); const cycleRef = cycleId ? db.doc(`tuitionAccounts/${studentId}/cycles/${cycleId}`) : null; const cycleSnap = cycleRef ? await transaction.get(cycleRef) : null;
      if (cycleRef && !cycleSnap?.exists) throw new HttpsError('not-found', 'Không tìm thấy chu kỳ học phí.');
      if (cycleSnap?.get('paymentId') && cycleSnap.get('paymentId') !== paymentId && cycleSnap.get('status') === 'paid') throw new HttpsError('already-exists', 'Chu kỳ học phí đã có phiếu thu khác.');
      const accountRef = db.doc(`tuitionAccounts/${studentId}`); const accountSnap = cycleRef ? await transaction.get(accountRef) : null; const classId=str(payload.classId)||str(cycleSnap?.get('classId')); const classSnap=classId?await transaction.get(db.doc(`classes/${classId}`)):null; const teacherId=str(payload.teacherId)||str(classSnap?.get('teacherId'));
      const paidAmount = amount(payload.amount);
      const cycleAmountDue = cycleSnap?.exists ? Number(cycleSnap.get('amountDue') || 0) : 0;
      if (cycleSnap?.exists && (!Number.isSafeInteger(cycleAmountDue) || cycleAmountDue <= 0 || paidAmount !== cycleAmountDue)) throw new HttpsError('failed-precondition', 'Phiếu thu phải bằng đúng số tiền của chu kỳ học phí.');
      const doc = { schemaVersion: 1, version: state.next, receiptNumber: str(payload.receiptNumber) || paymentId, studentId, classId, teacherId, tuitionCycleId: cycleId || null, paidDate, paidAt: now, tuitionMonth, tuitionYear, amount: paidAmount, method: paymentMethod(payload.method), payerName: str(payload.payerName), collectorName: str(payload.collectorName), status: 'confirmed', note: str(payload.note), createdAt: state.snap.exists ? state.snap.get('createdAt') : now, createdBy: state.snap.exists ? state.snap.get('createdBy') : actor.uid, updatedAt: now, updatedBy: actor.uid };
      transaction.set(ref, doc);
      if (cycleRef && cycleSnap) { const due = Number(cycleSnap.get('amountDue') || 0); transaction.update(cycleRef, { status: 'paid', paymentId, actualPaidAmount: paidAmount, paidAt: now, version: Number(cycleSnap.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid }); if (accountSnap?.exists) transaction.update(accountRef, { outstandingAmount: Math.max(0, Number(accountSnap.get('outstandingAmount') || 0) - due), collectibleCycleCount: Math.max(0, Number(accountSnap.get('collectibleCycleCount') || 0) - 1), status: Math.max(0, Number(accountSnap.get('outstandingAmount') || 0) - due) === 0 ? 'not_due' : accountSnap.get('status'), version: Number(accountSnap.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid }); }
      return { entityId: paymentId, result: { id: paymentId, version: state.next, status: 'confirmed' }, audit: { changedFields: Object.keys(doc), previousVersion: state.current, nextVersion: state.next, before: state.snap.data(), after: doc } };
    }
    if (action === 'voidPayment') {
      if (!command.reason) throw new HttpsError('invalid-argument', 'Hủy phiếu thu phải có lý do.'); const paymentId = id(payload.id, 'Mã phiếu thu'); const ref = db.doc(`payments/${paymentId}`), state = await versioned(transaction, ref, command.expectedVersion); if (!state.snap.exists) throw new HttpsError('not-found', 'Không tìm thấy phiếu thu.'); if (state.snap.get('status') === 'voided') throw new HttpsError('failed-precondition', 'Phiếu thu đã hủy.');
      const studentId = str(state.snap.get('studentId')), cycleId = str(state.snap.get('tuitionCycleId')); const cycleRef = cycleId ? db.doc(`tuitionAccounts/${studentId}/cycles/${cycleId}`) : null; const cycleSnap = cycleRef ? await transaction.get(cycleRef) : null; const accountRef = db.doc(`tuitionAccounts/${studentId}`); const accountSnap = cycleRef ? await transaction.get(accountRef) : null;
      transaction.update(ref, { status: 'voided', voidReason: command.reason, voidedAt: now, voidedBy: actor.uid, version: state.next, updatedAt: now, updatedBy: actor.uid });
      if (cycleRef && cycleSnap?.exists && cycleSnap.get('paymentId') === paymentId) { const due = Number(cycleSnap.get('amountDue') || 0); transaction.update(cycleRef, { status: 'due', paymentId: null, actualPaidAmount: 0, paidAt: null, version: Number(cycleSnap.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid }); if (accountSnap?.exists) transaction.update(accountRef, { outstandingAmount: Number(accountSnap.get('outstandingAmount') || 0) + due, collectibleCycleCount: Number(accountSnap.get('collectibleCycleCount') || 0) + 1, status: 'due', version: Number(accountSnap.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid }); }
      return { entityId: paymentId, result: { id: paymentId, version: state.next, status: 'voided' }, audit: { changedFields: ['status','voidReason'], previousVersion: state.current, nextVersion: state.next, reason: command.reason } };
    }
    const expenseId = id(payload.id || payload.voucherNumber, 'Mã phiếu chi'); const ref = db.doc(`expenses/${expenseId}`), state = await versioned(transaction, ref, command.expectedVersion);
    if (action === 'voidExpense') { if (!state.snap.exists) throw new HttpsError('not-found', 'Không tìm thấy phiếu chi.'); if (!command.reason) throw new HttpsError('invalid-argument', 'Hủy phiếu chi phải có lý do.'); transaction.update(ref, { status: 'voided', voidReason: command.reason, voidedAt: now, voidedBy: actor.uid, version: state.next, updatedAt: now, updatedBy: actor.uid }); return { entityId: expenseId, result: { id: expenseId, version: state.next, status: 'voided' }, audit: { changedFields: ['status','voidReason'], previousVersion: state.current, nextVersion: state.next, reason: command.reason } }; }
    if (state.snap.exists && state.snap.get('status') === 'voided') throw new HttpsError('failed-precondition', 'Phiếu chi đã hủy không thể sửa.'); const expenseDate = date(payload.expenseDate || payload.date); const category = str(payload.category); if (!category) throw new HttpsError('invalid-argument', 'Nhóm chi là bắt buộc.'); const doc = { schemaVersion: 1, version: state.next, voucherNumber: str(payload.voucherNumber) || expenseId, expenseDate, expenseAt: now, spenderName: str(payload.spenderName), category, amount: amount(payload.amount), content: str(payload.content), classId: str(payload.classId), teacherId: str(payload.teacherId), status: 'confirmed', note: str(payload.note), createdAt: state.snap.exists ? state.snap.get('createdAt') : now, createdBy: state.snap.exists ? state.snap.get('createdBy') : actor.uid, updatedAt: now, updatedBy: actor.uid }; transaction.set(ref, doc); return { entityId: expenseId, result: { id: expenseId, version: state.next, status: 'confirmed' }, audit: { changedFields: Object.keys(doc), previousVersion: state.current, nextVersion: state.next, before: state.snap.data(), after: doc } };
  }});
}
