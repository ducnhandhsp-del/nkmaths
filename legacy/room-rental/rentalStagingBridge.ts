import { mapFirebaseRentalMonthToUi } from '../../src/data/adapters/firebase/rentalUiMapper';
import { FirebaseRentalRepository } from '../../src/data/adapters/firebase/rentalRepository';
import { createRepositoryContext } from '../../src/data/repositories/repositoryFactory';
import type { RentalFirebaseBridge, RentalSlotInput } from './useRoomRental';
import { assertBackendEnvironment, readFirebaseClientConfig } from '../../src/firebase/config';
import { createRentalSlotWorkflow } from './rentalSlotWorkflow';

export function createRentalStagingBridge(): RentalFirebaseBridge {
  const config = readFirebaseClientConfig();
  if (config.environment !== 'staging' && config.environment !== 'prod') {
    throw new Error('Rental Firebase bridge chỉ được dùng ở staging/production.');
  }
  const { system } = createRepositoryContext(config);
  if (!config.enabled || config.profile === 'legacy') throw new Error('Firebase Rental Repository chưa sẵn sàng.');
  const rental = new FirebaseRentalRepository(config);
  const slotWorkflow = createRentalSlotWorkflow();
  const endWorkflow = createRentalSlotWorkflow();
  const slotKey = (input: RentalSlotInput, month: string) => JSON.stringify({ input, month });

  const toYmd = (value: string): string => /^\d{2}\/\d{2}\/\d{4}$/.test(value)
    ? `${value.slice(6, 10)}-${value.slice(3, 5)}-${value.slice(0, 2)}`
    : value.slice(0, 10);
  const ensureAccess = async (requireWrite = false) => {
      const capabilities = await system.getCapabilities();
      assertBackendEnvironment(config, capabilities);
      const rentalCapability = capabilities.domains.rental;
      if (rentalCapability.readSource !== 'firebase' || rentalCapability.readContract !== 'rental-firebase-v1') {
        throw new Error('Routing đọc Thuê phòng Firebase chưa đạt gate staging.');
      }
      const writesEnabled = rentalCapability.state === 'FIREBASE_WRITE' && rentalCapability.writeSource === 'firebase' && rentalCapability.writesEnabled;
      if (requireWrite && !writesEnabled) throw new Error('Cửa sổ Firebase staging write pilot đang khóa hoặc đã hết hạn.');
      return { writesEnabled };
  };
  const payloadOf = (input: RentalSlotInput) => ({
    name: input.name,
    renterName: input.renterName,
    renterPhone: input.renterPhone,
    startDate: toYmd(input.startDate),
    endDate: toYmd(input.endDate),
    pricePlanId: input.pricePlanId,
    note: input.note,
    schedules: input.scheduleSlots,
  });

  return {
    async loadMonth(monthKey: string) {
      const access = await ensureAccess();
      const firebaseMonth = await rental.getMonth(monthKey, crypto.randomUUID());
      return { snapshot: mapFirebaseRentalMonthToUi(firebaseMonth), readOnly: !access.writesEnabled };
    },
    async saveSlot(input, current, monthKey) {
      await ensureAccess(true);
      await slotWorkflow.run(slotKey(input, monthKey), input.expectedVersion ?? current?.version, async (requestId, expectedVersion) => {
        if (input.id) {
          if (!expectedVersion) throw new Error('Suất thuê thiếu version để cập nhật an toàn.');
          await rental.updateSlot({ requestId, slotId: input.id, expectedVersion, effectiveFrom: input.effectiveFrom || `${monthKey}-01`, payload: payloadOf(input) });
          return input.id;
        }
        const created = await rental.createSlot({ requestId, payload: payloadOf(input) });
        return String(created.id || '');
      }, (requestId, slotId) => rental.rebuildPeriods({ requestId, monthKey, slotId }));
    },
    completeSlot(input, monthKey) { slotWorkflow.verified(slotKey(input, monthKey)); },
    async endSlot(input, monthKey) {
      await ensureAccess(true);
      const key = JSON.stringify({ input, monthKey });
      await endWorkflow.run(key, input.expectedVersion, async requestId => {
        await rental.endSlot({ ...input, endDate: toYmd(input.endDate), requestId });
        return input.slotId;
      }, async () => undefined);
    },
    completeEndSlot(input, monthKey) { endWorkflow.verified(JSON.stringify({ input, monthKey })); },
    async collectPeriod(input, period) {
      await ensureAccess(true);
      await rental.collectPeriod({
        requestId: crypto.randomUUID(), periodId: input.periodId, expectedVersion: period.version,
        paidDate: toYmd(input.date), method: input.method, note: input.note,
      });
    },
    async voidPayment(input, payment) {
      await ensureAccess(true);
      await rental.voidPayment({
        requestId: crypto.randomUUID(), paymentId: input.paymentId, expectedVersion: payment.version, reason: input.reason,
      });
    },
  };
}
