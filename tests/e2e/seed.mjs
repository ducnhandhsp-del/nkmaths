import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

export const projectId = 'demo-nk-e2e';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');

const fromFunctions = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp, deleteApp } = fromFunctions('firebase-admin/app');
const app = initializeApp({ projectId });
const auth = fromFunctions('firebase-admin/auth').getAuth(app);
export const db = fromFunctions('firebase-admin/firestore').getFirestore(app);
export const close = () => deleteApp(app);

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
const periodStart = today.slice(0, 7) + '-01';
const next = new Date(periodStart);
next.setUTCMonth(next.getUTCMonth() + 1);
export const periodPath = 'tuitionAccounts/HS0001/periods/period-' + periodStart;
export const owner = { email: 'owner@example.test', password: 'demo-owner-1234' };

export async function seed() {
  for (const url of [
    'http://127.0.0.1:9099/emulator/v1/projects/' + projectId + '/accounts',
    'http://127.0.0.1:8080/emulator/v1/projects/' + projectId + '/databases/(default)/documents',
  ]) assert.ok((await fetch(url, { method: 'DELETE' })).ok, url);
  const { uid } = await auth.createUser({ ...owner, emailVerified: true, displayName: 'Owner E2E' });
  await auth.setCustomUserClaims(uid, { role: 'owner', appAccess: true });
  const batch = db.batch();
  const put = (path, data) => batch.set(db.doc(path), data);
  put('users/' + uid, { status: 'active', role: 'owner' });
  const domains = {};
  for (const name of ['training', 'enrollment', 'operations', 'scores', 'finance', 'reports']) {
    domains[name] = { state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase',
      writesEnabled: true, writeContract: name === 'scores' ? 'scores-v3-firestore' : name + '-v1' };
  }
  put('settings/backendRouting', { globalWriteLocked: false, domains });
  const active = { status: 'active', version: 1 };
  const classId = 'LOP12A';
  const teacherId = 'GV0001';
  const amount = 500000;
  put('teachers/' + teacherId, { ...active, teacherCode: teacherId, name: 'Giáo viên E2E' });
  put('classes/' + classId, { ...active, classCode: classId, name: 'Lớp 12A', teacherId, defaultTuition: amount,
    schedule: [{ ruleId: 'LOP12A-1', weekday: new Date(today).getUTCDay() || 7, startTime: '09:15', endTime: '10:30' }] });
  for (const [index, name] of ['An E2E', 'Bình E2E', 'Chi E2E'].entries()) {
    const studentId = 'HS000' + (index + 1);
    const agreementId = 'A-' + studentId;
    put('students/' + studentId, { ...active, studentCode: studentId, name, parentPhone: '090000000' + (index + 1),
      currentClassId: classId, startDate: periodStart });
    put('enrollments/E-' + studentId, { ...active, studentId, classId, startDate: periodStart });
    put('tuitionAgreements/' + agreementId, { ...active, studentId, classId, amount, effectiveFrom: periodStart, anchorDay: 1 });
    put('tuitionAccounts/' + studentId + '/periods/period-' + periodStart, {
      studentId, classId, agreementId, periodStart, periodEndExclusive: next.toISOString().slice(0, 10),
      dueDate: periodStart, amountDue: amount, originalAmountDue: amount, amountPaid: 0, balance: amount,
      refundedAmount: 0, status: 'unpaid', version: 1,
    });
  }
  await batch.commit();
}
