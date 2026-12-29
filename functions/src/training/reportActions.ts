import {Timestamp,type DocumentReference,type Firestore} from 'firebase-admin/firestore'
import {HttpsError} from 'firebase-functions/v2/https'
import {payloadHash} from '../shared/idempotency'
import {evaluateDomainWriteAccess} from '../shared/mutations'
import {requireCapability} from '../shared/permissions'
import type {Actor} from '../shared/contracts'
import {isBusinessDay360} from '../shared/student360'
import {channels,familySheet,suggested,type ReportRequest,type ReportResponse,type Sheet,type Message} from '../shared/monthlyPublication'
import {denied,fingerprint,permissionReader,reportRef,type RecordData} from './monthlyPublication'
import {readMonthlyDrafts} from './monthlyDrafts'
import {historyToday} from './studentHistory'
import {readDocuments} from './sourceReads'

const invalid=()=>new HttpsError('invalid-argument','Kiểm tra kỳ, nội dung và thông tin gửi.')
const stale=()=>new HttpsError('aborted','Số liệu hoặc phiên bản đã thay đổi. Tải lại để kiểm tra.')
const key=(v:unknown)=>typeof v==='string'&&!!v.trim()&&v.length<=120&&!v.includes('/')&&!['.','..'].includes(v)
function validate(m:Message|undefined):Message {
  const text=(v:unknown,max:number)=>typeof v==='string' && v.length<=max
  if(!m||!text(m.comment,3000)||!text(m.nextMonthPlan,1500)||!Array.isArray(m.topics)||m.topics.length>10||
    m.topics.some(t=>!text(t,160)||!t.trim()))throw invalid()
  return {comment:m.comment,topics:m.topics,nextMonthPlan:m.nextMonthPlan}
}
export async function reportAction(db:Firestore,actor:Actor,p:ReportRequest):Promise<ReportResponse>{
  requireCapability(actor,'reports.view')
  if(!p||!['history','export','batch','save','approve','send'].includes(p.action))throw invalid()
  const refs='refs' in p?p.refs:'ref' in p?[p.ref]:[p]
  if(!Array.isArray(refs)||!refs.length||refs.length>200||p.action!=='batch'&&refs.length!==1||
    refs.some(r=>!r||!key(r.studentId)||!key(r.classId)||!isBusinessDay360(r.month+'-01')||
      r.classId!==refs[0].classId||r.month!==refs[0].month)||new Set(refs.map(r=>r.studentId)).size!==refs.length)throw invalid()
  const first=refs[0],ref=reportRef(db,first)
  return db.runTransaction(async tx=>{
    const access=await permissionReader(db,tx,actor)
    const {permissions,author}=access
    const rights=permissions(first.classId)
    if(p.action==='history'){
      const versions=await tx.get(ref.collection('versions'))
      return {sheets:versions.docs.map(d=>d.get('sheet') as Sheet).sort((a,b)=>b.number-a.number)}
    }
    const exporting=p.action==='batch'||p.action==='export'
    if(exporting||p.action==='send'){
      if(!rights.publish||p.action==='batch'&&!rights.batch)throw denied()
    }else if(!rights.edit||p.action==='approve'&&!rights.approve)throw denied()
    const command='requestId' in p?p:null
    if(!exporting&&(!command||!key(command.requestId)))throw invalid()
    const receipt=ref.collection('requests').doc(payloadHash([actor.uid,command?.requestId||'']))
    if(!exporting){
      const prior=await tx.get(receipt)
      if(prior.exists){
        if(prior.get('hash')!==payloadHash(p))throw new HttpsError('already-exists','Mã lưu đã được sử dụng.')
        return {sheets:[]}
      }
      const routing=await tx.get(db.doc('settings/backendRouting'))
      if(!evaluateDomainWriteAccess(routing.data()||{},'reports','reports-v1').allowed)
        throw new HttpsError('failed-precondition','Ghi báo cáo đang khóa.')
    }
    const today=historyToday()
    const result=await readMonthlyDrafts(db,actor,{month:first.month,studentId:refs.length===1?first.studentId:''},
      {tx,access,selectedStudents:refs.map(r=>r.studentId)})
    const sources=new Map(result.rows.filter(d=>d.classId===first.classId).map(d=>[d.studentId,d]))
    const docs=await readDocuments(db,tx,refs.map(r=>reportRef(db,r)))
    const sheets:Sheet[]=[]
    const exports:DocumentReference[]=[]
    for(const [i,r] of refs.entries()){
      const source=sources.get(r.studentId)
      const prev=docs[i].data() as RecordData|undefined
      if(!source||!('revision' in r)||r.revision!==(prev?.revision||0)||r.fingerprint!==fingerprint(source,result.version))throw stale()
      if(!source.metrics.length||source.provisional&&p.action!=='save')throw new HttpsError('failed-precondition','Chỉ duyệt phiếu đủ dữ liệu sau khi hết tháng.')
      const number=prev?.number||0
      const version=docs[i].ref.collection('versions').doc(String(number))
      let sheet:Sheet|undefined
      if(exporting||p.action==='send'){
        if(!prev?.approved||prev.fingerprint!==r.fingerprint)throw stale()
        if(exporting){exports.push(version);continue}
        sheet=(await tx.get(version)).get('sheet') as Sheet
        if(!sheet)throw stale()
      }
      if(!command)throw invalid()
      const now=Timestamp.now(),at=now.toMillis()
      const base:RecordData={source,message:prev?.message||suggested(source),number,revision:r.revision+1,
        fingerprint:r.fingerprint,approved:false,version:result.version,
        ...(prev?.autoGeneratedAt?{autoGeneratedAt:prev.autoGeneratedAt}:{}),
        ...(prev?.lastRunId?{lastRunId:prev.lastRunId}:{})}
      let next:RecordData
      if(command.action==='save'){
        next={...base,message:validate(command.message),messageEdited:true,needsReviewFromAuto:false}
      }else if(command.action==='approve'){
        if(prev && (prev.approved||prev.fingerprint!==r.fingerprint||prev.needsReviewFromAuto))throw stale()
        const approved=familySheet(source,base.message,author,number+1,number,at)
        next={...base,approved:true,number:number+1,approvedAt:at,approvedBy:actor.uid,approvedDate:today,
          ...(prev?.messageEdited?{messageEdited:true}:{}),needsReviewFromAuto:false}
        tx.create(ref.collection('versions').doc(String(number+1)),{sheet:approved,source,approvedBy:actor.uid,
          version:result.version,fingerprint:r.fingerprint,generated:result.generated})
      }else{
        if(!prev||prev.sent||!sheet||!command.date||!isBusinessDay360(command.date)||command.date>today||
          command.date<prev.approvedDate!||!command.channel||!channels.includes(command.channel))throw invalid()
        const sent={date:command.date,channel:command.channel,at,by:author}
        next={...prev,revision:r.revision+1,sent}
        tx.update(version,{'sheet.sent':sent,sentBy:actor.uid})
      }
      tx.set(ref,{...next,studentId:r.studentId,classId:r.classId,month:r.month,updatedAt:now,updatedBy:actor.uid,
        lastSent:command.action==='approve'?false:command.action==='send'||!!docs[i].get('lastSent'),
        lastApproval:command.action==='approve'?today:docs[i].get('lastApproval')||''})
      tx.create(receipt,{hash:payloadHash(p),at})
      tx.create(db.collection('auditLogs').doc(),{actorUid:actor.uid,actorRole:actor.role,schemaVersion:2,occurredAt:now,
        entityType:'monthlyReport',entityId:ref.id,action:'monthlyReport.'+command.action,requestId:command.requestId,
        resultCode:'SUCCESS',source:'admin-web'})
    }
    for(const doc of await readDocuments(db,tx,exports,['sheet'])){
      const sheet=doc.get('sheet') as Sheet
      if(!sheet)throw stale()
      sheets.push(sheet)
    }
    return {sheets}
  })
}
