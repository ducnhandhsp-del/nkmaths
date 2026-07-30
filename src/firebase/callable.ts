import type { FirebaseClientConfig } from './config';
import { ensureAdminFirebaseAccess } from './access';
import { getFirebaseFunctions } from './functions';

type CallableDependencies = {
  ensureAccess: (forceTokenRefresh: boolean) => Promise<unknown>;
  invoke: () => Promise<unknown>;
};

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
  await dependencies.ensureAccess(false);
  try {
    return await dependencies.invoke() as T;
  } catch (error) {
    if (!isUnauthenticated(error)) throw error;
    await dependencies.ensureAccess(true);
    return await dependencies.invoke() as T;
  }
}

export async function invokeAdminCallable<TPayload, TResult>(
  config: FirebaseClientConfig,
  name: string,
  payload: TPayload,
): Promise<TResult> {
  const functions = await getFirebaseFunctions('admin', config);
  const { httpsCallable } = await import('firebase/functions');
  const callable = httpsCallable<TPayload, TResult>(functions, name);
  return invokeAdminCallableWith<TResult>({
    ensureAccess: forceTokenRefresh => ensureAdminFirebaseAccess(config, { forceTokenRefresh }),
    invoke: async () => (await callable(payload)).data,
  });
}
