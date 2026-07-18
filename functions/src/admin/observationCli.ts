import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { applicationDefault, deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const argv = process.argv.slice(2);
const arg = (name: string) => { const index = argv.indexOf(name); return index >= 0 ? String(argv[index + 1] || '') : ''; };
const projectId = arg('--project');
const snapshotPath = resolve(arg('--snapshot') || '.missing');
const reportPath = resolve(arg('--report') || `${snapshotPath}.admin-observation.json`);
const devPath = arg('--dev-verification');
const environment = new Map([['ltnk-dev-20260715', 'dev'], ['ltnk-staging-20260715', 'staging']]).get(projectId);
if (!environment || !arg('--snapshot')) throw new Error('Observation cần snapshot và chỉ chấp nhận Firebase dev/staging.');
const source = JSON.parse(readFileSync(snapshotPath, 'utf8')) as Record<string, any>;
if (source.contractVersion !== 'reports-gas-snapshot-v1') throw new Error('Snapshot không đúng reports-gas-snapshot-v1.');
if (environment === 'staging') { const dev = devPath ? JSON.parse(readFileSync(resolve(devPath), 'utf8')) : null; if (!dev || dev.projectId !== 'ltnk-dev-20260715' || dev.verified !== true || dev.sourceChecksum !== source.sourceChecksum) throw new Error('Dev observation chưa đạt hoặc khác snapshot.'); }
const sum = (rows: Array<Record<string, any>>, key: string) => rows.reduce((n, row) => n + (Number(row[key]) || 0), 0);
const canonicalAttendanceCount = source.lessons.reduce((n: number, row: any) => n + new Set((Array.isArray(row.attendanceList) ? row.attendanceList : []).map((item: any) => String(item.maHS || item.MaHS || item.studentId || ''))).size, 0);
const expected = { studentCount: source.students.length, teacherCount: source.teachers.length, classCount: source.classes.length, lessonCount: source.lessons.length, attendanceCount: canonicalAttendanceCount, paymentCount: source.payments.length, paymentTotal: sum(source.payments, 'SoTien') || sum(source.payments, 'amount'), expenseCount: source.expenses.length, expenseTotal: sum(source.expenses, 'SoTien') || sum(source.expenses, 'amount'), assessmentCount: source.assessments.length, scoreCount: source.scores.length, reportSummaryCount: 8 };

async function main() {
  mkdirSync(dirname(reportPath), { recursive: true });
  const app = getApps()[0] || initializeApp({ credential: applicationDefault(), projectId });
  const db = getFirestore(app);
  try {
    const names = ['students', 'teachers', 'classes', 'lessonSessions', 'payments', 'expenses', 'assessments', 'monthlySummaries'];
    const snapshots = await Promise.all(names.map(name => db.collection(name).get()));
    const byName = Object.fromEntries(names.map((name, index) => [name, snapshots[index]]));
    const lessonRows = byName.lessonSessions.docs.map((doc: any) => doc.data());
    const paymentRows = byName.payments.docs.map((doc: any) => doc.data());
    const expenseRows = byName.expenses.docs.map((doc: any) => doc.data());
    const reportSummaries = byName.monthlySummaries.docs.filter((doc: any) => ['training', 'operations', 'finance', 'scores'].includes(String(doc.get('domain'))));
    const scoreSnapshots = await Promise.all(byName.assessments.docs.map((doc: any) => doc.ref.collection('scores').get()));
    const actual = { studentCount: byName.students.docs.filter((doc: any) => doc.get('legacyTombstone') !== true).length, teacherCount: byName.teachers.size, classCount: byName.classes.size, lessonCount: byName.lessonSessions.size, attendanceCount: lessonRows.reduce((n: number, row: any) => n + (Number(row.attendanceCount?.total) || 0), 0), paymentCount: byName.payments.size, paymentTotal: paymentRows.reduce((n: number, row: any) => n + (Number(row.amount) || 0), 0), expenseCount: byName.expenses.size, expenseTotal: expenseRows.reduce((n: number, row: any) => n + (Number(row.amount) || 0), 0), assessmentCount: byName.assessments.size, scoreCount: scoreSnapshots.reduce((n, snap) => n + snap.size, 0), reportSummaryCount: reportSummaries.length };
    const checks = Object.fromEntries(Object.keys(expected).map(key => [key, { sheets: expected[key as keyof typeof expected], firebase: actual[key as keyof typeof actual], matched: expected[key as keyof typeof expected] === actual[key as keyof typeof actual] }]));
    const routing = (await db.doc('settings/backendRouting').get()).data() || {};
    const domains = (routing.domains || {}) as Record<string, Record<string, unknown>>;
    const domainChecks = Object.fromEntries(['training', 'enrollment', 'operations', 'scores', 'finance', 'reports', 'rental'].map(name => [name, domains[name]?.state === 'FIREBASE_READ' && domains[name]?.readSource === 'firebase' && domains[name]?.writesEnabled === false]));
    const verified = Object.values(checks).every((item: any) => item.matched) && routing.globalWriteLocked === true && Object.values(domainChecks).every(Boolean);
    const report = { contractVersion: 'admin-shadow-observation-v1', environment, projectId, sourceChecksum: source.sourceChecksum, comparedAt: new Date().toISOString(), checks, controls: { globalWriteLocked: routing.globalWriteLocked === true, domains: domainChecks }, verified };
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
    console.log(`Admin shadow ${environment}: verified=${verified} matched=${Object.values(checks).filter((item: any) => item.matched).length}/${Object.keys(checks).length} writeLocked=${routing.globalWriteLocked === true}`);
    if (!verified) process.exitCode = 3;
  } finally { await deleteApp(app); }
}
void main().catch(error => { console.error(error instanceof Error ? error.message : 'Admin observation failed.'); process.exitCode = 1; });
