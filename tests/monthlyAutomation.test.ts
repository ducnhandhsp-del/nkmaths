import assert from 'node:assert/strict'
import monthly from '../functions/src/shared/monthlyDrafts'
import automation, { type RunSummary } from '../functions/src/shared/monthlyAutomation'
import flow from '../functions/src/shared/attentionFlow'
import { sample, studentId, classId } from './fixtures/monthlyData'

const {
  applyOutcome,
  emptyCounts,
  finalizeRunStatus,
  isTeacherEdited,
  previousMonthOf,
  scheduledReportTarget,
  scopeRunSummary,
  vnDateFromTime,
} = automation
const { monday, shift } = flow

// 1. Period boundaries (VN timezone, Dec->Jan, Feb non-leap & leap, midnight, last day, Monday 1st, retry)
assert.deepEqual(scheduledReportTarget('2027-01-01T06:00:00+07:00'), { month: '2026-12', today: '2027-01-01' })
assert.deepEqual(scheduledReportTarget('2027-03-01T06:00:00+07:00'), { month: '2027-02', today: '2027-03-01' })
assert.deepEqual(scheduledReportTarget('2028-03-01T06:00:00+07:00'), { month: '2028-02', today: '2028-03-01' })
assert.deepEqual(monthly.bounds('2027-02', '2027-03-01').current, { start: '2027-02-01', end: '2027-02-28' })
assert.deepEqual(monthly.bounds('2028-02', '2028-03-01').current, { start: '2028-02-01', end: '2028-02-29' })

// VN 00:00 boundary (16:59:59Z = 23:59:59 VN prev day; 17:00:00Z = 00:00:00 VN new day)
assert.equal(vnDateFromTime('2026-12-31T16:59:59Z'), '2026-12-31')
assert.equal(vnDateFromTime('2026-12-31T17:00:00Z'), '2027-01-01')
assert.deepEqual(scheduledReportTarget('2026-12-31T16:59:59Z'), { month: '2026-11', today: '2026-12-31' })
assert.deepEqual(scheduledReportTarget('2026-12-31T17:00:00Z'), { month: '2026-12', today: '2027-01-01' })
assert.equal(previousMonthOf('2027-01-01'), '2026-12')

// Last day of month -> provisional, never includes next month's sessions
const dec31 = monthly.bounds('2026-12', '2026-12-31')
assert.equal(dec31.current.end, '2026-12-31')
assert.equal(dec31.provisional, '2026-12-31')

// Monday 1st coexistence dates (2027-02-01 & 2027-03-01 are Mondays in Asia/Ho_Chi_Minh)
for (const day of ['2027-02-01', '2027-03-01']) {
  assert.equal(monday(day), day)
  assert.equal(shift(monday(day), -7), day === '2027-02-01' ? '2027-01-25' : '2027-02-22')
  assert.equal(scheduledReportTarget(day + 'T06:00:00+07:00').month, day === '2027-02-01' ? '2027-01' : '2027-02')
}

// 2. Student enrollment & data coverage cases
const base = sample()
// Mid-month join
const joinMid = monthly.drafts('2026-12', '2027-01-01', {
  ...base,
  enrollments: [{ studentId, classId, status: 'active', startDate: '2026-12-16' }],
})[0]
assert.deepEqual(joinMid.periods, [{ start: '2026-12-16', end: '2026-12-31' }])
assert.equal(joinMid.status, 'Chưa đủ dữ liệu')

// Mid-month join with actual sessions inside partial period
const joinMidActive = monthly.drafts('2026-12', '2027-01-01', {
  ...base,
  enrollments: [{ studentId, classId, status: 'active', startDate: '2026-12-05' }],
})[0]
assert.deepEqual(joinMidActive.periods, [{ start: '2026-12-05', end: '2026-12-31' }])
assert.equal(joinMidActive.status, 'Cần xem')
assert.ok(joinMidActive.warnings.some(w => w.includes('Học không trọn kỳ')))

// Mid-month leave & class transfer & multi-class student
const allRows = monthly.drafts('2026-12', '2027-01-01', base)
const hs2Rows = allRows.filter(r => r.studentId === 'HS002')
assert.equal(hs2Rows.length, 2)
assert.deepEqual(hs2Rows.map(r => r.classId).sort(), ['12B', '12C'])
assert.deepEqual(hs2Rows.find(r => r.classId === '12B')?.periods, [{ start: '2026-12-01', end: '2026-12-15' }])
assert.deepEqual(hs2Rows.find(r => r.classId === '12C')?.periods, [{ start: '2026-12-16', end: '2026-12-31' }])
assert.ok(hs2Rows.every(r => r.status === 'Chưa đủ dữ liệu'))

// Missing enrollment & partial data
assert.equal(allRows.find(r => r.studentId === 'HS003')?.status, 'Cần xác minh')
const partialData = monthly.drafts('2026-12', '2027-01-01', {
  names: base.names,
  enrollments: [{ studentId, classId, status: 'active', startDate: '2026-12-01' }],
  lessons: base.lessons,
})[0]
assert.equal(partialData.status, 'Nháp')
assert.ok(partialData.missing.includes('TB kiểm tra NK'))
assert.equal(partialData.metrics.find(m => m.key === 'attendance')?.current, '11/12')

// 3. Run counts, final status, teacher-edited check & scope filtering
const counts = emptyCounts(5)
applyOutcome(counts, 'created')
applyOutcome(counts, 'updated')
applyOutcome(counts, 'preserved')
applyOutcome(counts, 'insufficient')
applyOutcome(counts, 'needsVerification')
assert.equal(counts.processed, 5)
assert.equal(finalizeRunStatus(counts), 'completed')

const partialCounts = emptyCounts(3)
applyOutcome(partialCounts, 'created')
applyOutcome(partialCounts, 'failed')
applyOutcome(partialCounts, 'preserved')
assert.equal(finalizeRunStatus(partialCounts), 'partial')

const failedCounts = emptyCounts(2)
applyOutcome(failedCounts, 'failed')
applyOutcome(failedCounts, 'failed')
assert.equal(finalizeRunStatus(failedCounts), 'failed')
assert.equal(finalizeRunStatus(counts, true), 'failed')

const draftRow = allRows.find(r => r.studentId === studentId)!
assert.equal(isTeacherEdited({ source: draftRow, message: { comment: draftRow.comment, topics: [], nextMonthPlan: '' } }), false)
assert.equal(isTeacherEdited({ source: draftRow, message: { comment: 'Sửa tay', topics: [], nextMonthPlan: '' } }), true)
assert.equal(isTeacherEdited({ source: draftRow, message: { comment: draftRow.comment, topics: ['Hàm số'], nextMonthPlan: '' } }), true)
assert.equal(isTeacherEdited({ source: draftRow, message: { comment: draftRow.comment, topics: [], nextMonthPlan: 'Ôn tập' } }), true)
assert.equal(isTeacherEdited({ source: draftRow, message: { comment: draftRow.comment, topics: [], nextMonthPlan: '' }, messageEdited: true }), true)

const sampleRun: RunSummary = {
  runId: 'r1',
  month: '2026-12',
  scopeClassId: '',
  trigger: 'scheduled',
  status: 'partial',
  startedAt: 1,
  completedAt: 2,
  updatedAt: 2,
  scheduleTime: null,
  actorUid: 'system',
  actorRole: 'system',
  actorName: 'Auto',
  sourceVersion: 1,
  counts: partialCounts,
  errors: [
    { key: 'a', studentId: 'HS001', classId: '12A', name: 'An', code: 'internal', message: 'err', retryable: true },
    { key: 'b', studentId: 'HS002', classId: '12B', name: 'Binh', code: 'internal', message: 'err', retryable: true },
  ],
  resumedFromRunId: null,
}
assert.equal(scopeRunSummary(sampleRun, ['12A'])?.errors.length, 1)
assert.equal(scopeRunSummary({ ...sampleRun, scopeClassId: '12B' }, ['12A']), null)

console.log('Monthly automation unit tests passed: boundaries, VN midnight, leap year, Monday-1st, coverage, counts & scoping')
