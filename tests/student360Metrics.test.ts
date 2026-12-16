import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { calculateStudent360, businessDay360, enrollment360, lesson360, exam360, type Inputs360 } from '../src/student360'
import { lessons, enrollments, checks, exams, verifiedNK, variants, expected } from './fixtures/student360'

// Run with --compare-functions after functions:build to check the actual CommonJS output too.
const server = process.argv.includes('--compare-functions')
  ? createRequire(import.meta.url)('../functions/lib/shared/student360.js') as typeof import('../functions/src/shared/student360')
  : undefined
const scope = { studentId: 'FA', classId: 'X', from: '2026-12-01', through: '2026-12-31' }
const confirmed = lessons.map(row => lesson360(row, true))
const grades = exams.map(({ assessment, entry }) =>
  exam360(assessment, entry, verifiedNK.includes(assessment.id) ? { source: 'nk', attempt: 'official' } : undefined))
const base = { enrollments: enrollments.map(enrollment360), lessons: confirmed, exams: grades }
let compared = 0
function run(changes: Partial<Inputs360> = {}, period: Partial<typeof scope> = {}) {
  const selected = { ...scope, ...period }
  const input = { ...base, ...changes }
  const result = calculateStudent360(selected, input)
  if (server) assert.deepEqual(server.calculateStudent360(selected, input), result)
  compared++
  return result
}

assert.equal(businessDay360('01/12/2026'), scope.from)
assert.equal(businessDay360('2026-11-30T17:00:00.000Z'), scope.from)
assert.equal(businessDay360('2026-12-31T16:59:59Z'), scope.through)
assert.equal(businessDay360(String(Date.parse('2026-12-31T17:00:00Z'))), '2027-01-01')
for (const value of ['', '31/02/2026', '2026-02-30', '2026-12-01T12:00:00']) assert.equal(businessDay360(value), '')
assert.throws(() => run({}, { through: '2026-11-30' }), RangeError)
assert.throws(() => run({}, { from: '2026-02-29' }), RangeError)
assert.throws(() => exam360(exams[0].assessment, exams[1].entry))

const original = structuredClone(base)
const a = run()
assert.equal(a.attendance.state, 'ready')
assert.deepEqual([a.attendance.numerator, a.attendance.denominator, a.attendance.excused, a.attendance.absent], [11, 12, 1, 0])
assert.equal(a.attendance.fraction, 11 / 12)
assert.equal(a.attendance.records.length, 12)
assert.equal(a.late.count, null)
assert.equal(a.homework.state, 'unavailable')
assert.equal(a.formula.fraction, null)
assert.equal(a.praise.count, null)
assert.equal(a.practice.fraction, null)
assert.equal(run({}, { classId: 'Y' }).attendance.extraIds[0], 'Y-15')
assert.equal(run({}, { studentId: 'FC' }).attendance.denominator, expected.FC.decemberX)
assert.equal(run({}, { studentId: 'FC', classId: 'Y' }).attendance.denominator, expected.FC.decemberY)
assert.equal(run({ enrollments: [] }).attendance.fraction, null)
const active = enrollment360({ ...enrollments[0], startDate: '01/11/2026', endDate: '---' })
assert.equal(run({ enrollments: [active, active] }).attendance.denominator, 12)
assert.equal(run({ enrollments: [{ ...active, status: 'closed' }] }).attendance.fraction, null)
assert.equal(run({ enrollments: 'error' }).scores.state, 'error')
assert.equal(run({ enrollments: 'loading' }).attendance.fraction, null)
assert.equal(run({ enrollments: [{ ...active, endDate: '2026-12-03', status: 'closed' },
  { ...active, startDate: '2026-12-15' }] }).attendance.denominator, 7)
assert.equal(run({ enrollments: [base.enrollments[0], { ...base.enrollments[0], startDate: '2026-12-01' }] })
  .attendance.state, 'partial')
assert.equal(run({ lessons: 'loading' }).attendance.state, 'loading')
assert.equal(run({ lessons: 'error' }).attendance.state, 'error')
assert.equal(run({ lessons: [] }).attendance.state, 'empty')
assert.equal(run({ lessons: [...confirmed, ...confirmed] }).attendance.denominator, 12)
assert.equal(run({ lessons: [...confirmed, { ...confirmed[2], status: 'voided' }] }).attendance.denominator, 11)
const only = confirmed[2]
assert.equal(run({ lessons: [lesson360({ ...lessons[2], teacherNote: '[NGHI_BUOI]' }, true)] }).attendance.denominator, 0)
assert.equal(run({ lessons: [{ ...only, status: 'planned' }] }).attendance.state, 'empty')
assert.equal(run({ lessons: [{ ...only, businessDate: '2026-12-31' }] }).attendance.denominator, 1)
assert.equal(run({ lessons: [{ ...only, businessDate: '2027-01-01' }] }).attendance.denominator, 0)
for (const [lesson, reason] of [
  [{ ...only, attendanceDeferred: true }, 'deferred'],
  [{ ...only, confirmed: false }, 'unconfirmed'],
  [{ ...only, attendance: [] }, 'missingMark'],
  [{ ...only, attendance: [...only.attendance!, ...only.attendance!] }, 'duplicateMark'],
  [{ ...only, attendance: [{ studentId: 'FA', status: '?', attendanceType: 'regular' }] }, 'invalidMark'],
  [{ ...only, attendanceState: 'legacy_missing' }, 'incomplete'],
] as const) {
  const result = run({ lessons: [lesson] })
  assert.equal(result.attendance.fraction, null)
  assert.ok(result.issues.some(i => i.id === only.id && i.reason === reason))
}
const cross = { studentId: 'FB', from: '2026-11-29', through: '2026-12-01' }
assert.equal(run({}, cross).attendance.absent, expected.FB.streakAtDec1)
for (const replacement of [variants.missing, variants.incompleteRoster]) {
  const result = run({ lessons: confirmed.map(l => l.id === replacement.id ? lesson360(replacement, true) : l) }, cross)
  assert.equal(result.attendance.state, 'partial')
  assert.equal(result.attendance.denominator, 2)
  assert.ok(result.issues.some(i => i.id === replacement.id))
}
const fixed = run({ lessons: confirmed.map(l => l.id === variants.corrected.id ? lesson360(variants.corrected, true) : l) }, cross)
assert.equal(fixed.attendance.numerator, 1)
assert.equal(fixed.attendance.records[0].status, 'present')

const checked = run({ checks: [...checks, checks[0]] })
assert.deepEqual([checked.homework.numerator, checked.homework.denominator], expected.FA.withChecks.homework)
assert.deepEqual([checked.formula.numerator, checked.formula.denominator], expected.FA.withChecks.formula)
assert.equal(checked.late.count, expected.FA.withChecks.late)
assert.equal(checked.homework.state, 'partial')
assert.equal(run({ checks: 'loading' }).homework.state, 'loading')
assert.equal(run({ checks: [{ ...checks[0], homework: 'none', late: false }] }).homework.fraction, 0)
assert.equal(run({ checks: [{ ...checks[0], late: false }] }).late.count, 0)
assert.equal(run({ checks: [checks[0], { ...checks[0], homework: 'none' }] }).homework.fraction, null)
assert.equal(run({ checks: [{ ...checks[0], topic: '' }] }).formula.fraction, null)
assert.equal(run({ checks: [{ ...checks[0], assigned: 3, done: 2 }] }).issues.some(i => i.reason === 'checkQuantities'), true)
assert.equal(run({ checks: [{ ...checks[2], late: true, homework: 'full' }] }).homework.fraction, null)

const before = run({}, { from: '2026-11-01', through: '2026-11-30' }).scores
assert.equal(before.nkAverage, expected.FA.withVerifiedNK.november)
assert.equal(a.scores.nkAverage, expected.FA.withVerifiedNK.december)
assert.ok(Math.abs(a.scores.nkAverage! - before.nkAverage! - expected.FA.withVerifiedNK.delta) < 1e-9)
assert.deepEqual(a.scores.nkIds, ['D2', 'D1'])
assert.equal(a.scores.latest[0].score, 15)
assert.ok(a.issues.some(i => i.id === 'unclassified' && i.reason === 'unverified'))
assert.equal(run({}, { studentId: 'FB' }).scores.nkAverage, 0)
assert.equal(run({}, { studentId: 'FC' }).scores.nkAverage, null)
const d1 = grades[2]
const d2 = grades[3]
assert.equal(run({ exams: [d1, d1, d2] }).scores.nkAverage, a.scores.nkAverage)
assert.equal(run({ exams: [{ ...d1, weight: 0 }] }).scores.nkAverage, null)
assert.equal(run({ exams: [{ ...d1, score: 11 }] }).scores.nkAverage, null)
assert.equal(run({ exams: [{ ...d1, source: 'school' }] }).scores.nkAverage, null)
assert.equal(run({ exams: [{ ...d1, attempt: 'superseded' }, d2] }).scores.nkAverage, 7.5)
assert.equal(run({ exams: [d1, d2].map(e => ({ ...e, seriesId: 'same' })) }).scores.nkAverage, null)
assert.equal(run({ exams: [d1, { ...d2, date: d1.date }] }).scores.latest.length, 2)
assert.equal(run({ exams: [{ ...d1, status: 'entering' }] }).scores.nkAverage, null)
assert.equal(run({ exams: [{ ...d1, result: 'exempt' }] }).scores.nkAverage, null)
assert.equal(run({ exams: [{ ...d1, attempt: undefined }] }).scores.nkAverage, null)
assert.equal(run({ exams: [{ ...d1, score: 6 }] }).scores.nkAverage, 6)
assert.equal(run({ exams: [d1, { ...d1, score: 6 }] }).scores.nkAverage, null)

const event = { studentId: 'FA', classId: 'X', date: '2026-12-31', id: 'A' }
const more = run({
  assignments: [{ ...event, status: 'completed' }, { ...event, status: 'completed' },
    { ...event, id: 'B', status: 'pending' }, { ...event, id: 'C', status: 'exempt' },
    { ...event, id: 'D', status: 'cancelled' }, { ...event, id: 'E', date: '2027-01-01', status: 'pending' }],
  praise: [{ ...event, confirmed: true, evidence: 'D1' }, { ...event, id: 'B', confirmed: false, evidence: 'D2' },
    { ...event, id: 'C', confirmed: true, evidence: '' }],
})
assert.equal(more.practice.fraction, 0.5)
assert.deepEqual(more.practice.ids, ['A', 'B'])
assert.equal(more.praise.count, 1)
assert.equal(run({ praise: [] }).praise.count, 0)
assert.deepEqual(base, original)
console.log('Student 360 metrics passed:', compared, server ? 'cases with Functions parity' : 'cases')
