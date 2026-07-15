import { logger } from 'firebase-functions';

const BLOCKED_KEYS = /token|secret|password|phone|cccd|identity|email|address|payload/i;

export function sanitizeMetadata(metadata: Record<string, unknown> = {}): Record<string, unknown> {
  return Object.fromEntries(Object.entries(metadata)
    .filter(([key]) => !BLOCKED_KEYS.test(key))
    .map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, 160) : value]));
}

export function logEvent(eventName: string, metadata: Record<string, unknown> = {}) {
  logger.info(eventName, {
    eventName,
    environment: process.env.FUNCTIONS_EMULATOR === 'true' ? 'local' : process.env.LTN_FIREBASE_ENV || 'unknown',
    service: 'function',
    ...sanitizeMetadata(metadata),
  });
}
