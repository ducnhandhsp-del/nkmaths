import { mapFirebaseRentalMonthToUi } from '../data/adapters/firebase/rentalUiMapper';
import { createRepositoryContext } from '../data/repositories/repositoryFactory';
import type { RentalFirebaseBridge, RentalSlotInput } from '../useRoomRental';
import { initializeFirebaseAppCheck } from './appCheck';
import { getAdminFirebaseAuth } from './auth';
import { assertBackendEnvironment, readFirebaseClientConfig } from './config';

export function createRentalStagingBridge(): RentalFirebaseBridge {
  const config = readFirebaseClientConfig();
  if (config.environment !== 'staging' && config.environment !== 'prod') {
    throw new Error('Rental Firebase bridge chỉ được dùng ở staging/production.');
  }
  const repositories = createRepositoryContext(config);
  if (!repositories.rental) throw new Error('Firebase Rental Repository chưa sẵn sàng.');

  const toYmd = (value: string): string => /^\d{2}\/\d{2}\/\d{4}$/.test(value)
    ? `${value.slice(6, 10)}-${value.slice(3, 5)}-${value.slice(0, 2)}`
    : value.slice(0, 10);
  const ensureAccess = async (requireWrite = false) => {
      await initializeFirebaseAppCheck('admin', config);
      const auth = await getAdminFirebaseAuth(config);
      await auth.authStateReady();
      if (!auth.currentUser) throw new Error('Cần đăng nhập Google trên trang staging smoke trước khi mở Thuê phòng Firebase.');
      const capabilities = await repositories.system.getCapabilities();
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
      const firebaseMonth = await repositories.rental!.getMonth(monthKey, crypto.randomUUID());
      return { snapshot: mapFirebaseRentalMonthToUi(firebaseMonth), readOnly: !access.writesEnabled };
    },
    async saveSlot(input, current, monthKey) {
      await ensureAccess(true);
      if (input.id) {
        if (!current?.version) throw new Error('Suất thuê thiếu version để cập nhật an toàn.');
        await repositories.rental!.updateSlot({
          requestId: crypto.randomUUID(), slotId: input.id, expectedVersion: current.version,
          effectiveFrom: `${monthKey}-01`, payload: payloadOf(input),
        });
        await repositories.rental!.rebuildPeriods({ requestId: crypto.randomUUID(), monthKey, slotId: input.id });
        return;
      }
      const created = await repositories.rental!.createSlot({ requestId: crypto.randomUUID(), payload: payloadOf(input) });
      const slotId = String(created.id || '');
      if (!slotId) throw new Error('Firebase không trả ID suất thuê vừa tạo.');
      await repositories.rental!.rebuildPeriods({ requestId: crypto.randomUUID(), monthKey, slotId });
    },
    async collectPeriod(input, period) {
      await ensureAccess(true);
      await repositories.rental!.collectPeriod({
        requestId: crypto.randomUUID(), periodId: input.periodId, expectedVersion: period.version,
        paidDate: toYmd(input.date), method: input.method, note: input.note,
      });
    },
    async voidPayment(input, payment) {
      await ensureAccess(true);
      await repositories.rental!.voidPayment({
        requestId: crypto.randomUUID(), paymentId: input.paymentId, expectedVersion: payment.version, reason: input.reason,
      });
    },
  };
}
