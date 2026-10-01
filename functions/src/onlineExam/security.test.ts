import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import {
  activeOnlineExamClasses,
  assertTeacherBinding,
  ONLINE_EXAM_STAGING_PROJECT,
  signOnlineExamTicket,
  stagingConfig,
  uniqueActiveTeacher,
  verifiedGoogleIdentity,
} from './security';

const secret = '0123456789abcdef0123456789abcdef';
const environment = {
  LTN_FIREBASE_ENV: 'staging',
  GCLOUD_PROJECT: ONLINE_EXAM_STAGING_PROJECT,
  ONLINE_EXAM_STAGING_ORIGIN: 'https://nk-exam-staging.example.test',
};

assert.equal(stagingConfig({ ...environment, LTN_FIREBASE_ENV: 'prod' }, secret), null);
assert.equal(stagingConfig({ ...environment, GCLOUD_PROJECT: 'ltnk-prod-20260728' }, secret), null);
assert.equal(stagingConfig({ ...environment, ONLINE_EXAM_STAGING_ORIGIN: 'http://nk-exam-staging.example.test' }, secret), null);
assert.equal(stagingConfig({ ...environment, ONLINE_EXAM_STAGING_ORIGIN: 'https://nk-exam-staging.example.test/path' }, secret), null);
assert.equal(stagingConfig(environment, 'short'), null);
assert.equal(stagingConfig(environment, `${secret}\n`), null);
const config = stagingConfig(environment, secret);
assert.ok(config);

assert.throws(() => verifiedGoogleIdentity(undefined));
assert.throws(() => verifiedGoogleIdentity({ uid: 'uid', token: { email: 'a@example.test', email_verified: false, firebase: { sign_in_provider: 'google.com' } } }));
assert.throws(() => verifiedGoogleIdentity({ uid: 'uid', token: { email: 'a@example.test', email_verified: true, firebase: { sign_in_provider: 'password' } } }));
assert.deepEqual(verifiedGoogleIdentity({ uid: 'uid', token: { email: ' Teacher@Example.Test ', email_verified: true, firebase: { sign_in_provider: 'google.com' } } }), {
  uid: 'uid', email: 'teacher@example.test',
});

const teachers = [{ id: 'GV001', teacherCode: 'GV001', email: 'Teacher@Example.Test', status: 'active' }];
assert.deepEqual(uniqueActiveTeacher(teachers, 'teacher@example.test'), { id: 'GV001', teacherCode: 'GV001' });
assert.throws(() => uniqueActiveTeacher([{ ...teachers[0], status: 'inactive' }], 'teacher@example.test'));
assert.throws(() => uniqueActiveTeacher([...teachers, { ...teachers[0], id: 'GV002' }], 'teacher@example.test'));
assert.doesNotThrow(() => assertTeacherBinding(undefined, 'uid', 'GV001'));
assert.doesNotThrow(() => assertTeacherBinding({ uid: 'uid', teacherId: 'GV001' }, 'uid', 'GV001'));
assert.throws(() => assertTeacherBinding({ uid: 'other', teacherId: 'GV001' }, 'uid', 'GV001'));
assert.throws(() => assertTeacherBinding({ uid: 'uid', teacherId: 'GV002' }, 'uid', 'GV001'));
assert.deepEqual(activeOnlineExamClasses([
  { id: 'L7A', name: 'Lớp 7A', status: 'active' },
  { id: 'L8A', name: 'Lớp 8A', status: 'inactive' },
]), [{ id: 'L7A', name: 'Lớp 7A' }]);
assert.throws(() => activeOnlineExamClasses([]));
assert.throws(() => activeOnlineExamClasses([{ id: 'X'.repeat(121), name: 'Lớp', status: 'active' }]));
assert.throws(() => activeOnlineExamClasses([{ id: 'L7A', name: 'L'.repeat(81), status: 'active' }]));
assert.throws(() => activeOnlineExamClasses(Array.from({ length: 61 }, (_, index) => ({ id: `L${index}`, name: `Lớp ${index}`, status: 'active' }))));

const issued = signOnlineExamTicket(config, {
  uid: 'firebase-uid', teacherId: 'GV001', classes: [{ id: 'L7A', name: 'Lớp 7A' }],
}, 1_800_000_000_123, 'test-nonce-0123456789abcdef');
const [body, signature] = issued.ticket.split('.');
const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
assert.equal(signature, createHmac('sha256', secret).update(body).digest('base64url'));
assert.deepEqual(payload, {
  iss: 'ltnk-staging', aud: 'nk-exam-staging', tenantId: ONLINE_EXAM_STAGING_PROJECT,
  sourceUid: 'firebase-uid', teacherId: 'GV001', classes: [{ id: 'L7A', name: 'Lớp 7A' }],
  iat: 1_800_000_000, exp: 1_800_000_060, nonce: 'test-nonce-0123456789abcdef',
});
assert.equal(issued.expiresAtMs, 1_800_000_060_000);
assert.notEqual(signature, createHmac('sha256', secret).update(`${body}x`).digest('base64url'));
assert.throws(() => signOnlineExamTicket(config, { uid: 'firebase-uid', teacherId: 'GV001', classes: [] }));
assert.throws(() => signOnlineExamTicket(config, { uid: 'firebase-uid', teacherId: 'GV001', classes: [{ id: 'L7A', name: 'Lớp 7A' }] }, 1_800_000_000_123, 'short'));
assert.throws(() => signOnlineExamTicket(config, { uid: 'firebase-uid', teacherId: 'GV001', classes: [{ id: 'L7A', name: 'Lớp 7A' }, { id: 'L7A', name: 'Lớp 7A' }] }));
assert.throws(() => signOnlineExamTicket(config, { uid: 'x'.repeat(129), teacherId: 'GV001', classes: [{ id: 'L7A', name: 'Lớp 7A' }] }));
assert.throws(() => signOnlineExamTicket(config, {
  uid: 'firebase-uid', teacherId: 'GV001',
  classes: Array.from({ length: 60 }, (_, index) => ({ id: `${index}`.padEnd(120, 'x'), name: 'N'.repeat(80) })),
}));

process.stdout.write('onlineExam security tests passed\n');
