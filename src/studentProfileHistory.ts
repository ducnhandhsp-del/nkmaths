import { buildSchoolYearMonths, formatDate, parseSchoolYear } from './helpers'
import { businessDay360, calculateStudent360, enrollment360, lesson360, uniqueSnapshots } from './student360'
import type { useScores } from './useScores'
import type { TeachingLog } from './types'
import type { JournalKind } from './studentJournal'

export type ProfileSource = Pick<ReturnType<typeof useScores>,
  'assessments' | 'scores' | 'enrollments' | 'loading' | 'syncing' | 'contractReady' | 'reload'>
type ProfileLog = Omit<TeachingLog, 'attendanceList'> & {
  profileLessonStatus?: string
  profileAttendanceState?: string
  attendanceDeferred?: boolean
  deferredAttendance?: boolean
  attendanceList?: { maHS?: string; profileType?: string; profileStatus?: string }[]
}
export type HistoryItem = {
  id: string; date: string; classId: string; title: string; detail: string
  kind: 'registration' | 'lesson' | 'score' | 'report' | 'payment' | JournalKind; status?: string; result?: string; created?: number
  report?:import('../functions/src/shared/monthlyPublication').ReportSummary
}
export const newest = (a: HistoryItem, b: HistoryItem) =>
  b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0) || a.id.localeCompare(b.id)

export function schoolRange(year: string) {
  const months = buildSchoolYearMonths(year)
  const first = months[0], last = months[months.length - 1]
  return { from: first.y + '-' + String(first.m).padStart(2, '0') + '-01',
    through: new Date(Date.UTC(last.y, last.m, 0)).toISOString().slice(0, 10) }
}

export function uniqueScoreEntries(entries: ProfileSource['scores']) {
  return [...uniqueSnapshots(entries, e => JSON.stringify([e.assessmentId, e.studentId]), () => {}).values()]
}

export function profileHistory(studentId: string, currentClass: string, logs: ProfileLog[],
  source: ProfileSource, today: string, year?: string) {
  const enrollments = source.enrollments.filter(e => e.studentId === studentId).map(enrollment360)
  const classes = [...new Set(enrollments.map(e => e.classId).filter(Boolean))]
  classes.sort((a, b) => Number(b === currentClass) - Number(a === currentClass))
  const registrations: HistoryItem[] = []
  const sessions: HistoryItem[] = []
  const issues: { id: string; classId: string; date: string; reason: string; observed?: string }[] = []
  const results: HistoryItem[] = []
  const eligible = (classId: string, date: string) => !!date && date <= today &&
    enrollments.filter(e => e.classId === classId && e.startDate && e.startDate <= date &&
      (e.status === 'active' || (e.status === 'closed' && e.endDate)) &&
      (!e.endDate || (e.endDate !== 'invalid' && e.endDate >= date))).length === 1
  for (const e of enrollments) {
    const { classId, startDate, endDate } = e
    if (!startDate || endDate === 'invalid' || !eligible(classId, startDate)) continue
    const detail = 'Từ ' + formatDate(startDate) + (endDate ? ' đến ' + formatDate(endDate) : ' · Đăng ký đang mở')
    const id = classId + ':' + startDate
    registrations.push({ id, date: startDate, classId, title: 'Bắt đầu học lớp ' + classId, detail, kind: 'registration' })
    if (endDate && endDate <= today) registrations.push({ id: id + ':end', date: endDate, classId,
      title: 'Kết thúc học lớp ' + classId, detail, kind: 'registration' })
  }
  // Provisional coverage of recorded lessons only. No separate approval is inferred.
  const lessons = logs.filter(l => classes.includes(l.classId)).map(l => lesson360({
    id: l.id || l.maBuoi || '', classId: l.classId, businessDate: l.rawDate || l.date,
    status: l.profileLessonStatus || '', attendanceState: l.profileAttendanceState,
    attendanceDeferred: l.deferredAttendance || l.attendanceDeferred, content: l.content, teacherNote: l.teacherNote,
    attendance: l.attendanceList?.filter(a => a.maHS === studentId).map(a => ({
      studentId, status: a.profileStatus || '', attendanceType: a.profileType || '',
    })),
  }, l.profileLessonStatus === 'recorded' && l.profileAttendanceState === 'complete'))
  const byId = new Map(logs.map(l => [l.id || l.maBuoi, l]))
  for (const classId of classes) {
    const summary = calculateStudent360({ studentId, classId, from: '1900-01-01', through: today }, { enrollments, lessons })
    for (const issue of summary.issues) {
      const log = byId.get(issue.id)
      const marks = log?.attendanceList?.filter(a => a.maHS === studentId)
      const raw = marks?.length === 1 && !log?.deferredAttendance && !log?.attendanceDeferred ? marks[0].profileStatus : ''
      const observed = raw === 'present' ? 'Có mặt' : raw === 'absent' ? 'Vắng' : raw === 'excused' ? 'Có phép' : ''
      issues.push({ ...issue, classId, date: log ? businessDay360(log.rawDate || log.date) : '', observed })
    }
    for (const item of summary.attendance.records) {
      const log = byId.get(item.id)!
      const title = item.status === 'present' ? 'Có mặt' : item.status === 'absent' ? 'Vắng' : 'Có phép'
      const detail = [log.caDay, log.content, log.homework && log.homework !== '---' ? 'Bài giao chung · ' + log.homework : '']
        .filter(t => t && t !== '---').join(' · ')
      sessions.push({ ...item, classId, kind: 'lesson', title, detail: detail || 'Chưa ghi nội dung buổi học' })
    }
  }
  const assessments = new Map(source.assessments.map(a => [a.id, a]))
  const seen = new Set<string>()
  for (const entry of uniqueScoreEntries(source.scores)) {
    if (entry.studentId !== studentId || entry.status !== 'scored' || entry.score == null || !Number.isFinite(entry.score)) continue
    const a = assessments.get(entry.assessmentId)
    if (!a || a.status !== 'finalized' || a.sourceType === 'homework' || seen.has(a.id)) continue
    const date = businessDay360(a.date)
    if (!eligible(a.classId, date) || !Number.isFinite(a.maxScore) || a.maxScore <= 0 || entry.score < 0 || entry.score > a.maxScore) continue
    seen.add(a.id)
    results.push({ id: a.id, date, classId: a.classId, title: a.name, kind: 'score',
      result: entry.score.toLocaleString('vi-VN') + '/' + a.maxScore.toLocaleString('vi-VN'),
      detail: ['Sổ điểm · Đã chốt', a.topic].filter(Boolean).join(' · ') })
  }
  results.sort(newest)
  sessions.sort(newest)
  const timeline = [...registrations, ...results, ...sessions.filter(s => s.status !== 'present')].sort(newest)
  const years = new Set<string>()
  const configured = parseSchoolYear(year)
  if (year === configured.start + '-' + configured.end) years.add(year)
  for (const item of [...timeline, ...sessions]) {
    const y = Number(item.date.slice(0, 4)) - (item.date.slice(5, 7) < '06' ? 1 : 0)
    years.add(y + '-' + (y + 1))
  }
  return { classes, sessions, results, timeline, issues, years: [...years].sort().reverse() }
}
