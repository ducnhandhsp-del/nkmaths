import { randomUUID } from 'node:crypto';

import { FieldValue, Timestamp, type DocumentData, type DocumentReference, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import type { Actor } from '../shared/contracts';
import { runIdempotentCommand } from '../shared/idempotency';
import { documentKey, invalidInput, numericInput } from '../shared/writeValidation';
import { requireDomainWritesEnabled } from '../shared/mutations';
import {
  RENTAL_CALCULATION_VERSION,
  RENTAL_CONTRACT_VERSION,
  RENTAL_ROOM_NAME,
  addDays,
  assertBusinessDate,
  assertMonthKey,
  calculateRentalPeriod,
  findRuleConflict,
  monthBounds,
  normalizePhone,
  normalizedText,
  rulesConflict,
  type FrozenRentalPeriod,
  type RentalPeriodCalculation,
  type RentalScheduleRule,
  type RentalSlotCore,
  type RentalSlotStatus,
  validateScheduleRules,
} from './domain';

type ScheduleInput = { weekday: number; startTime: string; endTime: string };
type SlotPayload = {
  name?: unknown;
  renterName?: unknown;
  renterPhone?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  pricePlanId?: unknown;
  note?: unknown;
  schedules?: unknown;
};

type RentalSlotDocument = RentalSlotCore & {
  schemaVersion: 1;
  normalizedName: string;
  renterName: string;
  phone: string;
  roomName: typeof RENTAL_ROOM_NAME;
  pricePlanId: string;
  airConditioning: boolean;
  note: string;
  scheduleRuleCount: 2 | 3;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
  updatedBy: string;
  migrationBatchId?: string;
  legacyRef?: string;
};

type RentalPeriodDocument = Omit<RentalPeriodCalculation, 'occurrences'> & {
  schemaVersion: 1;
  version: number;
  computedAt: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

type PricePlan = {
  id: string;
  name: string;
  unitPrice: number;
  airConditioning: boolean;
  durationMinutes: number;
  status: 'active' | 'inactive';
  order: number;
};

const todayInVietnam = (): string => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value)
  ? value as Record<string, unknown> : {};

function versionInput(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 1) invalidInput('expectedVersion');
  return Number(value);
}

function knownKeys(value: Record<string, unknown>, allowed: string[]): void {
  for (const key of allowed) {
    if (['expectedVersion', 'schedules', 'payload', 'weekday'].includes(key)) continue;
    if (value[key] != null && typeof value[key] !== 'string') invalidInput(key);
  }
  const unknown = Object.keys(value).filter(key => !allowed.includes(key));
  if (unknown.length) throw new HttpsError('invalid-argument', `Trường không hỗ trợ: ${unknown.join(', ')}.`);
}

function errorCode(error: unknown): never {
  if (error instanceof HttpsError) throw error;
  const message = error instanceof Error ? error.message : 'Lỗi Thuê phòng.';
  if (message === 'VERSION_CONFLICT') throw new HttpsError('aborted', 'Dữ liệu đã thay đổi, vui lòng tải lại.');
  throw new HttpsError('failed-precondition', message);
}

function parseSchedules(raw: unknown, activeFrom: string): RentalScheduleRule[] {
  if (!Array.isArray(raw) || (raw.length !== 2 && raw.length !== 3)) throw new Error('Suất thuê phải có 2 hoặc 3 lịch tuần.');
  const rules = raw.map((item, index) => {
    const source = record(item);
    knownKeys(source, ['weekday', 'startTime', 'endTime']);
    return {
      id: randomUUID(),
      version: 1,
      weekday: numericInput(source.weekday, 'Thứ') as RentalScheduleRule['weekday'],
      startTime: String(source.startTime || '').trim(),
      endTime: String(source.endTime || '').trim(),
      activeFrom,
    };
  });
  validateScheduleRules(rules, rules.length as 2 | 3);
  for (let left = 0; left < rules.length; left += 1) {
    for (let right = left + 1; right < rules.length; right += 1) {
      if (rules[left].weekday === rules[right].weekday
        && rules[left].startTime < rules[right].endTime
        && rules[right].startTime < rules[left].endTime) throw new Error('Các lịch trong cùng suất bị trùng giờ.');
    }
  }
  return rules;
}

function normalizePayload(raw: unknown): {
  name: string; renterName: string; phone: string; startDate: string; endDate: string;
  pricePlanId: string; note: string; schedules: ScheduleInput[];
} {
  const payload = record(raw) as SlotPayload & Record<string, unknown>;
  knownKeys(payload, ['name', 'renterName', 'renterPhone', 'startDate', 'endDate', 'pricePlanId', 'note', 'schedules']);
  const startDate = assertBusinessDate(String(payload.startDate || ''), 'startDate');
  const endDate = assertBusinessDate(String(payload.endDate || ''), 'endDate');
  if (startDate > endDate) throw new Error('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
  const rules = parseSchedules(payload.schedules, startDate);
  return {
    name: normalizedText(payload.name, 'Tên suất', 100, true),
    renterName: normalizedText(payload.renterName, 'Người thuê', 100, true),
    phone: normalizePhone(payload.renterPhone),
    startDate,
    endDate,
    pricePlanId: documentKey(normalizedText(payload.pricePlanId, 'Bảng giá', 80, true), 'Bảng giá'),
    note: normalizedText(payload.note, 'Ghi chú', 500),
    schedules: rules.map(({ weekday, startTime, endTime }) => ({ weekday, startTime, endTime })),
  };
}

function slotCore(id: string, data: DocumentData): RentalSlotCore {
  return {
    id,
    version: Number(data.version),
    name: String(data.name),
    startDate: String(data.startDate),
    endDate: String(data.endDate),
    unitPrice: Number(data.unitPrice),
    status: data.status as RentalSlotStatus,
  };
}

function ruleFromData(id: string, data: DocumentData): RentalScheduleRule {
  return {
    id,
    version: Number(data.version),
    weekday: Number(data.weekday) as RentalScheduleRule['weekday'],
    startTime: String(data.startTime),
    endTime: String(data.endTime),
    activeFrom: String(data.activeFrom),
    ...(data.activeTo ? { activeTo: String(data.activeTo) } : {}),
  };
}

async function readPricePlan(transaction: Transaction, db: Firestore, id: string): Promise<PricePlan> {
  const snapshot = await transaction.get(db.doc(`rentalPricePlans/${id}`));
  if (!snapshot.exists || snapshot.get('status') !== 'active') throw new Error('Bảng giá không còn hiệu lực.');
  const data = snapshot.data()!;
  const unitPrice = Number(data.unitPrice);
  if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0) throw new Error('Bảng giá không hợp lệ.');
  return { id: snapshot.id, name: String(data.name), unitPrice, airConditioning: data.airConditioning === true, durationMinutes: Number(data.durationMinutes), status: 'active', order: Number(data.order || 0) };
}

// Rule versions can be open-ended even though the rental itself is finite.
// Clip only the comparison, never the stored schedule history.
function boundedRules(rules: RentalScheduleRule[], start: string, end: string): RentalScheduleRule[] {
  return rules.map(rule => ({
    ...rule, activeFrom: rule.activeFrom < start ? start : rule.activeFrom,
    activeTo: !rule.activeTo || rule.activeTo > end ? end : rule.activeTo,
  })).filter(rule => rule.activeFrom <= rule.activeTo);
}

async function conflictCandidates(transaction: Transaction, db: Firestore, weekdays: number[]): Promise<Array<{ slotId: string; slotName: string; status: RentalSlotStatus; rules: RentalScheduleRule[] }>> {
  // All writers adding intervals for this room must contend on the same
  // document, even when the query initially returns no matching rules.
  await transaction.get(db.doc('uniqueKeys/rentalSchedule'));
  const unique = [...new Set(weekdays)];
  const snapshot = await transaction.get(db.collectionGroup('scheduleRules').where('weekday', 'in', unique));
  const bySlot = new Map<string, { slotId: string; slotName: string; status: RentalSlotStatus; rules: RentalScheduleRule[] }>();
  for (const document of snapshot.docs) {
    const data = document.data();
    const slotId = String(data.slotId || document.ref.parent.parent?.id || '');
    if (!slotId || data.roomName !== RENTAL_ROOM_NAME) continue;
    const item = bySlot.get(slotId) || { slotId, slotName: String(data.slotName || ''), status: data.slotStatus as RentalSlotStatus, rules: [] };
    item.rules.push(ruleFromData(document.id, data));
    bySlot.set(slotId, item);
  }
  const parents = bySlot.size ? await transaction.getAll(...[...bySlot.keys()].map(id => db.collection('rentalSlots').doc(id))) : [];
  for (const parent of parents) {
    if (!parent.exists) continue;
    const item = bySlot.get(parent.id)!;
    // An ended slot still occupied the room through its inclusive last day.
    item.status = parent.get('status') === 'inactive' ? 'inactive' : 'active';
    item.rules = boundedRules(item.rules, parent.get('startDate'), parent.get('endDate'));
  }
  return [...bySlot.values()];
}

function markScheduleChange(transaction: Transaction, db: Firestore, now: Timestamp): void {
  transaction.set(db.doc('uniqueKeys/rentalSchedule'), { entityId: RENTAL_ROOM_NAME, createdAt: now });
}

function ruleDocument(slot: RentalSlotDocument, rule: RentalScheduleRule): Record<string, unknown> {
  return {
    schemaVersion: 1, version: rule.version, slotId: slot.id, slotName: slot.name, slotStatus: slot.status,
    roomName: slot.roomName, weekday: rule.weekday, startTime: rule.startTime, endTime: rule.endTime,
    activeFrom: rule.activeFrom, activeTo: rule.activeTo || null,
    createdAt: slot.createdAt, createdBy: slot.createdBy, updatedAt: slot.updatedAt, updatedBy: slot.updatedBy,
  };
}

export async function requireRentalWritesEnabled(db: Firestore): Promise<void> {
  if (process.env.FUNCTIONS_EMULATOR === 'true') return;
  await requireDomainWritesEnabled(db, 'rental', RENTAL_CONTRACT_VERSION);
  const environment = process.env.LTN_FIREBASE_ENV;
  if (environment !== 'dev' && environment !== 'staging' && environment !== 'prod') throw new HttpsError('failed-precondition', 'Thuê phòng Firebase chưa cho phép ghi ở môi trường này.');
  const routing = await db.doc('settings/backendRouting').get();
  const data = routing.data() || {};
  const rental = record(record(data.domains).rental);
  if (data.globalWriteLocked !== false || rental.writesEnabled !== true || rental.writeSource !== 'firebase') {
    throw new HttpsError('failed-precondition', 'Ghi Thuê phòng Firebase đang khóa.');
  }
  if (environment === 'staging') {
    const readyMode = String(record(data.readyRouting).mode || '');
    if (readyMode === 'standalone' && record(data.readyRouting).productionCutover === false) return;
    const pilotId = String(rental.writePilotId || '');
    const expiresAt = String(rental.writePilotExpiresAt || '');
    const remaining = Date.parse(expiresAt) - Date.now();
    if (!pilotId.startsWith('r1-staging-') || !Number.isFinite(remaining) || remaining <= 0 || remaining > 30 * 60_000) {
      throw new HttpsError('failed-precondition', 'Cửa sổ write pilot staging không hợp lệ hoặc đã hết hạn.');
    }
  }
}

export async function createRentalSlot(db: Firestore, actor: Actor, raw: unknown): Promise<unknown> {
  try {
    const request = record(raw);
    knownKeys(request, ['requestId', 'payload']);
    const requestId = String(request.requestId || '');
    const payload = normalizePayload(request.payload);
    return await runIdempotentCommand({
      db, actor, requestId, action: 'rental.createSlot', payload, entityType: 'rentalSlots',
      execute: async transaction => {
        const pricePlan = await readPricePlan(transaction, db, payload.pricePlanId);
        const rules = parseSchedules(payload.schedules, payload.startDate);
        const candidates = await conflictCandidates(transaction, db, rules.map(rule => rule.weekday));
        const conflict = findRuleConflict(boundedRules(rules, payload.startDate, payload.endDate), candidates);
        if (conflict) throw new Error(`Trùng lịch phòng với ${conflict.slotName}.`);
        const id = randomUUID();
        const now = Timestamp.now();
        const slot: RentalSlotDocument = {
          schemaVersion: 1, id, version: 1, name: payload.name, normalizedName: payload.name.toLocaleLowerCase('vi'),
          renterName: payload.renterName, phone: payload.phone, roomName: RENTAL_ROOM_NAME,
          startDate: payload.startDate, endDate: payload.endDate, pricePlanId: pricePlan.id,
          unitPrice: pricePlan.unitPrice, airConditioning: pricePlan.airConditioning, status: 'active', note: payload.note,
          scheduleRuleCount: rules.length as 2 | 3, createdAt: now, createdBy: actor.uid, updatedAt: now, updatedBy: actor.uid,
        };
        markScheduleChange(transaction, db, now);
        transaction.create(db.doc(`rentalSlots/${id}`), slot);
        for (const rule of rules) transaction.create(db.doc(`rentalSlots/${id}/scheduleRules/${rule.id}`), ruleDocument(slot, rule));
        return { entityId: id, result: publicSlot(slot, rules), audit: { changedFields: ['slot', 'scheduleRules'] } };
      },
    });
  } catch (error) { return errorCode(error); }
}

export async function updateRentalSlot(db: Firestore, actor: Actor, raw: unknown): Promise<unknown> {
  try {
    const request = record(raw);
    knownKeys(request, ['requestId', 'slotId', 'expectedVersion', 'effectiveFrom', 'payload']);
    const requestId = String(request.requestId || '');
    const id = documentKey(request.slotId, 'Mã suất thuê');
    const expectedVersion = versionInput(request.expectedVersion);
    const effectiveFrom = assertBusinessDate(String(request.effectiveFrom || ''), 'effectiveFrom');
    const payload = normalizePayload(request.payload);
    return await runIdempotentCommand({
      db, actor, requestId, action: 'rental.updateSlot', payload: { id, expectedVersion, effectiveFrom, payload }, entityType: 'rentalSlots',
      execute: async transaction => {
        const slotRef = db.doc(`rentalSlots/${id}`);
        const slotSnapshot = await transaction.get(slotRef);
        if (!slotSnapshot.exists) throw new Error('Không tìm thấy suất thuê.');
        const old = slotSnapshot.data() as RentalSlotDocument;
        if (old.version !== expectedVersion) throw new Error('VERSION_CONFLICT');
        if (old.status !== 'active') throw new Error('Chỉ sửa lịch của suất đang hoạt động.');
        if (effectiveFrom < payload.startDate) throw new Error('Ngày áp dụng trước ngày bắt đầu mới.');
        if (effectiveFrom < old.startDate || effectiveFrom > payload.endDate) throw new Error('Ngày hiệu lực không nằm trong thời hạn suất thuê.');
        const rulesSnapshot = await transaction.get(slotRef.collection('scheduleRules'));
        const currentRules = rulesSnapshot.docs.map(d => ruleFromData(d.id, d.data()));
        validateScheduleRules(currentRules, old.scheduleRuleCount);
        if (currentRules.some(rule => rule.activeFrom > effectiveFrom || (rule.activeTo && rule.activeTo >= effectiveFrom))) {
          throw new Error('Đã có phiên bản lịch sau ngày áp dụng. Cần rà lịch trước khi sửa.');
        }
        const pricePlan = await readPricePlan(transaction, db, payload.pricePlanId);
        const newRules = parseSchedules(payload.schedules, effectiveFrom);
        const candidates = await conflictCandidates(transaction, db, newRules.map(rule => rule.weekday));
        const conflict = findRuleConflict(boundedRules(newRules, effectiveFrom, payload.endDate), candidates, id);
        if (conflict) throw new Error(`Trùng lịch phòng với ${conflict.slotName}.`);
        const now = Timestamp.now();
        const next: RentalSlotDocument = {
          ...old, version: old.version + 1, name: payload.name, normalizedName: payload.name.toLocaleLowerCase('vi'),
          renterName: payload.renterName, phone: payload.phone, startDate: payload.startDate, endDate: payload.endDate,
          pricePlanId: pricePlan.id, unitPrice: pricePlan.unitPrice, airConditioning: pricePlan.airConditioning,
          note: payload.note, scheduleRuleCount: newRules.length as 2 | 3, updatedAt: now, updatedBy: actor.uid,
        };
        markScheduleChange(transaction, db, now);
        transaction.update(slotRef, next);
        const replaced = rulesSnapshot.docs.filter(d => !d.get('activeTo') && d.get('activeFrom') === effectiveFrom);
        if (replaced.length) {
          // There is no day on which this superseded version was effective.
          // Keep the original documents outside the scheduleRules collection group.
          transaction.create(db.collection('auditLogs').doc(), {
            action: 'rental.supersedeRules', entityType: 'rentalSlots', entityId: id,
            actorUid: actor.uid, requestId, occurredAt: now, resultCode: 'SUCCESS',
            previousVersion: old.version, nextVersion: next.version,
            before: replaced.map(d => ({ path: d.ref.path, data: d.data() })),
            replacementIds: newRules.map(rule => rule.id),
          });
          for (const d of replaced) transaction.delete(d.ref);
        }
        for (const d of rulesSnapshot.docs) {
          if (!d.get('activeTo') && d.get('activeFrom') < effectiveFrom) {
            transaction.update(d.ref, { activeTo: addDays(effectiveFrom, -1), version: Number(d.get('version') || 0) + 1, updatedAt: now, updatedBy: actor.uid });
          }
        }
        for (const rule of newRules) transaction.create(slotRef.collection('scheduleRules').doc(rule.id), ruleDocument(next, rule));
        return { entityId: id, result: publicSlot(next, newRules), audit: { changedFields: ['slot', 'scheduleRules'], previousVersion: old.version } };
      },
    });
  } catch (error) { return errorCode(error); }
}

export async function endRentalSlot(db: Firestore, actor: Actor, raw: unknown): Promise<unknown> {
  try {
    const request = record(raw);
    knownKeys(request, ['requestId', 'slotId', 'expectedVersion', 'endDate', 'reason']);
    const requestId = String(request.requestId || '');
    const id = documentKey(request.slotId, 'Mã suất thuê');
    const expectedVersion = versionInput(request.expectedVersion);
    const endDate = assertBusinessDate(String(request.endDate || ''), 'endDate');
    const reason = normalizedText(request.reason, 'Lý do', 300, true);
    return await runIdempotentCommand({
      db, actor, requestId, action: 'rental.endSlot', payload: { id, expectedVersion, endDate, reason }, entityType: 'rentalSlots',
      execute: async transaction => {
        const ref = db.doc(`rentalSlots/${id}`);
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new Error('Không tìm thấy suất thuê.');
        const old = snapshot.data() as RentalSlotDocument;
        if (old.version !== expectedVersion) throw new Error('VERSION_CONFLICT');
        if (endDate < old.startDate || endDate > old.endDate) throw new Error('Ngày kết thúc không hợp lệ.');
        if (old.status === 'ended') throw new Error('Suất thuê đã kết thúc.');
        const rulesSnapshot = await transaction.get(ref.collection('scheduleRules'));
        if (rulesSnapshot.size > 200) throw new Error('Lịch sử suất thuê quá dài; cần kiểm tra riêng.');
        const periodsSnapshot = await transaction.get(db.collection('rentalPeriods').where('slotId', '==', id).limit(121));
        if (periodsSnapshot.size > 120) throw new Error('Suất thuê có quá nhiều kỳ; cần kiểm tra riêng trước khi hủy.');
        const rules = rulesSnapshot.docs.map(item => ruleFromData(item.id, item.data()));
        const changed = new Map<string, DocumentData>();
        const months = new Set<string>();
        for (const period of periodsSnapshot.docs) {
          const data = period.data();
          if (data.frozen === true) continue;
          if (Number(data.amountPaid || 0) !== 0 || data.paymentId) throw new Error('Kỳ đã thu chưa được đóng băng; cần đối chiếu trước khi hủy.');
          const monthKey = assertMonthKey(String(data.monthKey));
          const calculation = calculateRentalPeriod({ slot: { ...slotCore(id, old), endDate, status: 'ended' }, rules, monthKey, today: todayInVietnam() });
          changed.set(period.id, calculation ? periodDocument(calculation, data) : clearedPeriod(data as RentalPeriodDocument));
          months.add(monthKey);
        }
        const summaries = new Map<string, ReturnType<typeof periodTotals>>();
        for (const monthKey of months) {
          await transaction.get(db.doc('monthlySummaries/rental_' + monthKey));
          const monthPeriods = await transaction.get(db.collection('rentalPeriods').where('monthKey', '==', monthKey).limit(101));
          if (monthPeriods.size > 100) throw new Error('Tháng thuê có quá nhiều kỳ; cần đối chiếu riêng.');
          summaries.set(monthKey, periodTotals(monthPeriods.docs.map(item => changed.get(item.id) || item.data())));
        }
        const now = Timestamp.now();
        transaction.update(ref, { endDate, status: 'ended', version: old.version + 1, updatedAt: now, updatedBy: actor.uid });
        for (const rule of rulesSnapshot.docs) transaction.update(rule.ref, { slotStatus: 'ended', updatedAt: now, updatedBy: actor.uid });
        for (const [periodId, document] of changed) transaction.set(db.doc(`rentalPeriods/${periodId}`), document);
        for (const [monthKey, totals] of summaries) transaction.set(db.doc(`monthlySummaries/rental_${monthKey}`), { schemaVersion: 1, domain: 'rental', monthKey, ...totals, calculationVersion: RENTAL_CALCULATION_VERSION, updatedAt: now }, { merge: true });
        return { entityId: id, result: { id, version: old.version + 1, endDate, status: 'ended' }, audit: { reason, changedFields: ['endDate', 'status', 'rentalPeriods', 'monthlySummaries'], previousVersion: old.version, nextVersion: old.version + 1, before: old, after: { ...old, endDate, status: 'ended' } } };
      },
    });
  } catch (error) { return errorCode(error); }
}

function frozenFromPeriod(data: DocumentData): FrozenRentalPeriod | undefined {
  if (data.frozen !== true) return undefined;
  return {
    startDate: String(data.startDate), endDate: String(data.endDate), dueDate: String(data.dueDate),
    plannedSessions: Number(data.plannedSessions), billableSessions: Number(data.billableSessions), unitPrice: Number(data.unitPrice),
    amountDue: Number(data.amountDue), amountPaid: Number(data.amountPaid), balance: Number(data.balance),
    status: data.status, paymentId: data.paymentId ? String(data.paymentId) : undefined, sourceFingerprint: String(data.sourceFingerprint),
  };
}

function clearedPeriod(data: RentalPeriodDocument): RentalPeriodDocument {
  const now = Timestamp.now();
  return { ...data, version: Number(data.version || 0) + 1, plannedSessions: 0, billableSessions: 0,
    amountDue: 0, amountPaid: 0, balance: 0, status: 'paid', updatedAt: now, computedAt: now };
}

function periodDocument(calculation: RentalPeriodCalculation, existing?: DocumentData): RentalPeriodDocument {
  const now = Timestamp.now();
  const { occurrences: _occurrences, ...data } = calculation;
  return { schemaVersion: 1, version: Number(existing?.version || 0) + 1, ...data, computedAt: now, createdAt: existing?.createdAt || now, updatedAt: now };
}

async function rebuildInTransaction(transaction: Transaction, db: Firestore, monthKey: string, onlySlotId?: string): Promise<Array<{ ref: DocumentReference; document: RentalPeriodDocument }>> {
  const slotsQuery = onlySlotId ? db.collection('rentalSlots').where('id', '==', onlySlotId) : db.collection('rentalSlots').limit(21);
  const slotsSnapshot = await transaction.get(slotsQuery);
  if (onlySlotId && slotsSnapshot.empty) throw new Error('Không tìm thấy suất thuê cần tính lại.');
  if (!onlySlotId && slotsSnapshot.size > 20) throw new Error('Có quá nhiều suất thuê; cần tính lại theo từng suất.');
  const pending: Array<{ ref: DocumentReference; document: RentalPeriodDocument }> = [];
  for (const slotSnapshot of slotsSnapshot.docs) {
    const rulesSnapshot = await transaction.get(slotSnapshot.ref.collection('scheduleRules'));
    const existingRef = db.doc(`rentalPeriods/${slotSnapshot.id}_${monthKey}`);
    const existing = await transaction.get(existingRef);
    if (existing.get('frozen') === true) continue;
    if (existing.get('paymentId') || Number(existing.get('amountPaid') || 0) !== 0) {
      throw new Error('Kỳ đã thu chưa được đóng băng. Cần đối chiếu trước khi tính lại.');
    }
    const calculation = calculateRentalPeriod({
      slot: slotCore(slotSnapshot.id, slotSnapshot.data()),
      rules: rulesSnapshot.docs.map(item => ruleFromData(item.id, item.data())),
      monthKey, today: todayInVietnam(),
    });
    if (!calculation && !existing.exists) continue;
    const document = calculation ? periodDocument(calculation, existing.data()) : clearedPeriod(existing.data() as RentalPeriodDocument);
    pending.push({ ref: existingRef, document });
  }
  return pending;
}

export async function rebuildRentalPeriods(db: Firestore, actor: Actor, raw: unknown): Promise<unknown> {
  try {
    const request = record(raw);
    knownKeys(request, ['requestId', 'monthKey', 'slotId']);
    const requestId = String(request.requestId || '');
    const monthKey = assertMonthKey(String(request.monthKey || ''));
    const slotId = String(request.slotId || '');
    return await runIdempotentCommand({
      db, actor, requestId, action: 'rental.rebuildPeriods', payload: { monthKey, slotId }, entityType: 'rentalPeriods',
      execute: async transaction => {
        await transaction.get(db.doc('monthlySummaries/rental_' + monthKey));
        const pending = await rebuildInTransaction(transaction, db, monthKey, slotId || undefined);
        const existing = await transaction.get(db.collection('rentalPeriods').where('monthKey', '==', monthKey).limit(101));
        if (existing.size > 100) throw new Error('Tháng thuê có quá nhiều kỳ; cần đối chiếu riêng.');
        const allPeriods = new Map(existing.docs.map(item => [item.id, item.data()]));
        for (const item of pending) allPeriods.set(item.ref.id, item.document);
        const totals = periodTotals([...allPeriods.values()]);
        for (const item of pending) transaction.set(item.ref, item.document);
        transaction.set(db.doc(`monthlySummaries/rental_${monthKey}`), { schemaVersion: 1, domain: 'rental', monthKey, ...totals, calculationVersion: RENTAL_CALCULATION_VERSION, updatedAt: Timestamp.now() });
        return { entityId: monthKey, result: { monthKey, rebuilt: pending.length, totals } };
      },
    });
  } catch (error) { return errorCode(error); }
}

export async function collectRentalPeriod(db: Firestore, actor: Actor, raw: unknown): Promise<unknown> {
  try {
    const request = record(raw);
    knownKeys(request, ['requestId', 'periodId', 'expectedVersion', 'paidDate', 'method', 'note']);
    const requestId = String(request.requestId || '');
    const periodId = documentKey(request.periodId, 'Mã kỳ thuê');
    const expectedVersion = versionInput(request.expectedVersion);
    const paidDate = assertBusinessDate(String(request.paidDate || ''), 'paidDate');
    const method = request.method === 'bank' ? 'bank' : request.method === 'cash' ? 'cash' : '';
    if (!method) throw new Error('Phương thức thanh toán không hợp lệ.');
    const note = normalizedText(request.note, 'Ghi chú', 500);
    return await runIdempotentCommand({
      db, actor, requestId, action: 'rental.collectPeriod', payload: { periodId, expectedVersion, paidDate, method, note }, entityType: 'rentalPayments',
      execute: async transaction => {
        const periodRef = db.doc(`rentalPeriods/${periodId}`);
        const periodSnapshot = await transaction.get(periodRef);
        if (!periodSnapshot.exists) throw new Error('Không tìm thấy kỳ thuê.');
        const period = periodSnapshot.data()!;
        if (Number(period.version) !== expectedVersion) throw new Error('VERSION_CONFLICT');
        if (!Number.isSafeInteger(period.amountDue) || !Number.isSafeInteger(period.balance) || period.amountDue <= 0 || period.balance <= 0 || period.paymentId) throw new Error('Kỳ thuê không còn số tiền cần thu.');
        if (period.amountPaid !== 0 || period.balance !== period.amountDue) throw new Error('Số dư kỳ thuê chưa khớp. Cần đối chiếu trước khi thu.');
        if (period.frozen !== true) {
          const slotRef = db.collection('rentalSlots').doc(period.slotId);
          const slot = await transaction.get(slotRef);
          const rules = await transaction.get(slotRef.collection('scheduleRules'));
          const current = slot.exists && calculateRentalPeriod({
            slot: slotCore(slot.id, slot.data()!), rules: rules.docs.map(d => ruleFromData(d.id, d.data())),
            monthKey: period.monthKey, today: todayInVietnam(),
          });
          if (!current || current.amountDue !== period.amountDue || current.dueDate !== period.dueDate
            || current.billableSessions !== period.billableSessions || current.unitPrice !== period.unitPrice) {
            throw new Error('Lịch thuê đã thay đổi. Tính lại kỳ trước khi thu.');
          }
        }
        const paymentId = randomUUID();
        const now = Timestamp.now();
        const amount = Number(period.balance);
        const receiptNumber = `RNT-${String(period.monthKey).replace('-', '')}-${paymentId.slice(0, 8).toUpperCase()}`;
        transaction.create(db.doc(`uniqueKeys/rentalReceipt_${receiptNumber}`), { entityId: paymentId, createdAt: now });
        transaction.create(db.doc(`rentalPayments/${paymentId}`), {
          schemaVersion: 1, version: 1, receiptNumber, slotId: period.slotId, periodId, monthKey: period.monthKey,
          paidDate, paidAt: now, amount, method, transactionType: 'collection', status: 'confirmed', note,
          requestId, createdAt: now, createdBy: actor.uid,
        });
        transaction.update(periodRef, { version: expectedVersion + 1, amountPaid: Number(period.amountDue), balance: 0, status: 'paid', paymentId, frozen: true, updatedAt: now });
        transaction.set(db.doc(`monthlySummaries/rental_${period.monthKey}`), { amountPaid: FieldValue.increment(amount), balance: FieldValue.increment(-amount), updatedAt: now }, { merge: true });
        return { entityId: paymentId, result: { paymentId, periodId, receiptNumber, amount, status: 'confirmed', periodVersion: expectedVersion + 1 } };
      },
    });
  } catch (error) { return errorCode(error); }
}

export async function voidRentalPayment(db: Firestore, actor: Actor, raw: unknown): Promise<unknown> {
  try {
    const request = record(raw);
    knownKeys(request, ['requestId', 'paymentId', 'expectedVersion', 'reason']);
    const requestId = String(request.requestId || '');
    const paymentId = documentKey(request.paymentId, 'Mã phiếu');
    const expectedVersion = versionInput(request.expectedVersion);
    const reason = normalizedText(request.reason, 'Lý do', 500, true);
    if (reason.length < 5) throw new Error('Lý do hủy cần ít nhất 5 ký tự.');
    return await runIdempotentCommand({
      db, actor, requestId, action: 'rental.voidPayment', payload: { paymentId, expectedVersion, reason }, entityType: 'rentalPayments',
      execute: async transaction => {
        const paymentRef = db.doc(`rentalPayments/${paymentId}`);
        const paymentSnapshot = await transaction.get(paymentRef);
        if (!paymentSnapshot.exists) throw new Error('Không tìm thấy phiếu thu.');
        const payment = paymentSnapshot.data()!;
        if (Number(payment.version) !== expectedVersion) throw new Error('VERSION_CONFLICT');
        if (payment.status !== 'confirmed') throw new Error('Phiếu thu đã hủy.');
        const periodRef = db.doc(`rentalPeriods/${payment.periodId}`);
        const periodSnapshot = await transaction.get(periodRef);
        if (!periodSnapshot.exists || periodSnapshot.get('paymentId') !== paymentId) throw new Error('Liên kết kỳ thuê/phiếu thu không hợp lệ.');
        const period = periodSnapshot.data()!;
        const now = Timestamp.now();
        const amount = Number(payment.amount);
        if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Số tiền phiếu thuê không hợp lệ.');
        const status = todayInVietnam() > String(period.dueDate) ? 'overdue' : 'unpaid';
        transaction.update(paymentRef, { version: expectedVersion + 1, status: 'voided', voidedAt: now, voidedBy: actor.uid, voidReason: reason });
        transaction.update(periodRef, { version: Number(period.version) + 1, amountPaid: 0, balance: Number(period.amountDue), status, paymentId: FieldValue.delete(), frozen: true, updatedAt: now });
        transaction.set(db.doc(`monthlySummaries/rental_${period.monthKey}`), { amountPaid: FieldValue.increment(-amount), balance: FieldValue.increment(amount), updatedAt: now }, { merge: true });
        return { entityId: paymentId, result: { paymentId, status: 'voided', version: expectedVersion + 1, periodStatus: status }, audit: { reason } };
      },
    });
  } catch (error) { return errorCode(error); }
}

function publicSlot(slot: RentalSlotDocument, rules: RentalScheduleRule[]): Record<string, unknown> {
  return {
    id: slot.id, version: slot.version, name: slot.name, renterName: slot.renterName, renterPhone: slot.phone,
    roomName: slot.roomName, startDate: slot.startDate, endDate: slot.endDate, pricePlanId: slot.pricePlanId,
    unitPrice: slot.unitPrice, airConditioning: slot.airConditioning, status: slot.status, note: slot.note,
    scheduleRuleCount: slot.scheduleRuleCount,
    schedules: rules.filter(rule => !rule.activeTo).map(rule => ({ id: rule.id, version: rule.version, weekday: rule.weekday, startTime: rule.startTime, endTime: rule.endTime, activeFrom: rule.activeFrom })),
  };
}

function publicPeriod(id: string, data: DocumentData): Record<string, unknown> {
  return {
    id, version: Number(data.version), slotId: data.slotId, name: data.slotNameSnapshot, monthKey: data.monthKey,
    startDate: data.startDate, endDate: data.endDate, dueDate: data.dueDate, plannedSessions: Number(data.plannedSessions),
    unitPrice: Number(data.unitPrice), amountDue: Number(data.amountDue), amountPaid: Number(data.amountPaid),
    balance: Number(data.balance), status: data.status, paymentId: data.paymentId || undefined, frozen: data.frozen === true,
    sourceFingerprint: data.sourceFingerprint,
  };
}

function periodTotals(periods: Array<DocumentData>): { totalSessions: number; amountDue: number; amountPaid: number; balance: number } {
  return periods.reduce<{ totalSessions: number; amountDue: number; amountPaid: number; balance: number }>((sum, period) => ({
    totalSessions: sum.totalSessions + Number(period.plannedSessions || 0),
    amountDue: sum.amountDue + Number(period.amountDue || 0),
    amountPaid: sum.amountPaid + Number(period.amountPaid || 0),
    balance: sum.balance + Number(period.balance || 0),
  }), { totalSessions: 0, amountDue: 0, amountPaid: 0, balance: 0 });
}

function publicPayment(id: string, data: DocumentData): Record<string, unknown> {
  const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString() : String(data.createdAt || '');
  return {
    id, version: Number(data.version), receiptNumber: String(data.receiptNumber || id), slotId: String(data.slotId || ''),
    periodId: data.periodId, monthKey: data.monthKey, paidDate: data.paidDate,
    amount: Number(data.amount), method: data.method, transactionType: data.transactionType,
    status: data.status, note: String(data.note || ''), createdAt, createdBy: String(data.createdBy || ''),
  };
}

export async function getRentalMonth(db: Firestore, raw: unknown): Promise<Record<string, unknown>> {
  try {
    const request = record(raw);
    knownKeys(request, ['requestId', 'monthKey']);
    const monthKey = assertMonthKey(String(request.monthKey || ''));
    const [slotsSnapshot, periodsSnapshot, paymentsSnapshot, plansSnapshot] = await Promise.all([
      db.collection('rentalSlots').limit(20).get(),
      db.collection('rentalPeriods').where('monthKey', '==', monthKey).limit(20).get(),
      db.collection('rentalPayments').where('monthKey', '==', monthKey).limit(50).get(),
      db.collection('rentalPricePlans').where('status', '==', 'active').limit(10).get(),
    ]);
    const slots = await Promise.all(slotsSnapshot.docs.map(async document => {
      const rules = await document.ref.collection('scheduleRules').limit(20).get();
      return publicSlot(document.data() as RentalSlotDocument, rules.docs.map(item => ruleFromData(item.id, item.data())));
    }));
    const periods = periodsSnapshot.docs.map(document => publicPeriod(document.id, document.data()));
    const payments = paymentsSnapshot.docs.map(document => publicPayment(document.id, document.data()));
    const kpis = periodTotals(periods);
    const pricePlans: Array<Record<string, unknown>> = plansSnapshot.docs.map(document => ({ id: document.id, ...document.data() }));
    pricePlans.sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    return { contractVersion: RENTAL_CONTRACT_VERSION, monthKey, slots, periods, payments, kpis, pricePlans, generatedAt: new Date().toISOString(), source: 'firebase' };
  } catch (error) { return errorCode(error); }
}

export async function reconcileRentalMonth(db: Firestore, raw: unknown): Promise<Record<string, unknown>> {
  try {
    const request = record(raw);
    knownKeys(request, ['requestId', 'monthKey']);
    const monthKey = assertMonthKey(String(request.monthKey || ''));
    const [slotsSnapshot, periodsSnapshot, paymentsSnapshot, summary] = await Promise.all([
      db.collection('rentalSlots').get(),
      db.collection('rentalPeriods').where('monthKey', '==', monthKey).get(),
      db.collection('rentalPayments').where('monthKey', '==', monthKey).get(),
      db.doc('monthlySummaries/rental_' + monthKey).get(),
    ]);
    const actualPeriods = new Map(periodsSnapshot.docs.map(document => [document.id, document.data()]));
    const issues: Array<Record<string, unknown>> = [];
    const month = monthBounds(monthKey);
    const occupied: RentalScheduleRule[] = [];
    for (const slotSnapshot of slotsSnapshot.docs) {
      const rulesSnapshot = await slotSnapshot.ref.collection('scheduleRules').get();
      const id = `${slotSnapshot.id}_${monthKey}`;
      const actual = actualPeriods.get(id);
      actualPeriods.delete(id);
      const rules = rulesSnapshot.docs.map(item => ruleFromData(item.id, item.data()));
      let invalid = false;
      for (const rule of rules) {
        try { validateScheduleRules([rule]); }
        catch {
          invalid = true;
          issues.push({ code: 'INVALID_SCHEDULE_RULE', slotId: slotSnapshot.id, ruleId: rule.id, periodId: id });
        }
      }
      if (invalid) continue;
      let expected: RentalPeriodCalculation | null;
      try {
        expected = calculateRentalPeriod({
          slot: slotCore(slotSnapshot.id, slotSnapshot.data()), rules,
          monthKey, today: todayInVietnam(), frozen: actual ? frozenFromPeriod(actual) : undefined,
        });
      } catch {
        issues.push({ code: 'INVALID_SLOT_CALCULATION', slotId: slotSnapshot.id, periodId: id });
        continue;
      }
      if (slotSnapshot.get('status') !== 'inactive') {
        const slotRules = boundedRules(rules, slotSnapshot.get('startDate'), slotSnapshot.get('endDate'));
        for (const rule of boundedRules(slotRules, month.start, month.end)) {
          if (occupied.some(other => rulesConflict(rule, other))) {
            issues.push({ code: 'SCHEDULE_CONFLICT', slotId: slotSnapshot.id, ruleId: rule.id, periodId: id });
          }
          occupied.push(rule);
        }
      }
      const cleared = actual && actual.status === 'paid'
        && actual.frozen !== true && !actual.paymentId
        && ['plannedSessions', 'billableSessions', 'amountDue', 'amountPaid', 'balance'].every(field => Number(actual[field]) === 0);
      if (!expected && actual && !cleared) issues.push({ code: 'UNEXPECTED_PERIOD', periodId: id });
      if (expected && !actual) issues.push({ code: 'MISSING_PERIOD', periodId: id });
      if (expected && actual) {
        for (const field of ['plannedSessions', 'billableSessions', 'dueDate', 'unitPrice', 'amountDue', 'amountPaid', 'balance', 'status'] as const) {
          if (expected[field] !== actual[field]) issues.push({ code: 'PERIOD_MISMATCH', periodId: id, field, expected: expected[field], actual: actual[field] });
        }
      }
    }
    for (const periodId of actualPeriods.keys()) issues.push({ code: 'ORPHAN_PERIOD', periodId });
    const confirmed = paymentsSnapshot.docs.filter(document => document.get('status') === 'confirmed');
    const paidByPeriod = new Map<string, number>();
    for (const payment of confirmed) {
      const key = String(payment.get('periodId') || '');
      paidByPeriod.set(key, (paidByPeriod.get(key) || 0) + Number(payment.get('amount') || 0));
    }
    for (const period of periodsSnapshot.docs) {
      if ((paidByPeriod.get(period.id) || 0) !== period.get('amountPaid')) issues.push({ code: 'PAYMENT_PERIOD_MISMATCH', periodId: period.id });
      paidByPeriod.delete(period.id);
    }
    for (const periodId of paidByPeriod.keys()) issues.push({ code: 'ORPHAN_PAYMENT', periodId });
    const periodTotalsValue = periodTotals(periodsSnapshot.docs.map(document => document.data()));
    if (!summary.exists) issues.push({ code: 'MISSING_SUMMARY' });
    else for (const [field, expected] of Object.entries(periodTotalsValue)) {
      if (summary.get(field) !== expected) issues.push({ code: 'SUMMARY_MISMATCH', field, expected, actual: summary.get(field) ?? null });
    }
    const paymentTotal = confirmed.reduce((sum, document) => sum + Number(document.get('amount') || 0), 0);
    if (paymentTotal !== periodTotalsValue.amountPaid) issues.push({ code: 'PAYMENT_TOTAL_MISMATCH', expected: periodTotalsValue.amountPaid, actual: paymentTotal });
    return {
      contractVersion: RENTAL_CONTRACT_VERSION, monthKey, ok: issues.length === 0, issues,
      counts: { slots: slotsSnapshot.size, periods: periodsSnapshot.size, payments: paymentsSnapshot.size, confirmedPayments: confirmed.length, targetSessionsStored: 0 },
      totals: { ...periodTotalsValue, confirmedPaymentAmount: paymentTotal }, generatedAt: new Date().toISOString(),
    };
  } catch (error) { return errorCode(error); }
}
