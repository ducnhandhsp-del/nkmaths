export type DataAuthority = 'legacy' | 'firebase';

export function requireAuthorityAdapter<T>(
  authority: DataAuthority,
  adapter: T | undefined,
  domain: string,
): T | undefined {
  if (authority === 'firebase' && !adapter) {
    throw new Error(`${domain} bat buoc co Firebase adapter; khong duoc fallback sang GAS.`);
  }
  return adapter;
}

export function authorityCacheKey(base: string, authority: DataAuthority, projectId = ''): string {
  if (authority === 'firebase') {
    const normalizedProject = projectId.trim();
    if (!normalizedProject) throw new Error('Firebase cache bat buoc gan voi project ID.');
    return `${base}:firebase:${normalizedProject}`;
  }
  return `${base}:legacy`;
}
