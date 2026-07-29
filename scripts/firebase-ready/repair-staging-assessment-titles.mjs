import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const PROJECT_ID = 'ltnk-staging-20260715';
const APPROVAL = 'CONFIRM-STAGING-ASSESSMENT-TITLES-20260729';
const ACTOR = 'codex-approved-assessment-title-repair-2026-07-29';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const mode = arg('--mode') || 'preview';
const reportPath = resolve(arg('--report') || `output/ready/assessment-title-staging-${mode}.json`);

if (!['preview', 'apply'].includes(mode)) {
  throw new Error('Mode chỉ được là preview hoặc apply.');
}
if (mode === 'apply' && arg('--approval') !== APPROVAL) {
  throw new Error(`Apply cần approval chính xác: ${APPROVAL}`);
}

const changes = [
  {
    path: 'assessments/KT-20260721-144053-6252',
    before: 'PHIẾU 05. HỆ BPT B1 2 ẨN',
    after: 'PHIẾU 05. HỆ BPT BẬC NHẤT 2 ẨN',
  },
  {
    path: 'assessments/KT-20260723-151636-8346',
    before: 'PHIẾU 06. HỆ BPT B12ẨN',
    after: 'PHIẾU 06. HỆ BPT BẬC NHẤT 2 ẨN',
  },
];

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const db = getFirestore(app);
let auditId = null;

try {
  const refs = changes.map(change => db.doc(change.path));
  const snapshots = await db.getAll(...refs);
  const before = snapshots.map((snapshot, index) => {
    const change = changes[index];
    if (!snapshot.exists) throw new Error(`Thiếu document ${change.path}.`);
    if (snapshot.get('title') !== change.before) {
      throw new Error(
        `${change.path}.title đã thay đổi: expected=${JSON.stringify(change.before)}, actual=${JSON.stringify(snapshot.get('title'))}.`,
      );
    }
    return {
      path: change.path,
      title: snapshot.get('title'),
      version: Number(snapshot.get('version') || 0),
    };
  });

  if (mode === 'apply') {
    auditId = await db.runTransaction(async transaction => {
      const liveSnapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
      const now = Timestamp.now();
      const auditRef = db.collection('auditLogs').doc();

      for (let index = 0; index < liveSnapshots.length; index += 1) {
        const snapshot = liveSnapshots[index];
        const change = changes[index];
        if (!snapshot.exists || snapshot.get('title') !== change.before) {
          throw new Error(`${change.path}.title không còn khớp preview; dừng toàn bộ transaction.`);
        }
        transaction.update(snapshot.ref, {
          title: change.after,
          version: Number(snapshot.get('version') || 0) + 1,
          updatedAt: now,
          updatedBy: ACTOR,
        });
      }

      transaction.create(auditRef, {
        schemaVersion: 2,
        actorUid: ACTOR,
        actorRole: 'owner-approved-maintenance',
        action: 'repairAssessmentTitles',
        entityType: 'assessment',
        entityId: 'staging-assessment-titles-2026-07-29',
        occurredAt: now,
        resultCode: 'SUCCESS',
        source: 'maintenance-cli',
        projectId: PROJECT_ID,
        changedDocumentCount: changes.length,
        changedFieldCount: changes.length,
        changes,
      });
      return auditRef.id;
    });
  }

  const verifiedSnapshots = await db.getAll(...refs);
  const verified = verifiedSnapshots.every((snapshot, index) =>
    snapshot.exists
    && snapshot.get('title') === (mode === 'apply' ? changes[index].after : changes[index].before),
  );
  const report = {
    contractVersion: 'firebase-staging-assessment-title-repair-v1',
    projectId: PROJECT_ID,
    mode,
    before,
    changes,
    auditId,
    verified,
    completedAt: new Date().toISOString(),
  };
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ reportPath, ...report }, null, 2));
  if (!verified) process.exitCode = 3;
} finally {
  await deleteApp(app);
}
