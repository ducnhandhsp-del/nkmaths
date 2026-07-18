import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { applicationDefault, deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore, type DocumentData, type Firestore } from 'firebase-admin/firestore';

import {
  buildOperationsDeploymentApprovalHash,
  buildOperationsMigrationPlan,
  sanitizedOperationsReport,
  type GasOperationsSnapshot,
  type OperationsPlannedDocument,
} from './migration';

type TargetEnvironment = 'dev' | 'staging';
type Args = { mode: 'dry-run' | 'apply' | 'verify'; snapshot: string; report: string; project: string; approve: string; devVerification: string };

function argsOf(argv: string[]): Args {
  const read = (name: string): string => {
    const index = argv.indexOf(name);
    return index >= 0 ? String(argv[index + 1] || '') : '';
  };
  const snapshot = read('--snapshot');
  if (!snapshot) throw new Error('Cần --snapshot <path>.');
  return {
    mode: argv.includes('--apply') ? 'apply' : argv.includes('--verify') ? 'verify' : 'dry-run',
    snapshot: resolve(snapshot), report: resolve(read('--report') || `${snapshot}.report.json`),
    project: read('--project'), approve: read('--approve-plan'),
    devVerification: read('--dev-verification') ? resolve(read('--dev-verification')) : '',
  };
}

function timestampDocument(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => {
    if (/(?:At)$/.test(key) && typeof value === 'string' && !Number.isNaN(Date.parse(value))) return [key, Timestamp.fromDate(new Date(value))];
    return [key, value];
  }));
}

function normalizeReadback(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(normalizeReadback);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, normalizeReadback(item)]));
  return value;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

async function getExisting(db: Firestore, collectionName: string, ids: string[]): Promise<Set<string>> {
  const existing = new Set<string>();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const snapshots = await db.getAll(...ids.slice(offset, offset + 100).map(id => db.doc(`${collectionName}/${id}`)));
    snapshots.forEach(snapshot => { if (snapshot.exists) existing.add(snapshot.id); });
  }
  return existing;
}

async function assertDependencies(db: Firestore, documents: OperationsPlannedDocument[]): Promise<void> {
  const lessonDocuments = documents.filter(item => /^lessonSessions\/[^/]+$/.test(item.path));
  const attendanceDocuments = documents.filter(item => item.path.includes('/attendance/'));
  const leaveDocuments = documents.filter(item => item.path.startsWith('leaveRequests/'));
  const plannedStudentIds = new Set(documents.filter(item => item.path.startsWith('students/')).map(item => item.path.split('/')[1]));
  const dependencies: Array<[string, string[]]> = [
    ['classes', [...new Set([...lessonDocuments, ...leaveDocuments].map(item => String(item.data.classId || '')).filter(Boolean))]],
    ['teachers', [...new Set(lessonDocuments.map(item => String(item.data.teacherId || '')).filter(Boolean))]],
    ['students', [...new Set([...attendanceDocuments, ...leaveDocuments].map(item => String(item.data.studentId || '')).filter(Boolean))].filter(id => !plannedStudentIds.has(id))],
    ['enrollments', [...new Set(attendanceDocuments.map(item => String(item.data.enrollmentId || '')).filter(Boolean))]],
  ];
  for (const [collectionName, ids] of dependencies) {
    const existing = await getExisting(db, collectionName, ids);
    if (existing.size !== ids.length) throw new Error(`Dependency ${collectionName} thiếu ${ids.length - existing.size}/${ids.length} document.`);
  }
}

async function assertSafeTargets(db: Firestore, documents: OperationsPlannedDocument[], snapshotId: string): Promise<void> {
  for (let offset = 0; offset < documents.length; offset += 100) {
    const snapshots = await db.getAll(...documents.slice(offset, offset + 100).map(item => db.doc(item.path)));
    for (const snapshot of snapshots) {
      if (snapshot.exists && snapshot.get('migrationBatchId') !== snapshotId) throw new Error(`Target đã có dữ liệu ngoài batch hiện tại: ${snapshot.ref.path}.`);
    }
  }
}

async function writePlan(db: Firestore, documents: OperationsPlannedDocument[], snapshotId: string): Promise<void> {
  for (let offset = 0; offset < documents.length; offset += 400) {
    const batch = db.batch();
    for (const item of documents.slice(offset, offset + 400)) batch.set(db.doc(item.path), timestampDocument(item.data));
    await batch.commit();
  }
  const routingRef = db.doc('settings/backendRouting');
  const snapshot = await routingRef.get();
  const routing = snapshot.data() || {};
  const domains = routing.domains && typeof routing.domains === 'object' ? routing.domains as Record<string, unknown> : {};
  await routingRef.set({
    ...routing, globalWriteLocked: true,
    domains: { ...domains, operations: {
      state: 'FIREBASE_READ', readSource: 'firebase', writeSource: 'locked', readContract: 'operations-v1', writeContract: 'operations-v1',
      writesEnabled: false, migrationBatchId: snapshotId,
    } },
    updatedAt: Timestamp.now(),
  }, { merge: true });
}

async function verifyPlan(db: Firestore, documents: OperationsPlannedDocument[]): Promise<{ checked: number; matched: number; mismatches: Array<{ path: string; code: string }> }> {
  let matched = 0;
  const mismatches: Array<{ path: string; code: string }> = [];
  for (let offset = 0; offset < documents.length; offset += 100) {
    const planned = documents.slice(offset, offset + 100);
    const actual = await db.getAll(...planned.map(item => db.doc(item.path)));
    actual.forEach((snapshot, index) => {
      if (!snapshot.exists) { mismatches.push({ path: planned[index].path, code: 'MISSING' }); return; }
      if (canonicalJson(planned[index].data) === canonicalJson(normalizeReadback(snapshot.data() as DocumentData))) matched += 1;
      else mismatches.push({ path: planned[index].path, code: 'CONTENT_MISMATCH' });
    });
  }
  return { checked: documents.length, matched, mismatches };
}

async function verifyControls(db: Firestore, snapshotId: string, environment: TargetEnvironment, projectId: string, planHash: string): Promise<{ verified: boolean; checks: Record<string, boolean> }> {
  const [routingSnapshot, batchSnapshot] = await Promise.all([db.doc('settings/backendRouting').get(), db.doc(`migrationBatches/${snapshotId}`).get()]);
  const routing = routingSnapshot.data() || {};
  const domains = routing.domains && typeof routing.domains === 'object' ? routing.domains as Record<string, unknown> : {};
  const operations = domains.operations && typeof domains.operations === 'object' ? domains.operations as Record<string, unknown> : {};
  const training = domains.training && typeof domains.training === 'object' ? domains.training as Record<string, unknown> : {};
  const enrollment = domains.enrollment && typeof domains.enrollment === 'object' ? domains.enrollment as Record<string, unknown> : {};
  const batch = batchSnapshot.data() || {};
  const checks = {
    routingExists: routingSnapshot.exists,
    globalWriteLocked: routing.globalWriteLocked === true,
    trainingDependencyReady: training.state === 'FIREBASE_READ' && training.readSource === 'firebase' && training.writesEnabled === false,
    enrollmentDependencyReady: enrollment.state === 'FIREBASE_READ' && enrollment.readSource === 'firebase' && enrollment.writesEnabled === false,
    operationsLocked: operations.state === 'FIREBASE_READ' && operations.readSource === 'firebase' && operations.writeSource === 'locked' && operations.writesEnabled === false && operations.readContract === 'operations-v1' && operations.migrationBatchId === snapshotId,
    batchExists: batchSnapshot.exists,
    batchVerified: batch.status === 'verified',
    batchTargetMatches: batch.environment === environment && batch.projectId === projectId,
    batchPlanMatches: batch.planHash === planHash,
  };
  return { verified: Object.values(checks).every(Boolean), checks };
}

function assertDevGate(path: string, sourceChecksum: string, planHash: string): void {
  if (!path) throw new Error('Staging apply cần --dev-verification đạt 100%.');
  const report = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  if (report.environment !== 'dev' || report.projectId !== 'ltnk-dev-20260715' || report.verified !== true || report.sourceChecksum !== sourceChecksum || report.planHash !== planHash) {
    throw new Error('Dev verification không khớp snapshot/plan hoặc chưa đạt 100%.');
  }
}

async function main(): Promise<void> {
  const args = argsOf(process.argv.slice(2));
  const snapshot = JSON.parse(readFileSync(args.snapshot, 'utf8')) as GasOperationsSnapshot;
  const plan = buildOperationsMigrationPlan(snapshot);
  const allowedProjects = new Map<string, TargetEnvironment>([['ltnk-dev-20260715', 'dev'], ['ltnk-staging-20260715', 'staging']]);
  const environment = allowedProjects.get(args.project);
  const approvalHash = environment ? buildOperationsDeploymentApprovalHash(plan.planHash, environment, args.project) : '';
  const baseReport = { ...sanitizedOperationsReport(plan), ...(environment ? { environment, projectId: args.project, approvalHash } : {}) };
  if (args.mode === 'dry-run') {
    writeFileSync(args.report, JSON.stringify(baseReport, null, 2) + '\n', 'utf8');
    console.log(`Operations dry-run: canApply=${plan.reconciliation.canApply} planHash=${plan.planHash} approvalHash=${approvalHash || 'unbound'} lessons=${plan.reconciliation.targetLessonCount} attendance=${plan.reconciliation.targetAttendanceCount} leaves=${plan.reconciliation.targetLeaveRequestCount} issues=${plan.issues.length}`);
    if (!plan.reconciliation.canApply) process.exitCode = 2;
    return;
  }
  if (!environment) throw new Error('Operations migration chỉ được phép ghi vào project dev/staging đã duyệt.');
  if (!plan.reconciliation.canApply) throw new Error('Plan Vận hành chưa đạt gate đối soát để apply.');
  if (args.mode === 'apply' && args.approve !== approvalHash) throw new Error('Thiếu hoặc sai --approve-plan từ dry-run đúng project đích.');
  if (args.mode === 'apply' && environment === 'staging') assertDevGate(args.devVerification, plan.sourceChecksum, plan.planHash);
  const app = getApps()[0] || initializeApp({ credential: applicationDefault(), projectId: args.project });
  const db = getFirestore(app);
  try {
    await assertDependencies(db, plan.documents);
    if (args.mode === 'apply') {
      await assertSafeTargets(db, plan.documents, plan.snapshotId);
      await db.doc(`migrationBatches/${plan.snapshotId}`).set({
        schemaVersion: 1, environment, projectId: args.project, mode: 'apply', status: 'applying', domain: 'operations',
        snapshotId: plan.snapshotId, sourceChecksum: plan.sourceChecksum, planHash: plan.planHash, transformerVersion: plan.transformerVersion,
        startedAt: Timestamp.now(), counts: plan.reconciliation,
      });
      await writePlan(db, plan.documents, plan.snapshotId);
    }
    const verification = await verifyPlan(db, plan.documents);
    const documentsVerified = verification.checked === verification.matched && verification.mismatches.length === 0;
    if (args.mode === 'apply') await db.doc(`migrationBatches/${plan.snapshotId}`).set({ status: documentsVerified ? 'verified' : 'failed', verification, completedAt: Timestamp.now() }, { merge: true });
    const controlVerification = await verifyControls(db, plan.snapshotId, environment, args.project, plan.planHash);
    const verified = documentsVerified && controlVerification.verified;
    writeFileSync(args.report, JSON.stringify({ ...baseReport, mode: args.mode, verification, controlVerification, verified }, null, 2) + '\n', 'utf8');
    console.log(`Operations ${args.mode}: verified=${verified} checked=${verification.checked} matched=${verification.matched} mismatches=${verification.mismatches.length} controls=${controlVerification.verified}`);
    if (!verified) process.exitCode = 3;
  } finally {
    await deleteApp(app);
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Operations migration failed.');
  process.exitCode = 1;
});
