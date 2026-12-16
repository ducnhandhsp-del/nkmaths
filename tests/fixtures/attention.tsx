import React,{useState} from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/index.css'
import { AttentionList, AttentionSettings } from '../../src/Attention'
import type { Prepared } from '../../src/attentionData'
import { cases, today, settings } from './studentAttention'
import flow,{type Board} from '../../functions/src/shared/attentionFlow'
import {list} from '../../src/attentionData'
import type {Workflow} from '../../src/AttentionSupport'
const flags = new URLSearchParams(location.search)
const board:Board={uid:'u',owner:true,writable:null,version:1,closedAt:0,adjusted:[],weeks:['2026-12-07'],
  people:[{uid:'u',name:'Thầy Minh',classes:null},{uid:'v',name:'Cô Lan',classes:['12A']}],
  rows:list(cases,settings.config,true).attention.map(({student,reasons})=>({studentId:student.id,classId:student.classId,
    name:student.name,episodes:flow.reconcile([],reasons,settings.config.common,today)}))}
let failed=''
const workflow:Workflow={
  async read(week){return structuredClone(week?{...board,closedAt:Date.parse('2026-12-13T23:00:00Z'),adjusted:['HS001'],
    rows:board.rows.map(r=>({...r,episodes:r.episodes.filter(e=>e.signal.evidence.every(v=>v.date<=flow.shift(week,6)))
      .map(e=>({...e,opened:e.signal.evidence[0].date,updates:[]}))})).filter(r=>r.episodes.length)}:board)},
  async close(week){board.weeks.unshift(week)},
  async save(c){
    if(flags.has('retry')&&!failed){failed=c.requestId;throw Error('offline')}
    if(failed && c.action==='follow' && failed!==c.requestId)throw Error('retry id')
    const row=board.rows.find(r=>r.studentId===c.studentId)!
    for(const e of row.episodes)if(c.ids.includes(e.id))e.updates.push({...c,id:c.requestId,date:today,author:'Thầy Minh',by:'u',
      person:board.people.find(p=>p.uid===c.assigned)?.name||''})
  }}
function Demo(){
  const [snapshot,set] = useState({...settings,finance:!flags.has('limited'),version:flags.has('new')?0:1})
  const [output,show] = useState('')
  const info:Prepared={cases,incomplete:0,deferred:false,supported:['CC01','BT01','DS01','DS02','LT01','HP01','TB01']}
  const props={snapshot,info,ready:true,today}
  return <main style={{margin:'14px auto',padding:'0 14px',maxWidth:960,display:'grid',gap:14,gridTemplateColumns:'minmax(0,1fr)'}}>
    <AttentionList {...props} workflow={flags.has('flow')?workflow:undefined} open={s=>show(s.id)} updated="16/12/2026 08:30" showSource={(s,c,id)=>show(s.id+' '+c+' '+id)}/>
    {output && <output>{output}</output>}
    <AttentionSettings {...props} editable={!flags.has('limited')} classIds={['12A','12B']} reload={()=>{}}
      save={async(version,cls,patch)=>{
        if(flags.has('stale')) throw {code:'functions/aborted'}
        const config=structuredClone(snapshot.config)
        if(cls) config.classes[cls]=patch
        else Object.assign(config.common,patch)
        set({...snapshot,config,version:version+1})
      }}/>
  </main>
}
const container = document.getElementById('root')! as HTMLElement & { demoRoot?: ReturnType<typeof createRoot> }
container.demoRoot ??= createRoot(container)
container.demoRoot.render(<Demo/>)
