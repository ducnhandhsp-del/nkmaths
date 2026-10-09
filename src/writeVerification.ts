export function classifyEntityReadBack(exists: boolean, actual: unknown, expected: unknown): 'verified' | 'missing' | 'older' | 'newer' | 'invalid' {
  const actualVersion = Number(actual), expectedVersion = Number(expected);
  if (!exists) return 'missing';
  if (!Number.isInteger(actualVersion) || !Number.isInteger(expectedVersion) || actualVersion < 1 || expectedVersion < 1) return 'invalid';
  return actualVersion === expectedVersion ? 'verified' : actualVersion > expectedVersion ? 'newer' : 'older';
}
