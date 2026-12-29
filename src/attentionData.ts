import rules, { type Config, type Sources, type Signal, type Code } from '../functions/src/shared/attention'
import { buildFinanceDebtScope, isCollectibleDebt } from './financeDebtScope'
import { formatDate, isStudentActive } from './helpers'
import { businessDay360, calculateStudent360, enrollment360, lesson360 } from './student360'
import type { ScoreEnrollment } from './useScores'
import type { Expense, Payment, Student, TeachingLog, TuitionAgreementRecord, TuitionPeriodRecord } from './types'

export { rules }
export type { Config, Code, Signal, Sources }
export type Settings = { config: Config; version: number; updatedAt: number; scope: string[] | null; finance: boolean }
type Log = Omit<TeachingLog,'attendanceList'> & {
  profileLessonStatus?: string; profileAttendanceState?: string; attendanceDeferred?: boolean; deferredAttendance?: boolean
  attendanceList?: {maHS?:string; profileStatus?:string; profileType?:string}[]
}
export type Data = {
  students: Student[]; enrollments: ScoreEnrollment[]; logs: Log[]
  agreements: TuitionAgreementRecord[]; periods: TuitionPeriodRecord[]; payments: Payment[]; expenses: Expense[]
}
export type Case = { student: Student; data: Sources }
export type Row = { student: Student; reasons: Signal[] }
export type Prepared = { cases: Case[]; incomplete: number; deferred: boolean; supported: Code[] }

export function prepare(data:Data, settings:Settings, today:string): Prepared {
  const {scope,finance} = settings
  const roster = data.enrollments.map(enrollment360)
  const sessions = data.logs.map(l => lesson360({
    id:l.id || l.maBuoi || '', classId:l.classId, businessDate:l.rawDate || l.date,
    status:l.profileLessonStatus || '', attendanceState:l.profileAttendanceState,
    attendanceDeferred:l.deferredAttendance || l.attendanceDeferred, content:l.content, teacherNote:l.teacherNote,
    attendance:l.attendanceList?.map(a=>({studentId:a.maHS || '',status:a.profileStatus || '',attendanceType:a.profileType || ''})),
  }, l.profileLessonStatus === 'recorded' && l.profileAttendanceState === 'complete'))
  const originals = new Map(data.logs.map(l=>[l.id || l.maBuoi,l]))
  const debt = finance && data.periods.length ? buildFinanceDebtScope({ month:'',today, students:data.students,
    agreements:data.agreements,periods:data.periods,payments:data.payments,expenses:data.expenses }) : null
  const periods = new Map(data.periods.map(p=>[p.studentId+':'+p.id,p]))
  const agreements = new Map(data.agreements.map(a=>[a.studentId+':'+a.id,a]))
  const cases:Case[] = []
  let incomplete = 0, deferred = false
  const supported: Code[] = []
  for (const student of data.students) {
    const { classId, id:studentId } = student
    if (!classId || !isStudentActive(student) || (scope && !scope.includes(classId))) continue
    const active = roster.filter(e=>e.studentId===studentId && e.status==='active' && e.startDate &&
      e.startDate<=today && (!e.endDate || (e.endDate!=='invalid' && e.endDate>=today)))
    if (active.length!==1 || active[0].classId!==classId) { incomplete++; continue }
    const from = active[0].startDate
    const summary = calculateStudent360({studentId,classId,from,through:today},{enrollments:roster,lessons:sessions})
    const attendance: NonNullable<Sources['attendance']> = summary.attendance.records.map(a=>{
      const log = originals.get(a.id)
      const status = a.status==='absent' ? 'absent' : a.status==='excused' ? 'excused' : 'present'
      const label = status==='absent' ? 'Vắng' : status==='excused' ? 'Có phép' : 'Có mặt'
      return {id:a.id,date:a.date,time:log?.caDay,status,label:[label,log?.caDay,log?.content].filter(Boolean).join(' · ')}
    })
    if (attendance.length && !supported.includes('CC01')) supported.push('CC01')
    let unknown = false
    let latestDeferred = ''
    for (const issue of summary.issues) {
      if (issue.reason === 'overlap' && attendance.some(a => a.id === issue.id)) continue
      const log = originals.get(issue.id)
      const date = log && businessDay360(log.rawDate || log.date)
      if (issue.reason==='outsideEnrollment' && date && date<from) continue
      if (!date || issue.domain==='enrollments') { unknown=true; continue }
      if (issue.reason==='deferred' && date>latestDeferred) latestDeferred=date
      attendance.push({id:issue.id,date,status:'missing',time:log?.caDay,label:'Chưa xác minh'})
    }
    const rule = rules.effective(settings.config,classId).CC01
    const needsHistory = !!latestDeferred && !attendance.some(a=>a.date>latestDeferred &&
      (a.status==='present' || (a.status==='excused' && !rule.include)))
    if (needsHistory && rule.enabled) deferred=true
    if (needsHistory || summary.issues.some(i=>i.reason!=='deferred')) incomplete++
    const facts: Sources = {today, attendance:unknown ? undefined : attendance}
    if (debt) {
      facts.overdue = []
      for (const row of debt.rowsByStudent.get(studentId) || []) {
        const period = periods.get(studentId+':'+row.periodId)
        if (!period) continue
        const sourceClass = period.classId || agreements.get(studentId+':'+period.agreementId)?.classId
        if (sourceClass!==classId || row.requiresReview || row.outsideEnrollment) continue
        if (!supported.includes('HP01')) supported.push('HP01')
        const date = businessDay360(period.periodEndExclusive || period.dueDate)
        if (date && row.status==='overdue' && isCollectibleDebt(row)) {
          facts.overdue.push({id:row.periodId,date,label:'Kỳ từ '+formatDate(row.periodStart)+' · Hạn đóng '+formatDate(date)})
        }
      }
    }
    cases.push({student,data:facts})
  }
  return {cases,incomplete,deferred,supported}
}

export function list(cases: Case[], config: Config, finance: boolean) {
  const attention:Row[] = [], positive:Row[] = []
  for (const {student,data} of cases) {
    const all = rules.evaluate(rules.effective(config,student.classId),data,finance)
    const reasons = all.filter(s=>s.code!=='TB01')
    const progress = all.filter(s=>s.code==='TB01')
    if (reasons.length) attention.push({student,reasons})
    if (progress.length) positive.push({student,reasons:progress})
  }
  const earliest = (row:Row) => row.reasons.flatMap(r=>r.evidence.map(e=>e.date)).sort()[0]
  attention.sort((a,b)=>b.reasons[0].level-a.reasons[0].level || b.reasons.length-a.reasons.length ||
    earliest(a).localeCompare(earliest(b)) || a.student.id.localeCompare(b.student.id))
  return {attention,positive}
}
export function changes(before: Row[], after: Row[]) {
  const ids = new Set(before.map(r=>r.student.id))
  const retained = after.filter(r=>ids.has(r.student.id)).length
  return { joined:after.length-retained,retained,left:before.length-retained }
}
