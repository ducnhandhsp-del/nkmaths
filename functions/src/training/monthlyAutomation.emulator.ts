import assert from 'node:assert/strict'
import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import type { Actor } from '../shared/contracts'
import { defaults } from '../shared/attention'
import { payloadHash } from '../shared/idempotency'
import { monday, shift } from '../shared/attentionFlow'
import { reference } from '../shared/monthlyPublication'
import { drafts } from '../shared/monthlyDrafts'
import { closeAttentionWeek } from './attentionWorkflow'
import { executeMonthlyDraftRun, monthlyRunAction, runScheduledMonthlyDrafts } from './monthlyAutomation'
import { loadMonthlyDraftSources, readMonthlyDrafts } from './monthlyDrafts'
import { reportAction } from './reportActions'

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('monthlyAutomation.emulator.ts requires FIRESTORE_EMULATOR_HOST')
}

const app = getApps()[0] ?? initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-nk-local' })
const db = getFirestore(app)

const ownerActor: Actor = {
  uid: 'owner-emu',
  role: 'owner',
  capabilities: ['reports.view', 'finance.view'],
}

async function clearPrefix() {
  const collections = [
    'users',
    'settings',
    'attentionSettings',
    'attentionCases',
    'attentionWeeks',
    'students',
    'enrollments',
    'lessonSessions',
    'studentHistory',
    'studentHistoryGrants',
    'monthlyReports',
    'monthlyReportRuns',
    'auditLogs',
  ]
  for (const name of collections) {
    const snap = await db.collection(name).get()
    for (const d of snap.docs) {
      await db.recursiveDelete(d.ref)
    }
  }
}

async function seedData() {
  await db.doc('users/owner-emu').set({ role: 'owner', status: 'active', displayName: 'Chủ lớp' })
  await db.doc('settings/backendRouting').set({
    globalWriteLocked: false,
    domains: {
      reports: {
        state: 'FIREBASE_WRITE',
        readSource: 'firebase',
        writeSource: 'firebase',
        writesEnabled: true,
        writeContract: 'reports-v1',
      },
    },
  })
  await db.doc('attentionSettings/current').set({ version: 1, config: { common: defaults, classes: {} } })

  // Students across classes 12A and 12B, active from 2025-10-01 so 2025-11, 2026-05, 2027-01, 2027-02 all work
  await db.doc('students/HS_A1').set({ name: 'Nguyễn Văn A1', currentClassId: '12A', status: 'active', startDate: '2025-10-01' })
  await db.doc('students/HS_A2').set({ name: 'Trần Thị A2', currentClassId: '12A', status: 'active', startDate: '2025-10-01' })
  await db.doc('students/HS_B1').set({ name: 'Lê Văn B1', currentClassId: '12B', status: 'active', startDate: '2025-10-01' })
  await db.doc('students/HS_NODATA').set({ name: 'Phạm Chưa Có Dữ Liệu', currentClassId: '12B', status: 'active', startDate: '2025-10-01' })
  await db.doc('students/HS_NOREG').set({ name: 'Võ Thiếu Đăng Ký', currentClassId: '12A', status: 'active', startDate: '2025-11-05' })

  await db.doc('enrollments/e_a1').set({ studentId: 'HS_A1', classId: '12A', status: 'active', startDate: '2025-10-01' })
  await db.doc('enrollments/e_a2').set({ studentId: 'HS_A2', classId: '12A', status: 'active', startDate: '2025-10-01' })
  await db.doc('enrollments/e_b1').set({ studentId: 'HS_B1', classId: '12B', status: 'active', startDate: '2025-10-01' })
  await db.doc('enrollments/e_nodata').set({ studentId: 'HS_NODATA', classId: '12B', status: 'active', startDate: '2025-10-01' })

  for (const [id, cls, date] of [
    ['L_NOV_A1', '12A', '2025-11-24'],
    ['L_NOV_A2', '12A', '2025-11-26'],
    ['L_NOV_B1', '12B', '2025-11-25'],
    ['L_MAY_A1', '12A', '2026-05-25'],
    ['L_MAY_A2', '12A', '2026-05-27'],
    ['L_MAY_B1', '12B', '2026-05-26'],
    ['L_JAN_A1', '12A', '2027-01-25'],
    ['L_FEB_A1', '12A', '2027-02-22'],
  ]) {
    await db.doc(`lessonSessions/${id}`).set({
      classId: cls,
      businessDate: date,
      status: 'recorded',
      attendanceState: 'complete',
    })
    if (cls === '12A') {
      await db.doc(`lessonSessions/${id}/attendance/HS_A1`).set({ studentId: 'HS_A1', classId: '12A', status: 'present', attendanceType: 'regular' })
      await db.doc(`lessonSessions/${id}/attendance/HS_A2`).set({ studentId: 'HS_A2', classId: '12A', status: 'absent', attendanceType: 'regular' })
    } else {
      await db.doc(`lessonSessions/${id}/attendance/HS_B1`).set({ studentId: 'HS_B1', classId: '12B', status: 'present', attendanceType: 'regular' })
    }
  }
}

async function run() {
  await clearPrefix()
  await seedData()

  // 1. Monday 1st coexistence: 2026-06-01 (Monday) and 2025-12-01 (Monday)
  assert.equal(monday('2026-06-01'), '2026-06-01')
  assert.equal(monday('2025-12-01'), '2025-12-01')
  const [weekRes1, monthRes1] = await Promise.all([
    closeAttentionWeek(db, shift(monday('2026-06-01'), -7)),
    runScheduledMonthlyDrafts(db, '2026-06-01T06:00:00+07:00'),
  ])
  assert.equal(weekRes1.start, '2026-05-25')
  assert.equal(weekRes1.created, true)
  assert.equal(monthRes1.month, '2026-05')
  assert.equal(monthRes1.status, 'completed')
  assert.equal(monthRes1.counts.created, 3)
  assert.equal(monthRes1.counts.insufficient, 1)
  assert.equal(monthRes1.counts.needsVerification, 1)
  assert.equal(monthRes1.counts.failed, 0)

  const [weekRes2, monthRes2] = await Promise.all([
    closeAttentionWeek(db, shift(monday('2025-12-01'), -7)),
    runScheduledMonthlyDrafts(db, '2025-12-01T06:00:00+07:00'),
  ])
  assert.equal(weekRes2.start, '2025-11-24')
  assert.equal(weekRes2.created, true)
  assert.equal(monthRes2.month, '2025-11')
  assert.equal(monthRes2.status, 'completed')
  assert.equal(monthRes2.counts.created, 3)

  // Also verify simulated scheduleTime for 2027-02-01 & 2027-03-01 (Monday-1st future schedule simulation)
  const simFeb = await runScheduledMonthlyDrafts(db, '2027-02-01T06:00:00+07:00')
  const simMar = await runScheduledMonthlyDrafts(db, '2027-03-01T06:00:00+07:00')
  assert.equal(simFeb.month, '2027-01')
  assert.equal(simFeb.status, 'completed')
  assert.equal(simMar.month, '2027-02')
  assert.equal(simMar.status, 'completed')

  // 2. Idempotency: running 2026-05 again preserves all and creates 0 duplicates
  const rerunMay = await runScheduledMonthlyDrafts(db, '2026-06-01T06:00:00+07:00')
  assert.equal(rerunMay.status, 'completed')
  assert.equal(rerunMay.counts.created, 0)
  assert.equal(rerunMay.counts.preserved, 3)
  assert.equal((await db.collection('monthlyReports').where('month', '==', '2026-05').get()).size, 3)

  // 3. Partial failure isolates failed item, keeps lastSuccess, and retry recovers only the failed item
  const failKey = JSON.stringify(['2026-05', '12B', 'HS_B1'])
  await db.doc('lessonSessions/L_MAY_B2').set({
    classId: '12B',
    businessDate: '2026-05-28',
    status: 'recorded',
    attendanceState: 'complete',
  })
  await db.doc('lessonSessions/L_MAY_B2/attendance/HS_B1').set({
    studentId: 'HS_B1',
    classId: '12B',
    status: 'present',
    attendanceType: 'regular',
  })
  const partialRun = await executeMonthlyDraftRun(db, {
    month: '2026-05',
    today: '2026-06-01',
    trigger: 'manual',
    actor: { uid: 'owner-emu', role: 'owner', name: 'Chủ lớp', allowedClasses: null },
    injectFailureForKey: k => {
      if (k === failKey) throw new Error('Simulated item failure')
    },
  })
  assert.equal(partialRun.status, 'partial')
  assert.equal(partialRun.counts.failed, 1)
  assert.equal(partialRun.errors[0].key, failKey)
  const periodStateAfterPartial = (await db.doc('monthlyReportRuns/2026-05').get()).data()!
  assert.equal(periodStateAfterPartial.latest.status, 'partial')
  assert.equal(periodStateAfterPartial.lastSuccess.runId, rerunMay.runId)

  const retryRun = (await monthlyRunAction(db, ownerActor, {
    action: 'retry',
    month: '2026-05',
    runId: partialRun.runId,
    requestId: crypto.randomUUID(),
  })) as Awaited<ReturnType<typeof executeMonthlyDraftRun>>
  assert.equal(retryRun.status, 'completed')
  assert.equal(retryRun.counts.total, 1)
  assert.equal(retryRun.counts.updated, 1)
  assert.equal(retryRun.counts.failed, 0)
  const options = { month: '2026-05', today: '2026-06-01', allowedClasses: null }
  const all = await loadMonthlyDraftSources(db, options)
  const selected = await loadMonthlyDraftSources(db, { ...options, selectedStudents: ['HS_B1', 'HS_B1'] })
  assert.deepEqual([...selected.input.names.keys()], ['HS_B1'])
  assert.deepEqual(drafts(options.month, options.today, selected.input),
    drafts(options.month, options.today, all.input).filter(d => d.key === failKey))
  assert.deepEqual((await db.doc('monthlyReportRuns/2026-05').get()).get('latest.counts'), retryRun.counts)
  assert.equal((await db.collection(`monthlyReportRuns/2026-05/runs/${retryRun.runId}/items`).get()).size, 1)

  // 4. Interrupted run recovery (stale expired lock -> resumedFromRunId)
  await db.doc('monthlyReportRuns/2026-05').set(
    {
      lock: {
        runId: 'stale-interrupted-run',
        leaseUntil: Date.now() - 1000,
        trigger: 'manual',
        scopeClassId: '',
        startedAt: Date.now() - 700000,
        actorUid: 'owner-emu',
      },
    },
    { merge: true },
  )
  const recovered = await executeMonthlyDraftRun(db, {
    month: '2026-05',
    today: '2026-06-01',
    trigger: 'manual',
    actor: { uid: 'owner-emu', role: 'owner', name: 'Chủ lớp', allowedClasses: null },
  })
  assert.equal(recovered.resumedFromRunId, 'stale-interrupted-run')
  assert.equal(recovered.status, 'completed')
  assert.equal((await db.doc('monthlyReportRuns/2026-05').get()).get('lock'), null)

  // 5. Teacher-edited draft + source change preserves teacher message and flags Cần xem; approved & sent are protected
  const draftBefore = (await readMonthlyDrafts(db, ownerActor, { month: '2026-05', studentId: 'HS_A1' })).rows[0]
  await reportAction(db, ownerActor, {
    action: 'save',
    requestId: crypto.randomUUID(),
    ref: {
      month: '2026-05',
      classId: '12A',
      studentId: 'HS_A1',
      revision: draftBefore.workflow!.revision,
      fingerprint: draftBefore.workflow!.fingerprint,
    },
    message: { comment: 'Nhận xét giáo viên đã sửa riêng', topics: ['Hàm số'], nextMonthPlan: 'Luyện đề' },
  })
  // Update source after teacher edited
  await db.doc('lessonSessions/L_MAY_A1/attendance/HS_A1').set({
    studentId: 'HS_A1',
    classId: '12A',
    status: 'absent',
    attendanceType: 'regular',
  })
  const afterEditSourceChange = await executeMonthlyDraftRun(db, {
    month: '2026-05',
    today: '2026-06-01',
    trigger: 'manual',
    actor: { uid: 'owner-emu', role: 'owner', name: 'Chủ lớp', allowedClasses: null },
  })
  assert.equal(afterEditSourceChange.status, 'completed')
  const a1After = (await readMonthlyDrafts(db, ownerActor, { month: '2026-05', studentId: 'HS_A1' })).rows[0]
  assert.equal(a1After.status, 'Cần xem')
  assert.equal(a1After.workflow?.message.comment, 'Nhận xét giáo viên đã sửa riêng')
  assert.deepEqual(a1After.workflow?.message.topics, ['Hàm số'])

  // Save & Approve HS_A1, then change source -> approved doc & version remain intact while flagging Cần xem
  await reportAction(db, ownerActor, {
    action: 'save',
    requestId: crypto.randomUUID(),
    ref: {
      month: '2026-05',
      classId: '12A',
      studentId: 'HS_A1',
      revision: a1After.workflow!.revision,
      fingerprint: a1After.workflow!.fingerprint,
    },
    message: a1After.workflow!.message,
  })
  const a1Ready = (await readMonthlyDrafts(db, ownerActor, { month: '2026-05', studentId: 'HS_A1' })).rows[0]
  await reportAction(db, ownerActor, {
    action: 'approve',
    requestId: crypto.randomUUID(),
    ref: {
      month: '2026-05',
      classId: '12A',
      studentId: 'HS_A1',
      revision: a1Ready.workflow!.revision,
      fingerprint: a1Ready.workflow!.fingerprint,
    },
  })
  const reportId = payloadHash(['2026-05', '12A', 'HS_A1'])
  const approvedDocBefore = (await db.doc(`monthlyReports/${reportId}`).get()).data()!
  assert.equal(approvedDocBefore.approved, true)
  assert.equal(approvedDocBefore.number, 1)

  await db.doc('lessonSessions/L_MAY_A1/attendance/HS_A1').set({
    studentId: 'HS_A1',
    classId: '12A',
    status: 'present',
    attendanceType: 'regular',
  })
  await executeMonthlyDraftRun(db, {
    month: '2026-05',
    today: '2026-06-01',
    trigger: 'manual',
    actor: { uid: 'owner-emu', role: 'owner', name: 'Chủ lớp', allowedClasses: null },
  })
  const approvedDocAfter = (await db.doc(`monthlyReports/${reportId}`).get()).data()!
  assert.equal(approvedDocAfter.approved, true)
  assert.equal(approvedDocAfter.number, 1)
  assert.equal(approvedDocAfter.message.comment, 'Nhận xét giáo viên đã sửa riêng')
  const a1Drift = (await readMonthlyDrafts(db, ownerActor, { month: '2026-05', studentId: 'HS_A1' })).rows[0]
  assert.equal(a1Drift.status, 'Cần xem')
  assert.equal(a1Drift.workflow?.approved, false)

  // 6. Concurrent teacher save during automation run causes zero data loss
  const a2Before = (await readMonthlyDrafts(db, ownerActor, { month: '2026-05', studentId: 'HS_A2' })).rows[0]
  await db.doc('lessonSessions/L_MAY_A2/attendance/HS_A2').set({
    studentId: 'HS_A2',
    classId: '12A',
    status: 'excused',
    attendanceType: 'regular',
  })
  const [autoRes, teacherRes] = await Promise.allSettled([
    executeMonthlyDraftRun(db, {
      month: '2026-05',
      today: '2026-06-01',
      trigger: 'manual',
      scopeClassId: '12A',
      actor: { uid: 'owner-emu', role: 'owner', name: 'Chủ lớp', allowedClasses: null },
    }),
    reportAction(db, ownerActor, {
      action: 'save',
      requestId: crypto.randomUUID(),
      ref: {
        month: '2026-05',
        classId: '12A',
        studentId: 'HS_A2',
        revision: a2Before.workflow!.revision,
        fingerprint: a2Before.workflow!.fingerprint,
      },
      message: { comment: 'Giáo viên lưu song song', topics: [], nextMonthPlan: '' },
    }),
  ])
  assert.equal(autoRes.status, 'fulfilled')
  if (teacherRes.status === 'fulfilled') {
    const a2After = (await readMonthlyDrafts(db, ownerActor, { month: '2026-05', studentId: 'HS_A2' })).rows[0]
    assert.equal(a2After.workflow?.message.comment, 'Giáo viên lưu song song')
  }

  // Multi-row export must follow request order and reject a stale member.
  const month = '2025-11'
  const readClass = async () => (await readMonthlyDrafts(db, ownerActor, {month})).rows
    .filter(r => r.classId === '12A' && r.metrics.length).map(reference)
  for (const ref of await readClass()) {
    await reportAction(db, ownerActor, {action:'approve', ref, requestId:crypto.randomUUID()})
  }
  const refs = (await readClass()).reverse()
  assert.equal(refs.length, 2)
  const exported = await reportAction(db, ownerActor, { action:'batch', refs })
  assert.deepEqual(exported.sheets.map(s => s.studentId), refs.map(r => r.studentId))
  await assert.rejects(reportAction(db, ownerActor, { action:'batch', refs:[refs[0], {...refs[1],revision:0}] }),
    (error: {code:string}) => error.code === 'aborted')
  console.log('Monthly automation emulator drill passed: Monday-1st coexistence, idempotency, partial retry, lock recovery, protection, concurrency & batch export')
}

run().catch(error => {
  console.error(error)
  process.exit(1)
})
