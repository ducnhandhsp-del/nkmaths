import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const environment = arg('--env');
const projects = { dev: 'ltnk-dev-20260715', staging: 'ltnk-staging-20260715' };
const projectId = projects[environment];
if (!projectId) throw new Error('S2 authority verifier chi ho tro dev/staging.');

const parseEnv = path => Object.fromEntries(
  readFileSync(path, 'utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter(line => line && !line.startsWith('#') && line.includes('='))
    .map(line => {
      const index = line.indexOf('=');
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
    }),
);

const clientEnv = parseEnv(`.env.firebase.${environment}-admin.local`);
const app = initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app);

try {
  const routingSnapshot = await db.doc('settings/backendRouting').get();
  const routing = routingSnapshot.data() || {};
  const domains = ['training', 'enrollment', 'operations', 'scores', 'finance', 'reports', 'rental'];
  const domainChecks = Object.fromEntries(domains.map(domain => {
    const config = routing.domains?.[domain] || {};
    return [domain, {
      readSource: config.readSource || '',
      writeSource: config.writeSource || '',
      writesEnabled: config.writesEnabled === true,
      firebaseRead: config.readSource === 'firebase',
      noGasWrite: config.writeSource !== 'gas',
    }];
  }));

  const collectionNames = [
    'students', 'teachers', 'classes', 'enrollments', 'lessonSessions',
    'payments', 'expenses', 'assessments', 'monthlySummaries', 'rentalSlots',
  ];
  const counts = Object.fromEntries(await Promise.all(collectionNames.map(async name => {
    const aggregate = await db.collection(name).count().get();
    return [name, Number(aggregate.data().count || 0)];
  })));
  const summarySnapshot = await db.collection('monthlySummaries').get();
  const summaryIdPatterns = summarySnapshot.docs.reduce((result, summaryDoc) => {
    const data = summaryDoc.data() || {};
    const adminId = /^(training|operations|finance|scores)_\d{4}-\d{2}$/.test(summaryDoc.id);
    const rentalId = /^rental_\d{4}-\d{2}$/.test(summaryDoc.id);
    const liveId = /^\d{4}-\d{2}-(training|operations|finance|scores)$/.test(summaryDoc.id);
    const pattern = adminId ? 'admin' : rentalId ? 'rental' : liveId ? 'firebaseLive' : 'unknown';
    result[pattern] += 1;
    if (pattern === 'unknown') result.unknownIds.push(summaryDoc.id);
    const source = String(data.source || 'unspecified');
    result.bySource[source] = (result.bySource[source] || 0) + 1;
    return result;
  }, { admin: 0, rental: 0, firebaseLive: 0, unknown: 0, unknownIds: [], bySource: {} });

  const checks = {
    clientProfileFirebase: clientEnv.VITE_BACKEND_PROFILE === 'firebase',
    clientProjectMatches: clientEnv.VITE_FIREBASE_PROJECT_ID === projectId,
    routingExists: routingSnapshot.exists,
    allDomainReadsFirebase: Object.values(domainChecks).every(item => item.firebaseRead),
    noDomainWritesGas: Object.values(domainChecks).every(item => item.noGasWrite),
    coreCollectionsPresent: counts.students > 0 && counts.classes > 0 && counts.lessonSessions > 0,
    reportSummaryIdsRecognized: summaryIdPatterns.unknown === 0,
  };
  const report = {
    contractVersion: 'firebase-standalone-s2-authority-v1',
    environment,
    projectId,
    checkedAt: new Date().toISOString(),
    globalWriteLocked: routing.globalWriteLocked === true,
    domainChecks,
    counts,
    summaryIdPatterns,
    checks,
    verified: Object.values(checks).every(Boolean),
  };
  const output = resolve(arg('--report') || `output/standalone/s2-authority-${environment}.json`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(report, null, 2));
  if (!report.verified) process.exitCode = 3;
} finally {
  await deleteApp(app);
}
