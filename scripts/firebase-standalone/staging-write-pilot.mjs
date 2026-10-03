import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { executeTrainingWrite } = require('./lib/training/service.js');
const { executeOperationsWrite } = require('./lib/operations/service.js');
const { executeScoresWrite } = require('./lib/scores/service.js');
const { executeFinanceWrite } = require('./lib/finance/service.js');
const { executeReportsWrite } = require('./lib/reports/service.js');
const {
  collectRentalPeriod,
  createRentalSlot,
  getRentalMonth,
  rebuildRentalPeriods,
  reconcileRentalMonth,
  voidRentalPayment,
} = require('./lib/rental/service.js');

const args = process.argv.slice(2);
const arg = name => {
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '') : '';
};
if (arg('--approval') !== 'CONFIRM-STAGING-S6-REVERSIBLE-PILOT') {
  throw new Error('S6 pilot can approval chinh xac.');
}
const projectId = 'ltnk-staging-20260715';
if (process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Staging S6 must not use an emulator.');
const actor = {
  uid: 'standalone-pilot-s6', role: 'owner',
  capabilities: [
    'finance.view', 'finance.create', 'finance.confirm', 'finance.void',
    'finance.adjust', 'finance.transfer', 'finance.refund', 'finance.reconcile',
    'reports.view', 'reports.rebuild', 'settings.manage', 'data.migrate', 'users.manage',
  ],
};
const monthKey = '2026-07';
const requestIds = {
  teacher: '60000000-0000-4000-8000-000000000001',
  class: '60000000-0000-4000-8000-000000000002',
  student: '60000000-0000-4000-8000-000000000003',
  transfer: '60000000-0000-4000-8000-000000000004',
  lesson: '60000000-0000-4000-8000-000000000005',
  assessment: '60000000-0000-4000-8000-000000000006',
  scores: '60000000-0000-4000-8000-000000000007',
  reopenAssessment: '60000000-0000-4000-8000-000000000008',
  voidAssessment: '60000000-0000-4000-8000-000000000020',
  payment: '60000000-0000-4000-8000-000000000009',
  voidPayment: '60000000-0000-4000-8000-000000000010',
  expense: '60000000-0000-4000-8000-000000000011',
  voidExpense: '60000000-0000-4000-8000-000000000012',
  reports: '60000000-0000-4000-8000-000000000013',
  rentalCreate: '60000000-0000-4000-8000-000000000014',
  rentalRebuild: '60000000-0000-4000-8000-000000000015',
  rentalCollect: '60000000-0000-4000-8000-000000000016',
  rentalVoid: '60000000-0000-4000-8000-000000000017',
  rentalReconcile: '60000000-0000-4000-8000-000000000018',
};
const command = (requestId, payload, expectedVersion, reason) => ({
  command: {
    requestId,
    payload,
    ...(expectedVersion == null ? {} : { expectedVersion }),
    ...(reason ? { reason } : {}),
  },
});
const app = initializeApp({ credential: applicationDefault(), projectId });
const db = getFirestore(app);
const summaryPaths = [
  `${monthKey}-training`, `${monthKey}-operations`, `${monthKey}-finance`,
  `${monthKey}-scores`, `rental_${monthKey}`,
].map(id => `monthlySummaries/${id}`);
const summaryBefore = new Map();
let rentalSlotId = '';
let rentalPaymentId = '';
let rentalPeriodId = '';
let runError = null;
const results = {};
const replayEqual = (left, right) => left !== undefined && right !== undefined && JSON.stringify(left) === JSON.stringify(right);

async function counts() {
  const names = ['students', 'teachers', 'classes', 'enrollments', 'lessonSessions', 'assessments', 'payments', 'expenses', 'rentalSlots', 'rentalPeriods', 'rentalPayments'];
  return Object.fromEntries(await Promise.all(names.map(async name => {
    const snapshot = await db.collection(name).count().get();
    return [name, Number(snapshot.data().count || 0)];
  })));
}

async function deleteQuery(query, batchSize = 300) {
  const snapshot = await query.get();
  for (let offset = 0; offset < snapshot.docs.length; offset += batchSize) {
    const batch = db.batch();
    snapshot.docs.slice(offset, offset + batchSize).forEach(document => batch.delete(document.ref));
    await batch.commit();
  }
  return snapshot.size;
}

// A reversible pilot must never overwrite or clean up preexisting fixture IDs.
const reservedPaths = ['students/S6STUDENT','teachers/S6TEACHER','classes/S6CLASS','lessonSessions/S6LESSON','assessments/S6ASSESS','payments/S6PAY','expenses/S6EXP','tuitionAccounts/S6STUDENT'];
for (const path of [...reservedPaths,...Object.values(requestIds).map(id => `idempotencyKeys/${id}`)]) {
  if ((await db.doc(path).get()).exists) throw new Error(`S6 reserved target already exists: ${path}`);
}
for (const path of ['tuitionAccounts/S6STUDENT/cycles','tuitionAccounts/S6STUDENT/periods','lessonSessions/S6LESSON/attendance','assessments/S6ASSESS/scores']) {
  if (!(await db.collection(path).limit(1).get()).empty) throw new Error(`S6 orphan fixture already exists: ${path}`);
}
if (!(await db.collection('auditLogs').where('actorUid','==',actor.uid).limit(1).get()).empty) throw new Error('Preexisting S6 actor audit must be preserved.');
const beforeCounts = await counts();
try {
  const routing = (await db.doc('settings/backendRouting').get()).data() || {};
  const domains = ['training', 'enrollment', 'operations', 'scores', 'finance', 'reports', 'rental'];
  if (routing.globalWriteLocked !== false || !domains.every(domain => routing.domains?.[domain]?.writesEnabled === true)) {
    throw new Error('S6 pilot can routing write mo cho 7 domain.');
  }
  for (const path of summaryPaths) {
    const snapshot = await db.doc(path).get();
    summaryBefore.set(path, { exists: snapshot.exists, data: snapshot.data() });
  }

  results.teacher = await executeTrainingWrite(db, actor, {
    action: 'saveTeacher',
    ...command(requestIds.teacher, { id: 'S6TEACHER', name: 'S6 Pilot Teacher', status: 'active' }),
  });
  results.class = await executeTrainingWrite(db, actor, {
    action: 'saveClass',
    ...command(requestIds.class, {
      id: 'S6CLASS', name: 'S6 Pilot Class', teacherId: 'S6TEACHER',
      defaultTuition: 600000, schedule: [{ weekday: 1, startTime: '00:00', endTime: '01:30' }],
    }),
  });
  results.student = await executeTrainingWrite(db, actor, {
    action: 'saveStudent',
    ...command(requestIds.student, { id: 'S6STUDENT', name: 'S6 Pilot Student', startDate: '2026-07-01', status: 'active' }),
  });
  results.transfer = await executeTrainingWrite(db, actor, {
    action: 'transferStudents',
    ...command(requestIds.transfer, { studentIds: ['S6STUDENT'], targetClassId: 'S6CLASS', transferDate: '2026-07-02' }, undefined, 'S6 reversible pilot'),
  });

  const lessonInput = {
    action: 'saveLesson',
    ...command(requestIds.lesson, {
      id: 'S6LESSON', classId: 'S6CLASS', teacherId: 'S6TEACHER',
      businessDate: '2026-07-03', startTime: '00:00', content: 'S6 pilot',
      attendanceList: [{ studentId: 'S6STUDENT', status: 'present' }],
    }),
  };
  results.lesson = await executeOperationsWrite(db, actor, lessonInput);
  results.lessonReplay = await executeOperationsWrite(db, actor, lessonInput);

  results.assessment = await executeScoresWrite(db, actor, {
    action: 'saveAssessment',
    ...command(requestIds.assessment, {
      id: 'S6ASSESS', title: 'S6 Pilot Assessment', classId: 'S6CLASS',
      assessmentDate: '2026-07-04', scale: 10, weight: 1, rosterStudentIds: ['S6STUDENT'],
    }),
  });
  const scoreInput = {
    action: 'saveScores',
    ...command(requestIds.scores, {
      assessmentId: 'S6ASSESS',
      entries: [{ studentId: 'S6STUDENT', status: 'scored', score: 8 }],
      finalize: true,
    }, 1),
  };
  results.scores = await executeScoresWrite(db, actor, scoreInput);
  results.scoresReplay = await executeScoresWrite(db, actor, scoreInput);
  results.reopenAssessment = await executeScoresWrite(db, actor, {
    action: 'reopenAssessment',
    ...command(requestIds.reopenAssessment, { id: 'S6ASSESS' }, 2, 'S6 lifecycle pilot'),
  });
  results.voidAssessment = await executeScoresWrite(db, actor, {
    action: 'voidAssessment',
    ...command(requestIds.voidAssessment, { id: 'S6ASSESS' }, 3, 'S6 cleanup'),
  });

  const paymentInput = {
    action: 'savePayment',
    ...command(requestIds.payment, {
      id: 'S6PAY', studentId: 'S6STUDENT', classId: 'S6CLASS', tuitionCycleId: 'cycle-001', paidDate: '2026-07-05',
      tuitionMonth: 7, tuitionYear: 2026, amount: 1000, method: 'bank', note: 'S6 pilot',
    }),
  };
  await db.doc('tuitionAccounts/S6STUDENT/cycles/cycle-001').set({
    schemaVersion: 1, version: 1, studentId: 'S6STUDENT', classId: 'S6CLASS',
    tuitionMonth: 7, tuitionYear: 2026, target: 4, collectionThreshold: 2,
    amountDue: 600000, status: 'due', actualPaidAmount: 0,
  });
  results.payment = await executeFinanceWrite(db, actor, paymentInput);
  results.paymentReplay = await executeFinanceWrite(db, actor, paymentInput);
  results.voidPayment = await executeFinanceWrite(db, actor, {
    action: 'voidPayment',
    ...command(requestIds.voidPayment, { id: 'S6PAY' }, 1, 'S6 cleanup'),
  });
  results.expense = await executeFinanceWrite(db, actor, {
    action: 'saveExpense',
    ...command(requestIds.expense, { id: 'S6EXP', expenseDate: '2026-07-05', category: 'S6 Pilot', amount: 1000, content: 'S6 pilot' }),
  });
  results.voidExpense = await executeFinanceWrite(db, actor, {
    action: 'voidExpense',
    ...command(requestIds.voidExpense, { id: 'S6EXP' }, 1, 'S6 cleanup'),
  });

  const reportsInput = {
    action: 'rebuildMonthlySummaries',
    ...command(requestIds.reports, { monthKey }, undefined, 'S6 pilot rebuild'),
  };
  results.reports = await executeReportsWrite(db, actor, reportsInput);
  results.reportsReplay = await executeReportsWrite(db, actor, reportsInput);

  const pricePlan = await db.collection('rentalPricePlans').where('status', '==', 'active').limit(1).get();
  if (pricePlan.empty) throw new Error('Khong co rental price plan active.');
  const rentalCreateInput = {
    requestId: requestIds.rentalCreate,
    payload: {
      name: 'S6 Pilot Rental', renterName: 'S6 Pilot', renterPhone: '0900000000',
      startDate: '2026-07-01', endDate: '2026-07-31', pricePlanId: pricePlan.docs[0].id,
      note: 'S6 reversible pilot',
      schedules: [
        { weekday: 1, startTime: '00:00', endTime: '01:30' },
        { weekday: 3, startTime: '00:00', endTime: '01:30' },
      ],
    },
  };
  results.rentalCreate = await createRentalSlot(db, actor, rentalCreateInput);
  results.rentalCreateReplay = await createRentalSlot(db, actor, rentalCreateInput);
  rentalSlotId = String(results.rentalCreate.id || '');
  results.rentalRebuild = await rebuildRentalPeriods(db, actor, {
    requestId: requestIds.rentalRebuild, monthKey, slotId: rentalSlotId,
  });
  const rentalMonth = await getRentalMonth(db, { requestId: '60000000-0000-4000-8000-000000000019', monthKey });
  const pilotPeriod = rentalMonth.periods.find(period => period.slotId === rentalSlotId);
  if (!pilotPeriod) throw new Error('Khong tao duoc rental period pilot.');
  rentalPeriodId = pilotPeriod.id;
  results.rentalCollect = await collectRentalPeriod(db, actor, {
    requestId: requestIds.rentalCollect, periodId: pilotPeriod.id, expectedVersion: pilotPeriod.version,
    paidDate: '2026-07-05', method: 'bank', note: 'S6 pilot',
  });
  rentalPaymentId = String(results.rentalCollect.paymentId || '');
  results.rentalVoid = await voidRentalPayment(db, actor, {
    requestId: requestIds.rentalVoid, paymentId: rentalPaymentId, expectedVersion: 1, reason: 'S6 controlled cleanup',
  });
  results.rentalReconcile = await reconcileRentalMonth(db, {
    requestId: requestIds.rentalReconcile, monthKey,
  });
} catch (error) {
  runError = error;
} finally {
  const paths = [
    'students/S6STUDENT', 'teachers/S6TEACHER', 'classes/S6CLASS',
    'lessonSessions/S6LESSON', 'assessments/S6ASSESS',
    'payments/S6PAY', 'expenses/S6EXP',
    'tuitionAccounts/S6STUDENT/cycles/cycle-001', 'tuitionAccounts/S6STUDENT',
    ...(rentalSlotId ? [`rentalSlots/${rentalSlotId}`] : []),
    ...(rentalPeriodId ? [`rentalPeriods/${rentalPeriodId}`] : []),
    ...(rentalPaymentId ? [`rentalPayments/${rentalPaymentId}`] : []),
  ];
  await deleteQuery(db.collection('enrollments').where('studentId', '==', 'S6STUDENT'));
  await deleteQuery(db.collection('lessonSessions/S6LESSON/attendance'));
  await deleteQuery(db.collection('assessments/S6ASSESS/scores'));
  if (rentalSlotId) await deleteQuery(db.collection(`rentalSlots/${rentalSlotId}/scheduleRules`));
  if (rentalPaymentId) await deleteQuery(db.collection('uniqueKeys').where('entityId', '==', rentalPaymentId));
  const cleanup = db.batch();
  paths.forEach(path => cleanup.delete(db.doc(path)));
  Object.values(requestIds).forEach(id => cleanup.delete(db.doc(`idempotencyKeys/${id}`)));
  for (const [path, baseline] of summaryBefore) {
    if (baseline.exists) cleanup.set(db.doc(path), baseline.data);
    else cleanup.delete(db.doc(path));
  }
  await cleanup.commit();
  await deleteQuery(db.collection('auditLogs').where('actorUid', '==', actor.uid));
}

const afterCounts = await counts();
const rentalFixture = Boolean(
  results.rentalCreate?.id
  && results.rentalCreateReplay?.id
  && results.rentalCreate.id === results.rentalCreateReplay.id
  && results.rentalRebuild?.rebuilt === 1
  && results.rentalCollect?.status === 'confirmed'
  && results.rentalVoid?.status === 'voided',
);
const checks = {
  noRunError: runError == null,
  coreCountsRestored: Object.keys(beforeCounts).every(key => beforeCounts[key] === afterCounts[key]),
  lessonReplay: replayEqual(results.lesson, results.lessonReplay),
  scoresReplay: replayEqual(results.scores, results.scoresReplay),
  paymentReplay: replayEqual(results.payment, results.paymentReplay),
  reportsReplay: replayEqual(results.reports, results.reportsReplay),
  rentalReplay: Boolean(results.rentalCreate?.id && results.rentalCreateReplay?.id && results.rentalCreate.id === results.rentalCreateReplay.id),
  rentalFixture,
  rentalReconciled: results.rentalReconcile?.ok === true,
  voidsCompleted: results.voidAssessment?.status === 'voided'
    && results.voidPayment?.status === 'voided'
    && results.voidExpense?.status === 'voided'
    && results.rentalVoid?.status === 'voided',
};
const report = {
  contractVersion: 'firebase-standalone-s6-write-pilot-v1',
  environment: 'staging',
  projectId,
  pilotId: 's6-reversible-20260726',
  completedAt: new Date().toISOString(),
  beforeCounts,
  afterCounts,
  results: Object.fromEntries(Object.entries(results).map(([key, value]) => [key, value])),
  preexistingRentalIssues: Array.isArray(results.rentalReconcile?.issues)
    ? results.rentalReconcile.issues.filter(issue => !String(issue.periodId || '').startsWith(`${results.rentalCreate?.id}_`))
    : [],
  cleanupCompleted: true,
  checks,
  verified: Object.values(checks).every(Boolean),
  error: runError instanceof Error ? runError.message : null,
  errorStack: runError instanceof Error ? runError.stack : null,
};
const output = resolve(arg('--report') || 'output/standalone/s6-write-pilot-staging.json');
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ output, checks, verified: report.verified, error: report.error }));
await deleteApp(app);
if (!report.verified) process.exitCode = 3;
