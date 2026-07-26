import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { FieldPath, getFirestore, Timestamp } = require('firebase-admin/firestore');
const { executeReportsWrite } = require('./lib/reports/service.js');

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const environment = arg('--env');
const monthKey = arg('--month');
const mode = arg('--mode') || 'preview';
const approval = arg('--approval');
const projects = { dev: 'ltnk-dev-20260715', staging: 'ltnk-staging-20260715' };
const projectId = projects[environment];

if (!projectId || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey) || !['preview', 'apply'].includes(mode)) {
  throw new Error('Can env dev|staging, month YYYY-MM va mode preview|apply.');
}
if (mode === 'apply' && approval !== `CONFIRM-${environment.toUpperCase()}-REPORT-REPAIR`) {
  throw new Error('Apply can approval chinh xac.');
}

const start = `${monthKey}-01`;
const endDate = new Date(`${start}T00:00:00Z`);
endDate.setUTCMonth(endDate.getUTCMonth() + 1);
const end = endDate.toISOString().slice(0, 10);
const app = initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app);

try {
  const routing = (await db.doc('settings/backendRouting').get()).data() || {};
  if (routing.globalWriteLocked !== true) throw new Error('Repair chi chay khi staging dang khoa ghi.');

  const lessons = await db.collection('lessonSessions')
    .where('businessDate', '>=', start)
    .where('businessDate', '<', end)
    .orderBy('businessDate')
    .orderBy(FieldPath.documentId())
    .get();
  const computed = [];
  for (const lesson of lessons.docs) {
    const attendance = await lesson.ref.collection('attendance').get();
    const counts = { total: attendance.size, present: 0, absent: 0, excused: 0 };
    attendance.docs.forEach(item => {
      const status = String(item.get('status') || '');
      if (status === 'present') counts.present += 1;
      if (status === 'absent') counts.absent += 1;
      if (status === 'excused') counts.excused += 1;
    });
    const current = lesson.get('attendanceCount') || {};
    const changed = ['total', 'present', 'absent', 'excused']
      .some(key => Number(current[key] || 0) !== counts[key]);
    computed.push({ ref: lesson.ref, id: lesson.id, counts, changed, version: Number(lesson.get('version') || 0) });
  }

  let rebuildResult = null;
  let backfillAuditId = null;
  if (mode === 'apply') {
    const changed = computed.filter(item => item.changed);
    if (changed.length) {
      const batch = db.batch();
      const now = Timestamp.now();
      changed.forEach(item => batch.update(item.ref, {
        attendanceCount: item.counts,
        version: item.version + 1,
        updatedAt: now,
        updatedBy: 'report-repair',
      }));
      const auditRef = db.collection('auditLogs').doc();
      backfillAuditId = auditRef.id;
      batch.create(auditRef, {
        schemaVersion: 2,
        actorUid: 'report-repair',
        actorRole: 'owner-maintenance',
        action: 'backfillAttendanceCounts',
        entityType: 'monthlySummary',
        entityId: monthKey,
        occurredAt: now,
        resultCode: 'SUCCESS',
        source: 'maintenance-cli',
        changedFields: ['attendanceCount'],
        reason: `Repair report parity ${monthKey}`,
        lessonCount: changed.length,
      });
      await batch.commit();
    }
    rebuildResult = await executeReportsWrite(db, { uid: 'report-repair', role: 'owner' }, {
      action: 'rebuildMonthlySummaries',
      command: {
        requestId: randomUUID(),
        payload: { monthKey },
        reason: `Rebuild Firestore live summaries ${monthKey}`,
      },
    });
  }

  const liveSummaries = await Promise.all(['training', 'operations', 'finance', 'scores'].map(
    domain => db.doc(`monthlySummaries/${monthKey}-${domain}`).get(),
  ));
  const report = {
    contractVersion: 'firebase-report-snapshot-repair-v1',
    environment,
    projectId,
    monthKey,
    mode,
    routingLocked: true,
    lessonsScanned: computed.length,
    lessonsNeedingAttendanceBackfill: computed.filter(item => item.changed).length,
    attendanceTotal: computed.reduce((sum, item) => sum + item.counts.total, 0),
    backfillAuditId,
    rebuildResult,
    summaries: Object.fromEntries(liveSummaries.map(snapshot => [snapshot.id, snapshot.exists ? snapshot.data() : null])),
    verified: mode === 'preview' || liveSummaries.every(snapshot => snapshot.exists),
    completedAt: new Date().toISOString(),
  };
  const output = resolve(arg('--report') || `output/ready/report-snapshot-${environment}-${monthKey}-${mode}.json`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ output, lessonsScanned: report.lessonsScanned, lessonsNeedingAttendanceBackfill: report.lessonsNeedingAttendanceBackfill, attendanceTotal: report.attendanceTotal, verified: report.verified }));
  if (!report.verified) process.exitCode = 3;
} finally {
  await deleteApp(app);
}
