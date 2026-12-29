import type { Firestore } from 'firebase-admin/firestore';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';

import type { Actor } from './contracts';
import { resolveActorCapabilities } from './permissions';

export async function requireAdminActor(request: CallableRequest<unknown>, db: Firestore): Promise<Actor> {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Cần đăng nhập Google.');
  const snapshot = await db.doc(`users/${request.auth.uid}`).get();
  const role = snapshot.get('role');
  const status = snapshot.get('status');
  const tokenRole = request.auth.token.role;
  const appAccess = request.auth.token.appAccess;
  if (
    !snapshot.exists
    || status !== 'active'
    || (role !== 'owner' && role !== 'admin')
    || appAccess !== true
    || tokenRole !== role
  ) {
    throw new HttpsError('permission-denied', 'Tài khoản chưa được cấp quyền ứng dụng.');
  }
  const data = request.data;
  if (data != null && (typeof data !== 'object' || Array.isArray(data)
    || ('action' in data && typeof data.action !== 'string'))) {
    throw new HttpsError('invalid-argument', 'Dữ liệu yêu cầu không hợp lệ.');
  }
  return {
    uid: request.auth.uid,
    role,
    capabilities: resolveActorCapabilities(role, snapshot.get('capabilities')),
  };
}
