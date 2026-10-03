import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp, applicationDefault, deleteApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { executeFinanceWrite } = require('./lib/finance/service.js');
const { requireDomainWritesEnabled } = require('./lib/shared/mutations.js');
const { resolveActorCapabilities } = require('./lib/shared/permissions.js');
const { canonicalJson } = require('./lib/shared/idempotency.js');
const args = process.argv.slice(2);
const option = key => args[args.indexOf(key) + 1];
const emulator = args.includes('--emulator');
if (emulator) {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(process.env.GCLOUD_PROJECT, 'demo-nk-local');
} else {
  assert.equal(option('--approval'), 'CONFIRM-STAGING-FINANCE-DIRECT-EDIT-PILOT');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, undefined, 'Cloud pilot must not use emulator');
}
const projectId = emulator ? 'demo-nk-local' : 'ltnk-staging-20260715';
const app = initializeApp({ projectId, ...(!emulator ? { credential: applicationDefault() } : {}) }, `finance-pilot-${Date.now()}`);
const db = getFirestore(app);
const prefix = `FINEDIT_${randomUUID().slice(0, 8).toUpperCase()}`;
const studentId = `${prefix}_HS`, classId = `${prefix}_LOP`, agreementId = `${prefix}_AGR`;
const paymentId = `${prefix}_PT`, expenseId = `${prefix}_PC`;
const periodId = 'period-2001-01-01';
const accountPath = `tuitionAccounts/${studentId}`;
const periodPath = `${accountPath}/periods/${periodId}`;
const cyclePath = `${accountPath}/cycles/cycle-001`;
const roots = [`students/${studentId}`, `classes/${classId}`, `tuitionAgreements/${agreementId}`, accountPath, `payments/${paymentId}`, `expenses/${expenseId}`, `financeAdjustments/${prefix}_ADJ`];
const summaryPaths = ['2001-01', '2001-02'].map(month => `monthlySummaries/${month}-finance`);
const actor = { uid: 'finance-direct-edit-controlled-pilot', role: 'owner', capabilities: resolveActorCapabilities('owner') };
const admin = { uid: 'finance-pilot-admin', role: 'admin', capabilities: resolveActorCapabilities('admin') };
const delegatedAdmin = { ...admin, capabilities: resolveActorCapabilities('admin', ['finance.edit']) };
const report = { projectId, prefix, layer: 'local compiled domain service against Firestore; NOT deployed callable or browser UI', startedAt: new Date().toISOString(), cases: [], verified: false };
const output = resolve(`output/audits/finance-2026-10-03/${emulator ? 'emulator' : 'staging'}-direct-edit-${prefix}.json`);
const hash = value => createHash('sha256').update(canonicalJson(value)).digest('hex');
const read = async path => { const snap = await db.doc(path).get(); assert(snap.exists, `Missing read-back ${path}`); return snap.data(); };
const command = (action, payload, expectedVersion) => ({ action, command: { requestId: randomUUID(), payload, ...(expectedVersion == null ? {} : { expectedVersion }) } });
const write = async (cmd, who = actor) => { await requireDomainWritesEnabled(db, 'finance', 'finance-v1'); return executeFinanceWrite(db, who, cmd); };
async function check(name, fn) { const start = performance.now(); await fn(); report.cases.push({ name, status: 'PASS', elapsedMs: Math.round(performance.now() - start) }); }
async function reject(cmd, code, who = actor) {
  const before = hash(await read(`payments/${paymentId}`));
  await assert.rejects(write(cmd, who), error => error.code === code || error.message === code);
  assert.equal(hash(await read(`payments/${paymentId}`)), before, 'Rejected command must not mutate receipt');
}
async function fingerprint() {
  const names = ['students', 'classes', 'tuitionAgreements', 'tuitionAccounts', 'payments', 'expenses', 'financeAdjustments', 'monthlySummaries'];
  const values = await Promise.all(names.map(async name => {
    const docs = (await db.collection(name).get()).docs.filter(doc => !roots.includes(doc.ref.path) && !summaryPaths.includes(doc.ref.path)).map(doc => ({id:doc.id,data:doc.data()})).sort((a,b)=>a.id.localeCompare(b.id));
    return [name,{count:docs.length,sha256:hash(docs)}];
  }));
  return Object.fromEntries(values);
}
function route(mode) {
  const run = spawnSync(process.execPath, ['scripts/firebase-ready/routing.mjs', '--env', 'staging', '--mode', mode, '--minutes', '5', '--reason', `Controlled direct-edit monthly fixture ${prefix}`, '--approval', `CONFIRM-STAGING-${mode.toUpperCase()}`], {encoding:'utf8',cwd:process.cwd()});
  if (run.status !== 0) throw new Error(`Runbook routing ${mode} failed: ${run.stderr || run.stdout}`);
}
let ownsFixtures = false, opened = false, error;
let originalRouting;
try {
  originalRouting = (await db.doc('settings/backendRouting').get()).data();
  if (!emulator) assert.equal(originalRouting?.globalWriteLocked, true, 'Staging must initially be locked');
  const occupied = await Promise.all([...roots,...summaryPaths].map(async path => (await db.doc(path).get()).exists ? path : null));
  assert.equal(occupied.filter(Boolean).length, 0, `Fixture or isolated summary exists: ${occupied.filter(Boolean)}`);
  // Isolated cash months prevent rebuilding/deleting business summaries.
  for (const [collection,field] of [['payments','paidDate'],['expenses','expenseDate'],['financeAdjustments','effectiveDate']]) {
    const snap = await db.collection(collection).where(field,'>=','2001-01-01').where(field,'<','2001-03-01').limit(1).get();
    assert.equal(snap.size,0,`Cash-month isolation failed for ${collection}`);
  }
  report.before = await fingerprint();
  mkdirSync(dirname(output), {recursive:true});
  writeFileSync(`${output}.preflight.json`, JSON.stringify({projectId,prefix,roots,summaryPaths,routingBefore:originalRouting || null,businessBefore:report.before},null,2));
  opened = true;
  if (emulator) await db.doc('settings/backendRouting').set({globalWriteLocked:false,domains:{finance:{state:'FIREBASE_WRITE',readSource:'firebase',writeSource:'firebase',writesEnabled:true,writeContract:'finance-v1'}}});
  else route('pilot');
  await requireDomainWritesEnabled(db,'finance','finance-v1');
  ownsFixtures = true;
  await db.doc(`classes/${classId}`).create({name:'Controlled monthly fixture',status:'active',defaultTuition:600000});
  await db.doc(`students/${studentId}`).create({name:'Controlled fixture',status:'active',classId,startDate:'2001-01-01',parentPhone:'0123456789'});
  await check('monthly agreement and fixture creation', async () => {
    await write(command('saveTuitionAgreement',{id:agreementId,studentId,amount:600000,effectiveFrom:'2001-01-01',anchorDay:1,label:'Controlled fixture'}));
    const period = await read(periodPath); assert.equal(period.balance,600000); assert.equal(period.amountPaid,0);
    await db.doc(cyclePath).create({historicalOnly:true,status:'paid',actualPaidAmount:777,version:3,hidden:'legacy'});
    await write(command('savePayment',{id:paymentId,studentId,classId,tuitionPeriodId:periodId,paidDate:'2001-01-05',amount:500000,method:'cash'}));
    await db.doc(`payments/${paymentId}`).update({hidden:{keep:'receipt'},tuitionCycleId:'cycle-001'});
    await write(command('saveExpense',{id:expenseId,expenseDate:'2001-01-05',amount:100000,category:'Fixture',content:'Before',spenderName:'Fixture'}));
    await db.doc(`expenses/${expenseId}`).update({hidden:{keep:'expense'},description:'Before',spender:'Fixture'});
  });
  const receiptBefore = await read(`payments/${paymentId}`);
  const expenseBefore = await read(`expenses/${expenseId}`);
  const legacyCycleBefore = hash(await read(cyclePath));
  const edit = command('updatePayment',{id:paymentId,amount:550000,method:'bank',paidDate:'2001-02-05',description:'After',note:'Keep note'},receiptBefore.version);
  await check('receipt same ID; monthly debt and cash old/new month read-back; hidden fields retained',async () => {
    const result = await write(edit); assert.equal(result.id,paymentId); assert.equal(result.version,2);
    const doc = await read(`payments/${paymentId}`); const period = await read(periodPath);
    assert.equal(doc.amount,550000); assert.equal(doc.status,'confirmed'); assert.deepEqual(doc.hidden,receiptBefore.hidden);
    assert.equal(doc.createdBy,receiptBefore.createdBy); assert.equal(hash(doc.createdAt),hash(receiptBefore.createdAt));
    assert.equal(doc.tuitionPeriodId,periodId); assert.equal(doc.tuitionCycleId,'cycle-001');
    assert.equal(period.amountPaid,550000); assert.equal(period.balance,50000); assert.equal(period.amountDue,600000);
    assert.equal(hash(await read(cyclePath)),legacyCycleBefore,'Monthly edit must not update compatibility cycle');
    assert.equal((await read(summaryPaths[0])).paymentTotal,0); assert.equal((await read(summaryPaths[1])).paymentTotal,550000);
    const revision = await read(`payments/${paymentId}/revisions/2`); assert.equal(revision.before.amount,500000); assert.equal(revision.after.amount,550000);
    report.receiptReadBack = {id:result.id,version:doc.version,amount:doc.amount,periodPaid:period.amountPaid,periodBalance:period.balance};
  });
  await check('idempotent replay; one successful audit and one revision; changed version cannot reuse identity',async () => {
    const before = hash(await read(periodPath)); const result = await write(edit); assert.equal(result.version,2);
    assert.equal(hash(await read(periodPath)),before);
    const audits = (await db.collection('auditLogs').where('requestId','==',edit.command.requestId).get()).docs;
    assert.equal(audits.length,1); assert.equal(audits[0].get('resultCode'),'SUCCESS'); assert.equal(audits[0].get('previousVersion'),1); assert.equal(audits[0].get('nextVersion'),2); assert(audits[0].get('changedFields').includes('amount'));
    assert.equal((await db.doc(`payments/${paymentId}`).collection('revisions').get()).size,1);
    await reject({...edit,command:{...edit.command,expectedVersion:2}},'IDEMPOTENCY_CONFLICT');
  });
  await check('version conflict; missing version; immutable linkage; permission without delegation',async () => {
    await reject(command('updatePayment',{id:paymentId,note:'Stale'},1),'aborted');
    await reject(command('updatePayment',{id:paymentId,note:'Missing'}),'invalid-argument');
    await reject(command('updatePayment',{id:paymentId,studentId:''},2),'failed-precondition');
    await reject(command('updatePayment',{id:paymentId,note:'Denied'},2),'permission-denied',admin);
  });
  await check('delegated admin metadata edit; dependent adjustment blocks money edit',async () => {
    await write(command('updatePayment',{id:paymentId,note:'Delegated'},2),delegatedAdmin);
    await db.doc(`financeAdjustments/${prefix}_ADJ`).create({paymentId,status:'confirmed',type:'refund',amount:1000,effectiveDate:'2001-02-05',createdAt:new Date()});
    await reject(command('updatePayment',{id:paymentId,amount:540000},3),'failed-precondition');
    await db.doc(`financeAdjustments/${prefix}_ADJ`).delete();
  });
  await check('expense same ID; legacy aliases, hidden data, revisions and cash-month totals',async () => {
    const cmd = command('updateExpense',{id:expenseId,amount:120000,expenseDate:'2001-02-05',content:'After',spenderName:'After spender',method:'bank',note:'Expense note'},1);
    const result = await write(cmd); assert.equal(result.version,2);
    const doc = await read(`expenses/${expenseId}`); assert.equal(doc.status,'confirmed'); assert.equal(doc.amount,120000);
    assert.equal(doc.description,'After'); assert.equal(doc.spender,'After spender'); assert.equal(doc.note,'Expense note'); assert.equal(doc.method,'bank'); assert.deepEqual(doc.hidden,expenseBefore.hidden);
    const revision = await read(`expenses/${expenseId}/revisions/2`); assert.equal(revision.before.amount,100000); assert.equal(revision.after.amount,120000);
    await write(cmd); assert.equal((await read(`expenses/${expenseId}`)).version,2);
    await assert.rejects(write(command('updateExpense',{id:expenseId,content:'Stale'},1)),error=>error.code==='aborted');
    assert.equal((await read(summaryPaths[0])).expenseTotal,0); assert.equal((await read(summaryPaths[1])).expenseTotal,120000);
    assert.equal((await read(summaryPaths[1])).paymentTotal,550000);
    report.expenseReadBack = {id:result.id,version:doc.version,amount:doc.amount};
  });
} catch (failure) { error = failure; report.error = {message:failure.message,stack:failure.stack}; }
finally {
  try {
    if (ownsFixtures) {
      // Each exact target was proven absent before this run; never delete a collection.
      for (const path of roots) { assert(path.includes(prefix)); await db.recursiveDelete(db.doc(path)); }
      for (const path of summaryPaths) await db.doc(path).delete();
      const residue = (await Promise.all(roots.map(async path => (await db.doc(path).get()).exists))).some(Boolean);
      assert.equal(residue,false);
      assert.equal((await db.collection(`${accountPath}/periods`).get()).size,0);
      assert.equal((await db.collection(`${accountPath}/cycles`).get()).size,0);
      report.after = await fingerprint(); assert.deepEqual(report.after,report.before,'Business data outside fixture changed');
      report.cleanupVerified = true;
    }
  } catch (failure) { error ||= failure; report.cleanupError = failure.stack; }
  try {
    if (opened) {
      if (emulator) { if(originalRouting) await db.doc('settings/backendRouting').set(originalRouting); else await db.doc('settings/backendRouting').delete(); }
      else {
        route('lock');
        const routing = await read('settings/backendRouting'); assert.equal(routing.globalWriteLocked,true);
        for (const key of ['training','enrollment','operations','scores','finance','reports','rental']) {
          assert.equal(routing.domains[key]?.state,'FIREBASE_READ',`Read-only routing ${key}`);
          assert.equal(routing.domains[key]?.writesEnabled,false,`Writes disabled ${key}`);
        }
        assert(Object.values(routing.domains).every(domain=>domain.writesEnabled!==true),'No extra domain may remain writable');
        await assert.rejects(requireDomainWritesEnabled(db,'finance','finance-v1'),failure=>failure.code==='failed-precondition');
        report.stagingLockVerified = true;
      }
    }
  } catch (failure) { error ||= failure; report.lockError = failure.stack; }
  report.verified = !error && report.cleanupVerified === true && (emulator || report.stagingLockVerified === true);
  report.finishedAt = new Date().toISOString();
  mkdirSync(dirname(output),{recursive:true}); writeFileSync(output,JSON.stringify(report,null,2));
  await deleteApp(app);
}
console.log(JSON.stringify({...report,artifact:output},null,2));
if(error) process.exitCode=1;
