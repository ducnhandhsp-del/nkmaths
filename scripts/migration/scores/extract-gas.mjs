import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const argv = process.argv.slice(2);
const arg = name => { const index = argv.indexOf(name); return index >= 0 ? String(argv[index + 1] || '') : ''; };
const output = arg('--output');
const scriptUrl = process.env.GAS_SCRIPT_URL || arg('--url');
const adminToken = process.env.GAS_ADMIN_TOKEN;
if (!output) throw new Error('Cần --output trong thư mục ignored output/.');
if (!scriptUrl?.startsWith('https://script.google.com/macros/s/')) throw new Error('Cần GAS_SCRIPT_URL hợp lệ.');
if (!adminToken) throw new Error('Cần GAS_ADMIN_TOKEN trong environment; không nhận token qua tham số.');

async function post(action) {
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch(scriptUrl, { method: 'POST', redirect: 'follow', signal: controller.signal, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action, adminToken }) });
    if (!response.ok) throw new Error(`${action}: GAS HTTP ${response.status}.`);
    const data = await response.json(); if (data?.ok !== true) throw new Error(`${action}: ${data?.error || 'GAS error'}`); return data;
  } finally { clearTimeout(timeout); }
}

const main = await post('getData'); const scores = await post('getScores');
for (const key of ['hs', 'tv', 'uCls', 'logs']) if (!Array.isArray(main[key])) throw new Error(`getData thiếu ${key}.`);
for (const key of ['assessments', 'scores', 'enrollments']) if (!Array.isArray(scores[key])) throw new Error(`getScores thiếu ${key}.`);
if (scores.contractVersion !== 'scores-v2' || !scores.rosters || typeof scores.rosters !== 'object' || !scores.versions || typeof scores.versions !== 'object') throw new Error('getScores sai contract hoặc thiếu roster/version.');
const capturedAt = new Date().toISOString();
const source = { students: main.hs, teachers: main.tv, classes: main.uCls, enrollments: scores.enrollments, lessons: main.logs, assessments: scores.assessments, scores: scores.scores, rosters: scores.rosters, versions: scores.versions };
const sourceChecksum = createHash('sha256').update(JSON.stringify(source)).digest('hex');
const snapshot = { contractVersion: 'scores-gas-snapshot-v1', snapshotId: `scores-${capturedAt.replace(/[:.]/g, '-')}-${sourceChecksum.slice(0, 12)}`, capturedAt, sourceChecksum, ...source };
const target = resolve(output); mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, JSON.stringify(snapshot, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
console.log(`Scores snapshot saved: id=${snapshot.snapshotId} checksum=${sourceChecksum} assessments=${source.assessments.length} scores=${source.scores.length}`);
