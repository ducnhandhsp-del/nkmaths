import { GasSystemRepository } from '../adapters/gas/systemRepository';
import { FirebaseSystemRepository } from '../adapters/firebase/systemRepository';
import { FirebaseRentalRepository } from '../adapters/firebase/rentalRepository';
import { readFirebaseClientConfig, type FirebaseClientConfig } from '../../firebase/config';
import type { RepositoryContext } from './interfaces';

export function createRepositoryContext(config: FirebaseClientConfig = readFirebaseClientConfig()): RepositoryContext {
  if (config.profile === 'legacy') {
    return { source: 'gas', system: new GasSystemRepository() };
  }
  if (!config.enabled) throw new Error('Firebase repository bị khóa vì thiếu cấu hình.');
  return { source: 'firebase', system: new FirebaseSystemRepository(config), rental: new FirebaseRentalRepository(config) };
}
