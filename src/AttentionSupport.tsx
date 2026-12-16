import React,{useEffect,useRef,useState} from 'react'
import flow,{type Board,type Episode,type Action,type Command} from '../functions/src/shared/attentionFlow'
import {Button} from './dsComponents'
import {formatDate} from './helpers'
import type {FirebaseClientConfig} from './firebase/config'
import {invokeAdminCallable} from './firebase/callable'
import {rules,type Row} from './attentionData'

type Candidate={studentId:string;classId:string}
export type Workflow={
  read:(week:string,candidates:Candidate[])=>Promise<Board>
  save:(command:Command)=>Promise<unknown>
  close:(week:string)=>Promise<unknown>
}
export function createWorkflow(config:FirebaseClientConfig):Workflow {
  const call=<T,>(input:object)=>invokeAdminCallable<object,T>(config,'studentAttentionWorkflow',input,180000)
  return {read:(week,candidates)=>call<Board>({action:'read',week,candidates}),
    save:command=>call({action:'save',command}),close:week=>call({action:'close',week})}
}
export function useBoard(api:Workflow|undefined,rows:Row[],today:string,version:number) {
  const [week,setWeek]=useState('')
  const [board,setBoard]=useState<Board>()
  const [loadedWeek,setLoadedWeek]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [seq,refresh]=useState(0)
  const args=JSON.stringify(rows.map(r=>({studentId:r.student.id,classId:r.student.classId})))
  const revision=JSON.stringify(rows.map(r=>r.reasons))
  const reload=()=>refresh(n=>n+1)
  useEffect(()=>{
    if (!api) return
    let active=true
    setBusy(true);setError('')
    api.read(week,JSON.parse(args)).then(value=>{if(active){setBoard(value);setLoadedWeek(week)}})
      .catch(()=>{if(active)setError('Chưa cập nhật được lịch hỗ trợ. Dữ liệu đang hiển thị có thể đã cũ.')})
      .finally(()=>{if(active)setBusy(false)})
    return ()=>{active=false}
  },[api,args,revision,today,version,seq,week])
  useEffect(()=>{
    if (!api) return
    window.addEventListener('focus',reload)
    return ()=>window.removeEventListener('focus',reload)
  },[api])
  const previous=flow.shift(flow.monday(today),-7)
  async function close(start:string) {
    if(!api||busy)return
    setBusy(true)
    try{await api.close(start);setWeek(start);reload()}
    catch{setError('Chưa chốt được tuần. Bản đã chốt gần nhất vẫn được giữ.');setBusy(false)}
  }
  return {board,week,loadedWeek,setWeek,reload,error,busy,close,previous}
}
export function Status({episode:e,today}:{episode:Episode;today:string}){
  const u=flow.last(e)
  return <small className="nk-att-status">
    {e.closed && 'Đã đóng · '+e.why+' · '}{u?flow.actions[u.action]+' · '+u.author+' · '+formatDate(u.date):'Chưa xử lý'}
    {u?.due && <strong data-due={flow.due(e,today)}> · {u.person} · Hẹn {formatDate(u.due)}</strong>}
    {!e.closed && u?.action==='improved' && ' · Vẫn vượt ngưỡng'}
  </small>
}
export type Target=Candidate & {name:string;episodes:Episode[]}
export function canHandle(board:Board,e:Episode,classId:string){
  return (!e.closed || !!flow.pending(e)) && (board.owner || (!!board.writable?.includes(classId) &&
    (!flow.pending(e)||flow.last(e)?.assigned===board.uid)))
}
export function SupportForm({target,board,today,save,finish}:{target:Target;board:Board;today:string;save:Workflow['save'];finish:(saved:boolean)=>void}){
  const {classId,studentId,episodes}=target
  const [ids,select]=useState([episodes[0].id])
  const [action,choose]=useState<Action>('student')
  const [note,write]=useState('')
  const [due,setDue]=useState(today)
  const [assigned,assign]=useState(board.uid)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const attempt=useRef({key:'',requestId:''})
  const form=useRef<HTMLFieldSetElement>(null)
  useEffect(()=>{form.current?.scrollIntoView({block:'nearest'})},[])
  const lock=useRef(false)
  const people=board.people.filter(p=>!p.classes || p.classes.includes(classId))
  const valid=ids.length>0 && note.trim() && (action!=='follow'||(due>=today && people.some(p=>p.uid===assigned)))
  async function commit(){
    if (!valid || lock.current) return
    lock.current=true;setBusy(true);setError('')
    const payload={action,note:note.trim(),ids,classId,studentId,due:action==='follow'?due:'',assigned:action==='follow'?assigned:''}
    const key=JSON.stringify(payload)
    if (attempt.current.key!==key) attempt.current={key,requestId:crypto.randomUUID()}
    try{await save({...payload,requestId:attempt.current.requestId});finish(true)}
    catch{setError('Chưa xác nhận được ghi nhận. Kiểm tra quyền và lý do, sau đó thử lại. Nội dung vẫn được giữ.')}
    finally{setBusy(false);lock.current=false}
  }
  return <fieldset ref={form} disabled={busy} className="nk-support">
    <legend>Xử lý · {target.name} · {classId}</legend>
    {episodes.map(e=><label key={e.id}><input type="checkbox" checked={ids.includes(e.id)}
      onChange={v=>select(v.target.checked?[...ids,e.id]:ids.filter(i=>i!==e.id))}/> {rules.definitions[e.signal.code][0]} · {e.id}{e.closed?' · Đã đóng, còn hẹn':''}</label>)}
    <label>Hành động<select value={action} onChange={e=>choose(e.target.value as Action)}>
      {Object.entries(flow.actions).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    {action==='follow' && <div className="nk-att-line"><label>Người phụ trách<select value={assigned} onChange={e=>assign(e.target.value)}>
      {people.map(p=><option key={p.uid} value={p.uid}>{p.name}</option>)}</select></label>
      <label>Ngày xem lại<input type="date" value={due} min={today} onChange={e=>setDue(e.target.value)}/></label></div>}
    <label>{action==='follow'?'Việc cần làm':'Nội dung hỗ trợ'}<textarea rows={3} maxLength={1000} value={note} onChange={e=>write(e.target.value)}/></label>
    <small>Ghi nội bộ vào dòng thời gian. Không đưa vào phiếu tháng.</small>
    {error && <p role="alert">{error}</p>}
    <div className="nk-att-line"><Button size="sm" variant="ghost" onClick={()=>finish(false)}>Hủy</Button>
      <Button size="sm" loading={busy} disabled={!valid} onClick={()=>void commit()}>{error?'Thử lưu lại':'Lưu ghi nhận'}</Button></div>
  </fieldset>
}
