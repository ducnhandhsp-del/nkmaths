import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, writeBatch } from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import {
  mapFirebaseExpense,
  mapFirebasePayment,
  mapFirebaseStudent,
  readCollectionPages,
} from '../../../src/data/adapters/firebase/adminDataBridge';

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
    const batch = writeBatch(db);
    batch.set(doc(db, 'users/owner-pagination'), { role: 'owner', status: 'active' });
    batch.set(doc(db, 'users/admin-pagination'), { role: 'admin', status: 'active' });
    batch.set(doc(db, 'lessonSessions/LESSON-PAGINATION'), {
      businessDate: '2026-07-26',
      classId: '6A',
      status: 'completed',
    });
    batch.set(doc(db, 'assessments/ASSESSMENT-PAGINATION'), {
      assessmentDate: '2026-07-26',
      classId: '6A',
      status: 'draft',
    });
    for (let index = 0; index < 205; index += 1) {
      const suffix = String(index).padStart(3, '0');
      batch.set(doc(db, `students/HS-PAGE-${suffix}`), { name: `Student ${suffix}`, status: 'active' });
      batch.set(doc(db, `lessonSessions/LESSON-PAGINATION/attendance/HS-PAGE-${suffix}`), {
        studentId: `HS-PAGE-${suffix}`,
        status: 'present',
      });
      batch.set(doc(db, `assessments/ASSESSMENT-PAGINATION/scores/HS-PAGE-${suffix}`), {
        studentId: `HS-PAGE-${suffix}`,
        status: 'scored',
        score: 8,
      });
    }
    await batch.commit();
  });

  for (const [uid, role] of [['owner-pagination', 'owner'], ['admin-pagination', 'admin']] as const) {
    const db = testEnv.authenticatedContext(uid, { role, appAccess: true }).firestore();
    const adapterDb = db as unknown as Firestore;
    const students = await readCollectionPages(adapterDb, 'students');
    const attendance = await readCollectionPages(adapterDb, 'lessonSessions/LESSON-PAGINATION/attendance');
    const scores = await readCollectionPages(adapterDb, 'assessments/ASSESSMENT-PAGINATION/scores');
    assert.equal(students.length, 205, `${role} must receive every paginated student`);
    assert.equal(attendance.length, 205, `${role} must receive every paginated attendance row`);
    assert.equal(scores.length, 205, `${role} must receive every paginated score row`);
    assert.equal(new Set(students.map(row => row.id)).size, 205, `${role} pagination must not duplicate rows`);
  }

  const student = mapFirebaseStudent({
    id: 'HS001',
    name: 'An',
    dob: '2012-06-14',
    parentPhone: '0912345678',
    studentPhone: '0987654321',
    mathLevel: 'Khá',
    supportNeeds: 'Hình học',
    note: 'Theo dõi',
    currentClassId: '6A',
    version: 7,
  }, new Map([['6A', 'Cô A']]));
  assert.deepEqual(
    [student.dob, student.parentPhone, student.studentPhone, student.academicLevel, student.supportNeeded, student.notes, student.teacher, student.version],
    ['2012-06-14', '0912345678', '0987654321', 'Khá', 'Hình học', 'Theo dõi', 'Cô A', 7],
  );

  const payment = mapFirebasePayment({
    id: 'PT001',
    description: 'Học phí tháng 7',
    collectorName: 'Owner',
    version: 3,
  });
  assert.deepEqual([payment.DienGiai, payment.NguoiThu, payment.version], ['Học phí tháng 7', 'Owner', 3]);

  const expense = mapFirebaseExpense({
    id: 'PC001',
    description: 'Tiền điện',
    spender: 'Admin',
    version: 4,
  });
  assert.deepEqual([expense.NoiDung, expense.NguoiChi, expense.version], ['Tiền điện', 'Admin', 4]);

  console.log('admin data bridge + Firestore Rules integration tests ok');
} finally {
  await testEnv.clearFirestore();
  await testEnv.cleanup();
}
