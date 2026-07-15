import { DOMAIN_KEYS, type DomainKey } from '../../contracts/common';
import { SYSTEM_CAPABILITIES_CONTRACT, type DomainCapability, type SystemCapabilities } from '../../contracts/capabilities';
import type { SystemRepository } from '../../repositories/interfaces';

const LEGACY_CONTRACTS: Record<DomainKey, string> = {
  training: 'legacy-main',
  enrollment: 'legacy-main',
  operations: 'legacy-main',
  scores: 'scores-v2',
  finance: 'legacy-main',
  rental: '5.0-calendar-month',
  reports: 'legacy-main',
  portal: 'portal-v1-gas',
};

export class GasSystemRepository implements SystemRepository {
  async getCapabilities(): Promise<SystemCapabilities> {
    const domains = Object.fromEntries(DOMAIN_KEYS.map(key => [key, {
      state: 'LEGACY_ONLY',
      readSource: 'gas',
      writeSource: key === 'portal' ? 'locked' : 'gas',
      readContract: LEGACY_CONTRACTS[key],
      writeContract: key === 'portal' ? undefined : LEGACY_CONTRACTS[key],
      writesEnabled: key !== 'portal',
    } satisfies DomainCapability])) as Record<DomainKey, DomainCapability>;

    return {
      contractVersion: SYSTEM_CAPABILITIES_CONTRACT,
      environment: 'prod',
      region: 'asia-southeast1',
      serverTime: new Date().toISOString(),
      maintenance: { globalWriteLocked: false },
      domains,
    };
  }
}
