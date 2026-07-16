import { mapFirebaseRentalMonthToUi } from '../data/adapters/firebase/rentalUiMapper';
import { createRepositoryContext } from '../data/repositories/repositoryFactory';
import type { RentalFirebaseBridge } from '../useRoomRental';
import { initializeFirebaseAppCheck } from './appCheck';
import { getAdminFirebaseAuth } from './auth';
import { assertBackendEnvironment, readFirebaseClientConfig } from './config';

export function createRentalStagingBridge(): RentalFirebaseBridge {
  const config = readFirebaseClientConfig();
  if (config.environment !== 'staging') throw new Error('Rental staging bridge chỉ được dùng ở staging.');
  const repositories = createRepositoryContext(config);
  if (!repositories.rental) throw new Error('Firebase Rental Repository chưa sẵn sàng.');

  return {
    async loadMonth(monthKey: string) {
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
      const firebaseMonth = await repositories.rental!.getMonth(monthKey, crypto.randomUUID());
      return mapFirebaseRentalMonthToUi(firebaseMonth);
    },
  };
}
