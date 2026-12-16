import assert from 'node:assert/strict'
import { profileHistory, schoolRange, type ProfileSource } from '../src/studentProfileHistory'
import { enrollments, lessons, exams } from './fixtures/student360'

const source: ProfileSource = {
  enrollments: enrollments.map(e => ({ ...e, endDate: e.endDate || '---' })),
  assessments: exams.map(e => e.assessment), scores: exams.map(e => e.entry),
  contractReady: true, loading: false, syncing: false, reload: async () => null,
}
const logs = lessons.map(l => ({
  id: l.id, classId: l.classId, rawDate: l.businessDate, date: l.businessDate, originalDate: l.businessDate,
  originalClassId: l.classId, content: l.content, homework: 'Ôn bài', teacherNote: 'PRIVATE_NOTE',
  caDay: '18:00', originalCaDay: '18:00', teacherName: '', present: 0, absent: 0, late: 0,
  profileLessonStatus: l.status, profileAttendanceState: l.attendanceState,
  attendanceList: l.attendance.map(a => ({ maHS: a.studentId, profileType: a.attendanceType, profileStatus: a.status })),
}))
const at = (student: string, date = '2026-12-16') =>
  profileHistory(student, student === 'FC' ? 'Y' : 'X', logs, source, date, '2026-2027')
const h = at('FA')
assert.deepEqual(schoolRange('2026-2027'), { from: '2026-06-01', through: '2027-06-30' })
assert.equal(h.sessions.filter(s => s.date.startsWith('2026-12')).length, 8)
assert.equal(h.sessions.filter(s => s.date.startsWith('2026-12') && s.status === 'present').length, 7)
assert.equal(h.timeline.filter(s => s.kind === 'lesson').length, 1)
assert.equal(h.timeline.find(s => s.kind === 'lesson')?.title, 'Có phép')
assert.equal(h.timeline.some(s => s.date > '2026-12-16'), false)
assert.deepEqual(h.results.map(s => s.id), ['unclassified', 'D2', 'D1', 'N2', 'N1'])
assert.equal(h.results[1].result, '15/20')
assert.equal(JSON.stringify(h).includes('PRIVATE_NOTE'), false)
assert.equal(at('FB').results[0].result, '0/10')
const moved = at('FC')
assert.deepEqual(moved.classes, ['Y', 'X'])
assert.equal(moved.sessions.filter(r => r.classId === 'X' && r.date.startsWith('2026-12')).length, 7)
assert.equal(moved.sessions.filter(r => r.classId === 'Y').length, 1)
assert.equal(moved.results.length, 0)
assert.equal(moved.timeline.filter(i => i.kind === 'registration').length, 3)
assert.equal(at('FA', '2026-12-31').sessions.filter(s => s.date.startsWith('2026-12')).length, 12)
const unverified = profileHistory('FA', 'X', [{ ...logs[2], profileAttendanceState: undefined },
  { ...logs[3], attendanceDeferred: true, attendanceList: undefined }], source, '2026-12-16')
assert.equal(unverified.sessions.length, 0)
assert.equal(unverified.issues[0].observed, 'Có mặt')
assert.equal(unverified.issues[1].reason, 'deferred')
assert.equal(at('not-enrolled').results.length, 0)
console.log('Student profile read-only history passed')
