import type { RentalMonthlyPeriod, RentalPayment, RentalPricePlan, RentalSlot } from '../../types';

export type RentalSnapshot = {
  month: string;
  slots: RentalSlot[];
  monthlyPeriods: RentalMonthlyPeriod[];
  payments: RentalPayment[];
  pricePlans: RentalPricePlan[];
  cachedAt: number;
};

type RentalCache = { months: Record<string, RentalSnapshot> };

export const RENTAL_CACHE_KEY = 'ltn-room-rental-cache-v5';
export const RENTAL_CACHE_TTL = 2 * 60 * 1000;

export const currentRentalMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

export function readRentalCache(cacheKey: string): RentalCache {
  try {
    const parsed = JSON.parse(localStorage.getItem(cacheKey) || '{}');
    return { months: parsed?.months && typeof parsed.months === 'object' ? parsed.months : {} };
  } catch {
    return { months: {} };
  }
}

export function writeRentalCache(cacheKey: string, snapshot: RentalSnapshot) {
  try {
    const cache = readRentalCache(cacheKey);
    cache.months[snapshot.month] = snapshot;
    const keys = Object.keys(cache.months).sort().slice(-6);
    cache.months = Object.fromEntries(keys.map(key => [key, cache.months[key]]));
    localStorage.setItem(cacheKey, JSON.stringify(cache));
  } catch {}
}

export function invalidateRentalCache(cacheKey: string) {
  try { localStorage.removeItem(cacheKey); } catch { /* Cache availability must not change the write result. */ }
}
