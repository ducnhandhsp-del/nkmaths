import { createHash } from 'node:crypto';

import type { Firestore, Transaction } from 'firebase-admin/firestore';

import type { Actor } from './contracts';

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
  execute: (transaction: Transaction) => Promise<{ entityId: string; result: T; audit?: Record<string, unknown> }>;
};

export async function runIdempotentCommand<T>(options: IdempotentCommandOptions<T>): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(options.requestId)) throw new Error('requestId không hợp lệ.');
  const hash = payloadHash({ actorUid: options.actor.uid, action: options.action, payload: options.payload });
  const idempotencyRef = options.db.doc(`idempotencyKeys/${options.requestId}`);

  return options.db.runTransaction(async transaction => {
    const existing = await transaction.get(idempotencyRef);
    if (existing.exists) {
      if (existing.get('payloadHash') !== hash) throw new Error('IDEMPOTENCY_CONFLICT');
      if (existing.get('status') !== 'completed') throw new Error('COMMAND_IN_PROGRESS');
      return existing.get('result') as T;
    }

    const execution = await options.execute(transaction);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const auditRef = options.db.collection('auditLogs').doc();
    transaction.create(auditRef, {
      schemaVersion: 1,
      actorUid: options.actor.uid,
      actorRole: options.actor.role,
      action: options.action,
      entityType: options.entityType,
      entityId: execution.entityId,
      requestId: options.requestId,
      occurredAt: now,
      resultCode: 'SUCCESS',
      source: 'admin-web',
      ...(execution.audit || {}),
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
