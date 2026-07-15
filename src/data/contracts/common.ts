export const DOMAIN_KEYS = [
  'training',
  'enrollment',
  'operations',
  'scores',
  'finance',
  'rental',
  'reports',
  'portal',
] as const;

export type DomainKey = typeof DOMAIN_KEYS[number];
export type DomainState =
  | 'LEGACY_ONLY'
  | 'MIRROR_READ'
  | 'SHADOW_COMPARE'
  | 'FIREBASE_READ'
  | 'FIREBASE_WRITE'
  | 'LEGACY_READ_ONLY'
  | 'RETIRED';

export type ErrorCode =
  | 'AUTH_REQUIRED'
  | 'ACCESS_DENIED'
  | 'APP_CHECK_REQUIRED'
  | 'VALIDATION_FAILED'
  | 'CONTRACT_MISMATCH'
  | 'VERSION_CONFLICT'
  | 'IDEMPOTENCY_CONFLICT'
  | 'NOT_FOUND'
  | 'WRITE_LOCKED'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'INTERNAL';

export type ApiError = {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  fieldErrors?: Record<string, string>;
  currentVersion?: number | string;
  details?: Record<string, unknown>;
};

export type ApiEnvelope<T> = {
  ok: boolean;
  contractVersion: string;
  requestId: string;
  correlationId: string;
  serverTime: string;
  data?: T;
  error?: ApiError;
};

export type CommandRequest<T> = {
  contractVersion: string;
  requestId: string;
  expectedVersion?: number | string;
  payload: T;
};

export type MutationOptions = {
  requestId: string;
  expectedVersion?: number | string;
};

export function createRequestId(): string {
  const id = globalThis.crypto?.randomUUID?.();
  if (!id) throw new Error('Trình duyệt không hỗ trợ UUID an toàn.');
  return id;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function isIsoDateTime(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

export function parseApiEnvelope<T>(
  raw: unknown,
  minimumContract: string,
  parseData: (value: unknown) => T,
): ApiEnvelope<T> {
  if (!isRecord(raw)) throw new Error('Response backend không phải object.');
  if (raw.contractVersion !== minimumContract) throw new Error('Backend chưa dùng contract tương thích.');
  if (typeof raw.ok !== 'boolean') throw new Error('Response backend thiếu trạng thái ok.');
  if (typeof raw.requestId !== 'string' || !raw.requestId) throw new Error('Response backend thiếu requestId.');
  if (typeof raw.correlationId !== 'string' || !raw.correlationId) throw new Error('Response backend thiếu correlationId.');
  if (!isIsoDateTime(raw.serverTime)) throw new Error('Response backend thiếu serverTime hợp lệ.');

  if (raw.ok) {
    return {
      ok: true,
      contractVersion: minimumContract,
      requestId: raw.requestId,
      correlationId: raw.correlationId,
      serverTime: raw.serverTime,
      data: parseData(raw.data),
    };
  }

  if (!isRecord(raw.error) || typeof raw.error.code !== 'string' || typeof raw.error.message !== 'string') {
    throw new Error('Response backend thiếu error contract.');
  }
  return {
    ok: false,
    contractVersion: minimumContract,
    requestId: raw.requestId,
    correlationId: raw.correlationId,
    serverTime: raw.serverTime,
    error: raw.error as ApiError,
  };
}
