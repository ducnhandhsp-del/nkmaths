import { HttpsError } from 'firebase-functions/v2/https';

import type { Actor } from './contracts';

export const ACTION_CAPABILITIES = [
  'finance.view',
  'finance.create',
  'finance.edit',
  'finance.confirm',
  'finance.void',
  'finance.adjust',
  'finance.transfer',
  'finance.refund',
  'finance.reconcile',
  'reports.view',
  'reports.rebuild',
  'settings.manage',
  'data.migrate',
  'users.manage',
] as const;

export type ActionCapability = typeof ACTION_CAPABILITIES[number];

const ACTION_CAPABILITY_SET = new Set<string>(ACTION_CAPABILITIES);
const ADMIN_BASE_CAPABILITIES: ActionCapability[] = [
  'finance.view',
  'finance.create',
  'reports.view',
];
const ADMIN_DELEGABLE_CAPABILITIES = new Set<ActionCapability>([
  'finance.edit',
  'finance.confirm',
  'finance.void',
]);

export function resolveActorCapabilities(
  role: Actor['role'],
  configured: unknown,
): ActionCapability[] {
  if (role === 'owner') return [...ACTION_CAPABILITIES];
  const delegated = Array.isArray(configured)
    ? configured
      .filter((value): value is ActionCapability => typeof value === 'string' && ACTION_CAPABILITY_SET.has(value))
      .filter(value => ADMIN_DELEGABLE_CAPABILITIES.has(value))
    : [];
  return Array.from(new Set<ActionCapability>([...ADMIN_BASE_CAPABILITIES, ...delegated]));
}

export function hasCapability(actor: Actor, capability: ActionCapability): boolean {
  return actor.capabilities.includes(capability);
}

export function requireCapability(actor: Actor, capability: ActionCapability): void {
  if (!hasCapability(actor, capability)) {
    throw new HttpsError('permission-denied', `Tài khoản không có quyền ${capability}.`);
  }
}
