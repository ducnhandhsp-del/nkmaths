import type { SystemCapabilities } from '../contracts/capabilities';
import type { FirebaseRentalMonth } from '../contracts/rental';

export interface SystemRepository {
  getCapabilities(): Promise<SystemCapabilities>;
}

export interface RentalRepository {
  getMonth(monthKey: string, requestId: string): Promise<FirebaseRentalMonth>;
  createSlot(input: Record<string, unknown>): Promise<Record<string, unknown>>;
  updateSlot(input: Record<string, unknown>): Promise<Record<string, unknown>>;
  endSlot(input: Record<string, unknown>): Promise<Record<string, unknown>>;
  collectPeriod(input: Record<string, unknown>): Promise<Record<string, unknown>>;
  voidPayment(input: Record<string, unknown>): Promise<Record<string, unknown>>;
  rebuildPeriods(input: Record<string, unknown>): Promise<Record<string, unknown>>;
  reconcileMonth(monthKey: string, requestId: string): Promise<Record<string, unknown>>;
}

export type RepositoryContext = {
  source: 'gas' | 'firebase';
  system: SystemRepository;
  rental?: RentalRepository;
};
