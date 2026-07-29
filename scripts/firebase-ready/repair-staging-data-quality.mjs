import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const PROJECT_ID = 'ltnk-staging-20260715';
const APPROVAL = 'CONFIRM-STAGING-DATA-QUALITY-20260729';
const ACTOR = 'codex-approved-data-quality-repair-2026-07-29';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const mode = arg('--mode') || 'preview';
const approval = arg('--approval');
const reportPath = resolve(arg('--report') || `output/ready/data-quality-staging-${mode}.json`);

if (!['preview', 'apply'].includes(mode)) {
  throw new Error('Mode chỉ được là preview hoặc apply.');
}
if (mode === 'apply' && approval !== APPROVAL) {
  throw new Error(`Apply cần approval chính xác: ${APPROVAL}`);
}

const changes = [
  ['students/HS078', 'parentPhone', '886339148', '0886339148'],
  ['students/HS079', 'parentPhone', '944071288', '0944071288'],
  ['students/HS080', 'parentPhone', '905523986', '0905523986'],
  ['students/HS083', 'parentPhone', '913410182', '0913410182'],
  ['students/HS086', 'parentPhone', '327910983', '0327910983'],
  ['students/HS087', 'parentPhone', '822448625', '0822448625'],
  ['teachers/GV0002', 'phone', '364760584', '0364760584'],
  ['students/HS007', 'name', 'Lê thị bảo Vy', 'Lê Thị Bảo Vy'],
  ['students/HS007', 'parentName', 'Trần thị hường', 'Trần Thị Hường'],
  ['students/HS017', 'parentName', 'TÔN NỮ BÍCH CHI', 'Tôn Nữ Bích Chi'],
  ['students/HS022', 'parentName', 'Đặng tường tâm', 'Đặng Tường Tâm'],
  ['students/HS053', 'parentName', 'Nguyễn thị thúy hằng', 'Nguyễn Thị Thúy Hằng'],
  ['payments/PT-260712-HS053-U5P6', 'payerName', 'Nguyễn thị thúy hằng', 'Nguyễn Thị Thúy Hằng'],
  ['payments/PT-260713-HS007-133L', 'payerName', 'Trần thị hường', 'Trần Thị Hường'],
  ['payments/PT-260715-HS017-Y1VD', 'payerName', 'TÔN NỮ BÍCH CHI', 'Tôn Nữ Bích Chi'],
  ['payments/PT-260724-HS022-QR5M', 'payerName', 'Đặng tường tâm', 'Đặng Tường Tâm'],
];

const stable = value => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};
const hash = value => createHash('sha256').update(stable(value)).digest('hex');
const normalizeName = value => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/Đ/g, 'D')
  .toLowerCase()
  .replace(/\s+/g, ' ')
  .trim();

const grouped = new Map();
for (const [path, field, before, after] of changes) {
  const item = grouped.get(path) || [];
  item.push({ field, before, after });
  grouped.set(path, item);
}

const app = initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
const db = getFirestore(app);
let auditId = null;

try {
  const refs = [...grouped.keys()].map(path => db.doc(path));
  const snapshots = await db.getAll(...refs);
  const beforeDocuments = snapshots.map(snapshot => {
    if (!snapshot.exists) throw new Error(`Thiếu document ${snapshot.ref.path}.`);
    const expected = grouped.get(snapshot.ref.path);
    for (const item of expected) {
      if (snapshot.get(item.field) !== item.before) {
        throw new Error(
          `${snapshot.ref.path}.${item.field} đã thay đổi: expected=${JSON.stringify(item.before)}, actual=${JSON.stringify(snapshot.get(item.field))}.`,
        );
      }
    }
    return {
      path: snapshot.ref.path,
      version: Number(snapshot.get('version') || 0),
      fields: Object.fromEntries(expected.map(item => [item.field, snapshot.get(item.field)])),
      documentHash: hash(snapshot.data()),
    };
  });

  const tombstone = await db.doc('students/HS029').get();
  const hs029Preserved = tombstone.exists
    && tombstone.get('name') === 'HS029'
    && tombstone.get('legacyTombstone') === true
    && tombstone.get('visibility') === 'historical-only'
    && tombstone.get('exitReason') === 'legacy-reference-only';
  if (!hs029Preserved) {
    throw new Error('HS029 không còn đúng contract legacy tombstone; dừng repair.');
  }

  if (mode === 'apply') {
    auditId = await db.runTransaction(async transaction => {
      const liveSnapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
      const now = Timestamp.now();
      const auditRef = db.collection('auditLogs').doc();
      const auditChanges = [];

      for (const snapshot of liveSnapshots) {
        if (!snapshot.exists) throw new Error(`Thiếu document ${snapshot.ref.path}.`);
        const expected = grouped.get(snapshot.ref.path);
        const update = {};
        for (const item of expected) {
          const actual = snapshot.get(item.field);
          if (actual !== item.before) {
            throw new Error(
              `${snapshot.ref.path}.${item.field} đã thay đổi sau preview: expected=${JSON.stringify(item.before)}, actual=${JSON.stringify(actual)}.`,
            );
          }
          update[item.field] = item.after;
          auditChanges.push({ path: snapshot.ref.path, field: item.field, before: item.before, after: item.after });
        }
        if (snapshot.ref.path === 'students/HS007') {
          update.normalizedName = normalizeName(update.name || snapshot.get('name'));
        }
        update.version = Number(snapshot.get('version') || 0) + 1;
        update.updatedAt = now;
        update.updatedBy = ACTOR;
        transaction.update(snapshot.ref, update);
      }

      transaction.create(auditRef, {
        schemaVersion: 2,
        actorUid: ACTOR,
        actorRole: 'owner-approved-maintenance',
        action: 'repairDataQuality',
        entityType: 'multi-document',
        entityId: 'staging-data-quality-2026-07-29',
        occurredAt: now,
        resultCode: 'SUCCESS',
        source: 'maintenance-cli',
        projectId: PROJECT_ID,
        changedDocumentCount: grouped.size,
        changedFieldCount: changes.length,
        changes: auditChanges,
        preservedLegacyTombstone: 'students/HS029',
      });
      return auditRef.id;
    });
  }

  const verifiedSnapshots = await db.getAll(...refs);
  const verified = verifiedSnapshots.every(snapshot =>
    snapshot.exists
    && grouped.get(snapshot.ref.path).every(item =>
      snapshot.get(item.field) === (mode === 'apply' ? item.after : item.before),
    ),
  );
  const report = {
    contractVersion: 'firebase-staging-data-quality-repair-v1',
    projectId: PROJECT_ID,
    mode,
    changedDocumentCount: grouped.size,
    changedFieldCount: changes.length,
    hs029: {
      changed: false,
      reason: 'legacy-reference-only tombstone; không có tên thật để phục hồi',
      contractPreserved: hs029Preserved,
    },
    beforeDocuments,
    plannedChanges: changes.map(([path, field, before, after]) => ({ path, field, before, after })),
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
