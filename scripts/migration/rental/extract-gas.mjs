import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const argv = process.argv.slice(2);
const arg = name => {
  const index = argv.indexOf(name);
  return index >= 0 ? String(argv[index + 1] || '') : '';
};
const from = arg('--from');
const to = arg('--to');
const output = arg('--output');
const scriptUrl = process.env.GAS_SCRIPT_URL || arg('--url');
const adminToken = process.env.GAS_ADMIN_TOKEN;

if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to) || from > to) throw new Error('Cần --from YYYY-MM --to YYYY-MM hợp lệ.');
if (!output) throw new Error('Cần --output trong thư mục ignored output/.');
if (!scriptUrl?.startsWith('https://script.google.com/macros/s/')) throw new Error('Cần GAS_SCRIPT_URL hợp lệ.');
if (!adminToken) throw new Error('Cần GAS_ADMIN_TOKEN trong environment; tool không nhận token qua tham số để tránh lộ lịch sử lệnh.');

const months = [];
for (let cursor = from; cursor <= to;) {
  months.push(cursor);
  const [year, month] = cursor.split('-').map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  cursor = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
}

const snapshots = [];
for (const month of months) {
  const response = await fetch(scriptUrl, {
    method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ action: 'getRoomRental', month, adminToken }),
  });
  if (!response.ok) throw new Error(`GAS HTTP ${response.status} ở tháng ${month}.`);
  const data = await response.json();
  if (data?.ok !== true || data?.contractVersion !== '5.0-calendar-month') throw new Error(`GAS contract không hợp lệ ở tháng ${month}.`);
  if (!Array.isArray(data.slots) || !Array.isArray(data.monthlyPeriods) || !Array.isArray(data.payments) || !Array.isArray(data.pricePlans)) {
    throw new Error(`GAS snapshot thiếu mảng ở tháng ${month}.`);
  }
  snapshots.push({ month, slots: data.slots, monthlyPeriods: data.monthlyPeriods, payments: data.payments, pricePlans: data.pricePlans });
}

const sourceChecksum = createHash('sha256').update(JSON.stringify(snapshots)).digest('hex');
const capturedAt = new Date().toISOString();
const snapshot = {
  contractVersion: 'rental-gas-snapshot-v1',
  snapshotId: `rental-${capturedAt.replace(/[:.]/g, '-')}-${sourceChecksum.slice(0, 12)}`,
  capturedAt,
  sourceChecksum,
  range: { from, to },
  months: snapshots,
};
const target = resolve(output);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(snapshot, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
const counts = {
  months: snapshots.length,
  slotsObserved: snapshots.reduce((sum, item) => sum + item.slots.length, 0),
  periodsObserved: snapshots.reduce((sum, item) => sum + item.monthlyPeriods.length, 0),
  paymentsObserved: snapshots.reduce((sum, item) => sum + item.payments.length, 0),
};
console.log(`Rental GAS snapshot saved: id=${snapshot.snapshotId} checksum=${sourceChecksum} months=${counts.months} slotsObserved=${counts.slotsObserved} periodsObserved=${counts.periodsObserved} paymentsObserved=${counts.paymentsObserved}`);
