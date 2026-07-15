import type { SystemCapabilities } from '../contracts/capabilities';

export interface SystemRepository {
  getCapabilities(): Promise<SystemCapabilities>;
}

export type RepositoryContext = {
  source: 'gas' | 'firebase';
  system: SystemRepository;
};
