import assert from 'node:assert/strict';

import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';

const baseUrl = 'http://127.0.0.1:5001/demo-nk-local/asia-southeast1/foundationHealth';
const callableUrl = 'http://127.0.0.1:5001/demo-nk-local/asia-southeast1/systemGetCapabilities';
const callableBase = 'http://127.0.0.1:5001/demo-nk-local/asia-southeast1';

const response = await fetch(baseUrl, { headers: { Accept: 'application/json' } });
assert.equal(response.status, 200);
assert.match(response.headers.get('cache-control') || '', /no-store/);
const body = await response.json() as Record<string, unknown>;
assert.equal(body.ok, true);
assert.equal(body.environment, 'local');
assert.equal(body.region, 'asia-southeast1');
assert.equal(body.contractVersion, 'system-capabilities-v1');

const rejected = await fetch(baseUrl, { method: 'POST' });
assert.equal(rejected.status, 405);

const authResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'owner@example.test', password: 'local-only-password', returnSecureToken: true }),
});
assert.equal(authResponse.status, 200);
const authData = await authResponse.json() as { localId: string; idToken: string };
assert.ok(authData.localId);
assert.ok(authData.idToken);

const claimsResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-api-key', {
  method: 'POST',
  headers: {
    Authorization: 'Bearer owner',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    localId: authData.localId,
    customAttributes: JSON.stringify({ role: 'owner', appAccess: true }),
  }),
});
assert.equal(claimsResponse.status, 200);

const renewedAuthResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'owner@example.test', password: 'local-only-password', returnSecureToken: true }),
});
assert.equal(renewedAuthResponse.status, 200);
const renewedAuthData = await renewedAuthResponse.json() as { idToken: string };
assert.ok(renewedAuthData.idToken);

const adminAuthResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@example.test', password: 'local-only-password', returnSecureToken: true }),
});
assert.equal(adminAuthResponse.status, 200);
const adminAuthData = await adminAuthResponse.json() as { localId: string };
const adminClaimsResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-api-key', {
  method: 'POST',
  headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({
    localId: adminAuthData.localId,
    customAttributes: JSON.stringify({ role: 'admin', appAccess: true }),
  }),
});
assert.equal(adminClaimsResponse.status, 200);
const renewedAdminResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'admin@example.test', password: 'local-only-password', returnSecureToken: true }),
});
assert.equal(renewedAdminResponse.status, 200);
const renewedAdminData = await renewedAdminResponse.json() as { idToken: string };
assert.ok(renewedAdminData.idToken);

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-nk-local',
  firestore: { host: '127.0.0.1', port: 8080 },
});

try {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, `users/${authData.localId}`), { role: 'owner', status: 'active' });
    await setDoc(doc(db, `users/${adminAuthData.localId}`), { role: 'admin', status: 'active', capabilities: [] });
    await setDoc(doc(db, 'settings/backendRouting'), { globalWriteLocked: true, domains: {} });
    await setDoc(doc(db, 'rentalPricePlans/standard-90'), {
      schemaVersion: 1,
      name: '90 phút - không điều hòa',
      unitPrice: 60000,
      airConditioning: false,
      durationMinutes: 90,
      status: 'active',
      order: 1,
    });
  });

  const capabilityResponse = await fetch(callableUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${renewedAuthData.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ data: { requestId: '00000000-0000-4000-8000-000000000001' } }),
  });
  assert.equal(capabilityResponse.status, 200);
  const capabilityBody = await capabilityResponse.json() as {
    result: { ok: boolean; data: { environment: string; maintenance: { globalWriteLocked: boolean }; domains: Record<string, { writesEnabled: boolean; writeSource: string }> } };
  };
  assert.equal(capabilityBody.result.ok, true);
  assert.equal(capabilityBody.result.data.environment, 'local');
  assert.equal(capabilityBody.result.data.maintenance.globalWriteLocked, true);
  assert.equal(Object.values(capabilityBody.result.data.domains).every(domain => !domain.writesEnabled && domain.writeSource === 'locked'), true);

  const unauthenticated = await fetch(callableUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { requestId: '00000000-0000-4000-8000-000000000002' } }),
  });
  assert.notEqual(unauthenticated.status, 200);

  const call = async (name: string, data: Record<string, unknown>, token = renewedAuthData.idToken) => {
    const response = await fetch(`${callableBase}/${name}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
    });
    const body = await response.json() as { result?: { ok: boolean; data: Record<string, unknown> }; error?: unknown };
    return { response, body };
  };

  // Keep access checks ahead of validation, routing and all domain work.
  const adminEndpoints = [
    'systemGetCapabilities', 'studentReportAction', 'studentMonthlyDrafts', 'studentMonthlyRun',
    'studentAttentionWorkflow', 'studentAttentionSettings', 'studentHistory', 'trainingWrite',
    'operationsWrite', 'scoresWrite', 'financeWrite', 'reportsWrite', 'rentalGetMonth',
    'rentalCreateSlot', 'rentalUpdateSlot', 'rentalEndSlot', 'rentalCollectPeriod',
    'rentalVoidPayment', 'rentalRebuildPeriods', 'rentalReconcileMonth',
  ];
  for (const name of adminEndpoints) {
    const response = await fetch(callableBase + '/' + name, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: {} }),
    });
    assert.equal(response.status, 401, name);
    assert.equal((await response.json()).error.status, 'UNAUTHENTICATED', name);
  }
  await testEnv.withSecurityRulesDisabled(async context => {
    const user = doc(context.firestore(), 'users/' + adminAuthData.localId);
    for (const profile of [{ role: 'admin', status: 'disabled' }, { role: 'owner', status: 'active' }]) {
      await setDoc(user, profile);
      const denied = await call('systemGetCapabilities', {}, renewedAdminData.idToken);
      assert.equal(denied.response.status, 403);
    }
    await setDoc(user, { role: 'admin', status: 'active', capabilities: [] });
  });

  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'settings/backendRouting'), {
      globalWriteLocked: false,
      domains: {
        training: { state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', writesEnabled: true, writeContract: 'training-v1' },
        enrollment: { state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', writesEnabled: true, writeContract: 'enrollment-v1' },
        operations: { state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', writesEnabled: true, writeContract: 'operations-v1' },
        scores: { state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', writesEnabled: true, writeContract: 'scores-v3-firestore' },
        finance: { state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', writesEnabled: true, writeContract: 'finance-v1' },
        reports: { state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', writesEnabled: true, writeContract: 'reports-v1' },
      },
    });
  });

  const teacherCommand = { action: 'saveTeacher', command: { requestId: '00000000-0000-4000-8000-000000000201', payload: { id: 'GV0001', name: 'Giáo viên Fixture', phone: '0900000000', status: 'active' } } };
  const teacherWrite = await call('trainingWrite', teacherCommand);
  assert.equal(teacherWrite.response.status, 200, JSON.stringify(teacherWrite.body));
  assert.equal((teacherWrite.body.result?.data as { id: string }).id, 'GV0001');
  const teacherReplay = await call('trainingWrite', teacherCommand);
  assert.equal(teacherReplay.response.status, 200);
  assert.deepEqual(teacherReplay.body.result?.data, teacherWrite.body.result?.data);

  const classWrite = await call('trainingWrite', { action: 'saveClass', command: { requestId: '00000000-0000-4000-8000-000000000202', payload: { id: 'LOP12A', name: 'Lớp 12A', teacherId: 'GV0001', defaultTuition: 600000, schedule: [{ weekday: 2, startTime: '18:00', endTime: '19:30' }, { weekday: 6, startTime: '18:00', endTime: '19:30' }] } } });
  assert.equal(classWrite.response.status, 200, JSON.stringify(classWrite.body));
  const targetClassWrite = await call('trainingWrite', { action: 'saveClass', command: { requestId: '00000000-0000-4000-8000-000000000205', payload: { id: 'LOP12B', name: 'Lớp 12B', teacherId: 'GV0001', defaultTuition: 700000, schedule: [{ weekday: 3, startTime: '18:00', endTime: '19:30' }, { weekday: 6, startTime: '18:00', endTime: '19:30' }] } } });
  assert.equal(targetClassWrite.response.status, 200, JSON.stringify(targetClassWrite.body));

  const studentWrite = await call('trainingWrite', { action: 'saveStudent', command: { requestId: '00000000-0000-4000-8000-000000000203', payload: { id: 'HS0001', name: 'Học sinh Fixture', parentPhone: '0123456789', startDate: '2026-07-01', status: 'active' } } });
  assert.equal(studentWrite.response.status, 200, JSON.stringify(studentWrite.body));

  const transferWrite = await call('trainingWrite', { action: 'transferStudents', command: { requestId: '00000000-0000-4000-8000-000000000204', payload: { studentIds: ['HS0001'], targetClassId: 'LOP12A', transferDate: '2026-07-02' }, reason: 'Emulator transfer' } });
  assert.equal(transferWrite.response.status, 200, JSON.stringify(transferWrite.body));

  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const student = await getDoc(doc(db, 'students/HS0001'));
    const enrollments = await getDocs(query(collection(db, 'enrollments'), where('studentId', '==', 'HS0001')));
    assert.equal(student.data()?.currentClassId, 'LOP12A');
    assert.equal(student.data()?.parentPhone, '0123456789');
    assert.equal(enrollments.size, 1);
    assert.equal(enrollments.docs[0].data().status, 'active');
  });

  const lessonCommand = { action: 'saveLesson', command: { requestId: '00000000-0000-4000-8000-000000000301', payload: { classId: 'LOP12A', teacherId: 'GV0001', businessDate: '2026-07-03', startTime: '18:00', content: 'Ôn tập', attendanceList: [{ studentId: 'HS0001', status: 'Có mặt', note: '' }] } } };
  const lessonWrite = await call('operationsWrite', lessonCommand);
  assert.equal(lessonWrite.response.status, 200, JSON.stringify(lessonWrite.body));
  const lessonResult = lessonWrite.body.result?.data as { id: string; version: number };
  assert.ok(lessonResult.id);
  assert.equal(lessonResult.version, 1);
  const lessonReplay = await call('operationsWrite', lessonCommand);
  assert.deepEqual(lessonReplay.body.result?.data, lessonWrite.body.result?.data);
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const lesson = await getDoc(doc(db, `lessonSessions/${lessonResult.id}`));
    const attendance = await getDoc(doc(db, `lessonSessions/${lessonResult.id}/attendance/HS0001`));
    assert.equal(lesson.data()?.attendanceCount.present, 1);
    assert.equal(attendance.data()?.status, 'present');
  });

  const invalidHomeworkAssessment = await call('scoresWrite', { action: 'saveAssessment', command: { requestId: '00000000-0000-4000-8000-000000000405', payload: { id: 'KT_HOMEWORK_INVALID', title: 'Kiểm tra BTVN thiếu liên kết', classId: 'LOP12A', assessmentDate: '2026-07-04', scale: 10, weight: 1, rosterStudentIds: ['HS0001'], sourceType: 'homework', sourceId: 'BH001' } } });
  assert.notEqual(invalidHomeworkAssessment.response.status, 200);
  const homeworkAssessment = await call('scoresWrite', { action: 'saveAssessment', command: { requestId: '00000000-0000-4000-8000-000000000406', payload: { id: 'KT_HOMEWORK', title: 'Kiểm tra từ BTVN', classId: 'LOP12A', assessmentDate: '2026-07-04', scale: 10, weight: 1, rosterStudentIds: ['HS0001'], sourceType: 'homework', sourceId: 'BH001', submissionId: 'BL001' } } });
  assert.equal(homeworkAssessment.response.status, 200, JSON.stringify(homeworkAssessment.body));
  await testEnv.withSecurityRulesDisabled(async context => {
    const assessment = await getDoc(doc(context.firestore(), 'assessments/KT_HOMEWORK'));
    assert.equal(assessment.data()?.sourceType, 'homework');
    assert.equal(assessment.data()?.sourceId, 'BH001');
    assert.equal(assessment.data()?.submissionId, 'BL001');
  });
  const assessmentWrite = await call('scoresWrite', { action: 'saveAssessment', command: { requestId: '00000000-0000-4000-8000-000000000401', payload: { id: 'KT001', title: 'Kiểm tra Fixture', classId: 'LOP12A', assessmentDate: '2026-07-04', scale: 10, weight: 1, rosterStudentIds: ['HS0001'] } } });
  assert.equal(assessmentWrite.response.status, 200, JSON.stringify(assessmentWrite.body));
  const scoreCommand = { action: 'saveScores', command: { requestId: '00000000-0000-4000-8000-000000000402', expectedVersion: 1, payload: { assessmentId: 'KT001', entries: [{ studentId: 'HS0001', status: 'scored', score: 8.5, comment: 'Đạt' }], finalize: true } } };
  const scoreWrite = await call('scoresWrite', scoreCommand);
  assert.equal(scoreWrite.response.status, 200, JSON.stringify(scoreWrite.body));
  assert.equal((scoreWrite.body.result?.data as { status: string }).status, 'finalized');
  const scoreReplay = await call('scoresWrite', scoreCommand);
  assert.deepEqual(scoreReplay.body.result?.data, scoreWrite.body.result?.data);
  const reopenCommand = { action: 'reopenAssessment', command: { requestId: '00000000-0000-4000-8000-000000000403', expectedVersion: 2, payload: { id: 'KT001' }, reason: 'Emulator kiểm tra mở lại' } };
  const reopened = await call('scoresWrite', reopenCommand);
  assert.equal(reopened.response.status, 200, JSON.stringify(reopened.body));
  assert.equal((reopened.body.result?.data as { status: string }).status, 'entering');
  const reopenReplay = await call('scoresWrite', reopenCommand);
  assert.deepEqual(reopenReplay.body.result?.data, reopened.body.result?.data);
  const voidCommand = { action: 'voidAssessment', command: { requestId: '00000000-0000-4000-8000-000000000404', expectedVersion: 3, payload: { id: 'KT001' }, reason: 'Emulator kiểm tra hủy khảo sát' } };
  const voidedAssessment = await call('scoresWrite', voidCommand);
  assert.equal(voidedAssessment.response.status, 200, JSON.stringify(voidedAssessment.body));
  assert.equal((voidedAssessment.body.result?.data as { status: string }).status, 'voided');
  const voidReplay = await call('scoresWrite', voidCommand);
  assert.deepEqual(voidReplay.body.result?.data, voidedAssessment.body.result?.data);
  await testEnv.withSecurityRulesDisabled(async context => {
    const db=context.firestore(),assessment=await getDoc(doc(db,'assessments/KT001')),score=await getDoc(doc(db,'assessments/KT001/scores/HS0001'));
    assert.equal(assessment.data()?.status,'voided');assert.equal(assessment.data()?.voidReason,'Emulator kiểm tra hủy khảo sát');assert.equal(assessment.data()?.scoreCount.missing,0);assert.equal(score.data()?.score,8.5);
  });

  await testEnv.withSecurityRulesDisabled(async context => {
    const db=context.firestore();
    await setDoc(doc(db,'tuitionAccounts/HS0001'),{schemaVersion:1,version:1,studentId:'HS0001',status:'due',outstandingAmount:600000,collectibleCycleCount:1,currentCycleId:'cycle-001',oldestUnpaidCycleId:'cycle-001'});
    await setDoc(doc(db,'tuitionAccounts/HS0001/cycles/cycle-001'),{schemaVersion:1,version:1,studentId:'HS0001',classId:'LOP12A',tuitionMonth:7,tuitionYear:2026,amountDue:600000,status:'due'});
  });
  const paymentWithoutCycle=await call('financeWrite',{action:'savePayment',command:{requestId:'00000000-0000-4000-8000-000000000500',payload:{id:'PT_NO_CYCLE',studentId:'HS0001',classId:'LOP12A',paidDate:'2026-07-05',tuitionMonth:7,tuitionYear:2026,amount:600000,method:'cash'}}});
  assert.notEqual(paymentWithoutCycle.response.status,200);
  const paymentCommand={action:'savePayment',command:{requestId:'00000000-0000-4000-8000-000000000501',payload:{id:'PT001',studentId:'HS0001',classId:'LOP12A',paidDate:'2026-07-05',tuitionMonth:7,tuitionYear:2026,amount:500000,method:'Chuyển khoản',tuitionCycleId:'cycle-001'}}};
  const paymentWrite=await call('financeWrite',paymentCommand);assert.equal(paymentWrite.response.status,200,JSON.stringify(paymentWrite.body));assert.equal((paymentWrite.body.result?.data as {status:string}).status,'confirmed');
  const paymentReplay=await call('financeWrite',paymentCommand);assert.deepEqual(paymentReplay.body.result?.data,paymentWrite.body.result?.data);
  const expenseWrite=await call('financeWrite',{action:'saveExpense',command:{requestId:'00000000-0000-4000-8000-000000000502',payload:{id:'PC001',expenseDate:'2026-07-05',category:'Văn phòng',amount:100000,content:'Giấy in'}}});assert.equal(expenseWrite.response.status,200,JSON.stringify(expenseWrite.body));
  await testEnv.withSecurityRulesDisabled(async context=>{const db=context.firestore(),payment=await getDoc(doc(db,'payments/PT001')),cycle=await getDoc(doc(db,'tuitionAccounts/HS0001/cycles/cycle-001')),account=await getDoc(doc(db,'tuitionAccounts/HS0001')),expense=await getDoc(doc(db,'expenses/PC001'));assert.equal(payment.data()?.method,'bank');assert.equal(payment.data()?.templateVersion,'finance-document-v1');assert.equal(payment.data()?.documentSnapshot?.studentName,'Học sinh Fixture');assert.equal(payment.data()?.documentSnapshot?.classId,'LOP12A');assert.equal(payment.data()?.amount,500000);assert.equal(payment.data()?.documentSnapshot?.amount,500000);assert.equal(cycle.data()?.status,'due');assert.equal(cycle.data()?.paymentId,'PT001');assert.equal(cycle.data()?.actualPaidAmount,500000);assert.equal(account.data()?.outstandingAmount,100000);assert.equal(expense.data()?.status,'confirmed');assert.equal(expense.data()?.templateVersion,'finance-document-v1');assert.equal(expense.data()?.documentSnapshot?.amount,100000);});
  const adminVoidConfirmed=await call('financeWrite',{action:'voidPayment',command:{requestId:'00000000-0000-4000-8000-000000000504',expectedVersion:1,payload:{id:'PT001'},reason:'Admin must not void confirmed'}},renewedAdminData.idToken);
  assert.notEqual(adminVoidConfirmed.response.status,200);
  const voidPaymentCommand={action:'voidPayment',command:{requestId:'00000000-0000-4000-8000-000000000503',expectedVersion:1,payload:{id:'PT001'},reason:'Emulator rollback'}};const voidPayment=await call('financeWrite',voidPaymentCommand);assert.equal(voidPayment.response.status,200,JSON.stringify(voidPayment.body));
  const voidPaymentReplay=await call('financeWrite',voidPaymentCommand);assert.equal(voidPaymentReplay.response.status,200,JSON.stringify(voidPaymentReplay.body));assert.deepEqual(voidPaymentReplay.body.result?.data,voidPayment.body.result?.data);
  await testEnv.withSecurityRulesDisabled(async context=>{const db=context.firestore(),payment=await getDoc(doc(db,'payments/PT001')),cycle=await getDoc(doc(db,'tuitionAccounts/HS0001/cycles/cycle-001')),account=await getDoc(doc(db,'tuitionAccounts/HS0001'));assert.equal(payment.data()?.status,'voided');assert.equal(payment.data()?.version,2);assert.equal(cycle.data()?.actualPaidAmount,0);assert.equal((await getDocs(query(collection(db,'auditLogs'),where('requestId','==',voidPaymentCommand.command.requestId)))).size,1);assert.equal(cycle.data()?.status,'due');assert.equal(account.data()?.outstandingAmount,600000);});
  const adminDraftExpense=await call('financeWrite',{action:'saveExpense',command:{requestId:'00000000-0000-4000-8000-000000000505',payload:{id:'PC_ADMIN_DRAFT',expenseDate:'2026-07-05',category:'Văn phòng',amount:50000,content:'Nháp admin'}}},renewedAdminData.idToken);
  assert.notEqual(adminDraftExpense.response.status,200,JSON.stringify(adminDraftExpense.body));
  const adminRebuildDenied=await call('reportsWrite',{action:'rebuildMonthlySummaries',command:{requestId:'00000000-0000-4000-8000-000000000506',payload:{monthKey:'2026-07'},reason:'Admin must not rebuild'}},renewedAdminData.idToken);
  assert.notEqual(adminRebuildDenied.response.status,200);
  await testEnv.withSecurityRulesDisabled(async context=>{
    await setDoc(doc(context.firestore(),`users/${adminAuthData.localId}`),{role:'admin',status:'active',capabilities:['finance.confirm']});
  });
  const adminConfirmedExpense=await call('financeWrite',{action:'saveExpense',command:{requestId:'00000000-0000-4000-8000-000000000507',payload:{id:'PC_ADMIN_CONFIRMED',expenseDate:'2026-07-05',category:'Văn phòng',amount:200000,content:'Admin được ủy quyền xác nhận'}}},renewedAdminData.idToken);
  assert.equal(adminConfirmedExpense.response.status,200,JSON.stringify(adminConfirmedExpense.body));
  assert.equal((adminConfirmedExpense.body.result?.data as {status:string}).status,'confirmed');
  const currentCyclePayment=await call('financeWrite',{action:'savePayment',command:{requestId:'00000000-0000-4000-8000-000000000508',payload:{id:'PT002',studentId:'HS0001',classId:'LOP12A',paidDate:'2026-07-06',tuitionMonth:7,tuitionYear:2026,amount:600000,method:'cash',tuitionCycleId:'cycle-001'}}});
  assert.equal(currentCyclePayment.response.status,200,JSON.stringify(currentCyclePayment.body));
  const nextCyclePayment=await call('financeWrite',{action:'savePayment',command:{requestId:'00000000-0000-4000-8000-000000000509',payload:{id:'PT003',studentId:'HS0001',classId:'LOP12A',paidDate:'2026-07-06',tuitionMonth:7,tuitionYear:2026,amount:600000,method:'bank',tuitionCycleId:'cycle-002'}}});
  assert.equal(nextCyclePayment.response.status,200,JSON.stringify(nextCyclePayment.body));
  const tooFarFuturePayment=await call('financeWrite',{action:'savePayment',command:{requestId:'00000000-0000-4000-8000-000000000510',payload:{id:'PT004',studentId:'HS0001',classId:'LOP12A',paidDate:'2026-07-06',tuitionMonth:7,tuitionYear:2026,amount:600000,method:'bank',tuitionCycleId:'cycle-003'}}});
  assert.notEqual(tooFarFuturePayment.response.status,200);
  await testEnv.withSecurityRulesDisabled(async context=>{
    const db=context.firestore(),cycle=await getDoc(doc(db,'tuitionAccounts/HS0001/cycles/cycle-002')),draft=await getDoc(doc(db,'expenses/PC_ADMIN_DRAFT'));
    assert.equal(cycle.data()?.status,'paid');assert.equal(cycle.data()?.snapshotVersion,'tuition-cycle-snapshot-v1');assert.equal(cycle.data()?.snapshotProvenance,'exact-cycle-snapshot');assert.equal(cycle.data()?.classSnapshot?.classId,'LOP12A');assert.equal(cycle.data()?.scheduleSnapshot?.targetSessions,8);assert.equal(draft.exists(),false);
  });
  const transferToNewClass=await call('trainingWrite',{action:'transferStudents',command:{requestId:'00000000-0000-4000-8000-000000000511',payload:{studentIds:['HS0001'],targetClassId:'LOP12B',transferDate:'2026-07-07'},reason:'Transfer before prepaid cycle starts'}});
  assert.equal(transferToNewClass.response.status,200,JSON.stringify(transferToNewClass.body));
  const adminAdjustmentDenied=await call('financeWrite',{action:'saveAdjustment',command:{requestId:'00000000-0000-4000-8000-000000000512',payload:{id:'DC_ADMIN_DENIED',paymentId:'PT003',type:'cycle_transfer',targetClassId:'LOP12B',effectiveDate:'2026-07-07'},reason:'Admin cannot transfer'}},renewedAdminData.idToken);
  assert.notEqual(adminAdjustmentDenied.response.status,200);
  const cycleTransfer=await call('financeWrite',{action:'saveAdjustment',command:{requestId:'00000000-0000-4000-8000-000000000513',payload:{id:'DC_TRANSFER_001',paymentId:'PT003',type:'cycle_transfer',targetClassId:'LOP12B',effectiveDate:'2026-07-07'},reason:'Học sinh chuyển sang lớp 12B trước khi cycle bắt đầu'}});
  assert.equal(cycleTransfer.response.status,200,JSON.stringify(cycleTransfer.body));
  assert.equal((cycleTransfer.body.result?.data as {targetCycleId:string}).targetCycleId,'cycle-002-r001');
  const feeAdjustment=await call('financeWrite',{action:'saveAdjustment',command:{requestId:'00000000-0000-4000-8000-000000000514',payload:{id:'DC_FEE_001',paymentId:'PT003',type:'fee_adjustment',direction:'increase',amount:100000,effectiveDate:'2026-07-07'},reason:'Mức phí lớp mới cao hơn 100.000 đồng'}});
  assert.equal(feeAdjustment.response.status,200,JSON.stringify(feeAdjustment.body));
  const refundAdjustment=await call('financeWrite',{action:'saveAdjustment',command:{requestId:'00000000-0000-4000-8000-000000000515',payload:{id:'DC_REFUND_001',paymentId:'PT003',type:'refund',amount:100000,effectiveDate:'2026-07-08'},reason:'Hoàn một phần theo quyết định owner'}});
  assert.equal(refundAdjustment.response.status,200,JSON.stringify(refundAdjustment.body));
  await testEnv.withSecurityRulesDisabled(async context=>{
    const db=context.firestore(),payment=await getDoc(doc(db,'payments/PT003')),source=await getDoc(doc(db,'tuitionAccounts/HS0001/cycles/cycle-002')),target=await getDoc(doc(db,'tuitionAccounts/HS0001/cycles/cycle-002-r001')),adjustment=await getDoc(doc(db,'financeAdjustments/DC_TRANSFER_001'));
    assert.equal(payment.data()?.tuitionCycleId,'cycle-002');assert.equal(payment.data()?.classId,'LOP12A');assert.equal(source.data()?.status,'transferred');assert.equal(target.data()?.classId,'LOP12B');assert.equal(target.data()?.adjustedAmountDue,700000);assert.equal(target.data()?.refundedAmount,100000);assert.equal(adjustment.data()?.paymentSnapshot?.tuitionCycleId,'cycle-002');assert.equal(adjustment.data()?.beforeSnapshot?.classId,'LOP12A');assert.equal(adjustment.data()?.afterSnapshot?.classId,'LOP12B');
  });
  const adminReverseDenied=await call('financeWrite',{action:'reverseAdjustment',command:{requestId:'00000000-0000-4000-8000-000000000516',payload:{id:'DAO_ADMIN_DENIED',adjustmentId:'DC_REFUND_001',effectiveDate:'2026-07-09'},reason:'Admin cannot reverse'}},renewedAdminData.idToken);
  assert.notEqual(adminReverseDenied.response.status,200);
  const reverseRefund=await call('financeWrite',{action:'reverseAdjustment',command:{requestId:'00000000-0000-4000-8000-000000000517',payload:{id:'DAO_REFUND_001',adjustmentId:'DC_REFUND_001',effectiveDate:'2026-07-09'},reason:'Đảo hoàn tiền nhập nhầm'}});
  assert.equal(reverseRefund.response.status,200,JSON.stringify(reverseRefund.body));
  const nonLifoReverse=await call('financeWrite',{action:'reverseAdjustment',command:{requestId:'00000000-0000-4000-8000-000000000518',payload:{id:'DAO_TRANSFER_EARLY',adjustmentId:'DC_TRANSFER_001',effectiveDate:'2026-07-09'},reason:'Must reverse latest active adjustment first'}});
  assert.notEqual(nonLifoReverse.response.status,200);
  const financeReconciliation=await call('financeWrite',{action:'reconcileFinance',command:{requestId:'00000000-0000-4000-8000-000000000519',payload:{id:'DSTS_001'},reason:'T06 emulator reconciliation'}});
  assert.equal(financeReconciliation.response.status,200,JSON.stringify(financeReconciliation.body));
  const tuitionSnapshotWrite=await call('reportsWrite',{action:'rebuildTuitionMonthlySnapshot',command:{requestId:'00000000-0000-4000-8000-000000000520',payload:{monthKey:'2026-07'},reason:'T06 historical tuition snapshot'}});
  assert.equal(tuitionSnapshotWrite.response.status,400,JSON.stringify(tuitionSnapshotWrite.body));
  await testEnv.withSecurityRulesDisabled(async context=>{const db=context.firestore(),original=await getDoc(doc(db,'financeAdjustments/DC_REFUND_001')),reversal=await getDoc(doc(db,'financeAdjustments/DAO_REFUND_001')),target=await getDoc(doc(db,'tuitionAccounts/HS0001/cycles/cycle-002-r001')),snapshot=await getDoc(doc(db,'tuitionMonthlySnapshots/2026-07')),reconciliationDoc=await getDoc(doc(db,'financeReconciliations/DSTS_001'));assert.equal(original.data()?.status,'confirmed');assert.equal(reversal.data()?.type,'reversal');assert.equal(reversal.data()?.reversesAdjustmentId,'DC_REFUND_001');assert.equal(target.data()?.refundedAmount,0);assert.equal(snapshot.exists(),false,'historical snapshot rebuild without as-of ledger must be blocked');assert.ok(reconciliationDoc.exists());});
  const reportCommand={action:'rebuildMonthlySummaries',command:{requestId:'00000000-0000-4000-8000-000000000601',payload:{monthKey:'2026-07'},reason:'Emulator aggregate'}};const reportWrite=await call('reportsWrite',reportCommand);assert.equal(reportWrite.response.status,200,JSON.stringify(reportWrite.body));assert.equal((reportWrite.body.result?.data as {summaryCount:number}).summaryCount,4);const reportReplay=await call('reportsWrite',reportCommand);assert.deepEqual(reportReplay.body.result?.data,reportWrite.body.result?.data);
  const settingsWrite=await call('reportsWrite',{action:'saveAppSettings',command:{requestId:'00000000-0000-4000-8000-000000000602',payload:{defaultTuition:600000,schoolYear:'2026-2027',tuitionDueDay:15}}});assert.equal(settingsWrite.response.status,200,JSON.stringify(settingsWrite.body));
  await testEnv.withSecurityRulesDisabled(async context=>{const db=context.firestore(),financeSummary=await getDoc(doc(db,'monthlySummaries/2026-07-finance')),settings=await getDoc(doc(db,'settings/app'));assert.equal(financeSummary.data()?.paymentCount,2);assert.equal(financeSummary.data()?.paymentTotal,1200000);assert.equal(financeSummary.data()?.expenseTotal,300000);assert.equal(financeSummary.data()?.refundTotal,0);assert.equal(financeSummary.data()?.refundReversalCount,1);assert.equal(settings.data()?.tuitionDueDay,15);});

  const create = await call('rentalCreateSlot', {
    requestId: '00000000-0000-4000-8000-000000000101',
    payload: {
      name: 'Fixture Rental', renterName: 'Fixture Renter', renterPhone: '0900000000',
      startDate: '2026-07-01', endDate: '2027-05-31', pricePlanId: 'standard-90', note: '',
      schedules: [
        { weekday: 2, startTime: '09:15', endTime: '10:45' },
        { weekday: 6, startTime: '09:15', endTime: '10:45' },
      ],
    },
  });
  assert.equal(create.response.status, 200);
  assert.equal(create.body.result?.ok, true);
  const created = create.body.result?.data as { id: string; version: number };
  assert.ok(created.id);
  assert.equal(created.version, 1);

  const replay = await call('rentalCreateSlot', {
    requestId: '00000000-0000-4000-8000-000000000101',
    payload: {
      name: 'Fixture Rental', renterName: 'Fixture Renter', renterPhone: '0900000000',
      startDate: '2026-07-01', endDate: '2027-05-31', pricePlanId: 'standard-90', note: '',
      schedules: [
        { weekday: 2, startTime: '09:15', endTime: '10:45' },
        { weekday: 6, startTime: '09:15', endTime: '10:45' },
      ],
    },
  });
  assert.equal(replay.response.status, 200);
  assert.equal((replay.body.result?.data as { id: string }).id, created.id);

  const rebuild = await call('rentalRebuildPeriods', {
    requestId: '00000000-0000-4000-8000-000000000102', monthKey: '2026-07',
  });
  assert.equal(rebuild.response.status, 200, JSON.stringify(rebuild.body));
  assert.equal((rebuild.body.result?.data as { rebuilt: number }).rebuilt, 1);

  const month = await call('rentalGetMonth', {
    requestId: '00000000-0000-4000-8000-000000000103', monthKey: '2026-07',
  });
  assert.equal(month.response.status, 200);
  const monthData = month.body.result?.data as { periods: Array<{ id: string; version: number; amountDue: number }>; kpis: { amountDue: number } };
  assert.equal(monthData.periods.length, 1);
  assert.equal(monthData.periods[0].amountDue, monthData.kpis.amountDue);

  const collectRequest = {
    requestId: '00000000-0000-4000-8000-000000000104',
    periodId: monthData.periods[0].id, expectedVersion: monthData.periods[0].version,
    paidDate: '2026-07-01', method: 'bank', note: 'Emulator payment',
  };
  const collected = await call('rentalCollectPeriod', collectRequest);
  assert.equal(collected.response.status, 200);
  const collectedData = collected.body.result?.data as { paymentId: string; amount: number };
  assert.ok(collectedData.paymentId);
  assert.equal(collectedData.amount, monthData.periods[0].amountDue);
  const collectedReplay = await call('rentalCollectPeriod', collectRequest);
  assert.equal(collectedReplay.response.status, 200);
  assert.equal((collectedReplay.body.result?.data as { paymentId: string }).paymentId, collectedData.paymentId);

  const monthAfterCollect = await call('rentalGetMonth', {
    requestId: '00000000-0000-4000-8000-000000000106', monthKey: '2026-07',
  });
  assert.equal(monthAfterCollect.response.status, 200);
  const collectedMonthData = monthAfterCollect.body.result?.data as { payments: Array<{ id: string; periodId: string; amount: number; status: string; version: number }> };
  assert.equal(collectedMonthData.payments.length, 1);
  assert.equal(collectedMonthData.payments[0].id, collectedData.paymentId);
  assert.equal(collectedMonthData.payments[0].periodId, monthData.periods[0].id);
  assert.equal(collectedMonthData.payments[0].amount, collectedData.amount);
  assert.equal(collectedMonthData.payments[0].status, 'confirmed');
  assert.equal(collectedMonthData.payments[0].version, 1);

  const voidRequest = {
    requestId: '00000000-0000-4000-8000-000000000107',
    paymentId: collectedData.paymentId,
    expectedVersion: collectedMonthData.payments[0].version,
    reason: 'Emulator controlled void',
  };
  const voided = await call('rentalVoidPayment', voidRequest);
  assert.equal(voided.response.status, 200, JSON.stringify(voided.body));
  const voidedData = voided.body.result?.data as { paymentId: string; status: string; version: number };
  assert.equal(voidedData.paymentId, collectedData.paymentId);
  assert.equal(voidedData.status, 'voided');
  assert.equal(voidedData.version, 2);

  const voidedReplay = await call('rentalVoidPayment', voidRequest);
  assert.equal(voidedReplay.response.status, 200, JSON.stringify(voidedReplay.body));
  assert.deepEqual(voidedReplay.body.result?.data, voided.body.result?.data);

  const monthAfterVoid = await call('rentalGetMonth', {
    requestId: '00000000-0000-4000-8000-000000000108', monthKey: '2026-07',
  });
  assert.equal(monthAfterVoid.response.status, 200);
  const voidedMonthData = monthAfterVoid.body.result?.data as {
    periods: Array<{ amountDue: number; amountPaid: number; balance: number; status: string; paymentId?: string }>;
    payments: Array<{ id: string; status: string; version: number }>;
    kpis: { amountDue: number; amountPaid: number; balance: number };
  };
  assert.equal(voidedMonthData.payments[0].id, collectedData.paymentId);
  assert.equal(voidedMonthData.payments[0].status, 'voided');
  assert.equal(voidedMonthData.payments[0].version, 2);
  assert.equal(voidedMonthData.periods[0].amountPaid, 0);
  assert.equal(voidedMonthData.periods[0].balance, voidedMonthData.periods[0].amountDue);
  assert.equal(voidedMonthData.periods[0].paymentId == null, true);
  assert.equal(voidedMonthData.kpis.amountPaid, 0);
  assert.equal(voidedMonthData.kpis.balance, voidedMonthData.kpis.amountDue);

  const reconciliation = await call('rentalReconcileMonth', {
    requestId: '00000000-0000-4000-8000-000000000105', monthKey: '2026-07',
  });
  assert.equal(reconciliation.response.status, 200);
  assert.equal((reconciliation.body.result?.data as { ok: boolean }).ok, true);

  const unauthenticatedRental = await fetch(`${callableBase}/rentalGetMonth`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { requestId: '00000000-0000-4000-8000-000000000106', monthKey: '2026-07' } }),
  });
  assert.notEqual(unauthenticatedRental.status, 200);

  // Student history is callable-only, with independent class and private grants.
  const studentId = 'HISTORY1';
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  const grant = async (readClasses: string[], writeClasses: string[], privateClasses: string[]) =>
    testEnv.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'studentHistoryGrants', adminAuthData.localId), { readClasses, writeClasses, privateClasses });
    });
  await testEnv.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'students', studentId), { version: 3, goal: 'old', currentClassId: 'Y', note: 'legacy' });
    await setDoc(doc(db, 'enrollments/hx'), { studentId, classId: 'X', startDate: '2020-01-01', endDate: '2020-12-31', status: 'closed' });
    await setDoc(doc(db, 'enrollments/hy'), { studentId, classId: 'Y', startDate: '2021-01-01', status: 'active' });
  });
  const adminToken = renewedAdminData.idToken;
  const attention = 'studentAttentionSettings';
  const initialRules = await call(attention, {action:'read'});
  assert.equal(initialRules.response.status, 200);
  const baseConfig = initialRules.body.result as unknown as {version:number;config:{common:Record<string,Record<string,unknown>>}};
  assert.equal(baseConfig.version, 0);
  assert.equal(Object.keys(baseConfig.config.common).length, 11);
  const setting = {action:'save',version:0,classId:'',rules:baseConfig.config.common};
  assert.equal((await call(attention, setting, adminToken)).response.status, 403);
  assert.equal((await call(attention, setting)).response.status, 200);
  assert.equal((await call(attention, setting)).response.status, 409);
  const override = {action:'save',version:1,classId:'LOP12A',rules:{CC01:{...setting.rules.CC01,value:3}}};
  assert.equal((await call(attention,{...override,rules:{CC01:{...override.rules.CC01,value:-1}}})).response.status,400);
  assert.equal((await call(attention,override)).response.status,200);
  assert.equal(JSON.stringify((await call(attention,{action:'read'},adminToken)).body).includes('LOP12A'),false);
  assert.equal(JSON.stringify((await call(attention,{action:'read'})).body).includes('LOP12A'),true);
  assert.equal((await call(attention,{...override,version:2,rules:{}})).response.status,200);
  await testEnv.withSecurityRulesDisabled(async ctx => {
    assert.equal((await getDoc(doc(ctx.firestore(),'attentionSettings/current/versions/2'))).get('updatedBy'),authData.localId);
    assert.equal((await getDoc(doc(ctx.firestore(),'attentionSettings/current'))).get('version'),3);
  });
  console.log('Attention config access, versioning, validation and override passed');
  {
    const fn='studentAttentionWorkflow'
    const pair={studentId:'FLOW1',classId:'FLOW'}
    const change=async(status:string)=>testEnv.withSecurityRulesDisabled(async ctx=>{
      const store=ctx.firestore()
      await setDoc(doc(store,'students/FLOW1'),{status:'active',name:'Fixture',currentClassId:'FLOW'})
      await setDoc(doc(store,'enrollments/flow'),{...pair,status:'active',startDate:'2021-01-01'})
      for(const n of [1,2]){
        await setDoc(doc(store,'lessonSessions/flow'+n),{classId:'FLOW',businessDate:'2024-01-0'+n,status:'recorded',attendanceState:'complete'})
        await setDoc(doc(store,'lessonSessions/flow'+n+'/attendance/FLOW1'),{...pair,attendanceType:'regular',status:n===1?'absent':status})
      }
    })
    await change('absent')
    const queryBoard={action:'read',candidates:[pair]}
    const board=async(week='')=>{
      const r=await call(fn,{...queryBoard,week})
      assert.equal(r.response.status,200,JSON.stringify(r.body))
      return r.body.result as unknown as {rows:{studentId:string;episodes:{id:string;closed:string;updates:unknown[]}[]}[];adjusted:string[]}
    }
    assert.equal((await call(fn,queryBoard,adminToken)).response.status,403)
    const candidates = Array.from({ length: 575 }, (_, i) => ({ classId: 'FLOW', studentId: 'LIMIT' + i }))
    candidates[499] = pair
    for (const received of [501, 575]) {
      const rejected = await call(fn, { action: 'read', candidates: candidates.slice(0, received) })
      assert.equal(rejected.response.status, 400)
      assert.deepEqual((rejected.body.error as { details: unknown }).details,
        { reason: 'ATTENTION_CANDIDATE_LIMIT', limit: 500, received })
    }
    const atLimit = await call(fn, { action: 'read', candidates: candidates.slice(0, 500) })
    assert.equal(atLimit.response.status, 200, JSON.stringify(atLimit.body))
    assert.ok((atLimit.body.result as unknown as { rows: typeof pair[] }).rows.some(r => r.studentId === pair.studentId))
    console.log('Attention candidate boundary 500 / 501 / 575 passed')
    assert.equal((await board()).rows[0].episodes[0].id,'CC01-1')
    const command={...pair,ids:['CC01-1'],requestId:crypto.randomUUID(),note:'support',action:'student',due:'',assigned:''}
    const save=(patch={},token=renewedAuthData.idToken)=>call(fn,{action:'save',command:{...command,...patch}},token)
    assert.equal((await save({},adminToken)).response.status,403)
    assert.equal((await save({action:'follow',assigned:authData.localId,due:'2020-01-01'})).response.status,400)
    const both=await Promise.all([save(),save({requestId:crypto.randomUUID(),action:'parent'})])
    assert.ok(both.every(r=>r.response.status===200),JSON.stringify(both.map(r=>r.body)))
    assert.equal((await save()).response.status,200)
    assert.equal((await save({note:'changed'})).response.status,409)
    assert.equal((await board()).rows[0].episodes[0].updates.length,2)
    const follow={requestId:crypto.randomUUID(),action:'follow',assigned:authData.localId,due:today}
    assert.equal((await save(follow)).response.status,200)
    await grant(['FLOW'],['FLOW'],[])
    assert.equal((await save({requestId:crypto.randomUUID()},adminToken)).response.status,403)
    await grant([],[],[])
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      const store=ctx.firestore()
      await setDoc(doc(store,'tuitionAccounts/FLOW1/periods/sunday'),{...pair,status:'paid',amountDue:500000,
        balance:0,periodStart:'2024-01-01',periodEndExclusive:'2024-01-07',dueDate:'2024-01-07'})
      await setDoc(doc(store,'payments/monday'),{...pair,tuitionPeriodId:'sunday',status:'confirmed',paidDate:'2024-01-08',amount:500000})
    })
    const close={action:'close',week:'2024-01-01'}
    assert.equal((await call(fn,close,adminToken)).response.status,403)
    for(const created of [true,false]){
      const r=await call(fn,close)
      assert.equal(r.response.status,200,JSON.stringify(r.body))
      assert.equal((r.body.result as unknown as {created:boolean}).created,created)
    }
    const archive=(await board(close.week)).rows.find(row=>row.studentId===pair.studentId)!
    assert.ok(archive.episodes.some(e=>e.id==='HP01-1'),'Monday receipt must not close Sunday debt')
    assert.ok(!(await board()).rows[0].episodes.some(e=>e.id==='HP01-1'))
    await change('present')
    assert.equal((await board()).rows[0].episodes[0].closed,today)
    assert.ok((await board(close.week)).adjusted.includes('FLOW1'))
    await change('absent')
    assert.equal((await board()).rows[0].episodes[1].id,'CC01-2')
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      assert.equal((await getDocs(collection(ctx.firestore(),'studentHistory/FLOW1/events'))).size,3)
      await setDoc(doc(ctx.firestore(),'tuitionAccounts/FLOW1/periods/other'),{...pair,status:'unpaid',amountDue:500000,
        balance:500000,periodStart:'2024-03-01',periodEndExclusive:'2024-04-01',dueDate:'2024-03-10'})
    })
    assert.ok((await board()).rows[0].episodes.some(e=>e.id==='HP01-1'))
    assert.equal((await save({requestId:crypto.randomUUID(),ids:['HP01-1','CC01-2']})).response.status,200)
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      const notes=await getDocs(collection(ctx.firestore(),'studentHistory/FLOW1/events'))
      assert.equal(notes.size,4)
      assert.equal(notes.docs.filter(d=>d.get('financeOnly')&&d.get('attentionIds').length===2).length,1)
    })
    console.log('Attention workflow concurrent writes, replay, grants, closure, recurrence and frozen week passed')
    const report='studentMonthlyDrafts'
    const request={month:'2024-01',studentId:pair.studentId}
    assert.equal((await call(report,request,adminToken)).response.status,403)
    assert.equal((await call(report,{month:'2999-12'})).response.status,400)
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      const store=ctx.firestore()
      await setDoc(doc(store,'studentHistory/FLOW1/events/praise'),{classId:'FLOW',kind:'praise',date:'2024-01-02',evidence:'PROOF-RAW',content:'INTERNAL-NOTE'})
      await setDoc(doc(store,'studentHistory/FLOW1/events/private'),{classId:'FLOW',kind:'private',date:'2024-01-02',content:'INTERNAL-NOTE'})
      await setDoc(doc(store,'enrollments/otherclass'),{studentId:pair.studentId,classId:'HIDDEN',startDate:'2024-01-03',status:'active'})
    })
    await grant(['FLOW'],[],[])
    const fromProfile=await call(report,request,adminToken)
    assert.equal(fromProfile.response.status,200,JSON.stringify(fromProfile.body))
    const summary=await call(report,{month:request.month},adminToken)
    type DraftList={rows:Array<{studentId:string;metrics:Array<{key:string;current:string}>}>}
    const rows=(fromProfile.body.result as unknown as DraftList).rows
    assert.equal(rows.length,1)
    assert.deepEqual((summary.body.result as unknown as DraftList).rows.filter(r=>r.studentId===pair.studentId),rows)
    assert.equal(rows[0].metrics.find(m=>m.key==='attendance')?.current,'0/2')
    assert.equal(rows[0].metrics.find(m=>m.key==='praise')?.current,'1 lần')
    assert.ok(!/PROOF-RAW|INTERNAL-NOTE|HIDDEN|HP01|tuition|support/.test(JSON.stringify(rows)))
    assert.equal(((await call(report,request)).body.result as unknown as DraftList).rows.length,2)
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),'students/MISSINGREG'),{currentClassId:'FLOW',name:'No enrollment',status:'active',startDate:'2024-01-02'})
    })
    const missing=await call(report,{...request,studentId:'MISSINGREG'},adminToken)
    assert.equal((missing.body.result as unknown as {rows:{status:string}[]}).rows[0].status,'Cần xác minh')
    const publication='studentReportAction'
    const getRow=async()=>{
      const res=await call(report,request)
      const row=(res.body.result as unknown as import('../../../functions/src/shared/monthlyDrafts').MonthlyResult).rows.find(r=>r.classId==='FLOW')!
      return {row,ref:{...pair,month:request.month,revision:row.workflow!.revision,fingerprint:row.workflow!.fingerprint}}
    }
    const initial=await getRow()
    const message={comment:'Lời nhắn cá nhân',topics:['Hàm số'],nextMonthPlan:'Ôn tập'}
    const edit={action:'save',ref:initial.ref,requestId:crypto.randomUUID(),message}
    assert.equal((await call(publication,edit,adminToken)).response.status,403)
    const saved=await call(publication,edit)
    assert.equal(saved.response.status,200,JSON.stringify(saved.body))
    assert.equal((await call(publication,{...edit,requestId:crypto.randomUUID()})).response.status,409)
    const approve=async()=>call(publication,{action:'approve',ref:(await getRow()).ref,requestId:crypto.randomUUID()})
    assert.equal((await approve()).response.status,200)
    const approved=await getRow()
    assert.equal(approved.row.status,'Đã duyệt')
    const output={action:'export',refs:[approved.ref]}
    assert.equal((await call(publication,output,adminToken)).response.status,403)
    assert.equal((await call(publication,{...output,action:'batch'},adminToken)).response.status,403)
    const exported=await call(publication,output)
    assert.equal(exported.response.status,200)
    assert.ok(!/proof|INTERNAL-NOTE|workflow|warnings|tuition/.test(JSON.stringify(exported.body)))
    assert.equal((await getRow()).row.status,'Đã duyệt')
    await change('present')
    assert.equal((await call(publication,output)).response.status,409)
    const changed=await getRow()
    assert.equal(changed.row.status,'Cần xem')
    assert.equal(changed.row.workflow?.message.comment,message.comment)
    assert.equal((await approve()).response.status,409)
    assert.equal((await call(publication,{...edit,ref:changed.ref,requestId:crypto.randomUUID()})).response.status,200)
    assert.equal((await approve()).response.status,200)
    const send={action:'send',ref:(await getRow()).ref,channel:'Zalo',date:today,requestId:crypto.randomUUID()}
    assert.equal((await call(publication,{...send,date:'2999-01-01'})).response.status,400)
    for(const res of await Promise.all([call(publication,send),call(publication,send)]))assert.equal(res.response.status,200)
    const sent=await getRow()
    assert.equal(sent.row.status,'Đã gửi')
    assert.equal((await call(publication,{...edit,ref:sent.ref,requestId:crypto.randomUUID(),message:{...message,comment:'Điều chỉnh'}})).response.status,200)
    assert.equal((await approve()).response.status,200)
    const history=await call(publication,{action:'history',...pair,month:request.month})
    const versions=(history.body.result as unknown as import('../../../functions/src/shared/monthlyPublication').ReportResponse).sheets
    assert.equal(versions.length,3)
    assert.equal(versions[0].previous,2)
    assert.equal(versions[0].comment,'Điều chỉnh')
    assert.equal(versions[1].comment,message.comment)
    assert.equal(versions.filter(v=>v.sent).length,1)
    assert.equal((await call(publication,{action:'batch',refs:[(await getRow()).ref]})).response.status,200)
    const timeline=await call('studentHistory',{action:'read',studentId:pair.studentId})
    assert.equal((timeline.body.result as unknown as {reports:unknown[]}).reports.length,1)
    console.log('Monthly publication, stale source, permissions, export, replay, corrections and timeline passed')
    const runFn='studentMonthlyRun'
    await grant(['FLOW'],[],[])
    const adminStatus=await call(runFn,{action:'status',month:'2024-01'},adminToken)
    assert.equal(adminStatus.response.status,200)
    assert.equal((adminStatus.body.result as unknown as {canGenerate:boolean}).canGenerate,false)
    assert.equal((await call(runFn,{action:'generate',month:'2024-01',trigger:'backfill',requestId:crypto.randomUUID()},adminToken)).response.status,403)
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),`studentHistoryGrants/${adminAuthData.localId}`),{
        readClasses:['FLOW'],writeClasses:[],privateClasses:[],generateReportClasses:['FLOW'],
      })
    })
    assert.equal((await call(runFn,{action:'generate',month:'2024-01',classId:'HIDDEN',trigger:'backfill',requestId:crypto.randomUUID()},adminToken)).response.status,403)
    assert.equal((await call(runFn,{action:'generate',month:'2999-12',trigger:'manual',requestId:crypto.randomUUID()})).response.status,400)
    const runReqId=crypto.randomUUID()
    const runBackfill=await call(runFn,{action:'generate',month:'2024-01',classId:'FLOW',trigger:'backfill',requestId:runReqId},adminToken)
    assert.equal(runBackfill.response.status,200,JSON.stringify(runBackfill.body))
    assert.equal((runBackfill.body.result as unknown as {status:string}).status,'completed')
    const replayRun=await call(runFn,{action:'generate',month:'2024-01',classId:'FLOW',trigger:'backfill',requestId:runReqId},adminToken)
    assert.equal(replayRun.response.status,200)
    assert.equal((replayRun.body.result as unknown as {runId:string}).runId,(runBackfill.body.result as unknown as {runId:string}).runId)
    const rerunBackfill=await call(runFn,{action:'generate',month:'2024-01',classId:'FLOW',trigger:'manual',requestId:crypto.randomUUID()},adminToken)
    assert.equal(rerunBackfill.response.status,200)
    assert.equal((rerunBackfill.body.result as unknown as {counts:{created:number;preserved:number}}).counts.created,0)
    assert.equal((rerunBackfill.body.result as unknown as {counts:{preserved:number}}).counts.preserved,1)
    assert.equal(((await call(publication,{action:'history',...pair,month:request.month})).body.result as unknown as {sheets:unknown[]}).sheets.length,3)
    assert.ok(((await call(report,{month:request.month})).body.result as unknown as {runState?:unknown}).runState)
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),'monthlyReportRuns/2024-01'),{lock:{runId:'active',leaseUntil:Date.now()+60000}},{merge:true})
    })
    assert.equal((await call(runFn,{action:'generate',month:'2024-01',trigger:'manual',requestId:crypto.randomUUID()})).response.status,409)
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),'monthlyReportRuns/2024-01'),{lock:null},{merge:true})
      await setDoc(doc(ctx.firestore(),`users/${adminAuthData.localId}`),{status:'disabled'},{merge:true})
    })
    assert.equal((await call(runFn,{action:'generate',month:'2024-01',classId:'FLOW',trigger:'manual',requestId:crypto.randomUUID()},adminToken)).response.status,403)
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),`users/${adminAuthData.localId}`),{status:'active'},{merge:true})
      await setDoc(doc(ctx.firestore(),'settings/backendRouting'),{globalWriteLocked:true},{merge:true})
    })
    const lockedRun=await call(runFn,{action:'generate',month:'2024-01',trigger:'manual',requestId:crypto.randomUUID()})
    assert.equal(lockedRun.response.status,400)
    assert.equal((lockedRun.body as {error?:{status?:string}}).error?.status,'FAILED_PRECONDITION')
    await testEnv.withSecurityRulesDisabled(async ctx=>{
      await setDoc(doc(ctx.firestore(),'settings/backendRouting'),{globalWriteLocked:false},{merge:true})
    })
    console.log('Monthly automation callable, permissions, replay, lock & write-lock checks passed')
    await grant([],[],[])
    console.log('Monthly profiles, reports parity, class scope, praise and privacy passed')
  }
  const add = (payload: Record<string, unknown>, token = renewedAuthData.idToken, requestId = crypto.randomUUID()) =>
    call('studentHistory', { action: 'add', studentId, command: { requestId, expectedVersion: 3, payload: {
      date: today, classId: 'Y', kind: 'comment', content: 'note', ...payload,
    } } }, token);
  const read = async (token = renewedAuthData.idToken) => {
    const r = await call('studentHistory', { studentId, action: 'read' }, token);
    assert.equal(r.response.status, 200, JSON.stringify(r.body));
    return (r.body.result as unknown as { entries: { content: string; previous: string }[] }).entries;
  };
  assert.equal((await add({}, adminToken)).response.status, 403);
  assert.equal((await add({ kind: 'praise' })).response.status, 400);
  assert.equal((await add({ kind: 'contact' })).response.status, 400);
  assert.equal((await add({ classId: 'X' })).response.status, 403);
  assert.equal((await add({ classId: 'X', date: '2020-11-02', content: 'past' })).response.status, 200);
  assert.equal((await add({ kind: 'private', content: 'secret' })).response.status, 200);
  await grant(['Y'], [], []);
  assert.deepEqual(await read(adminToken), []);
  assert.equal((await add({}, adminToken)).response.status, 403);
  await grant(['Y'], ['Y'], []);
  assert.equal((await add({ kind: 'private' }, adminToken)).response.status, 403);
  const requestId = crypto.randomUUID();
  const praise = { kind: 'praise', content: 'progress', evidence: 'Test 1' };
  for (const result of await Promise.all([add(praise, adminToken, requestId), add(praise, adminToken, requestId)])) {
    assert.equal(result.response.status, 200, JSON.stringify(result.body));
  }
  assert.equal((await add({}, adminToken, requestId)).response.status, 409);
  assert.deepEqual((await read(adminToken)).map(e => e.content), ['progress']);
  await grant(['Y'], ['Y'], ['Y']);
  assert.equal((await read(adminToken)).length, 2);
  assert.equal((await add({ kind: 'goal', content: 'new' })).response.status, 200);
  assert.notEqual((await add({ kind: 'goal', content: 'conflict' })).response.status, 200);
  assert.equal((await read()).find(e => e.content === 'new')?.previous, 'old');
  await grant([], [], []);
  assert.deepEqual(await read(adminToken), []);
  assert.equal((await add(praise, adminToken, requestId)).response.status, 403);
  const editGoal = (token: string) => call('trainingWrite', { action: 'saveStudent', command: {
    requestId: crypto.randomUUID(), expectedVersion: 4, payload: { id: studentId, name: 'Fixture',
      classId: 'Y', goal: 'updated', notes: 'legacy', startDate: '2020-01-01', status: 'active' },
  } }, token);
  assert.equal((await editGoal(adminToken)).response.status, 403);
  const edited = await editGoal(renewedAuthData.idToken);
  assert.equal(edited.response.status, 200, JSON.stringify(edited.body));
  assert.equal((await read()).find(e => e.content === 'updated')?.previous, 'new');
  await testEnv.withSecurityRulesDisabled(async ctx => {
    const snap = await getDoc(doc(ctx.firestore(), 'students', studentId));
    assert.equal(snap.get('goal'), 'updated');
    assert.equal(snap.get('version'), 5);
    assert.equal(snap.get('note'), 'legacy');
    await setDoc(doc(ctx.firestore(), 'settings/backendRouting'), { globalWriteLocked: true }, { merge: true });
  });
  assert.notEqual((await add({})).response.status, 200);
  console.log('Student history permissions, replay and goal versions passed');
} finally {
  await testEnv.clearFirestore();
  await testEnv.cleanup();
}

console.log('firebase functions emulator integration tests ok');
