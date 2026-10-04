// Read-only inventory: no Firestore write/import/delete API is used.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp, applicationDefault, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
if (process.argv.slice(2).length || process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Fixed cloud read-only targets; no options accepted.');
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function normalize(value) {
  if (value === null || typeof value !== 'object') return value;
  if (typeof value.toMillis === 'function') return { timestamp: value.toMillis() };
  if (typeof value.path === 'string' && value.firestore) return { reference: value.path };
  if (Buffer.isBuffer(value)) return { bytes: value.toString('base64') };
  if (Array.isArray(value)) return value.map(normalize);
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])]));
}
async function inventory(projectId) {
  const app = initializeApp({ projectId, credential: applicationDefault() }, `copy-preview-${projectId}`);
  const db = getFirestore(app);
  const documents = new Map();
  const startedAt = new Date().toISOString();
  async function scan(collection) {
    // listDocuments also includes missing ancestors with existing subcollections.
    const refs = await collection.listDocuments();
    for (let offset = 0; offset < refs.length; offset += 10) {
      await Promise.all(refs.slice(offset, offset + 10).map(async ref => {
        const snap = await ref.get();
        if (snap.exists) documents.set(ref.path, { sha256: hash(normalize(snap.data())), updateTime: snap.updateTime.toDate().toISOString(), data: normalize(snap.data()) });
        for (const child of await ref.listCollections()) await scan(child);
      }));
    }
  }
  try {
    const roots = (await db.listCollections()).map(c => c.id).sort();
    for (const root of roots) {
      await scan(db.collection(root));
      console.log(JSON.stringify({ projectId, scannedRoot: root, documentsRead: documents.size }));
    }
    return { projectId, startedAt, completedAt: new Date().toISOString(), roots, documents };
  } finally { await deleteApp(app); }
}
const source = await inventory('ltnk-prod-20260728');
const target = await inventory('ltnk-staging-20260715');
const businessRoots = new Set(['students', 'classes', 'teachers', 'enrollments', 'lessonSessions', 'scheduleOccurrences', 'assessments', 'tuitionAgreements', 'tuitionAccounts', 'payments', 'expenses', 'financeAdjustments', 'monthlySummaries', 'tuitionMonthlySnapshots', 'rentalSlots', 'rentalPeriods', 'rentalPayments', 'rentalPricePlans']);
const rows = [...new Set([...source.roots, ...target.roots])].sort().map(root => {
  const paths = [...new Set([...source.documents.keys(), ...target.documents.keys()])].filter(p => p.split('/')[0] === root).sort();
  const changes = { create: [], different: [], stagingOnly: [], same: 0 };
  for (const path of paths) {
    const a = source.documents.get(path), b = target.documents.get(path);
    if (!a) changes.stagingOnly.push(path);
    else if (!b) changes.create.push(path);
    else if (a.sha256 !== b.sha256) changes.different.push(path);
    else changes.same++;
  }
  return { root, scope: businessRoots.has(root) ? 'BUSINESS_CANDIDATE_REQUIRES_REVIEW' : 'EXCLUDED_UNLESS_EXPLICITLY_REVIEWED', sourceCount: [...source.documents.keys()].filter(p => p.split('/')[0] === root).length, targetCount: [...target.documents.keys()].filter(p => p.split('/')[0] === root).length, ...changes };
});
const report = {
  mode: 'READ_ONLY_DRY_RUN', firestoreWrites: 0, applyApproved: false, applyReady: false,
  source: { ...source, documents: Object.fromEntries(source.documents) },
  target: { ...target, documents: Object.fromEntries(target.documents) }, rows,
  limitations: ['Sequential live reads are NOT an atomic point-in-time snapshot.', 'Content hashes and paths only: not a restorable backup.', 'Differences are not authorization to overwrite; staging-only documents are not deletion targets.', 'No financial reconciliation, masking, notification isolation or backup verification performed yet.', 'Unknown roots excluded by default; validate collection contracts before apply.'],
};
const directory = resolve('output/audits/prod-staging-copy-2026-10-04');
mkdirSync(directory, { recursive: true });
writeFileSync(resolve(directory, 'field-snapshot.private.json'), JSON.stringify(report, null, 2));
// Full values stay only in the git-ignored private artifact, never in console output.
console.log(JSON.stringify({ mode: report.mode, applyReady: false, report: resolve(directory, 'field-snapshot.private.json'), rows: rows.map(({ create, different, stagingOnly, ...rest }) => ({ ...rest, create: create.length, different: different.length, stagingOnly: stagingOnly.length })) }, null, 2));
