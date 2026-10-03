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
  assert.equal(adminDraftExpense.response.status,200,JSON.stringify(adminDraftExpense.body));
  assert.equal((adminDraftExpense.body.result?.data as {status:string}).status,'draft');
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
    assert.equal(cycle.data()?.status,'paid');assert.equal(cycle.data()?.snapshotVersion,'tuition-cycle-snapshot-v1');assert.equal(cycle.data()?.snapshotProvenance,'exact-cycle-snapshot');assert.equal(cycle.data()?.classSnapshot?.classId,'LOP12A');assert.equal(cycle.data()?.scheduleSnapshot?.targetSessions,8);assert.equal(draft.data()?.status,'draft');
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
  assert.equal(tuitionSnapshotWrite.response.status,200,JSON.stringify(tuitionSnapshotWrite.body));
  await testEnv.withSecurityRulesDisabled(async context=>{const db=context.firestore(),original=await getDoc(doc(db,'financeAdjustments/DC_REFUND_001')),reversal=await getDoc(doc(db,'financeAdjustments/DAO_REFUND_001')),target=await getDoc(doc(db,'tuitionAccounts/HS0001/cycles/cycle-002-r001')),snapshot=await getDoc(doc(db,'tuitionMonthlySnapshots/2026-07')),reconciliationDoc=await getDoc(doc(db,'financeReconciliations/DSTS_001'));assert.equal(original.data()?.status,'confirmed');assert.equal(reversal.data()?.type,'reversal');assert.equal(reversal.data()?.reversesAdjustmentId,'DC_REFUND_001');assert.equal(target.data()?.refundedAmount,0);assert.equal(snapshot.data()?.domain,'tuition_debt');assert.equal(snapshot.data()?.quality,'exact');assert.ok(snapshot.data()?.rows.every((row:{snapshotVersion:string;targetSessions:number})=>row.snapshotVersion==='tuition-cycle-snapshot-v1'&&row.targetSessions===8));assert.ok(reconciliationDoc.exists());});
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
} finally {
  await testEnv.clearFirestore();
  await testEnv.cleanup();
}

console.log('firebase functions emulator integration tests ok');
