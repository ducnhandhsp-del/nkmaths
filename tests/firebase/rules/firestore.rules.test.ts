import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, documentId, getDoc, getDocs, getDocsFromServer, limit, orderBy, query, setDoc, startAfter, updateDoc } from 'firebase/firestore';

const projectId = 'demo-nk-local';
const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: {
    host: '127.0.0.1',
    port: 8080,
    rules: readFileSync('firestore.rules', 'utf8'),
  },
});

try {
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/owner-1'), { role: 'owner', status: 'active' });
    await setDoc(doc(db, 'users/admin-1'), { role: 'admin', status: 'active' });
    await setDoc(doc(db, 'users/disabled-1'), { role: 'admin', status: 'disabled' });
    await setDoc(doc(db, 'students/HS001'), { name: 'Fixture Student' });
    await setDoc(doc(db, 'lessonSessions/L1/attendance/HS001'), { status: 'present' });
    await setDoc(doc(db, 'teachers/T1'), { name: 'Fixture Teacher' });
    await setDoc(doc(db, 'leaveRequests/LEAVE-1'), { studentId: 'HS001', status: 'pending' });
    await setDoc(doc(db, 'assessments/KT001'), { title: 'Fixture Assessment', status: 'finalized' });
    await setDoc(doc(db, 'assessments/KT001/scores/HS001'), { studentId: 'HS001', status: 'scored', score: 8 });
    await setDoc(doc(db, 'tuitionAccounts/HS001'), { studentId: 'HS001', status: 'due' });
    await setDoc(doc(db, 'tuitionAccounts/HS001/cycles/cycle-001'), { studentId: 'HS001', status: 'due' });
    await setDoc(doc(db, 'tuitionAccounts/HS001/periods/period-2026-07-15'), { status: 'waived', amountDue: 0, version: 2 });
    await Promise.all(Array.from({ length: 101 }, (_, index) => setDoc(
      doc(db, 'tuitionAccounts/HS001/periods/period-2026-07-15/adjustments', String(index).padStart(6, '0')),
      { version: index + 1, amountDue: 0 },
    )));
    await setDoc(doc(db, 'payments/PT001'), { studentId: 'HS001', amount: 600000, status: 'confirmed' });
    await setDoc(doc(db, 'expenses/PC001'), { amount: 100000, status: 'confirmed' });
    await setDoc(doc(db, 'financeAdjustments/DC001'), { paymentId: 'PT001', type: 'refund', amount: 100000, status: 'confirmed' });
    await setDoc(doc(db, 'financeReconciliations/DS001'), { status: 'balanced', issueCount: 0 });
    await setDoc(doc(db, 'tuitionMonthlySnapshots/2026-07'), { domain: 'tuition_debt', monthKey: '2026-07', quality: 'exact' });
    await setDoc(doc(db, 'monthlySummaries/finance_2026-07'), { domain: 'finance', monthKey: '2026-07' });
    await setDoc(doc(db, 'settings/backendRouting'), { globalWriteLocked: true });
    await setDoc(doc(db, 'monthlySummaries/rental_2026-07'), { domain: 'rental', monthKey: '2026-07' });
    await setDoc(doc(db, 'rentalSlots/SLOT-1'), { name: 'Fixture Slot' });
    await setDoc(doc(db, 'rentalSlots/SLOT-1/scheduleRules/RULE-1'), { weekday: 2 });
    await setDoc(doc(db, 'rentalPeriods/SLOT-1_2026-07'), { monthKey: '2026-07' });
    await setDoc(doc(db, 'rentalPayments/PAYMENT-1'), { monthKey: '2026-07' });
    await setDoc(doc(db, 'rentalPricePlans/standard-90'), { unitPrice: 60000, status: 'active' });
    await setDoc(doc(db, 'portalSnapshots/HS001'), { status: 'fresh' });
    await setDoc(doc(db, 'rentalPrivateProfiles/PROFILE-1'), { legalName: 'Restricted' });
  });

  const ownerDb = testEnv.authenticatedContext('owner-1', { role: 'owner', appAccess: true }).firestore();
  const adminDb = testEnv.authenticatedContext('admin-1', { role: 'admin', appAccess: true }).firestore();
  const disabledDb = testEnv.authenticatedContext('disabled-1', { role: 'admin', appAccess: true }).firestore();
  const missingClaimsDb = testEnv.authenticatedContext('owner-1').firestore();
  const mismatchedClaimsDb = testEnv.authenticatedContext('owner-1', { role: 'admin', appAccess: true }).firestore();
  const anonymousDb = testEnv.unauthenticatedContext().firestore();

  await assertSucceeds(getDoc(doc(ownerDb, 'students/HS001')));
  for (const path of ['rentalSlots/SLOT-1', 'rentalSlots/SLOT-1/scheduleRules/RULE-1', 'rentalPeriods/SLOT-1_2026-07',
    'rentalPayments/PAYMENT-1', 'monthlySummaries/rental_2026-07']) {
    for (const client of [anonymousDb, disabledDb, missingClaimsDb, mismatchedClaimsDb]) {
      await assertFails(getDoc(doc(client, path)));
    }
    await assertFails(deleteDoc(doc(adminDb, path)));
    assert.equal((await assertSucceeds(getDoc(doc(ownerDb, path)))).exists(), true);
  }
  await assertSucceeds(getDoc(doc(adminDb, 'rentalSlots/SLOT-1')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'rentalSlots'), limit(20))));
  await assertFails(getDocs(query(collection(adminDb, 'rentalSlots'), limit(21))));
  await assertSucceeds(getDocs(query(collection(adminDb, 'rentalSlots/SLOT-1/scheduleRules'), limit(20))));
  await assertSucceeds(getDocs(query(collection(adminDb, 'rentalPeriods'), limit(20))));
  await assertSucceeds(getDocs(query(collection(adminDb, 'rentalPayments'), limit(100))));
  await assertSucceeds(getDocs(query(collection(adminDb, 'rentalPricePlans'), limit(10))));
  await assertFails(setDoc(doc(adminDb, 'rentalSlots/SLOT-2'), { name: 'Denied' }));
  await assertFails(setDoc(doc(adminDb, 'rentalPayments/PAYMENT-2'), { amount: 1 }));
  await assertFails(setDoc(doc(adminDb, 'rentalPricePlans/custom'), { unitPrice: 1 }));
  await assertSucceeds(getDocs(query(collection(adminDb, 'students'), limit(100))));
  await assertSucceeds(getDoc(doc(adminDb, 'leaveRequests/LEAVE-1')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'leaveRequests'), limit(100))));
  await assertFails(getDocs(collection(adminDb, 'leaveRequests')));
  await assertFails(setDoc(doc(adminDb, 'leaveRequests/LEAVE-2'), { studentId: 'HS001' }));
  await assertSucceeds(getDoc(doc(adminDb, 'assessments/KT001')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'assessments'), limit(100))));
  await assertFails(getDocs(collection(adminDb, 'assessments')));
  await assertSucceeds(getDoc(doc(adminDb, 'assessments/KT001/scores/HS001')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'assessments/KT001/scores'), limit(100))));
  await assertFails(getDocs(collection(adminDb, 'assessments/KT001/scores')));
  await assertFails(setDoc(doc(adminDb, 'assessments/KT002'), { title: 'Denied' }));
  await assertFails(setDoc(doc(adminDb, 'assessments/KT001/scores/HS002'), { studentId: 'HS002', status: 'scored', score: 9 }));
  await assertSucceeds(getDoc(doc(adminDb, 'tuitionAccounts/HS001')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'tuitionAccounts'), limit(100))));
  await assertFails(getDocs(collection(adminDb, 'tuitionAccounts')));
  await assertSucceeds(getDoc(doc(adminDb, 'tuitionAccounts/HS001/cycles/cycle-001')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'tuitionAccounts/HS001/cycles'), limit(100))));
  await assertFails(setDoc(doc(adminDb, 'tuitionAccounts/HS001'), { status: 'paid' }));
  const adjustmentHistory = collection(adminDb, 'tuitionAccounts/HS001/periods/period-2026-07-15/adjustments');
  await assertFails(getDocsFromServer(adjustmentHistory));
  const firstPage = await assertSucceeds(getDocsFromServer(query(adjustmentHistory, orderBy(documentId()), limit(100))));
  assert.equal(firstPage.size, 100);
  const secondPage = await assertSucceeds(getDocsFromServer(query(adjustmentHistory, orderBy(documentId()), startAfter(firstPage.docs.at(-1)!), limit(100))));
  assert.equal(secondPage.size, 1);
  assert.equal(new Set([...firstPage.docs, ...secondPage.docs].map(item => item.id)).size, 101);
  await assertFails(getDocsFromServer(query(collection(anonymousDb, adjustmentHistory.path), limit(100))));
  await assertFails(setDoc(doc(adminDb, adjustmentHistory.path, 'denied'), { amountDue: 0 }));
  await assertSucceeds(getDoc(doc(adminDb, 'payments/PT001')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'payments'), limit(100))));
  await assertFails(getDocs(collection(adminDb, 'payments')));
  await assertFails(setDoc(doc(adminDb, 'payments/PT002'), { amount: 1 }));
  await assertSucceeds(getDoc(doc(adminDb, 'expenses/PC001')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'expenses'), limit(100))));
  await assertFails(getDocs(collection(adminDb, 'expenses')));
  await assertFails(setDoc(doc(adminDb, 'expenses/PC002'), { amount: 1 }));
  await assertSucceeds(getDoc(doc(adminDb, 'financeAdjustments/DC001')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'financeAdjustments'), limit(100))));
  await assertFails(getDocs(collection(adminDb, 'financeAdjustments')));
  await assertFails(setDoc(doc(adminDb, 'financeAdjustments/DC002'), { amount: 1 }));
  await assertSucceeds(getDoc(doc(adminDb, 'financeReconciliations/DS001')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'financeReconciliations'), limit(20))));
  await assertFails(getDocs(query(collection(adminDb, 'financeReconciliations'), limit(21))));
  await assertFails(setDoc(doc(adminDb, 'financeReconciliations/DS002'), { status: 'balanced' }));
  await assertSucceeds(getDoc(doc(adminDb, 'tuitionMonthlySnapshots/2026-07')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'tuitionMonthlySnapshots'), limit(50))));
  await assertFails(getDocs(query(collection(adminDb, 'tuitionMonthlySnapshots'), limit(51))));
  await assertFails(setDoc(doc(adminDb, 'tuitionMonthlySnapshots/2026-08'), { domain: 'tuition_debt' }));
  await assertSucceeds(getDoc(doc(adminDb, 'monthlySummaries/finance_2026-07')));
  await assertSucceeds(getDocs(query(collection(adminDb, 'monthlySummaries'), limit(50))));
  await assertFails(getDocs(query(collection(adminDb, 'monthlySummaries'), limit(51))));
  await assertFails(setDoc(doc(adminDb, 'monthlySummaries/training_2026-07'), { domain: 'training' }));
  await assertFails(getDocs(collection(adminDb, 'students')));
  await assertFails(setDoc(doc(adminDb, 'students/HS002'), { name: 'Denied' }));
  await assertFails(getDoc(doc(anonymousDb, 'students/HS001')));
  await assertFails(getDoc(doc(disabledDb, 'students/HS001')));
  await assertFails(getDoc(doc(missingClaimsDb, 'students/HS001')));
  await assertFails(getDoc(doc(mismatchedClaimsDb, 'students/HS001')));
  await assertFails(getDoc(doc(adminDb, 'portalSnapshots/HS001')));
  await assertFails(getDoc(doc(ownerDb, 'rentalPrivateProfiles/PROFILE-1')));
  for (const client of [ownerDb, adminDb]) {
    await assertFails(setDoc(doc(client, 'attentionSettings/current'), { version: 99 }));
    await assertFails(getDoc(doc(client, 'attentionSettings/current/versions/1')));
    await assertFails(getDoc(doc(client, 'attentionCases/key')));
    await assertFails(getDoc(doc(client, 'monthlyReports/key')));
    await assertFails(setDoc(doc(client, 'monthlyReports/key'), { approved: true }));
    await assertFails(getDoc(doc(client, 'monthlyReports/key/versions/1')));
    await assertFails(getDoc(doc(client, 'monthlyReportRuns/2026-12')));
    await assertFails(setDoc(doc(client, 'monthlyReportRuns/2026-12'), { lock: null }));
    await assertFails(getDoc(doc(client, 'monthlyReportRuns/2026-12/runs/run-1')));
    await assertFails(setDoc(doc(client, 'monthlyReportRuns/2026-12/runs/run-1'), { status: 'completed' }));
    await assertFails(getDoc(doc(client, 'monthlyReportRuns/2026-12/runs/run-1/items/item-1')));
    await assertFails(setDoc(doc(client, 'attentionCases/key'), { episodes: [] }));
    await assertFails(getDoc(doc(client, 'attentionWeeks/2026-12-07/rows/key')));
    await assertFails(setDoc(doc(client, 'attentionWeeks/2026-12-07'), { version: 1 }));
    await assertFails(getDoc(doc(client, 'studentHistory/DEMO/events/secret')));
    await assertFails(setDoc(doc(client, 'studentHistory/DEMO/events/secret'), { content: 'private' }));
    await assertFails(setDoc(doc(client, 'studentHistoryGrants/admin-1'), { readClasses: ['X'] }));
  }
  await assertSucceeds(getDoc(doc(adminDb, 'users/admin-1')));
  await assertFails(getDoc(doc(adminDb, 'users/owner-1')));
  await assertSucceeds(getDocs(query(collection(ownerDb, 'users'), limit(20))));
  await assertFails(getDocs(query(collection(adminDb, 'users'), limit(20))));

  const noAccess = testEnv.authenticatedContext('admin-1', { role: 'admin', appAccess: false }).firestore();
  const noProfile = testEnv.authenticatedContext('missing', { role: 'admin', appAccess: true }).firestore();
  for (const client of [anonymousDb, disabledDb, noAccess, noProfile, missingClaimsDb, mismatchedClaimsDb]) {
    for (const path of ['teachers/T1', 'lessonSessions/L1/attendance/HS001', 'payments/PT001', 'assessments/KT001/scores/HS001']) {
      await assertFails(getDoc(doc(client, path)));
    }
    await assertFails(getDocs(query(collection(client, 'students'), limit(1))));
  }
  for (const client of [ownerDb, adminDb]) {
    for (const name of ['auditLogs', 'idempotencyKeys', 'uniqueKeys', 'portalLookups', 'rentalPrivateProfiles', 'rateLimits', 'migrationBatches']) {
      await assertFails(getDoc(doc(client, name, 'fixture')));
      await assertFails(getDocs(query(collection(client, name), limit(1))));
      await assertFails(setDoc(doc(client, name, 'fixture'), { version: 1 }));
    }
    for (const path of ['users/admin-1', 'settings/backendRouting', 'payments/PT001', 'lessonSessions/L1/attendance/HS001']) {
      await assertSucceeds(getDoc(doc(client, path)));
      await assertFails(updateDoc(doc(client, path), { version: 2 }));
      await assertFails(deleteDoc(doc(client, path)));
    }
  }
  await assertFails(getDocs(query(collection(ownerDb, 'users'), limit(21))));
  console.log('firebase firestore rules tests ok');
} finally {
  await testEnv.clearFirestore();
  await testEnv.cleanup();
}
