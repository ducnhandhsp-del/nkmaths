import { createHmac, randomBytes } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';

export const ONLINE_EXAM_STAGING_PROJECT = 'ltnk-staging-20260715';
export const ONLINE_EXAM_ISSUER = 'ltnk-staging';
export const ONLINE_EXAM_AUDIENCE = 'nk-exam-staging';
export const ONLINE_EXAM_TICKET_TTL_SECONDS = 60;

export type OnlineExamClass = { id: string; name: string };
export type OnlineExamTeacher = { id: string; teacherCode: string };
export type OnlineExamTicketPayload = {
  iss: typeof ONLINE_EXAM_ISSUER;
  aud: typeof ONLINE_EXAM_AUDIENCE;
  tenantId: string;
  sourceUid: string;
  teacherId: string;
  classes: OnlineExamClass[];
  iat: number;
  exp: number;
  nonce: string;
};

type OnlineExamEnv = Record<string, string | undefined>;
type AuthCandidate = {
  uid?: unknown;
  token?: {
    email?: unknown;
    email_verified?: unknown;
    firebase?: { sign_in_provider?: unknown };
  };
};
type TeacherCandidate = {
  id: string;
  email?: unknown;
  status?: unknown;
  teacherCode?: unknown;
};
type ClassCandidate = { id: string; name?: unknown; status?: unknown };

export type OnlineExamStagingConfig = {
  origin: string;
  tenantId: typeof ONLINE_EXAM_STAGING_PROJECT;
  secret: string;
};

export function normalizedEmail(value: unknown): string {
  return typeof value === 'string' ? value.normalize('NFC').trim().toLowerCase() : '';
}

export function verifiedGoogleIdentity(candidate: AuthCandidate | undefined): { uid: string; email: string } {
  const uid = candidate?.uid;
  const email = normalizedEmail(candidate?.token?.email);
  if (typeof uid !== 'string' || !uid || uid.trim() !== uid || uid.length > 128 || !email || candidate?.token?.email_verified !== true || candidate.token.firebase?.sign_in_provider !== 'google.com') {
    throw new HttpsError('permission-denied', 'Cần tài khoản Google đã xác minh email.');
  }
  return { uid, email };
}

export function uniqueActiveTeacher(candidates: readonly TeacherCandidate[], email: string): OnlineExamTeacher {
  const matches = candidates.filter(candidate => normalizedEmail(candidate.email) === email);
  if (matches.length !== 1 || matches[0].status !== 'active' || !matches[0].id || matches[0].id.trim() !== matches[0].id || matches[0].id.length > 128) {
    throw new HttpsError('permission-denied', 'Tài khoản không có hồ sơ giáo viên duy nhất đang hoạt động.');
  }
  return {
    id: matches[0].id,
    teacherCode: typeof matches[0].teacherCode === 'string' ? matches[0].teacherCode : matches[0].id,
  };
}

export function assertTeacherBinding(binding: { uid?: unknown; teacherId?: unknown } | undefined, uid: string, teacherId: string): void {
  if (binding && (binding.uid !== uid || binding.teacherId !== teacherId)) {
    throw new HttpsError('permission-denied', 'Liên kết tài khoản giáo viên không khớp.');
  }
}

export function activeOnlineExamClasses(candidates: readonly ClassCandidate[]): OnlineExamClass[] {
  const classes = candidates.filter(candidate => candidate.status === 'active').map(candidate => {
    const id = candidate.id;
    const name = typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim() : id;
    if (!id || id.trim() !== id || id.length > 120 || !name || name.length > 80) {
      throw new HttpsError('failed-precondition', 'Mã hoặc tên lớp vượt giới hạn vé đăng nhập.');
    }
    return { id, name };
  });
  if (classes.length > 60) throw new HttpsError('failed-precondition', 'Số lớp được phân công vượt giới hạn vé đăng nhập.');
  if (classes.length === 0) throw new HttpsError('permission-denied', 'Giáo viên chưa được phân lớp đang hoạt động.');
  return classes.sort((a, b) => a.name.localeCompare(b.name, 'vi') || a.id.localeCompare(b.id));
}

function projectId(env: OnlineExamEnv): string {
  const direct = env.GCLOUD_PROJECT || env.GCP_PROJECT;
  if (direct) return direct;
  try {
    const config = JSON.parse(env.FIREBASE_CONFIG || '{}') as { projectId?: unknown };
    return typeof config.projectId === 'string' ? config.projectId : '';
  } catch {
    return '';
  }
}

export function stagingConfig(env: OnlineExamEnv, rawSecret: string): OnlineExamStagingConfig | null {
  if (env.LTN_FIREBASE_ENV !== 'staging' || projectId(env) !== ONLINE_EXAM_STAGING_PROJECT) return null;
  if (rawSecret.trim() !== rawSecret || rawSecret.length > 1024 || Buffer.byteLength(rawSecret, 'utf8') < 32) return null;
  const rawOrigin = (env.ONLINE_EXAM_STAGING_ORIGIN || '').trim().replace(/\/$/, '');
  try {
    const url = new URL(rawOrigin);
    if (url.protocol !== 'https:' || url.origin !== rawOrigin || url.username || url.password) return null;
    return { origin: url.origin, tenantId: ONLINE_EXAM_STAGING_PROJECT, secret: rawSecret };
  } catch {
    return null;
  }
}

export function signOnlineExamTicket(
  config: OnlineExamStagingConfig,
  identity: { uid: string; teacherId: string; classes: OnlineExamClass[] },
  nowMs = Date.now(),
  nonce = randomBytes(24).toString('base64url'),
): { ticket: string; origin: string; expiresAtMs: number } {
  if (
    !identity.uid || identity.uid.trim() !== identity.uid || identity.uid.length > 128
    || !identity.teacherId || identity.teacherId.trim() !== identity.teacherId || identity.teacherId.length > 128
    || identity.classes.length === 0 || identity.classes.length > 60
    || new Set(identity.classes.map(item => item.id)).size !== identity.classes.length
    || identity.classes.some(item => !item.id || item.id.trim() !== item.id || item.id.length > 120 || !item.name || item.name.trim() !== item.name || item.name.length > 80)
    || !/^[A-Za-z0-9_-]{24,128}$/.test(nonce)
  ) {
    throw new HttpsError('failed-precondition', 'Thông tin vé đăng nhập không hợp lệ.');
  }
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + ONLINE_EXAM_TICKET_TTL_SECONDS;
  const payload: OnlineExamTicketPayload = {
    iss: ONLINE_EXAM_ISSUER,
    aud: ONLINE_EXAM_AUDIENCE,
    tenantId: config.tenantId,
    sourceUid: identity.uid,
    teacherId: identity.teacherId,
    classes: identity.classes,
    iat,
    exp,
    nonce,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', config.secret).update(body).digest('base64url');
  const ticket = `${body}.${signature}`;
  if (ticket.length > 16_000) throw new HttpsError('failed-precondition', 'Vé đăng nhập vượt giới hạn kích thước.');
  return { ticket, origin: config.origin, expiresAtMs: exp * 1000 };
}
