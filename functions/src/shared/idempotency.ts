import { createHash } from 'node:crypto';

import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

import type { Actor } from './contracts';
import { isUuid } from './mutations';

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function payloadHash(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}

type IdempotentCommandOptions<T> = {
  db: Firestore;
  actor: Actor;
  requestId: string;
  action: string;
  payload: unknown;
  entityType: string;
  source?: 'admin-web' | 'scheduled-job';
  execute: (transaction: Transaction) => Promise<{ entityId: string; result: T; audit?: Record<string, unknown> }>;
};

export function normalizeAuditMetadata(audit: Record<string, unknown> = {}): Record<string, unknown> {
  const metadata: Record<string, unknown> = {};
  if (Array.isArray(audit.changedFields)) {
    metadata.changedFields = audit.changedFields
      .filter((value): value is string => typeof value === 'string' && /^[A-Za-z0-9_.-]{1,80}$/.test(value))
      .slice(0, 50);
  }
  for (const key of ['previousVersion', 'nextVersion']) {
    const value = audit[key];
    if (Number.isSafeInteger(value) && Number(value) >= 0) metadata[key] = Number(value);
  }
  if (typeof audit.reason === 'string' && audit.reason.trim()) metadata.reason = audit.reason.trim().slice(0, 240);
  if ('before' in audit) metadata.beforeHash = payloadHash(audit.before);
  if ('after' in audit) metadata.afterHash = payloadHash(audit.after);
  return metadata;
}

export async function runIdempotentCommand<T>(options: IdempotentCommandOptions<T>): Promise<T> {
  if (!isUuid(options.requestId)) throw new HttpsError('invalid-argument', 'requestId không hợp lệ.');
  const hash = payloadHash({ actorUid: options.actor.uid, action: options.action, payload: options.payload });
  const idempotencyRef = options.db.doc(`idempotencyKeys/${options.requestId}`);

  return options.db.runTransaction(async transaction => {
    const existing = await transaction.get(idempotencyRef);
    if (existing.exists) {
      if (existing.get('payloadHash') !== hash) throw new HttpsError('already-exists', 'requestId đã được dùng cho payload khác.');
      if (existing.get('status') !== 'completed') throw new HttpsError('aborted', 'Yêu cầu đang được xử lý.');
      return existing.get('result') as T;
    }

    const execution = await options.execute(transaction);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const auditRef = options.db.collection('auditLogs').doc();
    transaction.create(auditRef, {
      schemaVersion: 2,
      actorUid: options.actor.uid,
      actorRole: options.actor.role,
      action: options.action,
      entityType: options.entityType,
      entityId: execution.entityId,
      requestId: options.requestId,
      occurredAt: now,
      resultCode: 'SUCCESS',
      source: options.source || 'admin-web',
      ...normalizeAuditMetadata(execution.audit),
    });
    transaction.create(idempotencyRef, {
      actorUid: options.actor.uid,
      action: options.action,
      payloadHash: hash,
      status: 'completed',
      result: execution.result,
      resultRef: `${options.entityType}/${execution.entityId}`,
      createdAt: now,
      completedAt: now,
      expiresAt,
    });
    return execution.result;
  });
}
