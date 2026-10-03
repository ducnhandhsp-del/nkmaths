/* Emulator integration: confirmed finance direct edit, aggregate read-back and retry idempotency. */
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const admin = createRequire(resolve('functions/package.json'))('firebase-admin');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080', 'Emulator only');
assert.equal(process.env.GCLOUD_PROJECT, 'demo-nk-local', 'Demo project only');

const projectId = 'demo-nk-local';
const callableBase = `http://127.0.0.1:5001/${projectId}/asia-southeast1`;
const authBase = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const ids = {
  student: 'AUDIT_DIRECT_EDIT_STUDENT',
  class: 'AUDIT_DIRECT_EDIT_CLASS',
  account: 'tuitionAccounts/AUDIT_DIRECT_EDIT_STUDENT',
  cycle: 'tuitionAccounts/AUDIT_DIRECT_EDIT_STUDENT/cycles/cycle-001',
  payment: 'AUDIT_DIRECT_EDIT_PAYMENT',
  expense: 'AUDIT_DIRECT_EDIT_EXPENSE',
  timeoutExpense: 'AUDIT_TIMEOUT_EXPENSE',
};

async function jsonPost(url, body, headers = {}) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { response, body: await response.json() };
}

async function createOwnerToken() {
  const created = await jsonPost(`${authBase}/accounts:signUp?key=demo-api-key`, { email: `audit-${Date.now()}@example.test`, password: 'local-only-password', returnSecureToken: true });
  assert.equal(created.response.status, 200, JSON.stringify(created.body));
  const localId = created.body.localId;
  const claims = await jsonPost(`${authBase}/accounts:update?key=demo-api-key`, { localId, customAttributes: JSON.stringify({ role: 'owner', appAccess: true }) }, { Authorization: 'Bearer owner' });
  assert.equal(claims.response.status, 200, JSON.stringify(claims.body));
  const signedIn = await jsonPost(`${authBase}/accounts:signInWithPassword?key=demo-api-key`, { email: created.body.email, password: 'local-only-password', returnSecureToken: true });
  assert.equal(signedIn.response.status, 200, JSON.stringify(signedIn.body));
  return { localId, idToken: signedIn.body.idToken };
}

async function call(name, data, token) {
  data.command.requestId = requests[data.command.requestId] ||= randomUUID();
  requests[data.command.requestId] = data.command.requestId;
  return jsonPost(`${callableBase}/${name}`, { data }, { Authorization: `Bearer ${token}` });
}
const requests = {};

async function callWithAbort(name, data, token, timeoutMs = 1) {
  data.command.requestId = requests[data.command.requestId] ||= randomUUID();
  requests[data.command.requestId] = data.command.requestId;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(`${callableBase}/${name}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data }), signal: controller.signal });
    return { aborted: false };
  } catch (error) {
    return { aborted: error?.name === 'AbortError', errorName: error?.name || 'unknown' };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const app = admin.initializeApp({ credential: admin.credential.applicationDefault(), projectId }, `finance-direct-edit-audit-${Date.now()}`);
  const db = admin.firestore(app);
  const owner = await createOwnerToken();
  const written = [];
  try {
    await db.doc(`users/${owner.localId}`).set({ role: 'owner', status: 'active' });
    await db.doc('settings/backendRouting').set({ globalWriteLocked: false, domains: { finance: { state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', readContract: 'finance-v1', writeContract: 'finance-v1', writesEnabled: true } } });
    await db.doc(`students/${ids.student}`).set({ id: ids.student, name: 'Audit fixture', status: 'active', classId: ids.class, startDate: '2026-07-01' });
    await db.doc(`classes/${ids.class}`).set({ id: ids.class, name: 'Audit class', defaultTuition: 600000, status: 'active', schedule: [{ weekday: 2, startTime: '18:00', endTime: '19:30' }, { weekday: 6, startTime: '18:00', endTime: '19:30' }] });
    await db.doc(ids.account).set({ schemaVersion: 1, version: 1, studentId: ids.student, status: 'due', outstandingAmount: 600000, collectibleCycleCount: 1, currentCycleId: 'cycle-001', oldestUnpaidCycleId: 'cycle-001' });
    await db.doc(ids.cycle).set({ schemaVersion: 1, version: 1, studentId: ids.student, classId: ids.class, tuitionMonth: 7, tuitionYear: 2026, amountDue: 600000, status: 'due' });

    const paymentCreate = await call('financeWrite', { action: 'savePayment', command: { requestId: '00000000-0000-4000-8000-000000009901', payload: { id: ids.payment, studentId: ids.student, classId: ids.class, paidDate: '2026-07-05', tuitionMonth: 7, tuitionYear: 2026, amount: 500000, method: 'cash', tuitionCycleId: 'cycle-001' } } }, owner.idToken);
    assert.equal(paymentCreate.response.status, 200, JSON.stringify(paymentCreate.body));
    written.push(`payments/${ids.payment}`);
    const paymentBefore = (await db.doc(`payments/${ids.payment}`).get()).data();
    const paymentEdit = await call('financeWrite', { action: 'updatePayment', command: { requestId: '00000000-0000-4000-8000-000000009902', expectedVersion: paymentBefore.version, payload: { id: ids.payment, studentId: ids.student, classId: ids.class, paidDate: '2026-07-05', tuitionMonth: 7, tuitionYear: 2026, amount: 550000, method: 'bank', tuitionCycleId: 'cycle-001' } } }, owner.idToken);
    assert.equal(paymentEdit.response.status, 200, JSON.stringify(paymentEdit.body));
    const paymentAfter = (await db.doc(`payments/${ids.payment}`).get()).data();
    const cycleAfterPaymentEdit = (await db.doc(ids.cycle).get()).data();
    const accountAfterPaymentEdit = (await db.doc(ids.account).get()).data();
    assert.equal(paymentAfter.amount, 550000);
    assert.equal(paymentAfter.method, 'bank');
    assert.equal(paymentAfter.status, 'confirmed');
    assert.equal(paymentAfter.version, paymentBefore.version + 1);
    assert.equal(cycleAfterPaymentEdit.actualPaidAmount, 550000);
    assert.equal(accountAfterPaymentEdit.outstandingAmount, 50000);
    const stale = { action:'updatePayment', command:{requestId:randomUUID(),expectedVersion:paymentBefore.version,payload:{id:ids.payment,amount:540000}} };
    const conflict = await call('financeWrite',stale,owner.idToken);
    assert.equal(conflict.response.status,409,JSON.stringify(conflict.body));
    assert.equal((await db.doc(`payments/${ids.payment}`).get()).get('amount'),550000);
    const conflictAudit = await db.collection('auditLogs').where('requestId','==',stale.command.requestId).get();
    assert.equal(conflictAudit.size,1);
    assert.equal(conflictAudit.docs[0].get('resultCode'),'FAILED');
    await db.doc('settings/backendRouting').update({globalWriteLocked:true});
    const locked = {action:'updatePayment',command:{requestId:randomUUID(),expectedVersion:paymentAfter.version,payload:{id:ids.payment,note:'Locked'}}};
    const lockedResult = await call('financeWrite',locked,owner.idToken);
    assert.equal(lockedResult.response.status,400,JSON.stringify(lockedResult.body));
    assert.equal((await db.doc(`payments/${ids.payment}`).get()).get('version'),paymentAfter.version);
    const lockedAudit = await db.collection('auditLogs').where('requestId','==',locked.command.requestId).get();
    assert.equal(lockedAudit.size,1); assert.equal(lockedAudit.docs[0].get('resultCode'),'FAILED');
    await db.doc('settings/backendRouting').update({globalWriteLocked:false});

    const expenseCreate = await call('financeWrite', { action: 'saveExpense', command: { requestId: '00000000-0000-4000-8000-000000009903', payload: { id: ids.expense, expenseDate: '2026-07-05', category: 'Audit', amount: 100000, content: 'Audit fixture' } } }, owner.idToken);
    assert.equal(expenseCreate.response.status, 200, JSON.stringify(expenseCreate.body));
    written.push(`expenses/${ids.expense}`);
    const expenseBefore = (await db.doc(`expenses/${ids.expense}`).get()).data();
    const expenseEdit = await call('financeWrite', { action: 'updateExpense', command: { requestId: '00000000-0000-4000-8000-000000009904', expectedVersion: expenseBefore.version, payload: { id: ids.expense, expenseDate: '2026-07-05', category: 'Audit', amount: 120000, content: 'Audit changed' } } }, owner.idToken);
    assert.equal(expenseEdit.response.status, 200, JSON.stringify(expenseEdit.body));
    const expenseAfter = (await db.doc(`expenses/${ids.expense}`).get()).data();
    assert.equal(expenseAfter.amount, 120000);
    assert.equal(expenseAfter.content, 'Audit changed');
    assert.equal(expenseAfter.status, 'confirmed');
    assert.equal(expenseAfter.version, expenseBefore.version + 1);

    const timeoutRequest = { action: 'saveExpense', command: { requestId: '00000000-0000-4000-8000-000000009905', payload: { id: ids.timeoutExpense, expenseDate: '2026-07-05', category: 'Audit', amount: 110000, content: 'Timeout replay fixture' } } };
    const uncertain = await callWithAbort('financeWrite', timeoutRequest, owner.idToken);
    assert.equal(uncertain.aborted,true,'Timeout simulation must actually abort client request');
    const retry = await call('financeWrite', timeoutRequest, owner.idToken);
    assert.equal(retry.response.status, 200, JSON.stringify(retry.body));
    written.push(`expenses/${ids.timeoutExpense}`);
    const timeoutReadBack = (await db.doc(`expenses/${ids.timeoutExpense}`).get()).data();
    const timeoutAuditCount = (await db.collection('auditLogs').where('requestId', '==', timeoutRequest.command.requestId).get()).size;
    assert.equal(timeoutReadBack.status, 'confirmed');
    assert.equal(timeoutReadBack.version, 1);
    assert.equal(timeoutReadBack.amount, 110000);
    assert.equal(timeoutAuditCount, 1);

    console.log(JSON.stringify({ caseId: 'RC-03/EX-01/WR-03', status: 'PASS', directEditExpected: 'supported', payment: { responseStatus: paymentEdit.response.status, before: { id: ids.payment, amount: paymentBefore.amount, method: paymentBefore.method, status: paymentBefore.status, version: paymentBefore.version }, after: { amount: paymentAfter.amount, method: paymentAfter.method, status: paymentAfter.status, version: paymentAfter.version, cyclePaid: cycleAfterPaymentEdit.actualPaidAmount, accountOutstanding: accountAfterPaymentEdit.outstandingAmount } }, expense: { responseStatus: expenseEdit.response.status, before: { id: ids.expense, amount: expenseBefore.amount, content: expenseBefore.content, status: expenseBefore.status, version: expenseBefore.version }, after: { amount: expenseAfter.amount, content: expenseAfter.content, status: expenseAfter.status, version: expenseAfter.version } }, timeoutReplay: { clientAborted: uncertain.aborted, retryStatus: retry.response.status, readBack: { id: ids.timeoutExpense, amount: timeoutReadBack.amount, status: timeoutReadBack.status, version: timeoutReadBack.version }, auditCount: timeoutAuditCount } }, null, 2));
  } finally {
    for (const path of written) await db.recursiveDelete(db.doc(path));
    await db.doc(ids.cycle).delete();
    await db.doc(ids.account).delete();
    await db.doc(`students/${ids.student}`).delete();
    await db.doc(`classes/${ids.class}`).delete();
    await db.doc(`users/${owner.localId}`).delete();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
