import type { Firestore } from 'firebase-admin/firestore';

import { DOMAIN_KEYS, SYSTEM_CAPABILITIES_CONTRACT, type Actor, type DomainKey } from './contracts';

type DomainCapability = {
  state: string;
  readSource: 'gas' | 'firebase';
  writeSource: 'gas' | 'firebase' | 'locked';
  readContract: string;
  writeContract?: string;
  writesEnabled: boolean;
  calculationVersion?: string;
};

const READ_CONTRACTS: Record<DomainKey, string> = {
  training: 'training-v1',
  enrollment: 'enrollment-v1',
  operations: 'operations-v1',
  scores: 'scores-v3-firestore',
  finance: 'finance-v1',
  rental: 'rental-firebase-v1',
  reports: 'reports-v1',
  portal: 'portal-v2-firestore',
};

export function lockedDomainCapabilities(): Record<DomainKey, DomainCapability> {
  return Object.fromEntries(DOMAIN_KEYS.map(key => [key, {
    state: 'LEGACY_ONLY',
    readSource: 'gas',
    writeSource: 'locked',
    readContract: READ_CONTRACTS[key],
    writesEnabled: false,
  }])) as Record<DomainKey, DomainCapability>;
}

export async function buildSystemCapabilities(db: Firestore, actor?: Actor) {
  const routing = await db.doc('settings/backendRouting').get();
  const data = routing.exists ? routing.data() || {} : {};
  const configuredDomains = data.domains && typeof data.domains === 'object' ? data.domains as Record<string, Partial<DomainCapability>> : {};
  const locked = lockedDomainCapabilities();
  const globalWriteLocked = data.globalWriteLocked !== false;

  const domains = Object.fromEntries(DOMAIN_KEYS.map(key => {
    const configured = configuredDomains[key];
    if (!configured) return [key, locked[key]];
    const writesEnabled = !globalWriteLocked && configured.writesEnabled === true;
    return [key, {
      ...locked[key],
      ...configured,
      writeSource: writesEnabled ? configured.writeSource || 'locked' : 'locked',
      writesEnabled,
    }];
  })) as Record<DomainKey, DomainCapability>;

  return {
    contractVersion: SYSTEM_CAPABILITIES_CONTRACT,
    environment: process.env.FUNCTIONS_EMULATOR === 'true' ? 'local' : process.env.LTN_FIREBASE_ENV || 'unknown',
    region: 'asia-southeast1',
    serverTime: new Date().toISOString(),
    maintenance: {
      globalWriteLocked,
      message: typeof data.message === 'string' ? data.message : undefined,
      expectedEndAt: typeof data.expectedEndAt === 'string' ? data.expectedEndAt : undefined,
    },
    ...(actor ? { actor: { role: actor.role, capabilities: actor.capabilities } } : {}),
    domains,
  };
}
