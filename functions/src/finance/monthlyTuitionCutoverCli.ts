import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { applicationDefault, deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';

import { compareFinanceDocumentFingerprints, cutoverDocumentMatches, financeDocumentChecksum, financeDocumentFingerprints, planMonthlyTuitionCutover, type CutoverAgreement, type CutoverPeriod, type CutoverStudent, type FinanceDocumentFingerprint } from './monthlyTuitionCutover';

type Mode = 'dry-run' | 'apply' | 'verify';
type Args = { mode: Mode; project: string; cutoverDate: string; asOfDate: string; report: string; planReport: string; approval: string; backupReport: string; devVerification: string };
type SnapshotDoc = { path: string; data: Record<string, unknown> };

const readArg = (argv: string[], name: string) => { const index = argv.indexOf(name); return index >= 0 ? String(argv[index + 1] || '') : ''; };
const businessToday = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const value = (type: string) => parts.find(item => item.type === type)?.value || '';
  return `${value('year')}-${value('month')}-${value('day')}`;
};
function argsOf(argv: string[]): Args {
  const mode: Mode = argv.includes('--apply') ? 'apply' : argv.includes('--verify') ? 'verify' : 'dry-run';
  const project = readArg(argv, '--project');
  const cutoverDate = readArg(argv, '--cutover-date');
  const asOfDate = readArg(argv, '--as-of-date');
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!project || !validDate(cutoverDate) || !validDate(asOfDate) || asOfDate < cutoverDate || asOfDate > businessToday()) throw new Error('Cần --project, ngày hợp lệ --cutover-date YYYY-MM-DD và --as-of-date trong khoảng cutover đến hôm nay.');
  return { mode, project, cutoverDate, asOfDate, report: resolve(readArg(argv, '--report') || 'monthly-tuition-cutover.report.json'), planReport: readArg(argv, '--plan-report') ? resolve(readArg(argv, '--plan-report')) : '', approval: readArg(argv, '--approve-plan'), backupReport: readArg(argv, '--backup-report') ? resolve(readArg(argv, '--backup-report')) : '', devVerification: readArg(argv, '--dev-verification') ? resolve(readArg(argv, '--dev-verification')) : '' };
}
const normalize = (value: unknown): unknown => {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object' && typeof (value as { toDate?: unknown }).toDate === 'function') return (value as { toDate: () => Date }).toDate().toISOString();
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, child]) => [key, normalize(child)]));
  return value;
};
async function docs(db: Firestore, collection: string): Promise<SnapshotDoc[]> {
  const snapshot = await db.collection(collection).get();
  return snapshot.docs.map(doc => ({ path: `${collection}/${doc.id}`, data: normalize(doc.data()) as Record<string, unknown> }));
}
const dateNow = () => new Date().toISOString();

async function main() {
  const args = argsOf(process.argv.slice(2));
  const environments = new Map([['ltnk-dev-20260715', 'dev'], ['ltnk-staging-20260715', 'staging']]);
  const environment = environments.get(args.project);
  if (!environment) throw new Error('Chỉ cho phép chạy trên Firebase project dev/staging đã duyệt.');
  const app = getApps()[0] || initializeApp({ credential: applicationDefault(), projectId: args.project });
  const db = getFirestore(app);
  try {
    const [agreementDocs, studentDocs, classDocs, payments, expenses, adjustments] = await Promise.all([
      docs(db, 'tuitionAgreements'), docs(db, 'students'), docs(db, 'classes'), docs(db, 'payments'), docs(db, 'expenses'), docs(db, 'financeAdjustments'),
    ]);
    const agreements: CutoverAgreement[] = agreementDocs.map(({ path, data }) => ({
      id: path.split('/').pop() || '', studentId: String(data.studentId || ''), amount: Number(data.amount), label: String(data.label || ''),
      effectiveFrom: String(data.effectiveFrom || ''), effectiveUntil: String(data.effectiveUntil || ''), anchorDay: Number(data.anchorDay), status: String(data.status || ''),
    }));
    const students: CutoverStudent[] = studentDocs.map(({ path, data }) => ({ id: path.split('/').pop() || '', status: String(data.status || ''), startDate: String(data.startDate || ''), endDate: String(data.endDate || ''), classId: String(data.classId || ''), currentClassId: String(data.currentClassId || '') }));
    const classNames = Object.fromEntries(classDocs.map(({ path, data }) => [path.split('/').pop() || '', String(data.name || data.classCode || '')]));
    const plan = planMonthlyTuitionCutover({ cutoverDate: args.cutoverDate, asOfDate: args.asOfDate, agreements, students, classNames });
    const financialChecksum = financeDocumentChecksum([...payments, ...expenses, ...adjustments]);
    const financialDocumentFingerprints = financeDocumentFingerprints([...payments, ...expenses, ...adjustments]);
    const existing = [] as Awaited<ReturnType<Firestore['getAll']>>;
    for (let offset = 0; offset < plan.documents.length; offset += 100) {
      existing.push(...await db.getAll(...plan.documents.slice(offset, offset + 100).map(item => db.doc(item.path))));
    }
    const plannedPaths = new Set(plan.documents.map(item => item.path));
    const existingByPath = new Map(plan.documents.map((item, index) => [item.path, existing[index]]));
    const orphanAllocations = payments.filter(payment => {
      const studentId = String(payment.data.studentId || '');
      const periodId = String(payment.data.tuitionPeriodId || '');
      const path = `tuitionAccounts/${studentId}/periods/${periodId}`;
      return payment.data.status !== 'voided' && periodId && plannedPaths.has(path) && !existingByPath.get(path)?.exists;
    });
    const unreviewedActiveStudents = studentDocs.filter(item => item.data.status === 'active'
      && !agreements.some(agreement => agreement.studentId === item.path.split('/').pop() && agreement.status === 'active'))
      .map(item => item.path.split('/').pop() || '');
    const conflicts = [...plan.conflicts, ...(plan.documents.length ? [] : [{ studentId: '', periodStart: '', code: 'NO_PERIODS_IN_CUTOVER_PLAN' }]),
      ...unreviewedActiveStudents.map(studentId => ({ studentId, periodStart: '', code: 'ACTIVE_STUDENT_WITHOUT_ACTIVE_AGREEMENT' })),
      ...orphanAllocations.map(payment => ({ studentId: String(payment.data.studentId || ''), periodStart: String(payment.data.tuitionPeriodId || '').replace(/^period-/, ''), code: 'RECEIPT_ALREADY_REFERENCES_MISSING_PERIOD' })),
      ...existing.flatMap((snapshot, index) => snapshot.exists && !cutoverDocumentMatches(plan.documents[index].data, normalize(snapshot.data()) as Record<string, unknown>)
        ? [{ studentId: String(plan.documents[index].data.studentId), periodStart: String(plan.documents[index].data.periodStart), code: 'PERIOD_EXISTS_WITH_DIFFERENT_CUTOVER_FACTS' }]
        : [])];
    const matchedExisting = existing.filter((snapshot, index) => snapshot.exists && cutoverDocumentMatches(plan.documents[index].data, normalize(snapshot.data()) as Record<string, unknown>)).length;
    const baseReport = {
      contractVersion: 'monthly-tuition-cutover-v1', mode: args.mode, environment, projectId: args.project,
      cutoverDate: args.cutoverDate, asOfDate: args.asOfDate, generatedAt: dateNow(), planHash: plan.planHash,
      financialChecksum, financialParityContract: 'payments+expenses+financeAdjustments unchanged',
      financialDocumentFingerprints,
      plannedPeriodCount: plan.documents.length, alreadyMatchingPeriodCount: matchedExisting,
      periodToCreateCount: plan.documents.length - matchedExisting, excluded: plan.excluded, conflicts,
      unreviewedActiveStudents,
      cashParity: {
        paymentCount: payments.length,
        confirmedReceiptTotal: payments.filter(item => !item.data.status || item.data.status === 'confirmed').reduce((sum, item) => sum + Number(item.data.amount || 0), 0),
        expenseDocumentCount: expenses.length,
        confirmedExpenseTotal: expenses.filter(item => !item.data.status || item.data.status === 'confirmed').reduce((sum, item) => sum + Number(item.data.amount || 0), 0),
        financeAdjustmentCount: adjustments.length,
      },
      legacyReceiptReview: {
        withoutExplicitMonthlyPeriod: payments.filter(item => !item.data.tuitionPeriodId && item.data.status !== 'voided').length,
        blockedOrphanAllocations: orphanAllocations.length,
        autoMappingPerformed: false,
      },
      plannedDocuments: plan.documents,
    };

    if (args.mode === 'dry-run') {
      writeFileSync(args.report, `${JSON.stringify({ ...baseReport, status: conflicts.length ? 'blocked' : 'ready' }, null, 2)}\n`, 'utf8');
      console.log(`Monthly tuition dry-run: ${conflicts.length ? 'BLOCKED' : 'READY'} periods=${plan.documents.length} create=${plan.documents.length - matchedExisting} existing=${matchedExisting} excluded=${plan.excluded.length} conflicts=${conflicts.length} planHash=${plan.planHash} report=${args.report}`);
      if (conflicts.length) process.exitCode = 2;
      return;
    }

    const planFile = args.planReport ? JSON.parse(readFileSync(args.planReport, 'utf8')) as Record<string, unknown> : null;
    if (!planFile) throw new Error('--apply/--verify cần --plan-report trỏ tới báo cáo dry-run đã được duyệt.');
    const acceptedReportStatuses = args.mode === 'verify' ? ['ready', 'applied', 'verified'] : ['ready'];
    if (!acceptedReportStatuses.includes(String(planFile.status)) || planFile.projectId !== args.project || planFile.cutoverDate !== args.cutoverDate || planFile.asOfDate !== args.asOfDate || planFile.planHash !== plan.planHash || planFile.financialChecksum !== financialChecksum) throw new Error('Dữ liệu hiện tại không khớp báo cáo dry-run/apply; cần chạy dry-run và rà soát lại.');
    if (args.mode === 'verify') {
      const plannedDocuments = plan.documents;
      let checked = 0; let matched = 0;
      const mismatches: Array<{ path: string; code: string }> = [];
      for (const planned of plannedDocuments) {
        const snapshot = await db.doc(planned.path).get();
        checked += 1;
        if (snapshot.exists && cutoverDocumentMatches(planned.data, normalize(snapshot.data()) as Record<string, unknown>)) matched += 1;
        else mismatches.push({ path: planned.path, code: snapshot.exists ? 'CONTENT_MISMATCH' : 'MISSING' });
      }
      const migrationBatchId = `tuition-cutover-${plan.planHash.slice(0, 24)}`;
      const batchSnapshot = await db.doc(`migrationBatches/${migrationBatchId}`).get();
      const batch = batchSnapshot.data() || {};
      const batchMatches = batchSnapshot.exists && ['applied', 'verified'].includes(String(batch.status)) && batch.planHash === plan.planHash && batch.projectId === args.project;
      const currentFinancialDocuments = [...(await docs(db, 'payments')), ...(await docs(db, 'expenses')), ...(await docs(db, 'financeAdjustments'))];
      const financeParityDiff = compareFinanceDocumentFingerprints((planFile.financialDocumentFingerprints || []) as FinanceDocumentFingerprint[], financeDocumentFingerprints(currentFinancialDocuments));
      const financialParity = financeDocumentChecksum(currentFinancialDocuments) === financialChecksum && !financeParityDiff.missing.length && !financeParityDiff.added.length && !financeParityDiff.changed.length;
      const verified = !mismatches.length && batchMatches && financialParity;
      const verification = { checked, matched, mismatches, financialParity, financeParityDiff, migrationBatchMatches: batchMatches };
      await db.doc(`migrationBatches/${migrationBatchId}`).set({ status: verified ? 'verified' : 'failed', verification, completedAt: Timestamp.now() }, { merge: true });
      writeFileSync(args.report, `${JSON.stringify({ ...baseReport, status: verified ? 'verified' : 'failed', verification, verified }, null, 2)}\n`, 'utf8');
      console.log(`Monthly tuition verify: verified=${verified} checked=${checked} matched=${matched} mismatches=${mismatches.length}`);
      if (!verified) process.exitCode = 3;
      return;
    }

    if (args.approval !== plan.planHash) throw new Error(`Cần --approve-plan ${plan.planHash} đúng với plan đã dry-run.`);
    if (!args.backupReport) throw new Error('--apply cần --backup-report là kết quả backup Firestore đã hoàn tất.');
    const backup = JSON.parse(readFileSync(args.backupReport, 'utf8')) as Record<string, unknown>;
    if (backup.project !== args.project || backup.completed !== true || backup.routingLocked !== true || typeof backup.uri !== 'string' || !String(backup.uri).startsWith('gs://')) throw new Error('Backup report không hợp lệ, chưa hoàn tất, hoặc không khớp project/khóa ghi.');
    const backupCompletedAt = Date.parse(String(backup.completedAt || ''));
    if (!Number.isFinite(backupCompletedAt) || backupCompletedAt > Date.now() + 5 * 60 * 1000 || Date.now() - backupCompletedAt > 24 * 60 * 60 * 1000) throw new Error('Backup phải hoàn tất trong vòng 24 giờ trước khi apply.');
    if (environment === 'staging') {
      if (!args.devVerification) throw new Error('Staging apply cần --dev-verification đạt 100%.');
      const dev = JSON.parse(readFileSync(args.devVerification, 'utf8')) as Record<string, unknown>;
      if (dev.environment !== 'dev' || dev.verified !== true || dev.planHash !== plan.planHash) throw new Error('Dev verification chưa đạt hoặc không cùng plan hash.');
    }
    const routingSnapshot = await db.doc('settings/backendRouting').get();
    if (routingSnapshot.get('globalWriteLocked') !== true) throw new Error('Phải khóa ghi toàn cục trong lúc cutover apply.');
    if (conflicts.length) throw new Error('Có xung đột period; không apply.');
    const migrationBatchId = `tuition-cutover-${plan.planHash.slice(0, 24)}`;
    await db.doc(`migrationBatches/${migrationBatchId}`).set({
      schemaVersion: 1, domain: 'finance', contractVersion: 'monthly-tuition-cutover-v1', migrationBatchId,
      environment, projectId: args.project, status: 'applying', planHash: plan.planHash,
      cutoverDate: args.cutoverDate, asOfDate: args.asOfDate, sourceFinancialChecksum: financialChecksum,
      backupUri: backup.uri, approvedByPlanHash: args.approval, startedAt: Timestamp.now(),
      plannedPeriodCount: plan.documents.length, createPeriodCount: plan.documents.length - matchedExisting,
    }, { merge: true });
    for (let offset = 0; offset < plan.documents.length; offset += 400) {
      const chunk = plan.documents.slice(offset, offset + 400);
      const batch = db.batch();
      let writes = 0;
      for (const [localIndex, item] of chunk.entries()) {
        const snapshot = existing[offset + localIndex];
        if (snapshot?.exists) continue;
        const data = { ...item.data, createdAt: Timestamp.now(), updatedAt: Timestamp.now(), createdBy: 'monthly-tuition-cutover-cli', updatedBy: 'monthly-tuition-cutover-cli' };
        batch.create(db.doc(item.path), data);
        writes += 1;
      }
      if (writes) await batch.commit();
    }
    await db.doc(`migrationBatches/${migrationBatchId}`).set({ status: 'applied', appliedAt: Timestamp.now(), alreadyMatchingPeriodCount: matchedExisting }, { merge: true });
    writeFileSync(args.report, `${JSON.stringify({ ...baseReport, status: 'applied', backupUri: backup.uri, appliedAt: dateNow() }, null, 2)}\n`, 'utf8');
    console.log(`Monthly tuition apply: created=${plan.documents.length - matchedExisting} existing=${matchedExisting} planHash=${plan.planHash} report=${args.report}`);
  } finally {
    await deleteApp(app);
  }
}
void main().catch(error => { console.error(error instanceof Error ? error.message : 'Monthly tuition cutover failed.'); process.exitCode = 1; });
