import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import type { GasRentalSnapshot, RentalMigrationResolution } from './migrationPlan';
import { captureRentalBackup, parseRentalBackup, restoreRentalBackup, shadowCompareRental, verifyRentalBackup } from './recovery';

type Mode = 'backup' | 'restore-emulator' | 'verify-emulator' | 'drill-emulator' | 'shadow';

function arg(name: string): string {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(name);
  return index >= 0 ? String(argv[index + 1] || '') : '';
}

function modeOf(): Mode {
  const argv = process.argv.slice(2);
  if (argv.includes('--backup')) return 'backup';
  if (argv.includes('--restore-emulator')) return 'restore-emulator';
  if (argv.includes('--verify-emulator')) return 'verify-emulator';
  if (argv.includes('--drill-emulator')) return 'drill-emulator';
  if (argv.includes('--shadow')) return 'shadow';
  throw new Error('Cần một mode: --backup | --restore-emulator | --verify-emulator | --drill-emulator | --shadow.');
}

function outputJson(path: string, value: unknown, sensitive = false): void {
  const target = resolve(path);
  if (sensitive) {
    const outputRoot = resolve('output');
    const relativeTarget = relative(outputRoot, target);
    if (!relativeTarget || relativeTarget.startsWith('..') || isAbsolute(relativeTarget)) throw new Error('Backup nhạy cảm bắt buộc nằm trong thư mục ignored output/.');
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(value, null, 2) + '\n', { encoding: 'utf8', mode: sensitive ? 0o600 : 0o644 });
  if (sensitive) chmodSync(target, 0o600);
}

async function main(): Promise<void> {
  const mode = modeOf();
  const projectId = arg('--project');
  if (!projectId) throw new Error('Cần --project.');
  const allowedCloudProjects = new Set(['ltnk-dev-20260715', 'ltnk-staging-20260715']);
  const emulatorMode = mode === 'restore-emulator' || mode === 'verify-emulator' || mode === 'drill-emulator';
  if (emulatorMode) {
    if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId.startsWith('demo-')) throw new Error('Restore/verify chỉ được chạy với FIRESTORE_EMULATOR_HOST và project demo-*.');
  } else if (!allowedCloudProjects.has(projectId)) {
    throw new Error('Backup/shadow chỉ đọc project dev/staging đã duyệt.');
  }

  const app = initializeApp(
    emulatorMode ? { projectId } : { credential: applicationDefault(), projectId },
    `rental-recovery-${Date.now()}`,
  );
  const db = getFirestore(app);
  try {
    if (mode === 'backup') {
      const output = arg('--output');
      if (!output) throw new Error('Backup cần --output trong thư mục ignored output/.');
      const manifest = await captureRentalBackup(db, projectId);
      outputJson(output, manifest, true);
      console.log(`Rental backup: id=${manifest.backupId} documents=${manifest.documentCount} checksum=${manifest.contentChecksum} writeLocked=${manifest.controls.rentalWriteLocked}`);
      return;
    }

    if (mode === 'shadow') {
      const snapshotPath = arg('--snapshot');
      const reportPath = arg('--report');
      if (!snapshotPath || !reportPath) throw new Error('Shadow compare cần --snapshot và --report.');
      const snapshot = JSON.parse(readFileSync(resolve(snapshotPath), 'utf8')) as GasRentalSnapshot;
      const resolutions = arg('--resolutions')
        ? JSON.parse(readFileSync(resolve(arg('--resolutions')), 'utf8')) as RentalMigrationResolution[]
        : [];
      const report = await shadowCompareRental(db, projectId, snapshot, resolutions);
      outputJson(reportPath, report);
      console.log(`Rental shadow: verified=${report.verified} checked=${report.checked} matched=${report.matched} mismatches=${report.mismatches.length} moneyDifference=${report.moneyDifference}`);
      if (!report.verified) process.exitCode = 3;
      return;
    }

    const backupPath = arg('--snapshot');
    if (!backupPath) throw new Error('Restore/verify cần --snapshot <backup manifest>.');
    const manifest = parseRentalBackup(JSON.parse(readFileSync(resolve(backupPath), 'utf8')));
    if (mode === 'drill-emulator') {
      const reportPath = arg('--report');
      if (!reportPath) throw new Error('Recovery drill cần --report.');
      const detectedAt = new Date();
      const restoreStartedAt = new Date();
      const restored = await restoreRentalBackup(db, manifest);
      const restoreCompletedAt = new Date();
      const verification = await verifyRentalBackup(db, manifest);
      const completedAt = new Date();
      const report = {
        contractVersion: 'rental-restore-drill-report-v1', runId: `rental-restore-${completedAt.toISOString().replace(/[:.]/g, '-')}`,
        assumption: 'Firebase staging rental write locked; restore into isolated Firestore Emulator.',
        backupId: manifest.backupId, sourceProjectId: manifest.source.projectId, targetProjectId: projectId,
        detectedAt: detectedAt.toISOString(), restoreStartedAt: restoreStartedAt.toISOString(), restoreCompletedAt: restoreCompletedAt.toISOString(),
        reconciliationCompletedAt: completedAt.toISOString(), restored, rpoDocuments: manifest.documentCount - verification.matched,
        rtoMilliseconds: completedAt.getTime() - detectedAt.getTime(), ...verification,
      };
      outputJson(reportPath, report);
      console.log(`Rental recovery drill: verified=${verification.verified} restored=${restored} matched=${verification.matched} rpoDocuments=${report.rpoDocuments} rtoMs=${report.rtoMilliseconds}`);
      if (!verification.verified) process.exitCode = 3;
      return;
    }
    if (mode === 'restore-emulator') {
      const restored = await restoreRentalBackup(db, manifest);
      console.log(`Rental restore emulator: backup=${manifest.backupId} restored=${restored} target=${projectId}`);
      return;
    }
    const verification = await verifyRentalBackup(db, manifest);
    const reportPath = arg('--report');
    if (reportPath) outputJson(reportPath, {
      contractVersion: 'rental-restore-drill-report-v1', backupId: manifest.backupId, sourceProjectId: manifest.source.projectId,
      targetProjectId: projectId, completedAt: new Date().toISOString(), rpoDocuments: manifest.documentCount - verification.matched,
      ...verification,
    });
    console.log(`Rental verify emulator: verified=${verification.verified} checked=${verification.checked} matched=${verification.matched} mismatches=${verification.mismatches.length}`);
    if (!verification.verified) process.exitCode = 3;
  } finally {
    await deleteApp(app);
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Rental recovery failed.');
  process.exitCode = 1;
});
