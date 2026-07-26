import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const projectId = 'ltnk-staging-20260715';
const domains = ['training', 'enrollment', 'operations', 'scores', 'finance', 'reports', 'rental'];
const requiredDocs = [
  'docs/specs/FIREBASE_GATE_S2_STANDALONE_DATA_AUTHORITY_REPORT_2026_07_26.md',
  'docs/specs/FIREBASE_GATE_S3_IMPORT_PREVIEW_REPORT_2026_07_26.md',
  'docs/specs/FIREBASE_GATE_S4_CONFLICT_SAFETY_REPORT_2026_07_26.md',
  'docs/specs/FIREBASE_GATE_S5_CONTROLLED_APPLY_REPORT_2026_07_26.md',
  'docs/specs/FIREBASE_GATE_S6_STANDALONE_USAGE_PILOT_REPORT_2026_07_26.md',
  'docs/project/FIREBASE_STANDALONE_RUNBOOK.md',
];
const app = initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app);

try {
  const collectionNames = ['students', 'teachers', 'classes', 'lessonSessions', 'payments', 'assessments', 'monthlySummaries'];
  const [routingSnapshot, usersSnapshot, response, ...counts] = await Promise.all([
    db.doc('settings/backendRouting').get(),
    db.collection('users').get(),
    fetch('https://ltnk-staging-20260715.web.app/app', { redirect: 'follow' }),
    ...collectionNames.map(name => db.collection(name).count().get()),
  ]);
  const routing = routingSnapshot.data() || {};
  const pilotResidue = await db.getAll(
    db.doc('students/S6STUDENT'),
    db.doc('teachers/S6TEACHER'),
    db.doc('classes/S6CLASS'),
    db.doc('lessonSessions/S6LESSON'),
    db.doc('assessments/S6ASSESS'),
    db.doc('payments/S6PAY'),
    db.doc('expenses/S6EXP'),
  );
  const s6Artifact = JSON.parse(readFileSync(resolve('output/standalone/s6-write-pilot-staging.json'), 'utf8'));
  const s5Report = readFileSync(resolve('docs/specs/FIREBASE_GATE_S5_CONTROLLED_APPLY_REPORT_2026_07_26.md'), 'utf8');
  const coreCounts = Object.fromEntries(collectionNames.map((name, index) => [name, Number(counts[index].data().count || 0)]));
  const authorizedUsers = usersSnapshot.docs.filter(user => {
    const data = user.data();
    return data.status === 'active' && ['owner', 'admin'].includes(String(data.role || ''));
  }).length;
  const checks = {
    firebaseHostingHealthy: response.ok && response.url.endsWith('/app'),
    routingDocumentExists: routingSnapshot.exists,
    regularUseMode: routing.globalWriteLocked === false && routing.readyRouting?.mode === 'standalone',
    productionCutoverDisabled: routing.readyRouting?.productionCutover === false,
    allDomainsFirebaseReadWrite: domains.every(domain => {
      const configured = routing.domains?.[domain] || {};
      return configured.state === 'FIREBASE_WRITE'
        && configured.readSource === 'firebase'
        && configured.writeSource === 'firebase'
        && configured.writesEnabled === true
        && !configured.writePilotExpiresAt;
    }),
    activeOwnerAdminRegistry: authorizedUsers >= 2,
    coreDataPresent: Object.values(coreCounts).every(value => value > 0),
    dashboardSummariesPresent: coreCounts.monthlySummaries >= 8,
    reversiblePilotPassed: s6Artifact.verified === true && s6Artifact.cleanupCompleted === true,
    noPilotResidue: pilotResidue.every(snapshot => !snapshot.exists),
    managedBackupSuccessful: s5Report.includes('SUCCESSFUL') && s5Report.includes('gs://ltnk-staging-20260715-firestore-backup/'),
    gateEvidenceComplete: requiredDocs.every(path => existsSync(resolve(path))),
    noVercelLink: !existsSync(resolve('.vercel/project.json')),
  };
  const report = {
    contractVersion: 'firebase-standalone-s7-readiness-v1',
    environment: 'staging',
    projectId,
    checkedAt: new Date().toISOString(),
    authorizedOwnerAdminCount: authorizedUsers,
    coreCounts,
    checks,
    verified: Object.values(checks).every(Boolean),
  };
  const output = resolve('output/standalone/s7-readiness-staging.json');
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (!report.verified) process.exitCode = 3;
} finally {
  await deleteApp(app);
}
