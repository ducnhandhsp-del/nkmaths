import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const IMPORT_DOMAINS = ['students', 'training', 'operations', 'scores', 'finance', 'reports'];

export const sha256 = value => createHash('sha256').update(value).digest('hex');

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function snapshotRowCounts(snapshot) {
  return Object.fromEntries(Object.entries(snapshot)
    .filter(([, value]) => Array.isArray(value))
    .map(([key, value]) => [key, value.length]));
}

export function createImportManifest(sourceMap, createdAt = new Date().toISOString()) {
  const domains = {};
  for (const domain of IMPORT_DOMAINS) {
    const sourcePath = sourceMap[domain];
    if (!sourcePath) throw new Error(`Import manifest thieu snapshot ${domain}.`);
    const absolutePath = resolve(sourcePath);
    const raw = readFileSync(absolutePath, 'utf8');
    const snapshot = JSON.parse(raw);
    if (!snapshot.snapshotId || !snapshot.sourceChecksum || !snapshot.capturedAt) {
      throw new Error(`Snapshot ${domain} thieu snapshotId/sourceChecksum/capturedAt.`);
    }
    domains[domain] = {
      path: absolutePath,
      fileChecksum: sha256(raw),
      snapshotId: snapshot.snapshotId,
      sourceChecksum: snapshot.sourceChecksum,
      capturedAt: snapshot.capturedAt,
      rowCounts: snapshotRowCounts(snapshot),
    };
  }
  const core = {
    contractVersion: 'firebase-standalone-import-manifest-v1',
    sourceSystem: 'google-sheets-snapshot',
    createdAt,
    domains,
  };
  return { ...core, manifestChecksum: sha256(canonicalJson(core)) };
}

export function validateImportManifest(manifest) {
  if (manifest?.contractVersion !== 'firebase-standalone-import-manifest-v1') throw new Error('Import manifest sai contract.');
  const { manifestChecksum, ...core } = manifest;
  if (sha256(canonicalJson(core)) !== manifestChecksum) throw new Error('Import manifest checksum khong khop.');
  for (const domain of IMPORT_DOMAINS) {
    const item = manifest.domains?.[domain];
    if (!item?.path || !item.fileChecksum || !item.snapshotId || !item.sourceChecksum || !item.capturedAt) {
      throw new Error(`Import manifest thieu metadata ${domain}.`);
    }
    const raw = readFileSync(item.path, 'utf8');
    if (sha256(raw) !== item.fileChecksum) throw new Error(`Snapshot file checksum ${domain} khong khop.`);
    const snapshot = JSON.parse(raw);
    if (snapshot.snapshotId !== item.snapshotId || snapshot.sourceChecksum !== item.sourceChecksum || snapshot.capturedAt !== item.capturedAt) {
      throw new Error(`Snapshot identity ${domain} khong khop manifest.`);
    }
  }
  return manifest;
}

const time = value => {
  if (!value) return 0;
  if (typeof value?.toDate === 'function') return value.toDate().getTime();
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? 0 : parsed;
};

export function classifyPreviewDocument(planned, current) {
  if (!current) return 'create';
  if (current.sourceContentHash && current.sourceContentHash === planned.sourceContentHash) return 'unchanged';
  if (canonicalJson(current) === canonicalJson(planned)) return 'unchanged';
  const currentUpdatedAt = time(current.updatedAt);
  const plannedUpdatedAt = time(planned.updatedAt);
  const currentActor = String(current.updatedBy || current.createdBy || '');
  const changedByFirebaseUser = currentActor && !currentActor.startsWith('migration-');
  if (changedByFirebaseUser || (currentUpdatedAt && plannedUpdatedAt && currentUpdatedAt > plannedUpdatedAt)) return 'conflict';
  return 'update';
}

export function evaluateImportSafety(totals, policy = {}) {
  const mutationCount = Number(totals.create || 0) + Number(totals.update || 0);
  const considered = mutationCount + Number(totals.unchanged || 0) + Number(totals.conflict || 0);
  const mutationRatio = considered ? mutationCount / considered : 0;
  const maxMutations = Number(policy.maxMutations ?? 100);
  const maxMutationRatio = Number(policy.maxMutationRatio ?? 0.1);
  const checks = {
    noConflicts: Number(totals.conflict || 0) === 0,
    noRejected: Number(totals.rejected || 0) === 0,
    mutationCountWithinThreshold: mutationCount <= maxMutations,
    mutationRatioWithinThreshold: mutationRatio <= maxMutationRatio,
    noDeletes: Number(totals.delete || 0) === 0,
  };
  return {
    mutationCount,
    mutationRatio,
    maxMutations,
    maxMutationRatio,
    checks,
    safeToRequestApproval: Object.values(checks).every(Boolean),
  };
}
