import assert from 'node:assert/strict';

import { assertSafeMigrationTargets } from './migrationSupersede';

type Data = Record<string, unknown>;

function fakeDb(options: {
  routingLocked: boolean;
  targetBatchId: string;
  batch?: Data;
}) {
  const data = new Map<string, Data>([
    ['settings/backendRouting', { globalWriteLocked: options.routingLocked }],
    ['students/student-1', { migrationBatchId: options.targetBatchId }],
  ]);
  if (options.batch) data.set(`migrationBatches/${options.targetBatchId}`, options.batch);
  const ref = (path: string) => ({ path, id: path.split('/').pop() || '', get: async () => snapshot(path) });
  const snapshot = (path: string) => {
    const value = data.get(path);
    return {
      exists: value !== undefined,
      id: path.split('/').pop() || '',
      ref: { path },
      data: () => value,
      get: (key: string) => value?.[key],
    };
  };
  return {
    doc: ref,
    getAll: async (...refs: Array<{ path: string }>) => refs.map(item => snapshot(item.path)),
  };
}

const document = [{ path: 'students/student-1' }];
const options = {
  expectedDomain: 'students',
  environment: 'dev' as const,
  projectId: 'ltnk-dev-20260715',
};

async function main(): Promise<void> {
  await assertSafeMigrationTargets(
    fakeDb({ routingLocked: false, targetBatchId: 'current' }) as never,
    document,
    'current',
    { ...options, allowVerifiedSupersede: false },
  );

  await assert.rejects(
    assertSafeMigrationTargets(
      fakeDb({ routingLocked: true, targetBatchId: 'old' }) as never,
      document,
      'current',
      { ...options, allowVerifiedSupersede: false },
    ),
    /ngoài batch hiện tại/,
  );

  const verifiedBatch = {
    status: 'verified',
    domain: 'students',
    environment: 'dev',
    projectId: 'ltnk-dev-20260715',
  };
  await assert.rejects(
    assertSafeMigrationTargets(
      fakeDb({ routingLocked: false, targetBatchId: 'old', batch: verifiedBatch }) as never,
      document,
      'current',
      { ...options, allowVerifiedSupersede: true },
    ),
    /toàn bộ ghi đang khóa/,
  );

  await assertSafeMigrationTargets(
    fakeDb({ routingLocked: true, targetBatchId: 'old', batch: verifiedBatch }) as never,
    document,
    'current',
    { ...options, allowVerifiedSupersede: true },
  );

  await assert.rejects(
    assertSafeMigrationTargets(
      fakeDb({ routingLocked: true, targetBatchId: 'old', batch: { ...verifiedBatch, domain: 'finance' } }) as never,
      document,
      'current',
      { ...options, allowVerifiedSupersede: true },
    ),
    /không đủ điều kiện supersede/,
  );

  console.log('firebase verified migration supersede tests ok');
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
