import { Timestamp, type Firestore } from 'firebase-admin/firestore';

import { reconcileRentalMonth } from './service';

export type RentalIntegrityMonthResult = {
  monthKey: string;
  ok: boolean;
  issueCount: number;
  amountDue: number;
  amountPaid: number;
  balance: number;
};

export type RentalIntegritySweepResult = {
  contractVersion: 'rental-integrity-sweep-v1';
  ok: boolean;
  checkedAt: string;
  monthCount: number;
  driftMonthCount: number;
  months: RentalIntegrityMonthResult[];
};

export async function runRentalIntegritySweep(db: Firestore, checkedAt = new Date().toISOString()): Promise<RentalIntegritySweepResult> {
  const routingSnapshot = await db.doc('settings/backendRouting').get();
  const routing = routingSnapshot.data() || {};
  const domains = routing.domains && typeof routing.domains === 'object' ? routing.domains as Record<string, unknown> : {};
  const rental = domains.rental && typeof domains.rental === 'object' ? domains.rental as Record<string, unknown> : {};
  if (!routingSnapshot.exists || rental.readSource !== 'firebase') throw new Error('Rental integrity sweep chỉ chạy khi Firebase là nguồn đọc đã duyệt.');

  const summaries = await db.collection('monthlySummaries').where('domain', '==', 'rental').limit(24).get();
  const monthKeys = summaries.docs.map(document => String(document.get('monthKey') || '')).filter(month => /^\d{4}-\d{2}$/.test(month)).sort();
  if (!monthKeys.length) throw new Error('Rental integrity sweep không tìm thấy tháng cần kiểm tra.');

  const months: RentalIntegrityMonthResult[] = [];
  for (const monthKey of monthKeys) {
    const reconciliation = await reconcileRentalMonth(db, { requestId: crypto.randomUUID(), monthKey });
    const issues = Array.isArray(reconciliation.issues) ? reconciliation.issues : [];
    const totals = reconciliation.totals && typeof reconciliation.totals === 'object' ? reconciliation.totals as Record<string, unknown> : {};
    months.push({
      monthKey,
      ok: reconciliation.ok === true,
      issueCount: issues.length,
      amountDue: Number(totals.amountDue || 0),
      amountPaid: Number(totals.amountPaid || 0),
      balance: Number(totals.balance || 0),
    });
  }
  const result: RentalIntegritySweepResult = {
    contractVersion: 'rental-integrity-sweep-v1',
    ok: months.every(month => month.ok),
    checkedAt,
    monthCount: months.length,
    driftMonthCount: months.filter(month => !month.ok).length,
    months,
  };
  await db.doc('systemHealth/rentalIntegrity').set({
    ...result,
    checkedAt: Timestamp.fromDate(new Date(checkedAt)),
    updatedAt: Timestamp.now(),
  });
  return result;
}
