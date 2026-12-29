import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import type { Actor, DomainKey } from './contracts';
import { checkWriteFields, invalidInput } from './writeValidation';

export const WRITE_COMMAND_CONTRACT = 'write-command-v1' as const;

export type WriteCommand<T extends Record<string, unknown>> = {
  requestId: string;
  payload: T;
  expectedVersion?: number;
  reason?: string;
};

export type WriteAccessDecision = {
  allowed: boolean;
  code: 'OK' | 'GLOBAL_WRITE_LOCKED' | 'DOMAIN_NOT_CONFIGURED' | 'DOMAIN_WRITE_LOCKED' | 'WRITE_CONTRACT_MISMATCH' | 'WRITE_PILOT_EXPIRED';
};

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const timestampMillis = (value: unknown): number | null => {
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return null;
};

export function parseWriteCommand<T extends Record<string, unknown>>(value: unknown): WriteCommand<T> {
  if (!isRecord(value)) throw new HttpsError('invalid-argument', 'Lệnh ghi không hợp lệ.');
  const requestId = typeof value.requestId === 'string' ? value.requestId.trim() : '';
  if (!isUuid(requestId)) throw new HttpsError('invalid-argument', 'requestId phải là UUID hợp lệ.');
  if (!isRecord(value.payload)) throw new HttpsError('invalid-argument', 'payload ghi không hợp lệ.');
  checkWriteFields(value.payload);
  if (value.reason != null && typeof value.reason !== 'string') invalidInput('Lý do');

  const expectedVersion = value.expectedVersion;
  if (expectedVersion != null && (!Number.isSafeInteger(expectedVersion) || Number(expectedVersion) < 1)) {
    throw new HttpsError('invalid-argument', 'expectedVersion không hợp lệ.');
  }
  const reason = typeof value.reason === 'string' ? value.reason.trim() : undefined;
  if (reason && reason.length > 240) throw new HttpsError('invalid-argument', 'Lý do thay đổi vượt quá 240 ký tự.');

  return {
    requestId,
    payload: value.payload as T,
    ...(expectedVersion == null ? {} : { expectedVersion: Number(expectedVersion) }),
    ...(reason ? { reason } : {}),
  };
}

export function requireMutationRole(actor: Actor, allowedRoles: Actor['role'][] = ['owner', 'admin']): void {
  if (!allowedRoles.includes(actor.role)) throw new HttpsError('permission-denied', 'Tài khoản không có quyền thực hiện thao tác ghi này.');
}

export function evaluateDomainWriteAccess(
  routing: Record<string, unknown>,
  domain: DomainKey,
  expectedContract: string,
  nowMillis = Date.now(),
): WriteAccessDecision {
  if (routing.globalWriteLocked !== false) return { allowed: false, code: 'GLOBAL_WRITE_LOCKED' };
  const domains = isRecord(routing.domains) ? routing.domains : {};
  const configured = isRecord(domains[domain]) ? domains[domain] as Record<string, unknown> : null;
  if (!configured) return { allowed: false, code: 'DOMAIN_NOT_CONFIGURED' };
  if (
    configured.state !== 'FIREBASE_WRITE'
    || configured.readSource !== 'firebase'
    || configured.writeSource !== 'firebase'
    || configured.writesEnabled !== true
  ) return { allowed: false, code: 'DOMAIN_WRITE_LOCKED' };
  if (configured.writeContract !== expectedContract) return { allowed: false, code: 'WRITE_CONTRACT_MISMATCH' };
  const expiresAt = timestampMillis(configured.writePilotExpiresAt);
  if (expiresAt != null && expiresAt <= nowMillis) return { allowed: false, code: 'WRITE_PILOT_EXPIRED' };
  return { allowed: true, code: 'OK' };
}

export async function requireDomainWritesEnabled(
  db: Firestore,
  domain: DomainKey,
  expectedContract: string,
): Promise<void> {
  const snapshot = await db.doc('settings/backendRouting').get();
  const decision = evaluateDomainWriteAccess(snapshot.exists ? snapshot.data() || {} : {}, domain, expectedContract);
  if (!decision.allowed) {
    throw new HttpsError('failed-precondition', `Ghi Firebase đang bị khóa (${decision.code}).`);
  }
}
