import type { FirebaseClientConfig } from './config';
import { prepareAdminFirebaseCallable } from './access';
import { getFirebaseFunctions } from './functions';

type CallableDependencies = {
  ensureAccess: (forceTokenRefresh: boolean) => Promise<unknown>;
  invoke: () => Promise<unknown>;
  preparationTimeoutMs?: number;
};

export const ADMIN_AUTH_PREPARATION_TIMEOUT_MS = 10000;
export const ADMIN_CALLABLE_TIMEOUT_MS = 20000;

async function prepareWithDeadline(dependencies: CallableDependencies, force: boolean): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(() => dependencies.ensureAccess(force)),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(
          new Error('Không kết nối được dịch vụ đăng nhập. Chưa gửi lệnh lưu; nội dung vẫn được giữ. Kiểm tra mạng rồi thử lại.'),
          { code: 'auth/network-request-failed' },
        )), dependencies.preparationTimeoutMs ?? ADMIN_AUTH_PREPARATION_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function readableAuthError(error: unknown): unknown {
  if (String((error as { code?: unknown })?.code || '') !== 'auth/network-request-failed') return error;
  return Object.assign(new Error('Không kết nối được dịch vụ đăng nhập. Nội dung vẫn được giữ; kiểm tra mạng rồi thử lại.'), { code: 'auth/network-request-failed', cause: error });
}

const isUnauthenticated = (error: unknown) => {
  const code = String((error as { code?: unknown })?.code || '').toLowerCase();
  const message = String((error as { message?: unknown })?.message || '').toLowerCase();
  return code === 'functions/unauthenticated'
    || code === 'unauthenticated'
    || message === 'unauthenticated'
    || message.includes('cần đăng nhập');
};

export async function invokeAdminCallableWith<T>(
  dependencies: CallableDependencies,
): Promise<T> {
  try {
    await prepareWithDeadline(dependencies, false);
    try {
      return await dependencies.invoke() as T;
    } catch (error) {
      if (!isUnauthenticated(error)) throw error;
      await prepareWithDeadline(dependencies, true);
      return await dependencies.invoke() as T;
    }
  } catch (error) {
    throw readableAuthError(error);
  }
}

export async function invokeAdminCallable<TPayload, TResult>(
  config: FirebaseClientConfig,
  name: string,
  payload: TPayload,
  timeout = ADMIN_CALLABLE_TIMEOUT_MS,
): Promise<TResult> {
  const functions = await getFirebaseFunctions('admin', config);
  const { httpsCallable } = await import('firebase/functions');
  const callable = httpsCallable<TPayload, TResult>(functions, name, { timeout });
  return invokeAdminCallableWith<TResult>({
    ensureAccess: forceTokenRefresh => prepareAdminFirebaseCallable(config, forceTokenRefresh),
    invoke: async () => (await callable(payload)).data,
  });
}
