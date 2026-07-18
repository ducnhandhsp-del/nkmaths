import { createHash } from 'node:crypto';

import { Timestamp, type DocumentData, type Firestore } from 'firebase-admin/firestore';

import { buildRentalMigrationPlan, type GasRentalSnapshot, type RentalMigrationResolution } from './migrationPlan';

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type RentalObservationReport = {
  contractVersion: 'rental-observation-report-v1';
  projectId: string;
  snapshotId: string;
  sourceChecksum: string;
  checkedAt: string;
  checked: number;
  matched: number;
  mismatches: Array<{ path: string; code: 'MISSING' | 'CONTENT_MISMATCH' | 'EXTRA' }>;
  sourceTotalDue: number;
  firebaseTotalDue: number;
  sourceTotalPaid: number;
  firebaseTotalPaid: number;
  moneyDifference: number;
  criticalOrHigh: number;
  verified: boolean;
};

const OBSERVATION_METADATA = new Set([
  'migrationBatchId', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy',
  'computedAt', 'paidAt', 'requestId', 'migrationResolution',
]);

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function normalizeRentalObservationValue(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('base64');
  if (Array.isArray(value)) return value.map(normalizeRentalObservationValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !OBSERVATION_METADATA.has(key))
      .map(([key, item]) => [key, normalizeRentalObservationValue(item)]));
  }
  return value;
}

function monthsBetween(from: string, to: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to) || from > to) throw new Error('Khoảng tháng quan sát không hợp lệ.');
  const months: string[] = [];
  for (let cursor = from; cursor <= to;) {
    months.push(cursor);
    const [year, month] = cursor.split('-').map(Number);
    const next = new Date(Date.UTC(year, month, 1));
    cursor = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  return months;
}

export async function captureGasRentalObservation(
  scriptUrl: string,
  adminToken: string,
  from: string,
  to: string,
  fetchImpl: FetchLike = fetch,
): Promise<GasRentalSnapshot> {
  if (!scriptUrl.startsWith('https://script.google.com/macros/s/')) throw new Error('GAS URL quan sát không hợp lệ.');
  if (!adminToken) throw new Error('Thiếu GAS admin token cho quan sát.');
  const monthKeys = monthsBetween(from, to);
  const months: GasRentalSnapshot['months'] = [];
  for (let offset = 0; offset < monthKeys.length; offset += 3) {
    const batch = await Promise.all(monthKeys.slice(offset, offset + 3).map(async month => {
      const response = await fetchImpl(scriptUrl, {
        method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'getRoomRental', month, adminToken }),
      });
      if (!response.ok) throw new Error(`GAS observation HTTP ${response.status} ở tháng ${month}.`);
      const data = await response.json() as Record<string, unknown>;
      if (data.ok !== true || data.contractVersion !== '5.0-calendar-month') throw new Error(`GAS observation contract không hợp lệ ở tháng ${month}.`);
      if (!Array.isArray(data.slots) || !Array.isArray(data.monthlyPeriods) || !Array.isArray(data.payments) || !Array.isArray(data.pricePlans)) {
        throw new Error(`GAS observation thiếu dữ liệu ở tháng ${month}.`);
      }
      return { month, slots: data.slots, monthlyPeriods: data.monthlyPeriods, payments: data.payments, pricePlans: data.pricePlans };
    }));
    months.push(...batch);
  }
  const sourceChecksum = createHash('sha256').update(JSON.stringify(months)).digest('hex');
  const capturedAt = new Date().toISOString();
  return {
    contractVersion: 'rental-gas-snapshot-v1',
    snapshotId: `rental-observe-${capturedAt.replace(/[:.]/g, '-')}-${sourceChecksum.slice(0, 12)}`,
    capturedAt,
    sourceChecksum,
    months,
  };
}

async function actualRentalPaths(db: Firestore): Promise<Set<string>> {
  const [slots, rules, periods, payments, pricePlans, summaries] = await Promise.all([
    db.collection('rentalSlots').get(),
    db.collectionGroup('scheduleRules').get(),
    db.collection('rentalPeriods').get(),
    db.collection('rentalPayments').get(),
    db.collection('rentalPricePlans').get(),
    db.collection('monthlySummaries').where('domain', '==', 'rental').get(),
  ]);
  return new Set([...slots.docs, ...rules.docs, ...periods.docs, ...payments.docs, ...pricePlans.docs, ...summaries.docs].map(item => item.ref.path));
}

export async function observeRentalParity(
  db: Firestore,
  projectId: string,
  snapshot: GasRentalSnapshot,
  resolutions: RentalMigrationResolution[],
): Promise<RentalObservationReport> {
  const plan = buildRentalMigrationPlan(snapshot, resolutions);
  const expectedPaths = new Set(plan.documents.map(document => document.path));
  const mismatches: RentalObservationReport['mismatches'] = [];
  let matched = 0;
  let firebaseTotalDue = 0;
  let firebaseTotalPaid = 0;

  for (let offset = 0; offset < plan.documents.length; offset += 100) {
    const expected = plan.documents.slice(offset, offset + 100);
    const actual = await db.getAll(...expected.map(document => db.doc(document.path)));
    actual.forEach((document, index) => {
      if (!document.exists) { mismatches.push({ path: expected[index].path, code: 'MISSING' }); return; }
      if (expected[index].path.startsWith('rentalPeriods/')) {
        firebaseTotalDue += Number(document.get('amountDue') || 0);
        firebaseTotalPaid += Number(document.get('amountPaid') || 0);
      }
      const expectedValue = normalizeRentalObservationValue(expected[index].data);
      const actualValue = normalizeRentalObservationValue(document.data() as DocumentData);
      if (canonicalJson(expectedValue) === canonicalJson(actualValue)) matched += 1;
      else mismatches.push({ path: expected[index].path, code: 'CONTENT_MISMATCH' });
    });
  }

  for (const path of await actualRentalPaths(db)) {
    if (!expectedPaths.has(path)) mismatches.push({ path, code: 'EXTRA' });
  }
  mismatches.sort((a, b) => a.path.localeCompare(b.path) || a.code.localeCompare(b.code));
  const moneyDifference = (firebaseTotalDue - plan.reconciliation.sourceTotalDue) + (firebaseTotalPaid - plan.reconciliation.sourceTotalPaid);
  return {
    contractVersion: 'rental-observation-report-v1', projectId, snapshotId: snapshot.snapshotId,
    sourceChecksum: snapshot.sourceChecksum, checkedAt: new Date().toISOString(), checked: plan.documents.length,
    matched, mismatches, sourceTotalDue: plan.reconciliation.sourceTotalDue, firebaseTotalDue,
    sourceTotalPaid: plan.reconciliation.sourceTotalPaid, firebaseTotalPaid, moneyDifference,
    criticalOrHigh: plan.reconciliation.criticalOrHigh,
    verified: plan.reconciliation.canApply && matched === plan.documents.length && mismatches.length === 0 && moneyDifference === 0,
  };
}
