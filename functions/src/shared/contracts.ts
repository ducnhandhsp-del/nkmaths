export const REGION = 'asia-southeast1' as const;
export const SYSTEM_CAPABILITIES_CONTRACT = 'system-capabilities-v1' as const;

export const DOMAIN_KEYS = [
  'training', 'enrollment', 'operations', 'scores',
  'finance', 'rental', 'reports', 'portal',
] as const;

export type DomainKey = typeof DOMAIN_KEYS[number];

export type Actor = {
  uid: string;
  role: 'owner' | 'admin';
  capabilities: import('./permissions').ActionCapability[];
};

export type ApiEnvelope<T> = {
  ok: boolean;
  contractVersion: string;
  requestId: string;
  correlationId: string;
  serverTime: string;
  data?: T;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
};

export function successEnvelope<T>(contractVersion: string, requestId: string, data: T): ApiEnvelope<T> {
  return {
    ok: true,
    contractVersion,
    requestId,
    correlationId: requestId,
    serverTime: new Date().toISOString(),
    data,
  };
}
