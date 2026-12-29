import { createRequire } from 'node:module';
import type { RentalScheduleRule, RentalSlotCore } from '../../functions/src/rental/domain';
import { compare, groupBy, type Data, type Emit, type Row } from './health-data';

const { calculateRentalPeriod, rulesConflict, validateScheduleRules }: typeof import('../../functions/src/rental/domain') =
  createRequire(import.meta.url)('../../functions/src/rental/domain.ts');

function auditSchedule(data: Data, emit: Emit) {
  const bySlot = groupBy(data.scheduleRules, r => r.path.split('/')[1]);
  const valid = new Map<string, RentalScheduleRule[]>();
  const occupied: Array<{ rule: RentalScheduleRule; path: string }> = [];
  for (const slot of data.rentalSlots) {
    const rules = bySlot.get(slot.id) || [];
    bySlot.delete(slot.id);
    if (!rules.length) emit('A10-1', 'MISSING_SCHEDULE', slot.path);
    const checked: RentalScheduleRule[] = [];
    for (const row of rules) {
      const rule = row as Row & RentalScheduleRule;
      if (row.slotId && row.slotId !== slot.id) emit('A10-1', 'RULE_SLOT_MISMATCH', row.path);
      try { validateScheduleRules([rule]); }
      catch { emit('A10-1', 'INVALID_SCHEDULE_RULE', row.path); continue; }
      checked.push(rule);
      if (slot.status === 'inactive' || !slot.startDate || !slot.endDate) continue;
      const bounded = { ...rule, activeFrom: rule.activeFrom < slot.startDate ? slot.startDate : rule.activeFrom,
        activeTo: !rule.activeTo || rule.activeTo > slot.endDate ? slot.endDate : rule.activeTo };
      if (bounded.activeFrom > bounded.activeTo) continue;
      // Check real occurrences, including within a slot and months with no billing documents yet.
      for (const other of occupied) {
        if (rulesConflict(bounded, other.rule)) emit('A10-1', 'SCHEDULE_CONFLICT', row.path, { related: other.path });
      }
      occupied.push({ rule: bounded, path: row.path });
    }
    if (checked.length && checked.length === rules.length) valid.set(slot.id, checked);
  }
  for (const rows of bySlot.values()) emit('A10-1', 'ORPHAN_SCHEDULE', rows[0].path);
  return valid;
}

export function auditRental(data: Data, today: string, emit: Emit) {
  const rules = auditSchedule(data, emit);
  const summaries = new Map(data.monthlySummaries.filter(s => s.domain === 'rental').map(s => [s.monthKey, s]));
  const periods = groupBy(data.rentalPeriods, p => p.monthKey);
  const payments = groupBy(data.rentalPayments, p => p.monthKey);
  const months = new Set([...summaries.keys(), ...periods.keys(), ...payments.keys()]);
  for (const monthKey of months) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
      emit('A10-2', 'INVALID_RENTAL_MONTH', (periods.get(monthKey)?.[0] || payments.get(monthKey)?.[0] || summaries.get(monthKey))!.path);
      continue;
    }
    const rows = periods.get(monthKey) || [];
    const actual = new Map(rows.map(p => [p.id, p]));
    const received = groupBy((payments.get(monthKey) || []).filter(p => p.status === 'confirmed'), p => p.periodId);
    for (const slot of data.rentalSlots) {
      const id = slot.id + '_' + monthKey;
      const p = actual.get(id);
      actual.delete(id);
      if (p && p.slotId !== slot.id) emit('A10-2', 'PERIOD_SLOT_MISMATCH', p.path);
      if (p?.frozen === true) continue;
      if (p && (p.paymentId || p.amountPaid > 0)) emit('A10-2', 'UNFROZEN_PAYMENT', p.path);
      const schedule = rules.get(slot.id);
      if (!schedule) {
        if (p && monthKey > slot.endDate?.slice(0, 7) && p.balance > 0) emit('A10-2', 'STALE_RENTAL_RECEIVABLE', p.path);
        continue;
      }
      let expected;
      try {
        expected = calculateRentalPeriod({ slot: slot as Row & RentalSlotCore, rules: schedule, monthKey, today });
      } catch {
        emit('A10-2', 'INVALID_RENTAL_SLOT', slot.path);
        continue;
      }
      if (!p) {
        if (expected) emit('A10-2', 'MISSING_PERIOD', 'rentalPeriods/' + id);
        continue;
      }
      if (!expected) {
        if (p.amountDue > 0 || p.balance > 0) emit('A10-2', 'STALE_RENTAL_RECEIVABLE', p.path, { related: slot.path });
        else compare(emit, 'A10-2', 'UNCLEARED_PERIOD', p,
          { plannedSessions: 0, billableSessions: 0, amountDue: 0, amountPaid: 0, balance: 0, status: 'paid' });
      } else {
        const { plannedSessions, billableSessions, amountDue, balance, unitPrice, dueDate } = expected;
        compare(emit, 'A10-2', 'RENTAL_PERIOD_MISMATCH', p, { plannedSessions, billableSessions, amountDue, balance, unitPrice, dueDate });
      }
    }
    for (const p of actual.values()) emit('A10-2', 'ORPHAN_RENTAL_PERIOD', p.path);
    const totals = { totalSessions: 0, amountDue: 0, amountPaid: 0, balance: 0 };
    for (const p of rows) {
      const amountPaid = (received.get(p.id) || []).reduce((sum, item) => sum + Number(item.amount), 0);
      compare(emit, 'A10-2', 'RENTAL_PAYMENT_MISMATCH', p, { amountPaid });
      received.delete(p.id);
      totals.totalSessions += Number(p.plannedSessions);
      totals.amountDue += Number(p.amountDue);
      totals.amountPaid += Number(p.amountPaid);
      totals.balance += Number(p.balance);
    }
    for (const receipts of received.values()) emit('A10-2', 'ORPHAN_RENTAL_PAYMENT', receipts[0].path);
    const summary = summaries.get(monthKey);
    if (!summary) emit('A10-2', 'MISSING_SUMMARY', 'monthlySummaries/rental_' + monthKey);
    else compare(emit, 'A10-2', 'SUMMARY_MISMATCH', summary, totals);
  }
}
