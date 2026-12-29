import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import OverviewTab from '../src/OverviewTab'
import ReportsTab from '../src/ReportsTab'
import { noticeAttendance } from '../src/MonthlyNoticeModal'
import { portalAttendance } from '../src/PortalResults'
import { metricFor, scoreDistribution } from '../src/ScoresTab'
import { resolveAssessmentRoster } from '../src/useScores'
import { prepare } from '../src/attentionData'
import { profileHistory, uniqueScoreEntries, type ProfileSource } from '../src/studentProfileHistory'
import { calculateStudent360, exam360, type Lesson360 } from '../src/student360'
import { attendanceIndex, calcMonthlyExpense, calcMonthlyRevenue, classRoster, getActiveStudents,
  paymentClassId, getPaymentTuitionPeriod, getUniquePaidStudentIdsByReceiptPeriod } from '../src/measures'
import { buildFinanceDebtScope, isCollectibleDebt, studentDebt } from '../src/financeDebtScope'
import { fmtCompactVNDVi } from '../src/helpers'
import type { Assessment, Expense, Payment, ScoreEntry, TuitionPeriodRecord } from '../src/types'
import monthly from '../functions/src/shared/monthlyDrafts'
import { fakeStudent, settings } from './fixtures/studentAttention'

const studentId = 'HS1', classId = '12A', today = '2026-12-31'
const student = fakeStudent(studentId, 'An', classId)
const period = { m: 12, y: 2026 }
const scope = { studentId, classId, from: '2026-12-01', through: today }
const enrollments = [{studentId, classId, startDate: student.startDate, endDate: '', status: 'active'}]
const source: ProfileSource = { enrollments, scores: [], assessments: [], loading: false, contractReady: true,
  syncing: false, reload: async () => null }
const names = new Map([[studentId, student.name]])
const lessons: Lesson360[] = ['present','excused','absent'].map((status,i) => ({
  id: 'L'+i, classId, businessDate: '2026-12-0'+(i+1), status: 'recorded', confirmed: true, off: false,
  attendanceState: 'complete', attendance: [{studentId, status, attendanceType: 'regular'}],
}))
const logs = lessons.map(l => ({
  id: l.id, classId, date: l.businessDate, rawDate: l.businessDate, originalDate: l.businessDate,
  originalClassId: classId, originalCaDay: '18:00', caDay: '18:00', content: 'Toán', teacherName: '',
  teacherNote: '', homework: '', profileLessonStatus: l.status, profileAttendanceState: l.attendanceState,
  present: 99, absent: 0, late: 0, // stale cached counters must not override loaded marks
  attendanceList: l.attendance!.map(a => ({maHS:studentId, trangThai:a.status, profileStatus:a.status, profileType:'regular'})),
}))
const receipt = {id:'PT1', studentId, date:'02/12/2026', status:'confirmed', amount:350000, thangHP:11, namHP:2026, tuitionPeriodId:'P'} as Payment
const payments: Payment[] = [receipt, {...receipt,id:'PT2',status:'draft'}, {...receipt,id:'PT3',status:'voided'}]
const expenses = [{id:'R', date:today, amount:80000, status:'confirmed', linkedPaymentId:'PT1', sourceType:'tuition_refund'},
  {id:'V',date:today,amount:-30000,status:'confirmed',linkedPaymentId:'PT1',sourceType:'tuition_refund_reversal'}] as Expense[]
const periods = [{id:'P', studentId, classId, agreementId:'A', periodStart:'2026-11-01', periodEndExclusive:'2026-12-01',
  dueDate:'2026-11-10', amountDue:500000, status:'unpaid', version:1}] as TuitionPeriodRecord[]
const data = { students:[student], logs, enrollments, payments, expenses, periods, agreements:[] }

test('same attendance in Operations, 360, monthly draft, notice, Attention and Portal', () => {
  const replay = [...logs, logs[0]]
  const index = attendanceIndex(replay, period)
  const expected = {present:1, absent:1, excused:1, late:0, total:3, pct:33}
  assert.deepEqual(index.totals, expected)
  assert.deepEqual(index.byStudent.get(studentId), expected)
  assert.equal(index.streak(studentId,classId), 1)
  const history = profileHistory(studentId, classId, replay, source, today)
  assert.deepEqual(history.sessions.map(s=>s.status), ['absent','excused','present'])
  const attention = prepare({...data,logs:replay},settings,today).cases[0].data
  assert.deepEqual(attention.attendance?.map(a=>a.status),history.sessions.map(s=>s.status))
  assert.deepEqual(noticeAttendance(student,replay,period,today,source),expected)
  const drafts = monthly.drafts('2026-12',today,{names,enrollments:[...enrollments,...enrollments], lessons:[...lessons,...lessons]})
  assert.equal(drafts.length,1)
  assert.equal(drafts[0].metrics.find(m=>m.key==='attendance')?.current,'1/3')
  const portal = portalAttendance(replay.map(l=>({lessonId:l.id,date:l.date,classId,caDay:l.caDay,
    type:'regular',note:'',status:l.attendanceList[0].trangThai})))
  assert.deepEqual([portal.present,portal.absent,portal.excused,portal.rate],[1,1,1,33])
})

test('off, planned, invalid marks, duplicate students and deferred history are not regular attendance', () => {
  const base = logs[0]
  const excluded = [{...base,content:'Lớp nghỉ'},{...base,profileLessonStatus:'planned'},
    {...base,attendanceList:[...base.attendanceList,...base.attendanceList]},
    {...base,attendanceList:[{...base.attendanceList[0],profileStatus:'?'}]},
    {...base,attendanceList:[{...base.attendanceList[0],profileType:'extra'}]},
    {...base,deferredAttendance:true,attendanceList:[]}].map((l,i)=>({...l,id:String(i)}))
  assert.equal(attendanceIndex(excluded).byStudent.size,0)
  assert.equal(noticeAttendance(student,excluded,period,today,source).total,0)
  assert.equal(prepare({...data,logs:excluded},settings,today).deferred,true)
  assert.ok(profileHistory(studentId,classId,excluded,source,today).issues.some(i=>i.reason==='deferred'))
})

test('one draft per class after transfer and one mark per overlapping interval', () => {
  const overlapping = [...enrollments, {...enrollments[0],startDate:'2026-12-02',endDate:'2026-12-03',status:'closed'}]
  const input = { names, lessons, enrollments: [...overlapping, {...enrollments[0],classId:'12B',startDate:'2026-12-15'}] }
  const rows = monthly.drafts('2026-12',today,input)
  assert.equal(rows.length,2)
  assert.equal(new Set(rows.map(row=>row.key)).size,2)
  const stats = calculateStudent360(scope,input)
  assert.equal(stats.attendance.state,'partial')
  assert.equal(stats.attendance.denominator,3)
  assert.equal(rows.find(row=>row.classId===classId)?.metrics.find(m=>m.key==='attendance')?.current,'1/3')
})

test('same verified exams, weights, grading thresholds and roster scope', () => {
  const assessments: Assessment[] = [20,10].map((maxScore,i)=>({id:'E'+i,name:'Bài '+i,date:logs[i].date,
    type:'quick',classId,topic:'',note:'',weight:i+1,maxScore,status:'finalized'}))
  const scores: ScoreEntry[] = assessments.map((a,i)=>({id:a.id,studentId,assessmentId:a.id,score:i?7:20,status:'scored',comment:''}))
  const exams = assessments.map((a,i)=>exam360(a,scores[i],{source:'nk',attempt:'official'}))
  const map = new Map(scores.map(s=>[s.assessmentId+':'+studentId,s]))
  const metric = metricFor(studentId,[...assessments,{...assessments[0],id:'other'}],map,{other:['B']})
  assert.equal(metric.missing,0)
  assert.equal(metric.average,8)
  assert.equal(scoreDistribution([metric]).from8,1)
  assert.equal(calculateStudent360(scope,{enrollments,exams}).scores.nkAverage,metric.average)
  assert.equal(monthly.drafts('2026-12',today,{enrollments,exams,names})[0].metrics.find(m=>m.key==='score')?.current,'8,0 · 2 bài')
  assert.equal(profileHistory(studentId,classId,logs,{...source,scores,assessments},today).results.length,metric.count)
  assert.equal(uniqueScoreEntries([...scores,{...scores[0],score:1}]).length,1)
  assert.deepEqual(resolveAssessmentRoster(classId,today,[{...enrollments[0],startDate:'2027-01-01'}],[student]),[])
})

test('current roster, cash versus tuition month, refund reversal, debt and HP01', () => {
  assert.deepEqual(classRoster(data.students,classId,period),getActiveStudents(data.students))
  assert.deepEqual(classRoster(data.students,classId),data.students)
  assert.deepEqual(getPaymentTuitionPeriod(receipt),{m:11,y:2026})
  assert.equal(paymentClassId({...receipt,maLop:'12B'},data.students),'12B')
  assert.equal(calcMonthlyRevenue(payments,11,2026),0)
  assert.equal(calcMonthlyRevenue(payments,12,2026),350000)
  assert.equal(calcMonthlyExpense(expenses,12,2026),50000)
  assert.equal(getUniquePaidStudentIdsByReceiptPeriod(payments,period).size,1)
  const params = {...data,today,month:'',periods:[...periods,{...periods[0],studentId:'B',amountDue:700000},
    {...periods[0],id:'future',periodStart:'2027-01-01'},{...periods[0],id:'review',status:'reviewRequired' as const}]}
  const finance = buildFinanceDebtScope(params)
  const profile = studentDebt(student,params)
  assert.equal(profile.totalDue,200000)
  assert.deepEqual(finance.rowsByStudent.get(studentId)?.filter(isCollectibleDebt),profile.openRows)
  assert.deepEqual(prepare(params,settings,today).cases[0].data.overdue?.map(r=>r.id),profile.openRows.map(r=>r.periodId))
})

test('rendered Overview and Reports agree on receipt date, signed expense and attendance', () => {
  const noop = () => {}
  const props = {students:data.students, payments, expenses, tlogs:logs, curMo:12,curYr:2026,baseTuition:0,
    uClasses:[],isPaid:()=>false,summary:null,goTraining:noop,goOperations:noop,goFinance:noop,
    onAddDiary:noop,onAddIncome:noop,onAddExpense:noop}
  const overview = renderToStaticMarkup(createElement(OverviewTab,props))
  const reports = renderToStaticMarkup(createElement(ReportsTab,props))
  for (const html of [overview,reports]) {
    assert.ok(html.includes(fmtCompactVNDVi(350000)))
    assert.ok(html.includes('33%'))
  }
  assert.ok(reports.includes(fmtCompactVNDVi(50000)))
  assert.ok(reports.includes('Có mặt 1 · Vắng 1 · Phép 1'))
})
