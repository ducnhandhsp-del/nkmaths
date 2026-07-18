import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import type { RentalMigrationResolution } from './migrationPlan';
import { captureGasRentalObservation, observeRentalParity } from './observation';

function arg(name: string): string {
  const index = process.argv.slice(2).indexOf(name);
  return index >= 0 ? String(process.argv.slice(2)[index + 1] || '') : '';
}

async function main(): Promise<void> {
  const projectId = arg('--project');
  const from = arg('--from');
  const to = arg('--to');
  const reportPath = arg('--report');
  if (!['ltnk-dev-20260715', 'ltnk-staging-20260715'].includes(projectId)) throw new Error('Observation chỉ đọc project dev/staging đã duyệt.');
  if (!reportPath) throw new Error('Cần --report trong ignored output/.');
  const target = resolve(reportPath);
  const outputRoot = resolve('output');
  const relativeTarget = relative(outputRoot, target);
  if (!relativeTarget || relativeTarget.startsWith('..') || isAbsolute(relativeTarget)) throw new Error('Observation report bắt buộc nằm trong ignored output/.');
  const scriptUrl = process.env.RENTAL_GAS_SCRIPT_URL || process.env.GAS_SCRIPT_URL || '';
  const adminToken = process.env.RENTAL_GAS_ADMIN_TOKEN || process.env.GAS_ADMIN_TOKEN || '';
  const resolutions: RentalMigrationResolution[] = [{
    refHash: 'e07e755b75d6aa09', action: 'preserve-source-period', approvedBy: 'owner',
    approvedAt: '2026-07-16T00:00:00.000+07:00',
    reason: 'Owner confirmed Hóa 12 actually started on 2026-06-14; preserve the June historical period.',
  }];
  const app = initializeApp({ credential: applicationDefault(), projectId }, `rental-observation-${Date.now()}`);
  try {
    const db = getFirestore(app);
    const routing = (await db.doc('settings/backendRouting').get()).data() || {};
    const rental = ((routing.domains as Record<string, unknown> | undefined)?.rental || {}) as Record<string, unknown>;
    if (routing.globalWriteLocked !== true || rental.writesEnabled !== false || rental.writeSource !== 'locked') throw new Error('Observation chỉ chạy khi Firebase Rental đang khóa ghi.');
    const snapshot = await captureGasRentalObservation(scriptUrl, adminToken, from, to);
    const report = await observeRentalParity(db, projectId, snapshot, resolutions);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(report, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    console.log(`Rental observation: verified=${report.verified} checked=${report.checked} matched=${report.matched} mismatches=${report.mismatches.length} moneyDifference=${report.moneyDifference}`);
    if (!report.verified) process.exitCode = 3;
  } finally {
    await deleteApp(app);
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Rental observation failed.');
  process.exitCode = 1;
});
