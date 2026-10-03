const assert = require('node:assert/strict');
const { readFileSync, mkdirSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const vm = require('node:vm');
const ts = require('typescript');

// Execute the production mapper with only the network boundary replaced.
function bridgeHarness(invoke, readBack) {
  const calls = [];
  const source = readFileSync('src/data/adapters/firebase/adminWriteBridge.ts', 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports, crypto: { randomUUID },
    require: module => module === '../../../firebase/firestore' ? {getAdminFirestore: async () => ({})} : module === 'firebase/firestore' ? {doc: (_db, collection, id) => ({collection,id}), getDocFromServer: async ref => readBack ? readBack(ref) : {exists:()=>true,get:field=>field==='version'?2:'confirmed',data:()=>({version:2,status:'confirmed'})}} : ({ invokeAdminCallable: async (_config, name, input) => {
      calls.push(JSON.parse(JSON.stringify({ name, input })));
      if (invoke) return invoke(name, input);
      return { data: { id: input.command.payload.id || 'fixture', version: 2 } };
    } }),
  });
  return { calls, exports };
}

async function run() {
  const { calls, exports } = bridgeHarness();
  const admin = exports.createAdminWriteBridge({});
  const scores = exports.createScoresWriteBridge({});
  const results = [];
  let failReadBack = true;
  const editHarness = bridgeHarness(undefined, async () => {
    if (failReadBack) throw new Error('Read-back network failure');
    return {exists:()=>true,get:field=>field==='version'?2:'confirmed',data:()=>({version:2,status:'confirmed',hidden:'keep'})};
  });
  const edit = editHarness.exports.createAdminWriteBridge({});
  const editBody = {action:'updatePayment',soCT:'PT_EDIT',date:'2026-10-03',soTien:500000,method:'cash',expectedVersion:1,maHS:'DO_NOT_RELINK',tuitionPeriodId:'DO_NOT_RELINK'};
  await assert.rejects(edit(editBody));
  const editRequestId = editHarness.calls.at(-1).input.command.requestId;
  failReadBack = false;
  const acknowledged = await edit(editBody);
  assert.equal(editHarness.calls.at(-1).input.command.requestId,editRequestId);
  assert.equal(editHarness.calls.at(-1).input.action,'updatePayment');
  assert.equal(editHarness.calls.at(-1).input.command.payload.studentId,undefined);
  assert.equal(editHarness.calls.at(-1).input.command.payload.tuitionPeriodId,undefined);
  assert.equal(acknowledged.readBackVerified,true);
  assert.equal(acknowledged.document.hidden,'keep');
  results.push({caseId:'FIN-READBACK-RETRY',name:'confirmed update waits for server read-back; failed read-back retains retry identity; linkage not sent',status:'PASS'});
  const check = async (caseId, name, input, invoke, verify) => {
    await invoke(input);
    const actual = calls.at(-1);
    try { verify(actual); results.push({ caseId, name, status: 'PASS', actual }); }
    catch (error) { results.push({ caseId, name, status: 'FAIL', error: error.message, actual }); }
  };
  await check('C01', 'class teacher ID and zero tuition mapper',
    { action: 'updateClass', MaLop: 'QA10', TenLop: 'QA10', Khoi: '10', MaGV: 'GV0001', HocPhiMacDinh: 0, Buoi1: 'T2 17h30', expectedVersion: 4 }, admin,
    ({ input }) => { assert.equal(input.command.payload.teacherId, 'GV0001'); assert.equal(input.command.payload.defaultTuition, 0); assert.equal(input.command.expectedVersion, 4); });
  await check('C01', 'student phone keeps leading zero',
    { action: 'updateHS', id: 'QAHS', name: 'Fixture', parentPhone: '0123456789', expectedVersion: 1 }, admin,
    ({ input }) => assert.equal(input.command.payload.parentPhone, '0123456789'));
  await check('C04', 'score version string normalizes to integer',
    { action: 'saveScores', assessmentId: 'QAKT', expectedVersion: '2', entries: [{ studentId: 'QAHS', score: 0 }] }, scores,
    ({ input }) => { assert.equal(input.command.expectedVersion, 2); assert.equal(input.command.payload.entries[0].score, 0); });
  await check('C01', 'assessment teacher ID survives mapper',
    { action: 'saveAssessment', id: 'QAKT', name: 'Fixture', teacherId: 'GV0001', date: '2026-10-03', maxScore: 10 }, scores,
    ({ input }) => assert.equal(input.command.payload.teacherId, 'GV0001'));
  await check('C01', 'sync roster retains ID and expected version',
    { action: 'syncAssessmentRoster', id: 'QAKT', expectedVersion: '2', reason: 'QA' }, scores,
    ({ input }) => { assert.equal(input.action, 'syncAssessmentRoster'); assert.equal(input.command.payload.id, 'QAKT'); assert.equal(input.command.expectedVersion, 2); });
  await check('C02', 'class hidden business fields survive bridge when supplied',
    { action: 'updateClass', MaLop: 'QA10', TenLop: 'QA10', schoolYear: '2026-2027', startDate: '2026-07-01', note: 'Keep', status: 'inactive', Buoi1: 'T2 17h30' }, admin,
    ({ input }) => { assert.equal(input.command.payload.note, 'Keep'); assert.equal(input.command.payload.status, 'inactive'); });
  const retryInput = { action: 'updateClass', MaLop: 'QA10', TenLop: 'QA10', requestId: randomUUID(), expectedVersion: 4 };
  await admin(retryInput); const first = calls.at(-1).input.command.requestId;
  await admin(retryInput); const second = calls.at(-1).input.command.requestId;
  results.push({ caseId: 'C08/C09', name: 'caller supplied retry identity retained', status: first === retryInput.requestId && second === first ? 'PASS' : 'FAIL', actual: { supplied: retryInput.requestId, first, second } });
  let shouldFail = true;
  const retry = bridgeHarness(async () => {
    if (shouldFail) throw Object.assign(new Error('response lost after commit'), { code: 'functions/deadline-exceeded' });
    return { data: { version: 5 } };
  });
  const write = retry.exports.createAdminWriteBridge({});
  const body = { action: 'deletePayment', docNum: 'PT_RETRY', expectedVersion: 1, reason: 'QA' };
  await assert.rejects(write(body));
  const pendingId = retry.calls.at(-1).input.command.requestId;
  shouldFail = false;
  await write({ ...body });
  assert.equal(retry.calls.at(-1).input.command.requestId, pendingId);
  await write({ ...body });
  assert.notEqual(retry.calls.at(-1).input.command.requestId, pendingId, 'acknowledged command must not pin future writes');
  shouldFail = true;
  await assert.rejects(write(body));
  const unchangedId = retry.calls.at(-1).input.command.requestId;
  await assert.rejects(write({ ...body, reason: 'Changed payload' }));
  assert.notEqual(retry.calls.at(-1).input.command.requestId, unchangedId);
  const explicit = randomUUID();
  shouldFail = false;
  await write({ ...body, requestId: explicit });
  assert.equal(retry.calls.at(-1).input.command.requestId, explicit, 'delete action preserves supplied identity too');
  results.push({ caseId: 'C08/C09', name: 'uncertain failure retry retains identity; success resets; changed payload gets new ID; delete accepts explicit ID', status: 'PASS' });
  const denied = bridgeHarness(async () => { throw Object.assign(new Error('denied'), { code: 'functions/permission-denied' }); });
  const deniedWrite = denied.exports.createAdminWriteBridge({});
  await assert.rejects(deniedWrite(body));
  const rejectedId = denied.calls.at(-1).input.command.requestId;
  await assert.rejects(deniedWrite(body));
  assert.notEqual(denied.calls.at(-1).input.command.requestId, rejectedId, 'definitive rejection clears pending identity');
  const scoresId = randomUUID();
  await scores({ action: 'deleteAssessment', id: 'QAKT', requestId: scoresId, expectedVersion: 2, reason: 'QA' });
  assert.equal(calls.at(-1).input.command.requestId, scoresId);
  results.push({ caseId: 'C08/C09', name: 'definitive rejection resets identity; scores delete preserves explicit ID', status: 'PASS' });
  const bridge = readFileSync('src/data/adapters/firebase/adminWriteBridge.ts', 'utf8');
  results.push({ caseId: 'C04', name: 'create mapper omits expectedVersion when absent', status: 'PASS', evidence: 'checked by executing mapper below' });
  await admin({ action: 'saveClass', MaLop: 'NEWQA', TenLop: 'NEWQA' });
  assert.equal(calls.at(-1).input.command.expectedVersion, undefined);
  assert.ok(bridge.includes('invokeAdminCallable'));
  const report = { testRunId: 'consistency-2026-10-03', layer: 'frontend bridge; network stubbed, no cloud writes', checkedAt: new Date().toISOString(), results, pass: results.filter(x => x.status === 'PASS').length, fail: results.filter(x => x.status === 'FAIL').length };
  const path = resolve('output/consistency/consistency-2026-10-03/bridge-audit.json');
  mkdirSync(resolve(path, '..'), { recursive: true }); writeFileSync(path, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (report.fail) process.exitCode = 2;
}
module.exports = { bridgeHarness };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
