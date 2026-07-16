import { parseApiEnvelope, type ApiEnvelope } from '../../contracts/common';
import { parseRentalMonth, parseRentalMonthEnvelope, RENTAL_FIREBASE_CONTRACT, type FirebaseRentalMonth } from '../../contracts/rental';
import type { RentalRepository } from '../../repositories/interfaces';
import { getFirebaseFunctions } from '../../../firebase/functions';
import type { FirebaseClientConfig } from '../../../firebase/config';

export class FirebaseRentalRepository implements RentalRepository {
  constructor(private readonly config: FirebaseClientConfig) {}

  private async call<T>(name: string, payload: Record<string, unknown>, parseData: (value: unknown) => T): Promise<T> {
    const functions = await getFirebaseFunctions('admin', this.config);
    const { httpsCallable } = await import('firebase/functions');
    const result = await httpsCallable<Record<string, unknown>, unknown>(functions, name)(payload);
    const envelope: ApiEnvelope<T> = parseApiEnvelope(result.data, RENTAL_FIREBASE_CONTRACT, parseData);
    if (!envelope.ok || envelope.data === undefined) throw new Error(envelope.error?.message || 'Firebase Thuê phòng không trả dữ liệu.');
    return envelope.data;
  }

  async getMonth(monthKey: string, requestId: string): Promise<FirebaseRentalMonth> {
    const functions = await getFirebaseFunctions('admin', this.config);
    const { httpsCallable } = await import('firebase/functions');
    const result = await httpsCallable<Record<string, unknown>, unknown>(functions, 'rentalGetMonth')({ monthKey, requestId });
    const envelope = parseRentalMonthEnvelope(result.data);
    if (!envelope.ok || !envelope.data) throw new Error(envelope.error?.message || 'Không tải được Thuê phòng Firebase.');
    return envelope.data;
  }

  createSlot(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.call('rentalCreateSlot', input, value => value as Record<string, unknown>);
  }

  updateSlot(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.call('rentalUpdateSlot', input, value => value as Record<string, unknown>);
  }

  endSlot(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.call('rentalEndSlot', input, value => value as Record<string, unknown>);
  }

  collectPeriod(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.call('rentalCollectPeriod', input, value => value as Record<string, unknown>);
  }

  voidPayment(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.call('rentalVoidPayment', input, value => value as Record<string, unknown>);
  }

  rebuildPeriods(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.call('rentalRebuildPeriods', input, value => value as Record<string, unknown>);
  }

  reconcileMonth(monthKey: string, requestId: string): Promise<Record<string, unknown>> {
    return this.call('rentalReconcileMonth', { monthKey, requestId }, value => value as Record<string, unknown>);
  }
}
