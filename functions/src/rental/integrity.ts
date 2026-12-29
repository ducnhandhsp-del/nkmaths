import { FieldPath, Timestamp, type Firestore, type Query, type QueryDocumentSnapshot } from 'firebase-admin/firestore';

import { reconcileRentalMonth } from './service';

export type RentalIntegrityMonthResult = {
  monthKey: string;
  ok: boolean;
  issueCount: number;
  issues?: Array<{ code: string; slotId?: string; ruleId?: string; periodId?: string; field?: string }>;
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

async function readMonths(query: Query): Promise<Set<string>> {
  const keys = new Set<string>();
  let cursor: QueryDocumentSnapshot | undefined;
  const ordered = query.orderBy(FieldPath.documentId()).select('monthKey').limit(100);
  while (true) {
    const page = await (cursor ? ordered.startAfter(cursor) : ordered).get();
    for (const doc of page.docs) {
      const month = String(doc.get('monthKey') || '');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('INVALID_RENTAL_MONTH:' + doc.id);
      keys.add(month);
    }
    if (page.size < 100) return keys;
    cursor = page.docs[page.size - 1];
  }
}

export async function runRentalIntegritySweep(db: Firestore, checkedAt = new Date().toISOString()): Promise<RentalIntegritySweepResult> {
  const routingSnapshot = await db.doc('settings/backendRouting').get();
  const routing = routingSnapshot.data() || {};
  const domains = routing.domains && typeof routing.domains === 'object' ? routing.domains as Record<string, unknown> : {};
  const rental = domains.rental && typeof domains.rental === 'object' ? domains.rental as Record<string, unknown> : {};
  if (!routingSnapshot.exists || rental.readSource !== 'firebase') throw new Error('Rental integrity sweep chỉ chạy khi Firebase là nguồn đọc đã duyệt.');

  const [summaries, periods, payments] = await Promise.all([
    readMonths(db.collection('monthlySummaries').where('domain', '==', 'rental')),
    readMonths(db.collection('rentalPeriods')),
    readMonths(db.collection('rentalPayments')),
  ]);
  const monthKeys = [...new Set([...summaries, ...periods, ...payments])].sort();
  if (!monthKeys.length) throw new Error('Rental integrity sweep không tìm thấy tháng cần kiểm tra.');

  const months: RentalIntegrityMonthResult[] = [];
  for (const monthKey of monthKeys) {
    let reconciliation: Record<string, unknown>;
    try {
      reconciliation = await reconcileRentalMonth(db, { requestId: crypto.randomUUID(), monthKey });
    } catch (error) {
      console.error('RENTAL_MONTH_FAILED', monthKey, error instanceof Error ? error.message : 'unknown');
      reconciliation = { ok: false, issues: [{ code: 'MONTH_CHECK_FAILED' }] };
    }
    const issues: NonNullable<RentalIntegrityMonthResult['issues']> = Array.isArray(reconciliation.issues)
      ? reconciliation.issues.map(item => ({
        code: String(item.code),
        ...(item.slotId ? { slotId: item.slotId } : {}),
        ...(item.ruleId ? { ruleId: item.ruleId } : {}),
        ...(item.periodId ? { periodId: item.periodId } : {}),
        ...(item.field ? { field: item.field } : {}),
      })) : [];
    if (!summaries.has(monthKey) && !issues.some(issue => issue.code === 'MISSING_SUMMARY')) issues.push({ code: 'MISSING_SUMMARY' });
    if (!periods.has(monthKey)) issues.push({ code: 'MISSING_PERIOD_MONTH' });
    if (issues.length) console.warn('RENTAL_MONTH_DRIFT', monthKey, JSON.stringify(issues));
    const totals = reconciliation.totals && typeof reconciliation.totals === 'object' ? reconciliation.totals as Record<string, unknown> : {};
    months.push({
      monthKey,
      ok: reconciliation.ok === true && issues.length === 0,
      issues: issues.slice(0, 20),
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
