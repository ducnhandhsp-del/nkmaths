import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const sourceProject = 'ltnk-staging-20260715';
const targetProject = 'ltnk-prod-20260728';
const collections = [
  'students', 'teachers', 'classes', 'enrollments', 'lessonSessions',
  'scheduleOccurrences', 'payments', 'expenses', 'tuitionAccounts',
  'assessments', 'monthlySummaries', 'rentalSlots', 'rentalPeriods',
  'rentalPayments', 'rentalPricePlans', 'dataHealthIssues',
];
const groups = ['attendance', 'scores', 'scheduleRules', 'cycles'];
const sourceApp = initializeApp({ credential: applicationDefault(), projectId: sourceProject }, 'production-parity-source');
const targetApp = initializeApp({ credential: applicationDefault(), projectId: targetProject }, 'production-parity-target');
const sourceDb = getFirestore(sourceApp);
const targetDb = getFirestore(targetApp);

const countCollections = async db => Object.fromEntries(await Promise.all(collections.map(async name => {
  const result = await db.collection(name).count().get();
  return [name, Number(result.data().count || 0)];
})));
const countGroups = async db => Object.fromEntries(await Promise.all(groups.map(async name => {
  const result = await db.collectionGroup(name).count().get();
  return [name, Number(result.data().count || 0)];
})));

try {
  const [sourceCounts, targetCounts, sourceGroups, targetGroups] = await Promise.all([
    countCollections(sourceDb), countCollections(targetDb), countGroups(sourceDb), countGroups(targetDb),
  ]);
  const refs = [
    'monthlySummaries/2026-07-operations',
    'monthlySummaries/2026-07-finance',
    'payments/PT-260718-HS045-F5RS',
    'lessonSessions/BH-20260715--14H-REGULAR-143910-9FF171',
  ];
  const [sourceDocs, targetDocs] = await Promise.all([
    sourceDb.getAll(...refs.map(path => sourceDb.doc(path))),
    targetDb.getAll(...refs.map(path => targetDb.doc(path))),
  ]);
  const compact = docs => Object.fromEntries(docs.map(doc => [doc.ref.path, doc.exists ? doc.data() : null]));
  const sourceCritical = compact(sourceDocs);
  const targetCritical = compact(targetDocs);
  const targetRouting = (await targetDb.doc('settings/backendRouting').get()).data() || {};
  const targetMissingAttendance = await targetDb.collection('dataHealthIssues')
    .where('type', '==', 'missing_attendance').where('status', '==', 'open').get();
  const missingAttendanceCount = targetMissingAttendance.docs.reduce((sum, doc) => sum + Number(doc.get('count') || 0), 0);
  const checks = {
    collectionCountsMatch: collections.every(name => sourceCounts[name] === targetCounts[name]),
    collectionGroupCountsMatch: groups.every(name => sourceGroups[name] === targetGroups[name]),
    operationsSummaryMatch: JSON.stringify(sourceCritical['monthlySummaries/2026-07-operations'])
      === JSON.stringify(targetCritical['monthlySummaries/2026-07-operations']),
    financeSummaryMatch: JSON.stringify(sourceCritical['monthlySummaries/2026-07-finance'])
      === JSON.stringify(targetCritical['monthlySummaries/2026-07-finance']),
    julyLessonCount94: Number(targetCritical['monthlySummaries/2026-07-operations']?.lessonCount) === 94,
    julyRevenue34600000: Number(targetCritical['monthlySummaries/2026-07-finance']?.paymentTotal) === 34_600_000,
    teacherAllocation600K: targetCritical['payments/PT-260718-HS045-F5RS']?.teacherId === 'GV0001'
      && Number(targetCritical['payments/PT-260718-HS045-F5RS']?.amount) === 600_000,
    duplicateSessionVoided: targetCritical['lessonSessions/BH-20260715--14H-REGULAR-143910-9FF171']?.status === 'voided',
    sixMissingAttendanceWarnings: missingAttendanceCount === 6,
    productionRoutingLocked: targetRouting.globalWriteLocked === true
      && targetRouting.readyRouting?.mode === 'locked',
  };
  const report = {
    contractVersion: 'firebase-production-parity-v1',
    sourceProject,
    targetProject,
    verifiedAt: new Date().toISOString(),
    sourceCounts,
    targetCounts,
    sourceGroups,
    targetGroups,
    missingAttendanceCount,
    checks,
    verified: Object.values(checks).every(Boolean),
  };
  const output = resolve('output/production-cutover/production-parity.json');
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (!report.verified) process.exitCode = 3;
} finally {
  await Promise.all([deleteApp(sourceApp), deleteApp(targetApp)]);
}
