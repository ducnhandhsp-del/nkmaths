import assert from 'node:assert/strict'
import { isLessonOffLog, parseDMY } from '../src/helpers'
import { calcStudentAbsenceStreak, calcStudentAttendance } from '../src/measures'
import { metricFor } from '../src/ScoresTab'
import { resolveAssessmentRoster } from '../src/useScores'
import type { TeachingLog } from '../src/types'
import { checks, enrollments, exams, expected, lessons, students, variants, verifiedNK, viewers } from './fixtures/student360'

// Baseline only. These checks exercise existing helpers and validate fixture integrity.
// Permission expectations are inputs for later emulator tests, not authorization checks.
const roster = (id: string, date: string) => resolveAssessmentRoster(id, date, enrollments, students)
assert.deepEqual(roster('X', '14/12/2026'), ['FA', 'FB', 'FC'])
assert.deepEqual(roster('X', '2026-12-15'), ['FA', 'FB'])
assert.deepEqual(roster('Y', '2026-12-15'), ['FC'])
assert.equal(students[0].name, students[1].name)
assert.equal(new Set(lessons.map(l => l.id)).size, lessons.length)
assert.equal(viewers.length, 3)
const december = { m: 12, y: 2026 }
const logs: TeachingLog[] = lessons.filter(l => l.status !== 'voided').map(l => ({
  id: l.id, rawDate: l.businessDate, date: l.businessDate, originalDate: l.businessDate,
  classId: l.classId, originalClassId: l.classId, caDay: '18:00', originalCaDay: '18:00',
  content: l.content, homework: '', teacherNote: '', teacherName: 'GV mẫu',
  present: l.attendance.filter(a => a.status === 'present').length,
  absent: l.attendance.filter(a => a.status === 'absent').length, late: 0,
  attendanceList: l.attendance.map(a => ({ maHS: a.studentId, trangThai: a.status, attendanceType: a.attendanceType })),
}))
const x = logs.filter(l => l.classId === 'X')
const y = logs.filter(l => l.classId === 'Y')
assert.equal(x.filter(isLessonOffLog).length, 1)
const a = calcStudentAttendance(x, 'FA', december)
assert.deepEqual([a.present, a.excused, a.absent, a.total], [11, 1, 0, expected.FA.decemberX.sessions])
assert.equal(calcStudentAttendance(y, 'FA', december).present, expected.FA.decemberX.extraY)
assert.equal(calcStudentAttendance(x, 'FC', december).total, expected.FC.decemberX)
assert.equal(calcStudentAttendance(y, 'FC', december).total, expected.FC.decemberY)
const reports = new Set<string>()
for (const l of logs) {
  if (!l.date.startsWith('2026-12') || isLessonOffLog(l)) continue
  for (const id of roster(l.classId, l.date)) reports.add(id + ':' + l.classId)
}
assert.deepEqual([...reports].sort(), expected.decemberReports)
const throughDec1 = x.filter(l => parseDMY(l.date) <= parseDMY('01/12/2026'))
assert.equal(calcStudentAbsenceStreak(throughDec1, 'FB', 'X'), expected.FB.streakAtDec1)
assert.equal(calcStudentAbsenceStreak(throughDec1, 'FB', 'X', december), expected.FB.streakDecOnlyAtDec1)
const corrected = throughDec1.map(l => l.id !== variants.corrected.id ? l : {
  ...l, attendanceList: variants.corrected.attendance.map(a => ({ maHS: a.studentId, trangThai: a.status })),
})
assert.equal(calcStudentAbsenceStreak(corrected, 'FB', 'X'), expected.FB.streakAfterCorrection)
assert.equal(variants.deferred.attendanceList, undefined)
assert.equal(variants.missing.attendance.length, 0)
assert.ok(!variants.incompleteRoster.attendance.some(a => a.studentId === 'FB'))
for (const item of checks) {
  const record = lessons.find(l => l.id === item.lessonId)?.attendance.find(a => a.studentId === item.studentId)
  assert.equal(record?.status, item.homework === 'excused' ? 'excused' : 'present')
}
assert.deepEqual([checks.filter(c => c.homework === 'full').length,
  checks.filter(c => ['full', 'partial', 'none'].includes(c.homework)).length], expected.FA.withChecks.homework)
assert.deepEqual([checks.filter(c => c.formula === 'known').length,
  checks.filter(c => ['known', 'weak', 'unknown'].includes(c.formula)).length], expected.FA.withChecks.formula)
assert.equal(checks.filter(c => c.late).length, expected.FA.withChecks.late)
const entries = new Map(exams.map(({ entry }) => [entry.assessmentId + ':' + entry.studentId, entry]))
const approved = exams.map(e => e.assessment).filter(a => verifiedNK.includes(a.id) && a.status === 'finalized')
const nov = approved.filter(a => a.date.startsWith('2026-11'))
const dec = approved.filter(a => a.date.startsWith('2026-12'))
const before = metricFor('FA', nov, entries).average
const after = metricFor('FA', dec, entries).average
assert.equal(before, expected.FA.withVerifiedNK.november)
assert.equal(after, expected.FA.withVerifiedNK.december)
assert.ok(Math.abs(after - before - expected.FA.withVerifiedNK.delta) < 1e-9)
assert.deepEqual([before, after, after - before].map(n => Number(n.toFixed(1))), expected.FA.withVerifiedNK.displayed)
assert.equal(metricFor('FB', dec, entries).average, expected.FB.decemberScore)
assert.equal(metricFor('FC', dec, entries).average, null)
console.log('Student 360 baseline passed: synthetic fixtures, enrollment, attendance, streaks and score helpers')
