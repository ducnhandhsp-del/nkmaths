import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';

type Target = 'legacy-read' | 'firebase-read' | 'firebase-write';

function arg(name: string): string {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(name);
  return index >= 0 ? String(argv[index + 1] || '') : '';
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function approvalHash(projectId: string, target: Target, current: Record<string, unknown>, pilotId: string, expiresAt: string): string {
  return createHash('sha256').update(canonicalJson({ projectId, domain: 'rental', target, current, pilotId, expiresAt })).digest('hex');
}

async function main(): Promise<void> {
  const projectId = arg('--project');
  if (!new Set(['ltnk-dev-20260715', 'ltnk-staging-20260715']).has(projectId)) throw new Error('Routing CLI chỉ chạy trên dev/staging đã duyệt.');
  const target = arg('--target') as Target;
  if (!new Set<Target>(['legacy-read', 'firebase-read', 'firebase-write']).has(target)) throw new Error('Cần --target legacy-read|firebase-read|firebase-write.');
  const reportPath = arg('--report');
  if (!reportPath) throw new Error('Routing CLI cần --report trong output/.');
  const reportTarget = resolve(reportPath);
  if (relative(resolve('output'), reportTarget).startsWith('..')) throw new Error('Routing report bắt buộc nằm trong output/.');
  const apply = process.argv.includes('--apply');
  const pilotId = target === 'firebase-write' ? arg('--pilot-id') : '';
  const durationMinutes = Number(arg('--duration-minutes') || 0);
  const requestedExpiresAt = target === 'firebase-write' ? arg('--expires-at') : '';
  const requestedRemaining = requestedExpiresAt ? Date.parse(requestedExpiresAt) - Date.now() : 0;
  if (target === 'firebase-write' && (
    !/^r1-staging-[a-z0-9-]{6,80}$/.test(pilotId)
    || (requestedExpiresAt
      ? (!Number.isFinite(requestedRemaining) || requestedRemaining <= 0 || requestedRemaining > 30 * 60_000)
      : durationMinutes < 5 || durationMinutes > 30)
  )) {
    throw new Error('Firebase write cần --pilot-id r1-staging-* và --duration-minutes 5..30.');
  }
  if (target === 'firebase-write' && apply && !requestedExpiresAt) throw new Error('Apply firebase-write requires the exact --expires-at from the plan report.');

  const app = initializeApp({ credential: applicationDefault(), projectId }, `rental-routing-${Date.now()}`);
  try {
    const db = getFirestore(app);
    const routingRef = db.doc('settings/backendRouting');
    const routingSnapshot = await routingRef.get();
    if (!routingSnapshot.exists) throw new Error('Thiếu settings/backendRouting.');
    const routing = routingSnapshot.data() || {};
    const domains = routing.domains && typeof routing.domains === 'object' ? routing.domains as Record<string, unknown> : {};
    const current = domains.rental && typeof domains.rental === 'object' ? domains.rental as Record<string, unknown> : {};
    if (!current.migrationBatchId) throw new Error('Rental routing thiếu migrationBatchId.');
    const expiresAt = target === 'firebase-write'
      ? requestedExpiresAt || new Date(Date.now() + durationMinutes * 60_000).toISOString()
      : '';
    const approval = approvalHash(projectId, target, current, pilotId, expiresAt);
    const next: Record<string, unknown> = target === 'legacy-read'
      ? { ...current, state: 'LEGACY_ONLY', readSource: 'gas', writeSource: 'locked', writesEnabled: false }
      : target === 'firebase-read'
        ? { ...current, state: 'FIREBASE_READ', readSource: 'firebase', writeSource: 'locked', writesEnabled: false }
        : { ...current, state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', writesEnabled: true, writePilotId: pilotId, writePilotExpiresAt: expiresAt };
    if (target !== 'firebase-write') {
      delete next.writePilotId;
      delete next.writePilotExpiresAt;
    }
    const report = {
      contractVersion: 'rental-routing-transition-v1', projectId, target, mode: apply ? 'apply' : 'plan',
      plannedAt: new Date().toISOString(), approvalHash: approval,
      previous: { state: current.state, readSource: current.readSource, writeSource: current.writeSource, writesEnabled: current.writesEnabled },
      next: { state: next.state, readSource: next.readSource, writeSource: next.writeSource, writesEnabled: next.writesEnabled, ...(pilotId ? { pilotId, expiresAt } : {}) },
    };
    mkdirSync(dirname(reportTarget), { recursive: true });
    writeFileSync(reportTarget, JSON.stringify(report, null, 2) + '\n', 'utf8');
    if (!apply) {
      console.log(`Rental routing plan: target=${target} approvalHash=${approval}`);
      return;
    }
    if (arg('--approve') !== approval) throw new Error('Thiếu hoặc sai --approve; chạy plan ngay trước apply.');
    const now = Timestamp.now();
    const rentalUpdate = target === 'firebase-write'
      ? next
      : { ...next, writePilotId: FieldValue.delete(), writePilotExpiresAt: FieldValue.delete() };
    const batch = db.batch();
    batch.set(routingRef, {
      globalWriteLocked: target !== 'firebase-write',
      domains: { ...domains, rental: rentalUpdate },
      updatedAt: now,
    }, { merge: true });
    batch.create(db.collection('auditLogs').doc(), {
      schemaVersion: 1, actorUid: 'rental-routing-cli', actorRole: 'owner', action: 'rental.routingTransition',
      entityType: 'settings', entityId: 'backendRouting', occurredAt: now, resultCode: 'SUCCESS', source: 'rehearsal-cli',
      target, pilotId: pilotId || null, previousState: current.state || null, nextState: next.state,
    });
    await batch.commit();
    const readback = (await routingRef.get()).data() || {};
    const readbackRental = ((readback.domains as Record<string, unknown>)?.rental || {}) as Record<string, unknown>;
    const verified = readbackRental.state === next.state
      && readbackRental.readSource === next.readSource
      && readbackRental.writeSource === next.writeSource
      && readbackRental.writesEnabled === next.writesEnabled
      && readback.globalWriteLocked === (target !== 'firebase-write');
    writeFileSync(reportTarget, JSON.stringify({ ...report, appliedAt: new Date().toISOString(), verified }, null, 2) + '\n', 'utf8');
    console.log(`Rental routing apply: target=${target} verified=${verified}`);
    if (!verified) process.exitCode = 3;
  } finally {
    await deleteApp(app);
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Rental routing transition failed.');
  process.exitCode = 1;
});
