import { logger } from 'firebase-functions';
import { createHash } from 'node:crypto';
import { isUuid } from './mutations';

const BLOCKED_KEYS = /token|secret|password|phone|cccd|identity|email|address|payload/i;

export function sanitizeMetadata(metadata: Record<string, unknown> = {}): Record<string, unknown> {
  return Object.fromEntries(Object.entries(metadata)
    .filter(([key]) => !BLOCKED_KEYS.test(key))
    .map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, 160) : value]));
}

const safeErrorCode = (value: unknown): string | number | undefined => {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (typeof value === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(value)) return value;
  return undefined;
};

export function safeErrorMetadata(error: unknown): Record<string, unknown> {
  const candidate = error && typeof error === 'object' ? error as Record<string, unknown> : {};
  const message = typeof candidate.message === 'string' ? candidate.message : String(error ?? '');
  const errorName = typeof candidate.name === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate.name)
    ? candidate.name
    : 'Error';
  const errorCode = safeErrorCode(candidate.code);
  const reason = /requires a COLLECTION_GROUP_ASC index/i.test(message)
    ? 'FIRESTORE_COLLECTION_GROUP_INDEX_MISSING'
    : /FAILED_PRECONDITION/i.test(message)
      ? 'FIRESTORE_FAILED_PRECONDITION'
      : /DEADLINE_EXCEEDED|timeout/i.test(message)
        ? 'UPSTREAM_TIMEOUT'
        : 'UNEXPECTED_INTERNAL_ERROR';
  return {
    errorName,
    ...(errorCode == null ? {} : { errorCode }),
    errorReason: reason,
    errorFingerprint: createHash('sha256').update(message).digest('hex').slice(0, 16),
  };
}

export function logEvent(eventName: string, metadata: Record<string, unknown> = {}) {
  const safe = sanitizeMetadata(metadata);
  if (typeof safe.requestId !== 'string' || !isUuid(safe.requestId)) delete safe.requestId;
  if (safe.outcome === 'rejected') delete safe.action;
  logger.info(eventName, {
    eventName,
    environment: process.env.FUNCTIONS_EMULATOR === 'true' ? 'local' : process.env.LTN_FIREBASE_ENV || 'unknown',
    service: 'function',
    ...safe,
  });
}
