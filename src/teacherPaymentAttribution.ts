import type { Payment, Student } from './types';

// Historical links are authoritative. Fall back only when the stronger link is absent.
export function paymentAssignedToTeacher(payment: Payment, teacherId: string, classIds: Set<string>, student?: Student, legacyNameMatches = false) {
  const linkedTeacher = String(payment.teacherId || '').trim();
  if (linkedTeacher) return linkedTeacher.toUpperCase() === teacherId.trim().toUpperCase();
  const receiptClass = String(payment.maLop || '').trim();
  if (receiptClass) return classIds.has(receiptClass);
  const currentClass = String(student?.classId || '').trim();
  if (currentClass) return classIds.has(currentClass);
  return legacyNameMatches;
}
