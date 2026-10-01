import { createHash } from 'node:crypto';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';

import {
  activeOnlineExamClasses,
  assertTeacherBinding,
  normalizedEmail,
  signOnlineExamTicket,
  stagingConfig,
  uniqueActiveTeacher,
  verifiedGoogleIdentity,
  type OnlineExamClass,
  type OnlineExamStagingConfig,
} from './security';

type OnlineExamAccess = {
  enabled: boolean;
  teacherId: string | null;
  classes: OnlineExamClass[];
  origin: string | null;
};

const disabledAccess: OnlineExamAccess = { enabled: false, teacherId: null, classes: [], origin: null };
const documentKey = (kind: 'uid' | 'teacher', value: string): string => `${kind}_${createHash('sha256').update(value).digest('hex')}`;

function currentStagingConfig(secret: string): OnlineExamStagingConfig | null {
  return stagingConfig(process.env, secret);
}

async function enabledConfig(db: Firestore, secret: string): Promise<OnlineExamStagingConfig | null> {
  const config = currentStagingConfig(secret);
  if (!config) return null;
  const setting = await db.doc('settings/onlineExam').get();
  return setting.get('enabled') === true ? config : null;
}

async function requireCurrentGoogleUser(auth: Auth, uid: string, tokenEmail: string): Promise<void> {
  const user = await auth.getUser(uid);
  if (
    user.disabled
    || !user.emailVerified
    || normalizedEmail(user.email) !== tokenEmail
    || !user.providerData.some(provider => provider.providerId === 'google.com')
  ) {
    throw new HttpsError('permission-denied', 'Tài khoản Google không còn hợp lệ.');
  }
}

async function teacherAccess(db: Firestore, auth: Auth, request: CallableRequest<unknown>): Promise<{
  uid: string;
  teacherId: string;
  classes: OnlineExamClass[];
}> {
  const identity = verifiedGoogleIdentity(request.auth);
  await requireCurrentGoogleUser(auth, identity.uid, identity.email);

  return db.runTransaction(async transaction => {
    const setting = await transaction.get(db.doc('settings/onlineExam'));
    if (setting.get('enabled') !== true) throw new HttpsError('failed-precondition', 'Thi trực tuyến staging chưa được bật.');
    // The roster is small. A bounded full read is necessary because legacy email
    // values are not normalized or uniquely indexed in the training contract.
    const teachers = await transaction.get(db.collection('teachers').limit(501));
    if (teachers.size > 500) throw new HttpsError('failed-precondition', 'Danh sách giáo viên vượt giới hạn kiểm tra quyền.');
    const teacher = uniqueActiveTeacher(teachers.docs.map(doc => ({ ...doc.data(), id: doc.id })), identity.email);

    const assigned = await transaction.get(db.collection('classes').where('teacherId', '==', teacher.id).limit(501));
    if (assigned.size > 500) throw new HttpsError('failed-precondition', 'Danh sách lớp vượt giới hạn kiểm tra quyền.');
    const classes = activeOnlineExamClasses(assigned.docs.map(doc => ({ id: doc.id, name: doc.get('name'), status: doc.get('status') })));

    const uidRef = db.doc(`onlineExamTeacherBindings/${documentKey('uid', identity.uid)}`);
    const teacherRef = db.doc(`onlineExamTeacherBindings/${documentKey('teacher', teacher.id)}`);
    const uidBinding = await transaction.get(uidRef);
    const teacherBinding = await transaction.get(teacherRef);
    assertTeacherBinding(uidBinding.data(), identity.uid, teacher.id);
    assertTeacherBinding(teacherBinding.data(), identity.uid, teacher.id);
    const binding = { uid: identity.uid, teacherId: teacher.id, teacherCode: teacher.teacherCode, email: identity.email };
    if (!uidBinding.exists) transaction.create(uidRef, binding);
    if (!teacherBinding.exists) transaction.create(teacherRef, binding);
    return { uid: identity.uid, teacherId: teacher.id, classes };
  });
}

export async function getOnlineExamAccess(
  db: Firestore,
  auth: Auth,
  request: CallableRequest<unknown>,
  secret: string,
): Promise<OnlineExamAccess> {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập Google.');
  const config = await enabledConfig(db, secret);
  if (!config) return disabledAccess;
  const teacher = await teacherAccess(db, auth, request);
  return { enabled: true, teacherId: teacher.teacherId, classes: teacher.classes, origin: config.origin };
}

export async function issueOnlineExamTicket(
  db: Firestore,
  auth: Auth,
  request: CallableRequest<unknown>,
  secret: string,
): Promise<{ ticket: string; origin: string; expiresAtMs: number }> {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập Google.');
  const config = await enabledConfig(db, secret);
  if (!config) throw new HttpsError('failed-precondition', 'Thi trực tuyến staging chưa được bật.');
  const teacher = await teacherAccess(db, auth, request);
  return signOnlineExamTicket(config, teacher);
}
