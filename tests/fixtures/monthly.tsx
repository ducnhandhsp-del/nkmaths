import React from 'react'
import {createRoot} from 'react-dom/client'
import '../../src/index.css'
import ReportsTab from '../../src/ReportsTab'
import {StudentProfileDetail} from '../../src/StudentProfileDetail'
import type {Student} from '../../src/types'
import type {MonthlyReader} from '../../src/MonthlyDrafts'
import monthly from '../../functions/src/shared/monthlyDrafts'
import {sample,studentId,classId} from './monthlyData'
import pub,{type Sheet,type Workflow} from '../../functions/src/shared/monthlyPublication'
import type {Draft} from '../../functions/src/shared/monthlyDrafts'
import {applyOutcome,emptyCounts,finalizeRunStatus,type MonthlyRunRequest,type PeriodRunState,type RunSummary} from '../../functions/src/shared/monthlyAutomation'

const params=new URLSearchParams(location.search)
let current:Draft|undefined
const versions:Sheet[]=[]
let conflict=params.has('conflict')
let other:Sheet
let retry=params.has('retry')
const autoMode=params.get('auto')
const runStates=new Map<string,PeriodRunState>()

function makeSummary(month:string,rows:Draft[],trigger:RunSummary['trigger'],partial=false):RunSummary {
  const counts=emptyCounts(rows.length)
  const errors:RunSummary['errors']=[]
  rows.forEach((r,idx)=>{
    if(partial&&idx===rows.length-1){
      applyOutcome(counts,'failed')
      errors.push({key:r.key,studentId:r.studentId,classId:r.classId,name:r.name,code:'internal',message:'Lỗi tạm thời khi ghi phiếu.',retryable:true})
      return
    }
    if(r.status==='Cần xác minh')applyOutcome(counts,'needsVerification')
    else if(r.status==='Chưa đủ dữ liệu')applyOutcome(counts,'insufficient')
    else applyOutcome(counts,'created')
  })
  const now=Date.now()
  return {
    runId:`${month}_${trigger}_${now}`,
    month,scopeClassId:'',trigger,
    status:finalizeRunStatus(counts),
    startedAt:now-1200,completedAt:now,updatedAt:now,scheduleTime:null,
    actorUid:'owner-1',actorRole:'owner',actorName:'Chủ lớp',sourceVersion:1,
    counts,errors,resumedFromRunId:null,
  }
}

const buildRows=(month:string,id?:string)=>{
  const data=sample()
  if(id)data.enrollments=data.enrollments.filter(e=>e.studentId===id)
  const today=params.has('partial')?'2026-12-16':'2027-01-01'
  const rows=monthly.drafts(month,today,data)
  if(params.has('publish')){
    const base=rows.find(r=>r.studentId===studentId)!
    const init:Workflow={edit:true,approve:true,publish:true,batch:true,number:0,revision:0,changed:false,approved:false,
      message:pub.suggested(base),fingerprint:'fake'}
    current??={...base,workflow:init}
    const extra:Draft={...base,studentId:'HS004',key:'extra',name:'Nguyễn Hoàng Minh Châu Ngọc Ánh An Nhiên',
      status:'Đã duyệt',workflow:{...init,number:1,approved:true}}
    other=pub.familySheet(extra,{...init.message,comment:'Em đã tiến bộ trong tháng. '.repeat(90)},'Thầy',1,0,Date.now())
    if(id)rows.splice(0,rows.length,current)
    else rows.splice(0,rows.length,current,extra,{...base,key:'skip',studentId:'HS005',name:'Đỗ Anh Khoa',workflow:init})
  }
  return {today,rows}
}

const read:MonthlyReader=async(month,id)=>{
  if(retry){retry=false;throw Error('OFFLINE')}
  const {today,rows}=buildRows(month,id)
  let runState=runStates.get(month)
  if(!runState&&!id&&autoMode){
    const summary=autoMode==='partial'?makeSummary(month,rows,'scheduled',true):null
    runState={
      month,
      latest:summary,
      lastSuccess:autoMode==='partial'?makeSummary('2026-11',rows,'scheduled',false):summary,
      running:false,
      canGenerate:true,
      generateClasses:null,
    }
    runStates.set(month,runState)
  }
  return {month,previous:monthly.bounds(month,today).previous.start.slice(0,7),generated:Date.parse(today),version:1,
    rows:structuredClone(rows),...(runState&&!id?{runState:structuredClone(runState)}:{})}
}
if(params.has('publish'))read.run=async p=>{
  const w=current!.workflow!
  if(p.action==='history')return {sheets:structuredClone(versions)}
  if('refs' in p)return {sheets:p.refs.map(r=>r.studentId===studentId?versions[0]:other)}
  if(conflict){conflict=false;throw {code:'functions/aborted'}}
  if(p.action==='save'){w.message=p.message!;w.approved=false;delete w.sent;current!.status='Nháp'}
  if(p.action==='approve'){
    versions.unshift(pub.familySheet(current!,w.message,'Thầy',w.number+1,w.number,Date.now()))
    w.approved=true;w.number++;current!.status='Đã duyệt'
  }
  if(p.action==='send'){
    w.sent={by:'Thầy',at:Date.now(),date:p.date!,channel:p.channel!}
    versions[0].sent=w.sent;current!.status='Đã gửi'
  }
  w.revision++
  return {sheets:[]}
}
if(autoMode){
  read.automate=async(p:MonthlyRunRequest)=>{
    const state=runStates.get(p.month)||{month:p.month,latest:null,lastSuccess:null,running:false,canGenerate:true,generateClasses:null}
    if(p.action==='status')return structuredClone(state)
    const {rows}=buildRows(p.month)
    const summary=makeSummary(p.month,rows,p.action==='retry'?'retry':(p.trigger||'manual'),false)
    const next:PeriodRunState={...state,latest:summary,lastSuccess:summary,running:false}
    runStates.set(p.month,next)
    return structuredClone(summary)
  }
}
const student={id:studentId,name:'Nguyễn Văn An',classId,status:'active',startDate:'2026-09-01'} as Student
const root=document.getElementById('root')! as HTMLElement & {demo?:ReturnType<typeof createRoot>}
root.demo??=createRoot(root)
root.demo.render(params.has('profile')?<StudentProfileDetail student={student} initialSection="learning" onClose={()=>{}} monthlyReader={read}
    tlogs={[]} schoolYear="2026-2027"
    scoreDomain={{enrollments:[{studentId,classId,startDate:'2026-09-01',endDate:'',status:'active'}],scores:[],assessments:[],
      contractReady:true,loading:false,syncing:false,reload:async()=>null}}
    journalApi={{read:async()=>({entries:[],writable:[],privateClasses:[],reports:versions.length?
      [{studentId,classId,month:'2026-12',number:versions.length,date:'2027-01-01',sent:!!versions[0].sent}]:[]}),add:async()=>({id:'fake'})}}
    onEdit={()=>{}} onTransfer={()=>{}}/>:
  <main style={{maxWidth:1100,margin:'12px auto',padding:'0 10px'}}>
    <ReportsTab monthlyReader={read} students={[student]} uClasses={[]} payments={[]} expenses={[]} tlogs={[]} summary={null}
      curMo={12} curYr={2026} isPaid={()=>false} baseTuition={0}/>
  </main>)
