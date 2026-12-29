import type { Firestore, Transaction } from 'firebase-admin/firestore'
import { tuitionStatus, tuitionWindow } from '../finance/tuitionPeriodState'
import { calculateStudent360, isBusinessDay360, type Lesson360 } from '../shared/student360'
import { effective, evaluate, type Config, type Sources } from '../shared/attention'
import { reconcile, type RecordSet } from '../shared/attentionFlow'
import { readDocuments, readStudents } from './sourceReads'

type Doc = FirebaseFirestore.QueryDocumentSnapshot
export const isOffSession = (d:Doc) => String(d.get('teacherNote')||'').includes('[NGHI_BUOI]') ||
  ['lop nghi','nghi buoi'].includes(String(d.get('content')||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase())

// Never accept evidence, dates, enrollment or status from a support command.
export async function sourceReader(db:Firestore,tx:Transaction,day:string,config:Config,finance:boolean,
  historical:boolean,rows:RecordSet[],existingRoster?:Doc[]) {
  const data=await readStudents(db,tx,rows.map(r=>r.studentId),existingRoster)
  const students=new Map(data.students.map(d=>[d.id,d]))
  const rosters=new Map<string,Doc[]>()
  for (const doc of data.roster) {
    const id=doc.get('studentId')
    if (!rosters.has(id)) rosters.set(id,[])
    rosters.get(id)!.push(doc)
  }
  const sessions = new Map<string,Promise<Doc[]>>()
  const agreements = new Map<string,Promise<FirebaseFirestore.DocumentData | undefined>>()
  const readAgreement = (id:string) => {
    if (!agreements.has(id)) agreements.set(id,tx.get(db.collection('tuitionAgreements').doc(id)).then(d=>d.data()))
    return agreements.get(id)!
  }
  let refunds:Promise<Doc[]>|undefined
  const refundDocs=()=>refunds??=tx.get(db.collection('financeAdjustments').where('type','in',['refund','reversal'])
    .select('status','effectiveDate','paymentId','type','originalType','amount')).then(q=>q.docs)
  const forClass = (id:string) => {
    if (!sessions.has(id)) sessions.set(id,tx.get(db.collection('lessonSessions').where('classId','==',id)
      .select('businessDate','teacherNote','content','status','attendanceState','startTime')).then(q=>q.docs))
    return sessions.get(id)!
  }
  const resolve = async (row:RecordSet) => {
    const {studentId,classId}=row
    const rules=effective(config,classId)
    const student=students.get(studentId)!
    const enrollments=(rosters.get(studentId)||[]).map(d=>({studentId,classId:String(d.get('classId')||''),startDate:String(d.get('startDate')||''),
      endDate:String(d.get('endDate')||''),status:String(d.get('status')||'')}))
    const active=enrollments.filter(e=>isBusinessDay360(e.startDate) && e.startDate<=day &&
      (e.status==='active'||(e.status==='closed' && e.endDate)) && (!e.endDate||isBusinessDay360(e.endDate)&&e.endDate>=day))
    const enrolled=student.exists && active.length===1 && active[0].classId===classId &&
      (historical || (active[0].status==='active' && student.get('status')==='active' && student.get('currentClassId')===classId))
    const facts:Sources={today:day}
    if (enrolled && rules.CC01.enabled) {
      const from=active[0].startDate
      const docs=(await forClass(classId)).filter(d=>d.get('businessDate')>=from && d.get('businessDate')<=day &&
        !isOffSession(d) && !['planned','voided'].includes(d.get('status')))
      const marks=await readDocuments(db,tx,docs.map(d=>d.ref.collection('attendance').doc(studentId)),
        ['studentId','status','attendanceType'])
      const lessons:Lesson360[]=docs.map((d,i)=>({id:d.id,classId,businessDate:d.get('businessDate'),off:false,
        status:d.get('status'),confirmed:d.get('status')==='recorded' && d.get('attendanceState')==='complete',
        attendanceState:d.get('attendanceState'),attendance:marks[i].exists ? [{studentId:marks[i].get('studentId'),
          status:marks[i].get('status'),attendanceType:marks[i].get('attendanceType')}] : []}))
      const summary=calculateStudent360({studentId,classId,from,through:day},{enrollments,lessons})
      const statuses=new Map(summary.attendance.records.map(a=>[a.id,a.status]))
      const gaps=new Set(summary.issues.map(i=>i.id))
      facts.attendance=docs.flatMap(d=>{
        const mark=statuses.get(d.id)
        if (!mark && !gaps.has(d.id)) return []
        const status=mark==='absent'||mark==='excused'||mark==='present'?mark:'missing'
        return [{id:d.id,date:d.get('businessDate'),time:d.get('startTime')||'',status,
          label:[status==='excused'?'Có phép':'Vắng',d.get('startTime'),d.get('content')].filter(Boolean).join(' · ')}]
      })
    }
    if (enrolled && finance && rules.HP01.enabled) {
      facts.overdue=[]
      const periods=await tx.get(db.collection('tuitionAccounts').doc(studentId).collection('periods'))
      // The stored balance can already include a Monday receipt when Sunday's week closes.
      const receipts=periods.empty?[]:(await tx.get(db.collection('payments').where('studentId','==',studentId)
        .select('tuitionPeriodId','status','paidDate','amount'))).docs
      const adjustments=receipts.length?await refundDocs():[]
      for (const p of periods.docs) {
        const r=p.data(),date=r.periodEndExclusive || r.dueDate
        if (!isBusinessDay360(date) || date>day || !isBusinessDay360(r.periodStart) || r.periodStart>day ||
          ['reviewRequired','cancelled'].includes(r.status) || r.requiresReview || r.reviewRequired) continue
        const agreement=r.agreementId ? await readAgreement(r.agreementId) : undefined
        const own=agreement?.studentId===studentId ? agreement : undefined
        if ((r.classId || own?.classId)!==classId || tuitionWindow(r,student.data(),own).needsReview) continue
        const history=(await tx.get(p.ref.collection('adjustments'))).docs
        const valid=history.filter(d=>!d.get('status')||d.get('status')==='confirmed')
        if ((r.adjustmentReason&&!history.length)||valid.some(d=>!isBusinessDay360(d.get('effectiveDate')))) continue
        const current=Number(r.originalAmountDue??r.amountDue??0)+valid.reduce((n,d)=>n+Number(d.get('amountDelta')||0),0)
        if (r.originalAmountDue!=null && current!==Number(r.amountDue)) continue
        const charge=Number(r.originalAmountDue??r.amountDue??0)+valid.filter(d=>d.get('effectiveDate')<=day)
          .reduce((n,d)=>n+Number(d.get('amountDelta')||0),0)
        const linked=receipts.filter(d=>d.get('tuitionPeriodId')===p.id)
        const paid=linked.filter(d=>(!d.get('status')||['confirmed','paid','active'].includes(d.get('status'))) &&
          isBusinessDay360(d.get('paidDate'))&&d.get('paidDate')<=day).reduce((n,d)=>n+Math.max(0,Number(d.get('amount')||0)),0)
        const refunded=adjustments.filter(d=>d.get('status')==='confirmed' && isBusinessDay360(d.get('effectiveDate')) &&
          d.get('effectiveDate')<=day && linked.some(pay=>pay.id===d.get('paymentId')) &&
          (d.get('type')==='refund'||d.get('originalType')==='refund'))
          .reduce((n,d)=>n+(d.get('type')==='refund'?1:-1)*Math.abs(Number(d.get('amount')||0)),0)
        if (tuitionStatus(r,day,charge,paid-Math.max(0,refunded))==='overdue')
          facts.overdue.push({id:p.id,date,label:'Kỳ từ '+r.periodStart+' · Hạn đóng '+date})
      }
    }
    const prior=row.episodes.filter(e=>finance || e.signal.code!=='HP01')
    const hidden=row.episodes.filter(e=>!finance && e.signal.code==='HP01')
    const episodes=reconcile(prior,evaluate(rules,facts,finance),rules,day,enrolled)
    return {...row,name:String(student.get('name')||row.name||studentId),episodes:[...episodes,...hidden]}
  }
  return { resolve, students }
}
