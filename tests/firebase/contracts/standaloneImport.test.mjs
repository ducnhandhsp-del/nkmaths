import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  classifyPreviewDocument,
  createImportManifest,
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
assert.throws(() => validateImportManifest({ ...manifest, manifestChecksum: 'tampered' }), /checksum/);
console.log('firebase standalone import contract tests ok');
