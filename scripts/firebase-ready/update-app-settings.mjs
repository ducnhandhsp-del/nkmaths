import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const environment = arg('--env');
const mode = arg('--mode') || 'preview';
const bankAccount = arg('--bank-account').trim();
const reason = arg('--reason').trim();
const approval = arg('--approval');
const projects = { dev: 'ltnk-dev-20260715', staging: 'ltnk-staging-20260715' };
const projectId = projects[environment];

if (!projectId || !['preview', 'apply'].includes(mode)) {
  throw new Error('Chi ho tro dev/staging va mode preview|apply.');
}
if (!/^\d{6,20}$/.test(bankAccount)) {
  throw new Error('So tai khoan phai la chuoi 6-20 chu so.');
}
if (mode === 'apply' && (!reason || approval !== `CONFIRM-${environment.toUpperCase()}-SETTINGS`)) {
  throw new Error('Apply can reason va approval chinh xac.');
}

const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};
const hash = value => createHash('sha256').update(stable(value)).digest('hex');
const mask = value => {
  const text = String(value || '');
  return text ? `${'*'.repeat(Math.max(0, text.length - 4))}${text.slice(-4)}` : '(chua co)';
};

const app = initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app);
const settingsRef = db.doc('settings/app');
const routingRef = db.doc('settings/backendRouting');
let before = {};
let after = {};
let auditId = '';

try {
  const routingSnapshot = await routingRef.get();
  const routing = routingSnapshot.data() || {};
  if (routing.globalWriteLocked !== true) {
    throw new Error('Bao tri settings chi duoc phep khi staging dang khoa ghi.');
  }

  const currentSnapshot = await settingsRef.get();
  before = currentSnapshot.data() || {};
  const nextVersion = Number(before.version || 0) + (mode === 'apply' ? 1 : 0);
  after = {
    ...before,
    bankAccount,
    schemaVersion: Number(before.schemaVersion || 1),
    version: nextVersion,
  };

  if (mode === 'apply') {
    auditId = await db.runTransaction(async transaction => {
      const [liveSettings, liveRouting] = await Promise.all([
        transaction.get(settingsRef),
        transaction.get(routingRef),
      ]);
      const liveBefore = liveSettings.data() || {};
      if (liveRouting.get('globalWriteLocked') !== true) {
        throw new Error('Routing da thay doi; dung cap nhat settings.');
      }
      if (Number(liveBefore.version || 0) !== Number(before.version || 0)) {
        throw new Error('settings/app da thay doi; hay preview lai.');
      }
      const now = Timestamp.now();
      const liveAfter = {
        ...liveBefore,
        bankAccount,
        schemaVersion: Number(liveBefore.schemaVersion || 1),
        version: Number(liveBefore.version || 0) + 1,
        updatedAt: now,
        updatedBy: 'codex-maintenance',
      };
      const auditRef = db.collection('auditLogs').doc();
      transaction.set(settingsRef, liveAfter, { merge: false });
      transaction.create(auditRef, {
        schemaVersion: 2,
        actorUid: 'codex-maintenance',
        actorRole: 'owner-maintenance',
        action: 'updateAppSettings',
        entityType: 'settings',
        entityId: 'app',
        occurredAt: now,
        resultCode: 'SUCCESS',
        source: 'maintenance-cli',
        changedFields: ['bankAccount'],
        previousVersion: Number(liveBefore.version || 0),
        nextVersion: liveAfter.version,
        reason,
        beforeHash: hash(liveBefore),
        afterHash: hash(liveAfter),
      });
      after = liveAfter;
      return auditRef.id;
    });
  }

  const verifiedSnapshot = await settingsRef.get();
  const verifiedData = verifiedSnapshot.data() || {};
  const verified = mode === 'preview'
    ? true
    : verifiedData.bankAccount === bankAccount
      && Number(verifiedData.version || 0) === Number(after.version || 0);
  const report = {
    contractVersion: 'firebase-settings-maintenance-v1',
    environment,
    projectId,
    mode,
    routingLocked: true,
    changedFields: ['bankAccount'],
    preservedFields: ['bankId', 'bankAccountName'],
    before: { bankAccount: mask(before.bankAccount), version: Number(before.version || 0) },
    after: { bankAccount: mask(bankAccount), version: Number(after.version || 0) },
    auditId: auditId || null,
    verified,
    completedAt: new Date().toISOString(),
  };
  const output = resolve(arg('--report') || `output/ready/settings-app-${environment}-${mode}.json`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ output, ...report }));
  if (!verified) process.exitCode = 3;
} finally {
  await deleteApp(app);
}
