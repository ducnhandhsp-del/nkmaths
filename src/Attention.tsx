import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from './dsComponents'
import { formatDate } from './helpers'
import { invokeAdminCallable } from './firebase/callable'
import type { FirebaseClientConfig } from './firebase/config'
import type { Student } from './types'
import { businessDay360 } from './student360'
import { prepare, list, changes, rules, type Code, type Settings, type Prepared, type Data, type Row } from './attentionData'
import type { Rule, Rules } from '../functions/src/shared/attention'
import './attention.css'
import flow,{type Episode} from '../functions/src/shared/attentionFlow'
import {createWorkflow,useBoard,canHandle,SupportForm,Status,type Target,type Workflow} from './AttentionSupport'

type Save = (version:number, classId:string, patch:Partial<Rules>)=>Promise<void>
type Props = { snapshot:Settings; info:Prepared; today:string; ready:boolean }
const clock = () => businessDay360(new Date().toISOString())
export function useAttention(config: FirebaseClientConfig, active: string, finance:boolean, data:Data, ready:boolean) {
  const [stored,setSnapshot] = useState<Settings>()
  const snapshot = useMemo(()=>stored && stored.finance && !finance ? {...stored,finance:false} : stored,[stored,finance])
  const [error,setError] = useState(false)
  const [today,setToday] = useState(clock)
  const generation = useRef(0)
  const load = useCallback(async ()=>{
    const token = ++generation.current
    if (config.profile !== 'firebase' || !active) return
    try {
      const value = await invokeAdminCallable<{action:string},Settings>(config,'studentAttentionSettings',{action:'read'})
      if (token===generation.current) {
        setSnapshot({...value,finance:value.finance && finance})
        setError(false)
      }
    } catch {
      if (token===generation.current) {setSnapshot(undefined);setError(true)}
    }
  },[config,active,finance])
  useEffect(()=>{
    if (!active || config.profile !== 'firebase') return
    void load()
    const timer = window.setInterval(()=>setToday(clock()),60000)
    const focus = ()=>{setToday(clock());void load()}
    window.addEventListener('focus',focus)
    return ()=>{generation.current++;window.clearInterval(timer);window.removeEventListener('focus',focus)}
  },[load,active,config])
  const save: Save = async(version,classId,patch)=>{
    await invokeAdminCallable(config,'studentAttentionSettings',{action:'save',version,classId,rules:patch})
    await load()
  }
  const info = useMemo(()=>snapshot && active && (snapshot.version || active==='settings') && ready ? prepare(data,snapshot,today) :
    {cases:[],incomplete:0,deferred:false,supported:[]}, [snapshot,active,ready,data,today])
  const workflow=useMemo(()=>createWorkflow(config),[config])
  const props = snapshot && (snapshot.scope===null || snapshot.scope.length>0) ? {snapshot,info,today,ready,workflow} : null
  return {props,error,load,save}
}

function week(today:string) {
  const d = new Date(today+'T00:00:00Z')
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7)
  return formatDate(d.toISOString().slice(0,10))+' đến '+formatDate(today)
}
const search = (s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d')
const allowedCodes = (s:Settings)=>rules.codes.filter(c=>c!=='HP01'||s.finance)
const title = (c:Code)=>rules.definitions[c][0]

export function AttentionList({snapshot,info,today,ready,open,showSource,updated,workflow}: Props & {
  workflow?:Workflow
  open:(student:Student)=>void; showSource:(student:Student,code:Code,id:string)=>void; updated?:string
}) {
  const [expanded,setExpanded] = useState(false)
  const [find,setFind] = useState('')
  const [cls,setCls] = useState('')
  const [level,setLevel] = useState('')
  const [reason,setReason] = useState('')
  const [stage,setStage]=useState('')
  const [handler,setHandler]=useState('')
  const [onlyDue,setDue]=useState(false)
  const [target,setTarget]=useState<Target>()
  const [notice,setNotice]=useState('')
  const {attention:live,positive} = useMemo(()=>list(info.cases,snapshot.config,snapshot.finance),[snapshot,info])
  const state=useBoard(ready?workflow:undefined,live,today,snapshot.version)
  const {week:archive,board}=state
  const asOf=archive?flow.shift(archive,6):today
  const [backfill,setBackfill]=useState(state.previous)
  type Item=Row & {episodes?:Episode[]}
  const records:Item[]=[]
  if (board && archive===state.loadedWeek) for (const row of board.rows) {
    if (snapshot.scope && !snapshot.scope.includes(row.classId)) continue
    const episodes=row.episodes.filter(e=>flow.visible(e,snapshot.finance)).sort((a,b)=>b.signal.level-a.signal.level)
    const student=info.cases.find(c=>c.student.id===row.studentId)?.student
    if (episodes.length) records.push({student:{...student,id:row.studentId,name:row.name,classId:row.classId} as Student,
      episodes,reasons:episodes.map(e=>e.signal)})
  }
  const isDue=(r:Item)=>!!r.episodes?.some(e=>flow.due(e,asOf))
  const attention:Item[]=archive?records:live.map(r=>records.find(x=>x.student.id===r.student.id && x.student.classId===r.student.classId)||r)
  if(!archive) for(const r of records) if(!attention.some(x=>x.student.id===r.student.id)) attention.push(r)
  const earliest=(r:Item)=>r.reasons.flatMap(s=>s.evidence.map(e=>e.date)).sort()[0]
  attention.sort((a,b)=>b.reasons[0].level-a.reasons[0].level||Number(isDue(b))-Number(isDue(a))||
    b.reasons.length-a.reasons.length||earliest(a).localeCompare(earliest(b))||a.student.id.localeCompare(b.student.id))
  const classes = [...new Set([...info.cases,...attention].map(c=>c.student.classId))].sort()
  const match = (r:Row)=>(!cls||r.student.classId===cls) && search(r.student.name+' '+r.student.id).includes(search(find.trim()))
    && r.reasons.some((s,i)=>{
      const e=(r as Item).episodes?.[i]
      return (!reason||s.code===reason)&&(!level||String(s.level)===level)&&(!onlyDue||e&&flow.due(e,asOf))&&
        (!handler||e&&flow.last(e)?.assigned===handler)&&(!stage||e&&(stage==='Đã đóng'?e.closed:flow.stage(e)===stage))
    })
  const filtered = attention.filter(match)
  const count=(items:Item[])=>new Set(items.map(r=>r.student.id)).size
  const archived=filtered.flatMap(r=>r.episodes||[])
  const good = archive?[]:positive.filter(match)
  const pending = allowedCodes(snapshot).filter(c=>!info.supported.includes(c))
  const render = ({student,reasons,episodes}:Item)=>{
    const editable=board && !archive && episodes?.filter(e=>canHandle(board,e,student.classId))
    return <div className="nk-att-row" key={student.id+student.classId}>
    <button type="button" className="nk-att-name" onClick={()=>open(student)}>{student.name}<small>{student.id} · Lớp {student.classId}</small></button>
    <span data-level={reasons[0].level}>{rules.levels[reasons[0].level]}</span>
    <div>{reasons.map((r,i)=><React.Fragment key={episodes?.[i]?.id||r.code}><details>
      <summary>{r.summary} <small>· {formatDate(r.evidence[0].date)}</small></summary>
      {episodes?.[i]?.updates.map(u=><p key={u.id}>{formatDate(u.date)} · {flow.actions[u.action]} · {u.author}</p>)}
      {r.evidence.map(e=><button className="nk-att-source" type="button" key={e.id}
        onClick={()=>showSource(student,r.code,e.id)}>{formatDate(e.date)} · {e.label}</button>)}
    </details>{episodes?.[i] && <Status episode={episodes[i]} today={asOf}/>}</React.Fragment>)}
    {archive && board?.adjusted.includes(student.id) && <small>Nguồn đã điều chỉnh · Xem tuần hiện tại để đối chiếu</small>}
    {editable && editable.length>0 && <button type="button" disabled={state.busy||!!state.error||!!target}
      onClick={()=>{setTarget({studentId:student.id,classId:student.classId,name:student.name,episodes:editable});setNotice('')}}>Xử lý</button>}
    </div>
  </div>
  }
  return <section className="nk-att" aria-label="Cần quan tâm">
    <div className="nk-att-line">
      <div><h3>Cần quan tâm {ready && <span>({count(attention)})</span>}</h3>
        <small>Tuần từ {week(asOf)}{archive?' · Đã chốt':updated && ' · Cập nhật '+updated}</small>
        {board && <small className="nk-att-status">{count(attention.filter(isDue))} học sinh đến hạn xem lại</small>}</div>
      <Button size="sm" variant="outline" onClick={()=>{setExpanded(!expanded);setFind('');setCls('');setReason('');setLevel('');setStage('');setHandler('');setDue(false);state.setWeek('')}}>
        {expanded?'Thu gọn':'Xem tất cả'}</Button>
    </div>
    {state.busy && <small role="status">Đang đối chiếu lịch hỗ trợ…</small>}
    {state.error && <p role="alert">{state.error} <button type="button" onClick={state.reload}>Thử lại</button></p>}
    {!archive && notice && <p role="status">{notice}</p>}
    {target && board && workflow && <SupportForm target={target} board={board} today={today} save={workflow.save}
      finish={saved=>{setTarget(undefined);if(saved){setNotice('Đã lưu vào dòng thời gian của '+target.name+'.');state.reload()}}}/>}
    {expanded && board && <div className="nk-att-filters">
      <select aria-label="Tuần" value={archive} disabled={!!target||state.busy} onChange={e=>state.setWeek(e.target.value)}>
        <option value="">Tuần hiện tại</option>{board.weeks.map(w=><option key={w} value={w}>Tuần {formatDate(w)}</option>)}</select>
      <select aria-label="Trạng thái xử lý" value={stage} onChange={e=>setStage(e.target.value)}>
        <option value="">Mọi trạng thái</option>{['Chưa xử lý','Đã liên hệ','Đang theo dõi','Đã cải thiện','Đã đóng'].map(s=><option key={s}>{s}</option>)}</select>
      <select aria-label="Người phụ trách" value={handler} onChange={e=>setHandler(e.target.value)}>
        <option value="">Người phụ trách</option>{board.people.map(p=><option key={p.uid} value={p.uid}>{p.name}</option>)}</select>
      <label><input type="checkbox" checked={onlyDue} onChange={e=>setDue(e.target.checked)}/> Đến hạn</label>
    </div>}
    {expanded && board && archive===state.loadedWeek && <small>{archive && board.closedAt?'Chốt lúc '+new Date(board.closedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' · Cấu hình '+board.version:
      board.weeks.length?'Tuần đã chốt gần nhất từ '+formatDate(board.weeks[0]):'Chưa có tuần đã chốt.'}</small>}
    {expanded && board?.owner && !archive && <details><summary>Chốt bù tuần đã qua</summary>
      <div className="nk-att-line"><label>Thứ Hai đầu tuần <input type="date" max={state.previous} value={backfill} onChange={e=>setBackfill(e.target.value)}/></label>
      <Button size="sm" disabled={!!target||state.busy||!backfill||backfill>state.previous||flow.monday(backfill)!==backfill||board.weeks.includes(backfill)}
        onClick={()=>void state.close(backfill)}>Chốt bù</Button></div>
      <small>Dùng nguồn và ngưỡng tại lúc chạy. Bản đã chốt được giữ nguyên.</small></details>}
    {expanded && <div className="nk-att-filters">
      <input type="search" placeholder="Tìm tên hoặc mã HS" aria-label="Tìm tên hoặc mã HS" value={find} onChange={e=>setFind(e.target.value)}/>
      <select aria-label="Lớp cần quan tâm" value={cls} onChange={e=>setCls(e.target.value)}><option value="">Tất cả lớp</option>
        {classes.map(id=><option key={id}>{id}</option>)}</select>
      <select aria-label="Mức cảnh báo" value={level} onChange={e=>setLevel(e.target.value)}><option value="">Tất cả mức</option>
        {rules.levels.map((l,i)=><option key={l} value={i}>{l}</option>)}</select>
      <select aria-label="Lý do" value={reason} onChange={e=>setReason(e.target.value)}><option value="">Tất cả lý do</option>
        {allowedCodes(snapshot).map(c=><option key={c} value={c}>{title(c)}</option>)}</select>
    </div>}
    {!ready ? <p role="status">Đang đối chiếu dữ liệu lớp…</p> : <>
      {expanded && archive===state.loadedWeek && <small>{count(filtered)} học sinh theo bộ lọc
        {archive && <> · {archived.filter(e=>e.opened>=archive).length} lý do phát sinh
          {' · '}{archived.filter(e=>e.updates.some(u=>u.date>=archive)).length} đã xử lý trong tuần
          {' · '}{archived.filter(e=>!e.closed).length} còn mở cuối tuần</>}</small>}
      {!filtered.length && !state.busy && !state.error && <p>Chưa có cảnh báo phù hợp từ các nguồn đã kiểm tra.</p>}
      {filtered.slice(0,expanded?undefined:5).map(render)}
      {good.length>0 && <details className="nk-att-good"><summary>Tiến bộ · {good.length} học sinh</summary>
        {good.slice(0,expanded?undefined:5).map(render)}</details>}
      {!archive && info.incomplete>0 && <small>{info.incomplete} hồ sơ có dữ liệu chưa đủ để xác minh toàn bộ chuỗi.</small>}
      {!archive && pending.length>0 && <details><summary>Chưa đủ dữ liệu ({pending.length} quy tắc)</summary>
        <p>{pending.map(title).join(' · ')}</p></details>}
    </>}
  </section>
}

const extraLabels: Partial<Record<Code,string>> = {BT02:'Ít nhất (lần)',DS02:'Giảm từ (điểm)',KT01:'Trong (ngày)',TB01:'Số bài mỗi tháng'}
function applyDraft(snapshot: Settings, classId:string, draft:Partial<Rules>) {
  const config = snapshot.config
  return classId ? {...config,classes:{...config.classes,[classId]:draft}} : {...config,common:draft as Rules}
}

export function AttentionSettings({snapshot,info,ready,save,editable,classIds,reload}: Props & {
  save:Save; editable:boolean; classIds:string[]; reload:()=>void
}) {
  const [cls,setCls] = useState('')
  const [draft,setDraft] = useState<Partial<Rules>|null>(null)
  const [base,setBase] = useState(snapshot.version)
  const [preview,setPreview] = useState(false)
  const [message,setMessage] = useState('')
  const [saving,setSaving] = useState(false)
  const [conflict,setConflict] = useState(false)
  const lock = useRef(false)
  const original = cls ? snapshot.config.classes[cls] || {} : snapshot.config.common
  const patch = draft || original
  const config = applyDraft(snapshot,cls,patch)
  const active = rules.effective(config,cls)
  const valid = rules.codes.every(c=>rules.validRule(c,active[c]))
  const stale = conflict || (!!draft && base!==snapshot.version)
  const ids = [...new Set([...classIds,...Object.keys(snapshot.config.classes)])]
    .filter(id=>id && (!snapshot.scope || snapshot.scope.includes(id))).sort()
  const visible = allowedCodes(snapshot)
  function edit(next:Partial<Rules>) {
    if (!draft) setBase(snapshot.version)
    setDraft(next);setPreview(false);setMessage('')
  }
  function reset() {setDraft(null);setPreview(false);setConflict(false);setMessage('')}
  function update(code:Code, change: Partial<Rule>) {
    edit({...patch,[code]:{...active[code],...change}})
  }
  const impact = useMemo(()=>{
    if (!preview || !valid || stale || !ready) return null
    const scope = info.cases.filter(c=>!cls||c.student.classId===cls)
    const old = snapshot.version ? list(scope,snapshot.config,snapshot.finance).attention : []
    return changes(old,list(scope,config,snapshot.finance).attention)
  },[preview,valid,stale,ready,info,cls,snapshot,draft])
  async function commit() {
    if (!impact || lock.current || !editable) return
    lock.current=true;setSaving(true)
    try {
      await save(snapshot.version,cls,patch)
      reset();setMessage('Đã lưu cấu hình.')
    } catch (e) {
      if (String((e as {code?:string}).code).includes('aborted')) setConflict(true)
      else setMessage('Chưa xác nhận được thay đổi. Kiểm tra lại trước khi lưu.')
    } finally {lock.current=false;setSaving(false)}
  }
  return <details className="nk-att nk-att-settings">
    <summary>Theo dõi học tập <small>{snapshot.version ? 'Phiên bản '+snapshot.version : 'Chưa kích hoạt'}</small></summary>
    <fieldset disabled={saving}>
      <div className="nk-att-line">
        <label>Phạm vi <select aria-label="Phạm vi cấu hình" value={cls} onChange={e=>{
          if(draft && !window.confirm('Bỏ thay đổi chưa lưu của phạm vi này?')) return
          reset();setCls(e.target.value)
        }}><option value="">Toàn bộ lớp</option>{ids.map(id=><option value={id} key={id} disabled={!snapshot.version}>Lớp {id}</option>)}</select></label>
        {editable && <Button size="sm" variant="ghost" onClick={()=>edit(cls?{}:rules.defaults)}>{cls?'Dùng cấu hình chung':'Khôi phục mặc định'}</Button>}
      </div>
      <p>{!editable?'Chỉ xem các ngưỡng đang áp dụng.':cls?'Chỉ các mục đã chỉnh riêng mới thay thế ngưỡng chung.':
        snapshot.version?'Thay đổi áp dụng cho các lớp đang dùng ngưỡng chung.':'Xem trước và lưu cấu hình chung để bật danh sách trên Trang chủ.'}</p>
      <fieldset disabled={!editable}>
        {visible.map(code=>{
          const r=active[code]
          const field = (key:'value'|'extra',label:string)=><label>{label}<input type="number" step="any" aria-label={code+' '+label}
            value={Number.isFinite(r[key])?r[key]:''} onChange={e=>update(code,{[key]:e.target.valueAsNumber})}/></label>
          return <div className="nk-att-rule" key={code}>
            <div><label><input type="checkbox" checked={r.enabled} onChange={e=>update(code,{enabled:e.target.checked})}/> {title(code)}</label>
              <small>{code}{!info.supported.includes(code) && ' · Chờ dữ liệu'}{cls && (patch[code]?' · Riêng':' · Chung')}</small></div>
            <div className="nk-att-controls">
              {code!=='HP01' && field('value',rules.definitions[code][1])}
              {extraLabels[code] && field('extra',extraLabels[code]!)}
              {code!=='HP01' && code!=='TB01' && <label>Mức<select aria-label={code+' mức'} value={r.level} onChange={e=>update(code,{level:Number(e.target.value)})}>
                {[3,2,1].map(n=><option key={n} value={n}>{rules.levels[n]}</option>)}</select></label>}
              {r.include!==undefined && <label><input type="checkbox" checked={r.include} onChange={e=>update(code,{include:e.target.checked})}/>
                {code==='CC01'?' Tính cả có phép':' Tính cả chưa đủ'}</label>}
              {cls && patch[code] && <Button variant="ghost" size="sm" onClick={()=>{const next={...patch};delete next[code];edit(next)}}>Dùng chung</Button>}
              {!rules.validRule(code,r) && <span role="alert">Ngưỡng chưa hợp lệ</span>}
            </div>
          </div>
        })}
      </fieldset>
      {stale && <p role="alert">Cấu hình đã thay đổi ở nơi khác. <Button size="sm" onClick={()=>{reset();reload()}}>Tải lại cấu hình</Button></p>}
      {message && <p role="status">{message}</p>}
      {impact && <p className="nk-att-impact">Mới vào {impact.joined} · Ở lại {impact.retained} · Ra khỏi {impact.left} học sinh
        <small>Chỉ tính nguồn đủ dữ liệu. Không cộng nhãn tiến bộ.</small></p>}
      {editable && <div className="nk-att-line">
        <Button size="sm" variant="ghost" onClick={reset}>Hủy thay đổi</Button>
        {impact ? <Button size="sm" loading={saving} onClick={()=>void commit()}>{snapshot.version?'Xác nhận lưu':'Lưu và kích hoạt'}</Button> :
          <Button size="sm" disabled={!ready||stale||!valid||(!draft&&!!snapshot.version)} onClick={()=>setPreview(true)}>Xem trước</Button>}
      </div>}
    </fieldset>
  </details>
}
