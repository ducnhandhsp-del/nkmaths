import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { options, parseManifest, runRepair } from '../../scripts/firebase-ready/repair-roster-from-manifest';

const args = ['--manifest', 'fixture.json'];
const approval = ['--apply', '--confirm', 'a'.repeat(64)];
const transfer = { studentId: 'HS901', classId: 'B', action: 'transfer', enrollmentId: 'new901',
  startDate: '2020-09-24', reason: 'Test boundary' };

test('dry-run by default, explicit emulator and token mandatory for writes', () => {
  assert.equal(options(args).confirm, undefined);
  assert.equal(options([...args, '--emulator', '--dry-run']).confirm, undefined);
  for (const flags of [approval, ['--emulator', '--apply'], ['--emulator', '--dry-run', ...approval],
    ['--emulator', ...approval, '--project', 'production'], ['--confirm', 'x'], ['--apply', '--emulator', '--confirm', 'yes'],
    ['--emulator', ...approval, '--manifest', 'other']]) {
    assert.throws(() => options([...args, ...flags]));
  }
  for (const host of ['firestore.googleapis.com:443', '127.0.0.1:99999', 'localhost:8080@host:80', '0.0.0.0:8080']) {
    assert.throws(() => options([...args, '--emulator', ...approval], host));
  }
});

test('manifest rejects arbitrary writes, money fields, paths and impossible dates', () => {
  assert.deepEqual(parseManifest(transfer), transfer);
  for (const patch of [{ tuitionAmountSnapshot: 1 }, { amount: 1 }, { action: 'delete' }, { reason: '' },
    { startDate: '2020-02-30' }, { studentId: 'HS901/a/b' }, { enrollmentId: '../payments' }, { status: 'active' }]) {
    assert.throws(() => parseManifest({ ...transfer, ...patch }));
  }
});

// Require a running emulator. Never skip these checks or fall back to ADC.
const host = process.env.FIRESTORE_EMULATOR_HOST;
assert(host, 'Chạy bằng firebase emulators:exec --only firestore --project demo-nk-local');
options(args, host);
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { Firestore } = require('firebase-admin/firestore') as typeof FirebaseFirestore;
const db = new Firestore({ projectId: 'demo-nk-local', host, ssl: false });
const dir = mkdtempSync(join(tmpdir(), 'roster-'));
const file = join(dir, 'manifest.json');
after(async () => {
  await db.terminate();
  unlinkSync(file);
  rmdirSync(dir);
});
function run(manifest: object, hash?: string) {
  writeFileSync(file, JSON.stringify(manifest));
  return runRepair(['--manifest', file, '--emulator', ...(hash ? ['--apply', '--confirm', hash] : [])]);
}
const read = async (path: string) => (await db.doc(path).get()).data();
async function seed(n: number, gap = false) {
  const studentId = 'HS' + n;
  const batch = db.batch();
  batch.create(db.doc('students/' + studentId), { status: 'active', currentClassId: 'B', startDate: '2020-06-01' });
  batch.create(db.doc('enrollments/old' + n), { studentId, classId: gap ? 'B' : 'A', startDate: '2020-06-01',
    endDate: gap ? '2020-08-08' : '2020-09-30', status: 'closed', version: 2, tuitionAmountSnapshot: 123 });
  batch.create(db.doc('enrollments/new' + n), { studentId, classId: 'B', startDate: '2020-10-01', status: 'active',
    version: 1, previousEnrollmentId: 'old' + n, source: gap ? 'resume' : 'transfer' });
  batch.create(db.doc('lessonSessions/L' + n), { businessDate: '2020-09-24', classId: 'B', status: 'recorded' });
  batch.create(db.doc('lessonSessions/L' + n + '/attendance/' + studentId),
    { studentId, attendanceType: 'regular', status: 'present' });
  await batch.commit();
  return { ...transfer, studentId, enrollmentId: 'new' + n };
}

test('paired dates, atomic audit, unchanged finance and attendance, idempotent replay', async () => {
  const m = await seed(901);
  const paths = ['tuitionAccounts/HS901/periods/P', 'payments/P', 'tuitionAgreements/T'];
  for (const path of paths) await db.doc(path).create({ studentId: m.studentId, amount: 123 });
  paths.push('students/HS901', 'lessonSessions/L901', 'lessonSessions/L901/attendance/HS901');
  const stamps = () => Promise.all(paths.map(async p => (await db.doc(p).get()).updateTime));
  const before = await stamps();
  const preview = await run(m);
  assert.equal(preview.mode, 'dry-run');
  assert.equal((await read('enrollments/new901')).version, 1);
  const log = 'auditLogs/roster-' + preview.hash;
  assert.equal(await read(log), undefined);
  assert.equal((await run(m, preview.hash)).mode, 'applied');
  assert.equal((await read('enrollments/old901')).endDate, '2020-09-23');
  assert.equal((await read('enrollments/old901')).tuitionAmountSnapshot, 123);
  assert.equal((await read('enrollments/new901')).startDate, '2020-09-24');
  assert.equal((await read(log)).changes.length, 2);
  assert.equal((await run(m, preview.hash)).mode, 'already-applied');
  assert.equal((await read('enrollments/new901')).version, 2);
  assert.deepEqual(await stamps(), before);
  await assert.rejects(run({ ...m, reason: 'Another decision' }, preview.hash), /audit/);
});

test('reject stale updateTime even with identical fields, changed evidence and modified manifest', async () => {
  const m = await seed(902);
  const { hash } = await run(m);
  await assert.rejects(run({ ...m, startDate: '2020-09-23' }, hash), /Hash/);
  await db.doc('enrollments/old902').update({ tuitionAmountSnapshot: 456 });
  await db.doc('enrollments/old902').update({ tuitionAmountSnapshot: 123 });
  await assert.rejects(run(m, hash), /Hash/);
  const next = await run(m);
  await db.doc('lessonSessions/L902/attendance/HS902').update({ status: 'absent' });
  await assert.rejects(run(m, next.hash), /Hash/);
  assert.equal(await read('auditLogs/roster-' + hash), undefined);
  assert.equal((await read('enrollments/old902')).version, 2);
  assert.equal((await read('enrollments/new902')).version, 1);
});

test('cannot invalidate an existing regular mark or a history event', async () => {
  const m = await seed(903);
  await db.doc('lessonSessions/old903').create({ businessDate: m.startDate, classId: 'A', status: 'recorded' });
  const mark = db.doc('lessonSessions/old903/attendance/HS903');
  await mark.create({ studentId: m.studentId, attendanceType: 'regular', status: 'present' });
  await assert.rejects(run(m), /đang khớp/);
  await mark.update({ attendanceType: 'extra' });
  assert.equal((await run(m)).mode, 'dry-run');
  await db.doc('studentHistory/HS903/events/E').create({ classId: 'A', date: '2020-09-25' });
  await assert.rejects(run(m), /đang khớp/);
});

test('reject wrong class, missing target, invalid range and changes without matching evidence', async () => {
  const m = await seed(904);
  await assert.rejects(run({ ...m, classId: 'Z' }), /Sai đăng ký/);
  await assert.rejects(run({ ...m, enrollmentId: 'other' }), /Sai đăng ký/);
  await assert.rejects(run({ ...m, startDate: '2020-06-01' }), /khoảng ngày/);
  await assert.rejects(run({ ...m, startDate: '2020-09-25' }), /Không sửa/);
});

test('only extend an existing closed interval without overlap', async () => {
  await seed(905, true);
  const m = { action: 'extend', studentId: 'HS905', classId: 'B', enrollmentId: 'old905',
    reason: 'Test extension', endDate: '2020-09-24' };
  await assert.rejects(run({ ...m, endDate: '2020-10-01' }), /chồng lấn/);
  await run(m, (await run(m)).hash);
  assert.equal((await read('enrollments/old905')).endDate, m.endDate);
  assert.equal((await read('enrollments/new905')).version, 1);
});

test('never extend past a recorded withdrawal or change the student profile', async () => {
  await seed(907, true);
  await db.doc('students/HS907').update({ status: 'inactive', endDate: '2020-10-09' });
  await db.doc('enrollments/new907').update({ status: 'closed', endDate: '2020-10-09' });
  await db.doc('lessonSessions/L907').update({ businessDate: '2020-10-12' });
  await assert.rejects(run({ action: 'extend', studentId: 'HS907', classId: 'B', enrollmentId: 'new907',
    reason: 'Test exit date', endDate: '2020-10-12' }), /ngày nghỉ/);
  assert.equal((await read('students/HS907')).endDate, '2020-10-09');
});

test('CLI defaults to preview and accepts only its confirmed emulator plan', async () => {
  const m = await seed(908);
  writeFileSync(file, JSON.stringify(m));
  const cli = (...flags: string[]) => JSON.parse(execFileSync(process.execPath, ['--import', 'tsx',
    'scripts/firebase-ready/repair-roster-from-manifest.ts', '--manifest', file, '--emulator', ...flags],
  { encoding: 'utf8', windowsHide: true }));
  const preview = cli();
  assert.equal(preview.mode, 'dry-run');
  assert.equal(preview.fixed.length, 1);
  assert.equal(cli('--dry-run').hash, preview.hash);
  assert.equal(cli('--apply', '--confirm', preview.hash).mode, 'applied');
});

test('insert only a closed interval inside a gap, without copying financial fields', async () => {
  await seed(906, true);
  const m = { action: 'insert', studentId: 'HS906', classId: 'B', startDate: '2020-09-01',
    endDate: '2020-09-25', reason: 'Test historical break' };
  await assert.rejects(run({ ...m, endDate: '2020-10-01' }), /khoảng nghỉ/);
  const { hash } = await run(m);
  await run(m, hash);
  await run(m, hash);
  const rows = await db.collection('enrollments').where('studentId', '==', m.studentId).get();
  assert.equal(rows.size, 3);
  const added = rows.docs.find(d => d.get('source') === 'reactivation')!;
  assert.equal(added.get('status'), 'closed');
  assert.equal(added.get('tuitionAmountSnapshot'), undefined);
});
