export type BackendProfile = 'legacy' | 'hybrid' | 'firebase';
export type FirebaseEnvironment = 'disabled' | 'local' | 'dev' | 'staging' | 'prod';
export type FirebaseSurface = 'admin' | 'portal';

export type FirebaseClientConfig = {
  enabled: boolean;
  profile: BackendProfile;
  environment: FirebaseEnvironment;
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  functionsRegion: 'asia-southeast1';
  appCheckSiteKey: string;
  useEmulators: boolean;
};

type EnvSource = Record<string, string | boolean | undefined>;

const runtimeEnv = ((import.meta as ImportMeta & { env?: ImportMetaEnv }).env ?? {}) as EnvSource;
const BACKEND_PROFILES = new Set<BackendProfile>(['legacy', 'hybrid', 'firebase']);
const FIREBASE_ENVIRONMENTS = new Set<FirebaseEnvironment>(['disabled', 'local', 'dev', 'staging', 'prod']);

const value = (env: EnvSource, key: string) => String(env[key] ?? '').trim();

function enumValue<T extends string>(raw: string, allowed: Set<T>, fallback: T, name: string): T {
  const normalized = (raw || fallback) as T;
  if (!allowed.has(normalized)) throw new Error(`${name} không hợp lệ: ${raw || '(trống)'}.`);
  return normalized;
}

function required(env: EnvSource, key: string): string {
  const result = value(env, key);
  if (!result) throw new Error(`Thiếu cấu hình ${key}.`);
  return result;
}

export function readFirebaseClientConfig(env: EnvSource = runtimeEnv): FirebaseClientConfig {
  const profile = enumValue(value(env, 'VITE_BACKEND_PROFILE'), BACKEND_PROFILES, 'legacy', 'VITE_BACKEND_PROFILE');
  const environment = enumValue(value(env, 'VITE_FIREBASE_ENV'), FIREBASE_ENVIRONMENTS, 'disabled', 'VITE_FIREBASE_ENV');
  const region = value(env, 'VITE_FIREBASE_FUNCTIONS_REGION') || 'asia-southeast1';

  if (region !== 'asia-southeast1') throw new Error('Firebase Functions phải dùng asia-southeast1.');

  if (profile === 'legacy') {
    if (environment !== 'disabled') throw new Error('Build legacy không được bật Firebase environment.');
    return {
      enabled: false,
      profile,
      environment,
      apiKey: '',
      authDomain: '',
      projectId: '',
      appId: '',
      functionsRegion: 'asia-southeast1',
      appCheckSiteKey: '',
      useEmulators: false,
    };
  }

  if (environment === 'disabled') throw new Error('Build hybrid/firebase cần VITE_FIREBASE_ENV.');

  if (environment === 'local') {
    const projectId = value(env, 'VITE_FIREBASE_PROJECT_ID') || 'demo-nk-local';
    if (!projectId.startsWith('demo-')) throw new Error('Emulator local chỉ được dùng project ID bắt đầu bằng demo-.');
    return {
      enabled: true,
      profile,
      environment,
      apiKey: value(env, 'VITE_FIREBASE_API_KEY') || 'demo-api-key',
      authDomain: value(env, 'VITE_FIREBASE_AUTH_DOMAIN') || `${projectId}.firebaseapp.com`,
      projectId,
      appId: value(env, 'VITE_FIREBASE_APP_ID') || 'demo-app-id',
      functionsRegion: 'asia-southeast1',
      appCheckSiteKey: '',
      useEmulators: true,
    };
  }

  const projectId = required(env, 'VITE_FIREBASE_PROJECT_ID');
  if (projectId.startsWith('demo-')) throw new Error('Môi trường cloud không được dùng demo project ID.');
  const appCheckSiteKey = value(env, 'VITE_FIREBASE_APP_CHECK_SITE_KEY');
  if ((environment === 'staging' || environment === 'prod') && !appCheckSiteKey) {
    throw new Error('Staging/production bắt buộc có App Check site key.');
  }

  return {
    enabled: true,
    profile,
    environment,
    apiKey: required(env, 'VITE_FIREBASE_API_KEY'),
    authDomain: required(env, 'VITE_FIREBASE_AUTH_DOMAIN'),
    projectId,
    appId: required(env, 'VITE_FIREBASE_APP_ID'),
    functionsRegion: 'asia-southeast1',
    appCheckSiteKey,
    useEmulators: false,
  };
}

export function assertBackendEnvironment(
  config: FirebaseClientConfig,
  backend: { environment: string; region: string },
) {
  if (!config.enabled) return;
  if (config.environment !== backend.environment) {
    throw new Error(`Sai Firebase environment: build=${config.environment}, backend=${backend.environment}.`);
  }
  if (config.functionsRegion !== backend.region) {
    throw new Error(`Sai Firebase region: build=${config.functionsRegion}, backend=${backend.region}.`);
  }
}

export function assertStandaloneAdminConfig(config: FirebaseClientConfig) {
  if (!config.enabled || config.profile !== 'firebase') {
    throw new Error('Firebase Admin Standalone bat buoc dung VITE_BACKEND_PROFILE=firebase.');
  }
}
