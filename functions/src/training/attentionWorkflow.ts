import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import type { Actor } from '../shared/contracts'
import { hasCapability } from '../shared/permissions'
import { payloadHash } from '../shared/idempotency'
import { evaluateDomainWriteAccess } from '../shared/mutations'
import { isBusinessDay360 } from '../shared/student360'
import { type Config } from '../shared/attention'
import { actions, atWeek, last, monday, pending, shift, visible, type Command, type Person, type RecordSet, type Update } from '../shared/attentionFlow'
import { TRAINING_CONTRACT_VERSION } from './contracts'
import { historyToday } from './studentHistory'
import { sourceReader } from './attentionSources'
import { enrollmentFields } from './sourceReads'

const reject = () => new HttpsError('permission-denied','Chưa được phân công hoặc không có quyền với lớp này.')
const invalid = () => new HttpsError('invalid-argument','Kiểm tra lý do, nội dung, người phụ trách và ngày hẹn.')
const candidateLimit = 500
const key = (v:unknown):v is string => typeof v==='string' && !!v.trim() && v.length<=120 && !/[/\u0000-\u001f]/.test(v) && !['.','..'].includes(v)
const strings = (v:unknown):string[] => Array.isArray(v)?v.filter(key):[]
const id = (r:Pick<RecordSet,'classId'|'studentId'>)=>payloadHash([r.classId,r.studentId])
const empty = (classId:string,studentId:string):RecordSet=>({classId,studentId,name:'',episodes:[]})
const allowed = (classes:string[]|null,cls:string)=>!classes || classes.includes(cls)
const scope = (row:RecordSet,finance:boolean)=>({...row,episodes:row.episodes.filter(e=>visible(e,finance))})
const weekRef=(db:Firestore,start:string)=>db.collection('attentionWeeks').doc(start)
async function batches(rows:RecordSet[],resolve:(row:RecordSet)=>Promise<RecordSet>) {
  const result:RecordSet[]=[]
  for (let i=0;i<rows.length;i+=8) result.push(...await Promise.all(rows.slice(i,i+8).map(resolve)))
  return result
}

async function rights(db:Firestore,tx:Transaction,actor:Actor) {
  const owner=actor.role==='owner'
  const [accounts,grants]=await Promise.all([
    tx.get(db.collection('users').where('status','==','active').select('status','role','displayName')),
    tx.get(db.collection('studentHistoryGrants').select('writeClasses','readClasses')),
  ])
  const self=accounts.docs.find(d=>d.id===actor.uid)
  if (!self || self.get('status')!=='active' || self.get('role')!==actor.role) throw reject()
  const byUid=new Map(grants.docs.map(d=>[d.id,d]))
  const grant=(uid:string)=>byUid.get(uid)
  const read=owner?null:strings(grant(actor.uid)?.get('readClasses'))
  const people:Person[]=[]
  for (const d of accounts.docs) {
    if (d.get('status')!=='active'||!['admin','owner'].includes(d.get('role'))) continue
    const g=grant(d.id)
    const classes=d.get('role')==='owner'?read:strings(g?.get('writeClasses')).filter(c=>
      allowed(read,c) && strings(g?.get('readClasses')).includes(c))
    if (!classes || classes.length) people.push({uid:d.id,name:String(d.get('displayName')|| (d.get('role')==='owner'?'Chủ lớp':'Quản trị viên '+d.id.slice(-5))),classes})
  }
  const me=people.find(p=>p.uid===actor.uid)
  const writable=owner?null:me?.classes||[]
  return {uid:actor.uid,owner,people,writable,read,finance:hasCapability(actor,'finance.view')}
}

async function gate(db:Firestore,tx:Transaction,training=false) {
  const routing=(await tx.get(db.doc('settings/backendRouting'))).data()||{}
  if (!evaluateDomainWriteAccess(routing,'reports','reports-v1').allowed ||
    (training && !evaluateDomainWriteAccess(routing,'training',TRAINING_CONTRACT_VERSION).allowed))
    throw new HttpsError('failed-precondition','Ghi dữ liệu đang khóa.')
}

async function save(db:Firestore,tx:Transaction,actor:Actor,c:Command,today:string) {
  if (!c || !key(c.studentId)||!key(c.classId)||!key(c.requestId)||!Object.hasOwn(actions,c.action) ||
    !Array.isArray(c.ids)||!c.ids.length || c.ids.length>20 || !c.ids.every(key) || new Set(c.ids).size!==c.ids.length ||
    typeof c.note!=='string'||!c.note.trim()||c.note.length>1000 ||
    (c.action==='follow' ? !isBusinessDay360(c.due)||c.due<today||!key(c.assigned) : c.due!==''||c.assigned!=='')) throw invalid()
  const a=await rights(db,tx,actor)
  if (!allowed(a.writable,c.classId)) throw reject()
  await gate(db,tx,true)
  const eventId=payloadHash(['attention',actor.uid,c.requestId])
  const event=db.collection('studentHistory').doc(c.studentId).collection('events').doc(eventId)
  const existing=await tx.get(event)
  const hash=payloadHash(c)
  if (existing.exists) {
    if (existing.get('hash')!==hash) throw new HttpsError('already-exists','Mã lưu đã dùng cho nội dung khác.')
    return {id:eventId}
  }
  const person=a.people.find(p=>p.uid===c.assigned && allowed(p.classes,c.classId))
  if (c.action==='follow'&&!person) throw reject()
  const ref=db.collection('attentionCases').doc(id(c))
  const prev=(await tx.get(ref)).data() as RecordSet|undefined
  const cfg=(await tx.get(db.doc('attentionSettings/current'))).get('config') as Config
  if (!prev||!cfg) throw invalid()
  const {resolve,students}=await sourceReader(db,tx,today,cfg,a.finance,false,[prev])
  const row=await resolve(prev)
  const selected=row.episodes.filter(e=>c.ids.includes(e.id))
  if (selected.length!==c.ids.length || selected.some(e=>!visible(e,a.finance) ||
    (!a.owner && pending(e) && last(e)?.assigned!==a.uid))) throw reject()
  if (selected.some(e=>e.closed&&!pending(e))) throw new HttpsError('aborted','Lý do đã thay đổi. Hãy tải lại.')
  const student=students.get(c.studentId)
  if (!student || student.get('currentClassId')!==c.classId || student.get('status')!=='active' ||
    selected.some(e=>e.why==='Kết thúc đăng ký')) throw reject()
  const u:Update={id:eventId,action:c.action,date:today,by:a.uid,author:a.people.find(p=>p.uid===a.uid)!.name,
    assigned:c.assigned,person:person?.name||'',due:c.due}
  selected.forEach(e=>e.updates.push(u))
  const now=Timestamp.now()
  tx.set(ref,row)
  tx.create(event,{schemaVersion:1,hash,classId:c.classId,date:today,kind:c.action==='parent'?'contact':'support',
    content:actions[c.action]+' · '+c.ids.join(', ')+'\n'+c.note.trim(),channel:c.action==='parent'?'Trao đổi trực tiếp hoặc từ xa':'',
    followUp:person?person.name+' · '+c.due:'',attentionIds:c.ids,internal:true,financeOnly:selected.some(e=>e.signal.code==='HP01'),
    author:u.author,createdBy:a.uid,createdAt:now})
  tx.create(db.collection('auditLogs').doc(),{schemaVersion:2,actorUid:a.uid,actorRole:actor.role,action:'attention.support',
    entityType:'studentHistory',entityId:eventId,requestId:c.requestId,occurredAt:now,resultCode:'SUCCESS',source:'admin-web'})
  return {id:eventId}
}

const recorded=async(db:Firestore,tx:Transaction)=> (await tx.get(db.collection('attentionCases'))).docs.map(d=>d.data() as RecordSet)
const signature=(row:RecordSet)=>payloadHash(row.episodes.filter(e=>!e.closed).map(e=>e.signal))

// One atomic manifest and its rows. Running again never overwrites an earlier close.
export async function closeAttentionWeek(db:Firestore,start:string,actor?:Actor) {
  if (!isBusinessDay360(start)||monday(start)!==start||start>=monday(historyToday())) throw invalid()
  return db.runTransaction(async tx=>{
    if (actor && !(await rights(db,tx,actor)).owner) throw reject()
    const ref=weekRef(db,start)
    if ((await tx.get(ref)).exists) return {start,created:false}
    const settings=await tx.get(db.doc('attentionSettings/current'))
    if (!settings.exists) return {start,created:false}
    await gate(db,tx)
    const end=shift(start,6)
    const config=settings.get('config') as Config
    const inputs=new Map<string,RecordSet>()
    for (const row of await recorded(db,tx)) inputs.set(id(row),row)
    const roster=await tx.get(db.collection('enrollments').select(...enrollmentFields))
    for (const doc of roster.docs) {
      const r=doc.data()
      if (!key(r.classId)||!key(r.studentId)||r.startDate>end || (r.endDate && r.endDate<start)) continue
      const row=empty(r.classId,r.studentId)
      if (!inputs.has(id(row))) inputs.set(id(row),row)
    }
    const candidates=[...inputs.values()]
    const {resolve}=await sourceReader(db,tx,end,config,true,true,candidates,roster.docs)
    const rows=(await batches(candidates,row=>resolve({...row,episodes:atWeek(row.episodes,start)})))
      .filter(row=>row.episodes.length)
    tx.create(ref,{start,end,version:settings.get('version'),config,closedAt:Timestamp.now(),by:actor?.uid||'scheduler'})
    for (const row of rows) tx.create(ref.collection('rows').doc(id(row)),row)
    return {start,created:true}
  })
}

export async function attentionWorkflow(db:Firestore,actor:Actor,input:Record<string,unknown>) {
  const today=historyToday()
  if (input.action==='close') return closeAttentionWeek(db,String(input.week||''),actor)
  if (input.action==='save') return db.runTransaction(tx=>save(db,tx,actor,input.command as Command,today))
  if (input.action!=='read') throw invalid()
  return db.runTransaction(async tx=>{
    const a=await rights(db,tx,actor)
    const {read,finance,...permissions}=a
    const week=String(input.week||'')
    const manifests=await tx.get(db.collection('attentionWeeks').select(...(week?['config','version','closedAt']:[])))
    const weeks=manifests.docs.map(d=>d.id).sort().reverse()
    if (week && !weeks.includes(week)) throw invalid()
    const ref=week?weekRef(db,week):db.doc('attentionSettings/current')
    const settings=week?manifests.docs.find(d=>d.id===week)!:await tx.get(ref)
    if (!settings.exists) throw invalid()
    const config=settings.get('config') as Config
    const rows:RecordSet[]=[], adjusted:string[]=[]
    const result={...permissions,weeks,rows,version:settings.get('version'),adjusted,
      closedAt:week?settings.get('closedAt').toMillis():0}
    if (week) {
      const frozen=await tx.get(ref.collection('rows'))
      for (const d of frozen.docs) {
        const row=scope(d.data() as RecordSet,finance)
        if (!allowed(read,row.classId)||!row.episodes.length) continue
        rows.push(row)
      }
      const {resolve}=await sourceReader(db,tx,shift(week,6),config,finance,true,rows)
      const checked=await batches(rows,resolve)
      rows.forEach((row,i)=>{if(signature(row)!==signature(checked[i]))adjusted.push(row.studentId)})
      return result
    }
    const candidates=new Map<string,RecordSet>()
    if (!Array.isArray(input.candidates)) throw invalid()
    // A live read can write reconciled cases. Never truncate or commit a partial board.
    if (input.candidates.length>candidateLimit) throw new HttpsError('invalid-argument',
      `Danh sách hỗ trợ vượt giới hạn ${candidateLimit} ứng viên. Chưa cập nhật hồ sơ nào.`,
      {reason:'ATTENTION_CANDIDATE_LIMIT',limit:candidateLimit,received:input.candidates.length})
    for (const c of input.candidates) {
      if (!c||!key(c.studentId)||!key(c.classId)||!allowed(read,c.classId)) throw reject()
      const row=empty(c.classId,c.studentId)
      candidates.set(id(row),row)
    }
    for (const row of await recorded(db,tx)) if (allowed(read,row.classId) &&
        (candidates.has(id(row)) || row.episodes.some(e=>visible(e,finance)&&(!e.closed||pending(e))))) candidates.set(id(row),row)
    const writes:RecordSet[]=[]
    const inputs=[...candidates.values()]
    const {resolve}=await sourceReader(db,tx,today,config,finance,false,inputs)
    for (const row of await batches(inputs,resolve)) {
      const prev=candidates.get(id(row))!
      if (row.episodes.length && payloadHash(prev)!==payloadHash(row)) writes.push(row)
      const filtered=scope(row,finance)
      filtered.episodes=filtered.episodes.filter(e=>!e.closed||pending(e))
      if (filtered.episodes.length) rows.push(filtered)
    }
    if (writes.length) {
      await gate(db,tx)
      for (const row of writes) tx.set(db.collection('attentionCases').doc(id(row)),row)
    }
    return result
  })
}
