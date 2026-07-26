import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  classifyPreviewDocument,
  createImportManifest,
  evaluateImportSafety,
  IMPORT_DOMAINS,
  validateImportManifest,
} from '../../../scripts/firebase-standalone/import-contract.mjs';

const root = mkdtempSync(join(tmpdir(), 'ltnk-s3-'));
const sources = {};
for (const domain of IMPORT_DOMAINS) {
  const path = join(root, `${domain}.json`);
  writeFileSync(path, JSON.stringify({
    snapshotId: `${domain}-snapshot`,
    sourceChecksum: `${domain}-checksum`,
    capturedAt: '2026-07-26T00:00:00.000Z',
    rows: [{ id: 1 }],
  }));
  sources[domain] = path;
}
const manifest = createImportManifest(sources, '2026-07-26T01:00:00.000Z');
assert.equal(validateImportManifest(manifest), manifest);
assert.equal(manifest.domains.students.rowCounts.rows, 1);
assert.equal(classifyPreviewDocument({ sourceContentHash: 'same' }, null), 'create');
assert.equal(classifyPreviewDocument({ sourceContentHash: 'same' }, { sourceContentHash: 'same' }), 'unchanged');
assert.equal(classifyPreviewDocument({ value: 2 }, { value: 1 }), 'update');
assert.equal(classifyPreviewDocument(
  { sourceContentHash: 'sheet-new', updatedAt: '2026-07-25T00:00:00.000Z' },
  { sourceContentHash: 'firebase-new', updatedAt: '2026-07-26T00:00:00.000Z', updatedBy: 'owner@example.com' },
), 'conflict');
assert.equal(classifyPreviewDocument(
  { sourceContentHash: 'sheet-new', updatedAt: '2026-07-26T00:00:00.000Z' },
  { sourceContentHash: 'sheet-old', updatedAt: '2026-07-25T00:00:00.000Z', updatedBy: 'migration-gate-b' },
), 'update');
assert.equal(evaluateImportSafety({ create: 1, update: 0, unchanged: 99, conflict: 0, rejected: 0, delete: 0 }).safeToRequestApproval, true);
assert.equal(evaluateImportSafety({ create: 0, update: 0, unchanged: 99, conflict: 1, rejected: 0, delete: 0 }).safeToRequestApproval, false);
assert.equal(evaluateImportSafety({ create: 11, update: 0, unchanged: 89, conflict: 0, rejected: 0, delete: 0 }).safeToRequestApproval, false);
assert.throws(() => validateImportManifest({ ...manifest, manifestChecksum: 'tampered' }), /checksum/);
console.log('firebase standalone import contract tests ok');
