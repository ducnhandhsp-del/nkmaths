import { DOMAIN_KEYS, isRecord, parseApiEnvelope, type ApiEnvelope, type DomainKey, type DomainState } from './common';

export const SYSTEM_CAPABILITIES_CONTRACT = 'system-capabilities-v1';

export type ActionCapability =
  | 'finance.view'
  | 'finance.create'
  | 'finance.edit'
  | 'finance.confirm'
  | 'finance.void'
  | 'finance.adjust'
  | 'finance.transfer'
  | 'finance.refund'
  | 'finance.reconcile'
  | 'reports.view'
  | 'reports.rebuild'
  | 'settings.manage'
  | 'data.migrate'
  | 'users.manage';

export type DomainCapability = {
  state: DomainState;
  readSource: 'gas' | 'firebase';
  writeSource: 'gas' | 'firebase' | 'locked';
  readContract: string;
  writeContract?: string;
  writesEnabled: boolean;
  calculationVersion?: string;
};

export type SystemCapabilities = {
  contractVersion: typeof SYSTEM_CAPABILITIES_CONTRACT;
  environment: 'local' | 'dev' | 'staging' | 'prod';
  region: 'asia-southeast1';
  serverTime: string;
  maintenance: {
    globalWriteLocked: boolean;
    message?: string;
    expectedEndAt?: string;
  };
  actor?: {
    role: 'owner' | 'admin';
    capabilities: ActionCapability[];
  };
  domains: Record<DomainKey, DomainCapability>;
};

const DOMAIN_STATES = new Set<DomainState>([
  'LEGACY_ONLY', 'MIRROR_READ', 'SHADOW_COMPARE', 'FIREBASE_READ',
  'FIREBASE_WRITE', 'LEGACY_READ_ONLY', 'RETIRED',
]);

function parseDomainCapability(value: unknown): DomainCapability {
  if (!isRecord(value)) throw new Error('Domain capability không hợp lệ.');
  if (!DOMAIN_STATES.has(value.state as DomainState)) throw new Error('Domain state không hợp lệ.');
  if (value.readSource !== 'gas' && value.readSource !== 'firebase') throw new Error('Domain readSource không hợp lệ.');
  if (!['gas', 'firebase', 'locked'].includes(String(value.writeSource))) throw new Error('Domain writeSource không hợp lệ.');
  if (typeof value.readContract !== 'string' || !value.readContract) throw new Error('Domain thiếu readContract.');
  if (typeof value.writesEnabled !== 'boolean') throw new Error('Domain thiếu writesEnabled.');
  return value as DomainCapability;
}

export function parseSystemCapabilities(value: unknown): SystemCapabilities {
  if (!isRecord(value)) throw new Error('System capabilities không hợp lệ.');
  if (!['local', 'dev', 'staging', 'prod'].includes(String(value.environment))) throw new Error('Capabilities environment không hợp lệ.');
  if (value.region !== 'asia-southeast1') throw new Error('Capabilities region không hợp lệ.');
  if (!isRecord(value.maintenance) || typeof value.maintenance.globalWriteLocked !== 'boolean') {
    throw new Error('Capabilities maintenance không hợp lệ.');
  }
  if (!isRecord(value.domains)) throw new Error('Capabilities domains không hợp lệ.');
  if (value.actor != null) {
    if (!isRecord(value.actor) || !['owner', 'admin'].includes(String(value.actor.role)) || !Array.isArray(value.actor.capabilities)) {
      throw new Error('Actor capabilities không hợp lệ.');
    }
  }

  const domains = Object.fromEntries(DOMAIN_KEYS.map(key => [key, parseDomainCapability(value.domains[key])])) as Record<DomainKey, DomainCapability>;
  return { ...value, contractVersion: SYSTEM_CAPABILITIES_CONTRACT, domains } as SystemCapabilities;
}

export function hasActionCapability(capabilities: SystemCapabilities | null, capability: ActionCapability): boolean {
  return capabilities?.actor?.capabilities.includes(capability) === true;
}

export function parseSystemCapabilitiesEnvelope(raw: unknown): ApiEnvelope<SystemCapabilities> {
  return parseApiEnvelope(raw, SYSTEM_CAPABILITIES_CONTRACT, parseSystemCapabilities);
}

export function assertDomainMutationAllowed(
  capabilities: SystemCapabilities,
  domain: DomainKey,
  expectedSource: 'gas' | 'firebase',
  expectedContract?: string,
) {
  const capability = capabilities.domains[domain];
  if (capabilities.maintenance.globalWriteLocked || !capability.writesEnabled || capability.writeSource === 'locked') {
    throw new Error('Thao tác ghi đang bị khóa để bảo vệ dữ liệu.');
  }
  if (capability.writeSource !== expectedSource) throw new Error('Nguồn ghi không khớp cấu hình an toàn.');
  if (expectedContract && capability.writeContract !== expectedContract) throw new Error('Contract ghi chưa tương thích.');
}
