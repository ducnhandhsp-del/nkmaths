import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';

import type { Actor } from './contracts';

export async function requireAdminActor(request: CallableRequest<unknown>, db: Firestore): Promise<Actor> {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập Google.');
  const snapshot = await db.doc(`users/${request.auth.uid}`).get();
  const role = snapshot.get('role');
  const status = snapshot.get('status');
  if (!snapshot.exists || status !== 'active' || (role !== 'owner' && role !== 'admin')) {
    throw new HttpsError('permission-denied', 'Tài khoản chưa được cấp quyền ứng dụng.');
  }
  return { uid: request.auth.uid, role };
}
