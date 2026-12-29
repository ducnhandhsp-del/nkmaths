// Offline rehearsal only. No ADC, project override, remote endpoint or generic patch input.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import student360 from '../../functions/src/shared/student360';
import periodState from '../../functions/src/finance/tuitionPeriodState';
import { enrolledOn } from './health-core';
import type { Row } from './health-data';

const projectId = 'demo-nk-local';
const actor = 'roster-repair-emulator';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const identity: typeof import('../../functions/src/training/contracts') = require('./src/training/contracts.ts');
const { payloadHash }: typeof import('../../functions/src/shared/idempotency') = require('./src/shared/idempotency.ts');
const { Firestore, Timestamp } = require('firebase-admin/firestore') as typeof FirebaseFirestore;

type Manifest = { studentId: string; reason: string; classId: string } & (
  | { action: 'transfer'; enrollmentId: string; startDate: string }
  | { action: 'extend'; enrollmentId: string; endDate: string }
  | { action: 'insert'; startDate: string; endDate: string }
);
const day = (value: unknown) => typeof value === 'string' && student360.isBusinessDay360(value);
const previousDay = (date: string) => new Date(Date.parse(date + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);

export function parseManifest(input: unknown): Manifest {
  assert(input && typeof input === 'object' && !Array.isArray(input), 'Cần một hồ sơ.');
  const m = input as Manifest;
  assert(['transfer', 'extend', 'insert'].includes(m.action), 'Thao tác không được phép.');
  const keys = ['action', 'studentId', 'classId', 'reason'];
  assert(typeof m.reason === 'string' && m.reason.trim().length >= 5 && m.reason.length <= 240, 'Thiếu lý do.');
  assert(typeof m.studentId === 'string' && /^HS[0-9]{3,8}$/.test(m.studentId), 'Sai mã HS.');
  assert(typeof m.classId === 'string' && /^[A-Z0-9][A-Z0-9_-]{0,127}$/.test(m.classId), 'Sai mã lớp.');
  if (m.action !== 'insert') {
    keys.push('enrollmentId');
    assert(typeof m.enrollmentId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(m.enrollmentId), 'Sai mã đăng ký.');
  }
  if (m.action !== 'extend') {
    keys.push('startDate');
    assert(day(m.startDate), 'Sai startDate.');
  }
  if (m.action !== 'transfer') {
    keys.push('endDate');
    assert(day(m.endDate), 'Sai endDate.');
  }
  assert.deepEqual(Object.keys(m).sort(), keys.sort(), 'Có trường ngoài phạm vi.');
  return m;
}

export function options(args: string[], host = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080') {
  const { values: v, tokens } = parseArgs({ args, tokens: true, options: {
    manifest: { type: 'string' }, emulator: { type: 'boolean' }, 'dry-run': { type: 'boolean' },
    apply: { type: 'boolean' }, confirm: { type: 'string' },
  } });
  const flags = tokens.filter(t => t.kind === 'option').map(t => t.name);
  assert(flags.length === new Set(flags).size && v.manifest, 'Cần --manifest, không lặp tùy chọn.');
  assert(/^(127\.0\.0\.1|localhost|\[::1\]):[1-9]\d{0,4}$/.test(host) && Number(host.split(':').at(-1)) <= 65535,
    'Chỉ cho phép Firestore Emulator trên loopback.');
  if (v.apply) {
    assert(v.emulator && !v['dry-run'] && /^[0-9a-f]{64}$/.test(v.confirm || ''),
      'Cần --emulator --apply --confirm <SHA-256 từ dry-run>.');
  } else assert(v.confirm === undefined, '--confirm chỉ dùng với --apply.');
  return { file: v.manifest, host, confirm: v.confirm };
}

type Point = { path: string; date: string; classId: string };
type Entry = Pick<Row, 'id' | 'path' | 'status' | 'startDate' | 'endDate'> & {
  classId: string; version: number; source: string; previousEnrollmentId?: string;
};
function validate(entries: Entry[], student: FirebaseFirestore.DocumentSnapshot, today: string) {
  const sorted = [...entries].sort((a, b) => a.startDate.localeCompare(b.startDate));
  sorted.forEach((e, i) => {
    assert(day(e.startDate) && e.classId && Number.isSafeInteger(e.version) && e.version > 0, 'Đăng ký thiếu dữ liệu.');
    assert(e.status === 'active' ? !e.endDate : e.status === 'closed' && day(e.endDate) && e.endDate >= e.startDate,
      'Trạng thái hoặc khoảng ngày không hợp lệ.');
    if (i) assert(sorted[i - 1].endDate < e.startDate, 'Đăng ký chồng lấn.');
    if (e.source === 'transfer') {
      const prev = sorted[i - 1];
      assert(prev && prev.id === e.previousEnrollmentId && prev.endDate === previousDay(e.startDate),
        'Đứt liên kết chuyển lớp.');
    }
  });
  const active = sorted.filter(e => e.status === 'active');
  if (student.get('status') === 'active') {
    assert(active.length === 1 && active[0].classId === student.get('currentClassId') &&
      enrolledOn(active[0], today), 'Lệch lớp hiện tại.');
  } else {
    assert(student.get('status') === 'inactive' && !active.length && day(student.get('endDate')) &&
      sorted.at(-1)?.endDate === student.get('endDate'), 'Lệch ngày nghỉ.');
  }
}

function plan(m: Manifest, before: Entry[], student: FirebaseFirestore.DocumentSnapshot, points: Point[]) {
  const today = periodState.tuitionDay();
  validate(before, student, today);
  const after = before.map(e => ({ ...e }));
  if (m.action === 'insert') {
    // Only a separate closed interval inside an existing break, never a new current class.
    assert(m.endDate < today && after.some(e => e.classId === m.classId && e.endDate && e.endDate < m.startDate)
      && after.some(e => e.classId === m.classId && e.startDate > m.endDate), 'Chỉ bổ sung trong khoảng nghỉ cùng lớp.');
    const id = identity.deterministicEnrollmentId(m.studentId, m.classId, m.startDate);
    assert(!after.some(e => e.id === id), 'Trùng mã đăng ký.');
    after.push({ id, path: 'enrollments/' + id, classId: m.classId, startDate: m.startDate, endDate: m.endDate,
      version: 1, status: 'closed', source: 'reactivation' });
  } else {
    const entry = after.find(e => e.id === m.enrollmentId);
    assert(entry && entry.classId === m.classId, 'Sai đăng ký, học sinh hoặc lớp.');
    if (m.action === 'transfer') {
      const prev = after.find(e => e.id === entry.previousEnrollmentId);
      assert(entry.source === 'transfer' && prev && prev.classId !== entry.classId && m.startDate <= today
        && m.startDate !== entry.startDate && day(student.get('startDate')) && m.startDate >= student.get('startDate'),
        'Sai mốc chuyển lớp.');
      assert(m.startDate > prev.startDate, 'Mốc chuyển làm mất khoảng ngày của lớp cũ.');
      prev.endDate = previousDay(m.startDate);
      prev.version++;
      entry.startDate = m.startDate;
    } else {
      assert(entry.status === 'closed' && entry.endDate < m.endDate && m.endDate < today, 'Chỉ kéo dài đợt đã đóng.');
      entry.endDate = m.endDate;
    }
    entry.version++;
  }
  validate(after, student, today);
  const matches = (entries: Entry[], p: Point) => entries.some(e => e.classId === p.classId && enrolledOn(e, p.date));
  const fixed: Point[] = [], remaining: Point[] = [];
  for (const p of points) {
    const was = matches(before, p), now = matches(after, p);
    assert(!was || now, 'Làm lệch dòng đang khớp ' + p.path);
    if (!was) (now ? fixed : remaining).push(p);
  }
  assert(fixed.some(p => p.path.startsWith('lessonSessions/')), 'Không sửa được dòng điểm danh nào.');
  const changes = after.filter((e, i) => e.version !== before[i]?.version).map(e => ({
    before: before.find(b => b.id === e.id) || null, after: e,
  }));
  return { changes, fixed, remaining };
}

async function preview(db: FirebaseFirestore.Firestore, tx: FirebaseFirestore.Transaction, m: Manifest) {
  const id = m.studentId;
  const student = await tx.get(db.doc('students/' + id));
  const roster = await tx.get(db.collection('enrollments').where('studentId', '==', id));
  const marks = await tx.get(db.collectionGroup('attendance').where('studentId', '==', id));
  const events = await tx.get(db.collection('studentHistory/' + id + '/events').select('classId', 'date'));
  assert(student.exists && marks.size, 'Thiếu hồ sơ hoặc điểm danh.');
  const refs = marks.docs.map(d => {
    assert(d.id === id && /^lessonSessions\/[^/]+\/attendance\//.test(d.ref.path), 'Sai liên kết buổi.');
    return d.ref.parent.parent!;
  });
  const lessons = await tx.getAll(...refs);
  const points: Point[] = events.docs.map(d => ({ path: d.ref.path, date: d.get('date'), classId: d.get('classId') }));
  marks.docs.forEach((mark, i) => {
    const lesson = lessons[i];
    assert(lesson.exists && lesson.ref.path === refs[i].path, 'Không tìm thấy buổi.');
    if (mark.get('attendanceType') === 'extra' || ['voided', 'planned'].includes(lesson.get('status'))) return;
    assert(lesson.get('status') === 'recorded' && mark.get('attendanceType') === 'regular', 'Cần xác minh loại buổi.');
    points.push({ path: mark.ref.path, date: lesson.get('businessDate'), classId: lesson.get('classId') });
  });
  assert(points.every(p => day(p.date) && p.classId), 'Thiếu ngày hoặc lớp.');
  const entries: Entry[] = roster.docs.map(d => ({
    id: d.id, path: d.ref.path, version: d.get('version'), classId: d.get('classId'),
    status: d.get('status'), startDate: d.get('startDate'), endDate: d.get('endDate') || null,
    source: d.get('source') || null, previousEnrollmentId: d.get('previousEnrollmentId') || null,
  }));
  const result = plan(m, entries, student, points);
  // Bind confirmation to exact document versions, including unchanged siblings and supporting evidence.
  const stamps = [student, ...roster.docs, ...marks.docs, ...lessons, ...events.docs]
    .map(d => [d.ref.path, d.updateTime!.seconds, d.updateTime!.nanoseconds]);
  const hash = payloadHash({ projectId, manifest: m, stamps, ...result });
  return { ...result, hash, roster };
}

type Changes = ReturnType<typeof plan>['changes'];
async function verify(db: FirebaseFirestore.Firestore, tx: FirebaseFirestore.Transaction,
  log: FirebaseFirestore.DocumentSnapshot, m: Manifest, hash: string) {
  assert(log.get('manifestHash') === payloadHash(m) && log.get('requestId') === hash &&
    log.get('resultCode') === 'SUCCESS' && log.get('action') === 'training.repairRoster', 'Sai audit.');
  const changes: Changes = log.get('changes');
  for (const { after } of changes) {
    const snap = await tx.get(db.collection('enrollments').doc(after.id));
    assert(snap.get('studentId') === m.studentId && snap.get('classId') === after.classId &&
      snap.get('version') === after.version && snap.get('startDate') === after.startDate &&
      (snap.get('endDate') || null) === (after.endDate || null) && snap.get('status') === after.status &&
      snap.get('updatedBy') === actor, 'Dữ liệu sau sửa không khớp audit.');
  }
}

export async function runRepair(args: string[]) {
  const { file, host, confirm } = options(args);
  const m = parseManifest(JSON.parse(readFileSync(file, 'utf8')));
  // The SDK prioritizes FIRESTORE_EMULATOR_HOST. Only use the validated loopback address.
  const db = new Firestore({ projectId, host, ssl: false });
  try {
    if (!confirm) {
      return await db.runTransaction(async tx => {
        const { roster, ...result } = await preview(db, tx, m);
        return { mode: 'dry-run', projectId, manifest: m, ...result };
      }, { readOnly: true });
    }
    const audit = db.collection('auditLogs').doc('roster-' + confirm);
    const mode = await db.runTransaction(async tx => {
      const log = await tx.get(audit);
      if (log.exists) {
        await verify(db, tx, log, m, confirm);
        return 'already-applied';
      }
      const { changes, hash, roster } = await preview(db, tx, m);
      assert(hash === confirm, 'Hash đã thay đổi, cần duyệt lại dry-run.');
      const now = Timestamp.now();
      for (const { before, after } of changes) {
        const meta = { version: after.version, updatedAt: now, updatedBy: actor };
        if (!before) {
          const { id, classId, startDate, endDate, status, source } = after;
          tx.create(db.collection('enrollments').doc(id), {
            schemaVersion: 1, studentId: m.studentId, classId, startDate, endDate, status, source,
            createdAt: now, createdBy: actor, ...meta,
          });
        } else {
          const snap = roster.docs.find(d => d.id === before.id)!;
          const dates = before.startDate !== after.startDate ? { startDate: after.startDate } : { endDate: after.endDate };
          tx.update(snap.ref, { ...dates, ...meta }, { lastUpdateTime: snap.updateTime! });
        }
      }
      tx.create(audit, {
        schemaVersion: 2, actorUid: actor, actorRole: 'system', action: 'training.repairRoster',
        entityType: 'student', entityId: m.studentId, requestId: hash, occurredAt: now,
        source: 'emulator', resultCode: 'SUCCESS', reason: m.reason, manifestHash: payloadHash(m), changes,
      });
      return 'applied';
    });
    await db.runTransaction(async tx => verify(db, tx, await tx.get(audit), m, confirm), { readOnly: true });
    return { mode, projectId, audit: audit.path, hash: confirm };
  } finally {
    await db.terminate();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runRepair(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
