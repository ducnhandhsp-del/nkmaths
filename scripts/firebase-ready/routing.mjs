import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const mode = arg('--mode');
const environment = arg('--env');
const dryRun = args.includes('--dry-run');
const reason = arg('--reason');
const approval = arg('--approval');
const projects = { dev: 'ltnk-dev-20260715', staging: 'ltnk-staging-20260715', production: 'ltnk-prod-20260728' };
const project = projects[environment];
if (!project || !['status', 'pilot', 'standalone', 'lock'].includes(mode)) {
  throw new Error('Chi ho tro dev/staging/production va mode status|pilot|standalone|lock.');
}
if (mode === 'standalone' && !['staging', 'production'].includes(environment)) {
  throw new Error('Standalone regular-use chi duoc mo tren Firebase staging/production.');
}
if (mode !== 'status' && (!reason || approval !== `CONFIRM-${environment.toUpperCase()}-${mode.toUpperCase()}`)) {
  throw new Error('Thieu reason hoac approval chinh xac.');
}

const contracts = {
  training: 'training-v1',
  enrollment: 'enrollment-v1',
  operations: 'operations-v1',
  scores: 'scores-v3-firestore',
  finance: 'finance-v1',
  reports: 'reports-v1',
  rental: 'rental-firebase-v1',
};
const app = initializeApp({ credential: applicationDefault(), projectId: project });
const db = getFirestore(app);
const ref = db.doc('settings/backendRouting');
const snapshot = await ref.get();
const before = snapshot.data() || {};
const domains = before.domains || {};
let after = before;

if (mode === 'pilot') {
  const minutes = Math.min(30, Math.max(5, Number(arg('--minutes') || 15)));
  const expiresAt = new Date(Date.now() + minutes * 60_000).toISOString();
  after = {
    ...before,
    globalWriteLocked: false,
    domains: {
      ...domains,
      ...Object.fromEntries(Object.entries(contracts).map(([name, contract]) => [name, {
        ...domains[name],
        state: 'FIREBASE_WRITE',
        readSource: 'firebase',
        writeSource: 'firebase',
        writesEnabled: true,
        writeContract: contract,
        writePilotExpiresAt: expiresAt,
        ...(name === 'rental' ? { writePilotId: `r1-${environment}-ready-drill` } : {}),
      }])),
    },
    readyRouting: { mode: 'pilot', reason, expiresAt, productionCutover: false },
    updatedAt: Timestamp.now(),
  };
}

if (mode === 'standalone') {
  after = {
    ...before,
    globalWriteLocked: false,
    domains: {
      ...domains,
      ...Object.fromEntries(Object.entries(contracts).map(([name, contract]) => {
        const { writePilotExpiresAt: unusedExpiry, writePilotId: unusedPilot, ...current } = domains[name] || {};
        return [name, {
          ...current,
          state: 'FIREBASE_WRITE',
          readSource: 'firebase',
          writeSource: 'firebase',
          writesEnabled: true,
          writeContract: contract,
        }];
      })),
    },
    readyRouting: {
      mode: 'standalone',
      reason,
      activatedAt: new Date().toISOString(),
      productionCutover: environment === 'production',
    },
    updatedAt: Timestamp.now(),
  };
}

if (mode === 'lock') {
  after = {
    ...before,
    globalWriteLocked: true,
    domains: {
      ...domains,
      ...Object.fromEntries(Object.keys(contracts).map(name => [name, {
        ...domains[name],
        state: 'FIREBASE_READ',
        readSource: 'firebase',
        writeSource: 'locked',
        writesEnabled: false,
      }])),
    },
    readyRouting: { mode: 'locked', reason, productionCutover: false },
    updatedAt: Timestamp.now(),
  };
}

const summary = value => ({
  globalWriteLocked: value.globalWriteLocked,
  readyMode: value.readyRouting?.mode,
  domains: Object.fromEntries(Object.keys(contracts).map(key => [key, {
    state: value.domains?.[key]?.state,
    writeSource: value.domains?.[key]?.writeSource,
    writesEnabled: value.domains?.[key]?.writesEnabled,
  }])),
});
if (!dryRun && mode !== 'status') await ref.set(after, { merge: false });
const writeMode = mode === 'pilot' || mode === 'standalone';
const report = {
  contractVersion: 'firebase-routing-control-v1',
  environment,
  project,
  mode,
  dryRun,
  reason,
  before: summary(before),
  after: summary(after),
  verified: mode === 'status' || (writeMode ? after.globalWriteLocked === false : after.globalWriteLocked === true),
};
const output = resolve(arg('--report') || `output/ready/routing-${environment}-${mode}.json`);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report));
process.exit(report.verified ? 0 : 3);
