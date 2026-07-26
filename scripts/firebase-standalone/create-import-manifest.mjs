import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { createImportManifest } from './import-contract.mjs';

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
const sourcesPath = arg('--sources');
if (!sourcesPath) throw new Error('Can --sources <json> chua duong dan snapshot theo domain.');
const sources = JSON.parse(readFileSync(resolve(sourcesPath), 'utf8'));
const manifest = createImportManifest(sources);
const output = resolve(arg('--output') || 'output/standalone/import-manifest.json');
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ output, manifestChecksum: manifest.manifestChecksum, domains: Object.keys(manifest.domains) }));

