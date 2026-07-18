import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { runRentalIntegritySweep } from './integrity';

function arg(name: string): string {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(name);
  return index >= 0 ? String(argv[index + 1] || '') : '';
}

async function main(): Promise<void> {
  const projectId = arg('--project');
  const reportPath = arg('--report');
  if (!new Set(['ltnk-dev-20260715', 'ltnk-staging-20260715']).has(projectId)) throw new Error('Integrity CLI chỉ chạy trên dev/staging đã duyệt.');
  if (!reportPath) throw new Error('Integrity CLI cần --report trong output/.');
  const target = resolve(reportPath);
  const outputRoot = resolve('output');
  if (!target.startsWith(outputRoot + '\\') && !target.startsWith(outputRoot + '/')) throw new Error('Integrity report bắt buộc nằm trong output/.');
  const app = initializeApp({ credential: applicationDefault(), projectId }, `rental-integrity-${Date.now()}`);
  try {
    const result = await runRentalIntegritySweep(getFirestore(app));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify({ ...result, projectId }, null, 2) + '\n', 'utf8');
    console.log(`Rental integrity: ok=${result.ok} months=${result.monthCount} driftMonths=${result.driftMonthCount}`);
    if (!result.ok) process.exitCode = 3;
  } finally {
    await deleteApp(app);
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Rental integrity failed.');
  process.exitCode = 1;
});
