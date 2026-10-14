import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isConfirmedPayment } from '../src/measures';
import type { Payment } from '../src/types';

const rows = [
  { id: 'confirmed', studentId: 'HS001', status: 'confirmed', amount: 500000 },
  { id: 'legacy', studentId: 'HS001', amount: 600000 },
  { id: 'voided', studentId: 'HS001', status: 'voided', amount: 900000 },
  { id: 'draft', studentId: 'HS001', status: 'draft', amount: 700000 },
  { id: 'other', studentId: 'HS002', status: 'confirmed', amount: 800000 },
] as Payment[];
const before = JSON.stringify(rows);
const history = rows.filter(p => p.studentId === 'HS001' && isConfirmedPayment(p));
assert.deepEqual(history.map(p => p.id), ['confirmed', 'legacy']);
assert.equal(history.reduce((sum, p) => sum + p.amount, 0), 1100000);
assert.equal(rows.filter(p => p.studentId === 'HS001' && isConfirmedPayment(p) && p.id === 'voided').length, 0);
assert.equal(JSON.stringify(rows), before);
assert.equal(rows.filter(p => p.studentId === 'missing' && isConfirmedPayment(p)).length, 0);
const source = readFileSync(new URL('../src/ModalFinance.tsx', import.meta.url), 'utf8');
assert.match(source, /const monthlyLatestPayment = payments\s*\.filter\(payment => payment.studentId === s.id && isConfirmedPayment\(payment\)\)/);
assert.match(source, /const sPayments = payments\s*\.filter\(p => p.studentId === s.id && isConfirmedPayment\(p\)\)/);
console.log('Debt receipt history: confirmed/legacy only; voided/draft excluded; source wiring PASS (not browser E2E)');
