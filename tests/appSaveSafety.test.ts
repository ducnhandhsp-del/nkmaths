import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { createRentalSlotWorkflow } from '../src/rentalSlotWorkflow';
import { classifyEntityReadBack } from '../src/writeVerification';
import { createRequestId } from '../src/data/contracts/common';

if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
const requestIds = new Set<string>();
const serverSource = readFileSync(new URL('../functions/src/shared/mutations.ts', import.meta.url), 'utf8');
const serverUuidPattern = new RegExp(serverSource.match(/const isUuid = .*?=> \/(.+)\/i\.test/)![1], 'i');
for (let i = 0; i < 100; i++) {
  const requestId = createRequestId();
  assert.ok(serverUuidPattern.test(requestId), 'request identity must pass the server UUID contract');
  requestIds.add(requestId);
}
assert.equal(requestIds.size, 100);
const domainSource = readFileSync(new URL('../src/useDomains.ts', import.meta.url), 'utf8');
assert.match(domainSource, /const makeWriteRequestId[\s\S]*?return createRequestId\(\)/);
assert.doesNotMatch(domainSource, /return `REQ_/);
for (const file of ['useScores.ts', 'useRoomRental.ts']) {
  const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
  assert.match(source, /createRequestId/);
  assert.doesNotMatch(source, /return `REQ_|\|\| `rr-/);
}
const workflow = createRentalSlotWorkflow();
const bridgeSource = readFileSync(new URL('../src/data/adapters/firebase/adminWriteBridge.ts', import.meta.url), 'utf8');
const collectionReadBack = bridgeSource.slice(bridgeSource.indexOf("if(action==='setTuitionPeriodCollection')"), bridgeSource.indexOf('pending.delete(key);'));
assert.match(collectionReadBack, /getDocsFromServer\(query\(/);
assert.match(collectionReadBack, /limit\(100\)/, 'read-back must satisfy bounded Firestore list rules');
assert.match(collectionReadBack, /startAfter\(cursor\)/);
assert.match(collectionReadBack, /history.size<100/, 'all bounded pages must be read');
const financeModalSource = readFileSync(new URL('../src/ModalFinance.tsx', import.meta.url), 'utf8');
const decisionSubmit = financeModalSource.slice(financeModalSource.indexOf('const submitDecision ='), financeModalSource.indexOf('const cycle =', financeModalSource.indexOf('const submitDecision =')));
assert.match(decisionSubmit, /catch \{ \/\* Domain save reports the error once/);
assert.doesNotMatch(decisionSubmit, /catch[\s\S]*?toast.error/);
assert.doesNotMatch(financeModalSource, /decisionNote|Lý do khác/);
assert.match(financeModalSource, /\['Miễn','Khác','Học thử'\]/);
const committed = new Map<string, string>();
const writeRequests: string[] = [];
const rebuildRequests: string[] = [];
let loseResponse = true;
let failRebuild = true;
let creates = 0;
const write = async (requestId: string) => {
  writeRequests.push(requestId);
  if (!committed.has(requestId)) { creates++; committed.set(requestId, 'slot-1'); }
  if (loseResponse) { loseResponse = false; throw new Error('response lost after commit'); }
  return committed.get(requestId)!;
};
const rebuild = async (requestId: string, slotId: string) => {
  rebuildRequests.push(requestId);
  assert.equal(slotId, 'slot-1');
  if (failRebuild) { failRebuild = false; throw new Error('rebuild unavailable'); }
};
await assert.rejects(workflow.run('same-draft', 3, write, rebuild));
await assert.rejects(workflow.run('changed-draft', 3, write, rebuild), /chưa được xác minh/);
await assert.rejects(workflow.run('same-draft', 9, write, rebuild));
await workflow.run('same-draft', 9, write, rebuild);
assert.equal(creates, 1, 'lost response must replay the same write');
assert.equal(new Set(writeRequests).size, 1);
assert.equal(new Set(rebuildRequests).size, 1);
assert.equal(writeRequests.length, 2, 'rebuild failure must skip completed write');
// A failed UI reload repeats the same rebuild, never creates another slot.
await workflow.run('same-draft', 9, write, rebuild);
assert.equal(creates, 1);
workflow.verified('same-draft');
await workflow.run('same-draft', 9, write, rebuild);
assert.equal(creates, 2, 'a verified, intentional new operation gets a new identity');

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const domains = readFileSync(new URL('../src/useDomains.ts', import.meta.url), 'utf8');
assert.match(app, /await d\.handleSaveStudent\(f\); setShowStudent\(false\)/);
assert.match(app, /await d\.handleSaveDiary\(f\);[\s\S]*?setShowDiary\(false\)/);
assert.match(app, /expectedVersion:payment\.version/);
assert.match(app, /expectedVersion:expense\.version/);
assert.match(app, /await d\.handleDelete\([\s\S]*?setDelTarget\(null\)/);
assert.match(domains, /expectedVersion: delTarget\.expectedVersion/);
assert.equal(classifyEntityReadBack(true, 3, 3), 'verified');
assert.equal(classifyEntityReadBack(true, 4, 3), 'newer');
assert.equal(classifyEntityReadBack(true, 2, 3), 'older');
assert.equal(classifyEntityReadBack(false, undefined, 3), 'missing');
assert.equal(classifyEntityReadBack(true, undefined, 3), 'invalid');
assert.equal(classifyEntityReadBack(true, 3, undefined), 'invalid');
assert.equal(classifyEntityReadBack(true, 0, 0), 'invalid');
const studentModal = readFileSync(new URL('../src/ModalStudent.tsx', import.meta.url), 'utf8');
assert.match(studentModal, /open && \(!previous\.open \|\| previous\.id !== editing\?\.id\)/, 'reload must not reset the draft because generated ID changes');
console.log('app save safety: rental fault/replay tests and modal wiring contracts passed (not browser E2E)');
