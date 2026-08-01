import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../../src/StudentsTab.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(source, /ReceiptText|onCollectFee|Phiếu thu/, 'student list keeps finance entry in the Finance module');
assert.match(source, /ZaloMark/, 'student list preserves the quick Zalo action');

console.log('firebase students finance entry contract tests ok');
