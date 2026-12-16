import React,{useEffect,useRef,useState} from 'react'
import type {MonthlyResult,Draft,Metric} from '../functions/src/shared/monthlyDrafts'
import type {MonthlyRunRequest,PeriodRunState,RunSummary,RunTrigger} from '../functions/src/shared/monthlyAutomation'
import {DataTable, MobileCard, StatusBadge, type DataTableColumn} from './uiSystem'
import {Button} from './dsComponents'
import {formatDate} from './helpers'
import {businessDay360} from './student360'
import type {FirebaseClientConfig} from './firebase/config'
import {invokeAdminCallable} from './firebase/callable'
import {createRequestId} from './data/contracts/common'
import './monthlyDrafts.css'
import {ClassPdf,ReportActions,type Run,type Edits} from './ReportActions'

export type MonthlyReader=((month:string,studentId?:string)=>Promise<MonthlyResult>) & {
  run?:Run
  automate?:(p:MonthlyRunRequest)=>Promise<RunSummary|PeriodRunState>
}
export const createMonthlyReader=(config:FirebaseClientConfig):MonthlyReader=>{
  const read:MonthlyReader=(month,studentId='')=>invokeAdminCallable(config,'studentMonthlyDrafts',{month,studentId},180000)
  read.run=input=>invokeAdminCallable(config,'studentReportAction',input,180000)
  read.automate=input=>invokeAdminCallable(config,'studentMonthlyRun',input,300000)
  return read
}
const title=(m:string)=>m.split('-').reverse().join('/')
const prevMonthOf=(m:string)=>{
  const [y,mo]=m.split('-').map(Number)
  const d=new Date(Date.UTC(y,mo-2,1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`
}
const formatVnTime=(ms:number|null|undefined)=>{
  if(!ms)return ''
  const d=new Date(ms)
  const time=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hour12:false}).format(d)
  const day=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'}).format(d)
  return `${time} · ${day}`
}
const triggerLabel=(t:RunTrigger)=>({scheduled:'Tự động',manual:'Thủ công',backfill:'Chạy bù',retry:'Thử lại mục lỗi'}[t])
const search=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d')
const metric=(r:Draft,k:string)=>r.metrics.find(m=>m.key===k)
const value=(r:Draft,k:string)=>metric(r,k)?.current||'—'
const diff=(r:Draft)=>metric(r,'score')?.change||'—'
const badge=(r:Draft)=><span className="nk-month-badge" data-ready={r.status==='Nháp'}>{r.status}</span>
function Measure({m}:{m:Metric}){
  return <tr><th scope="row">{m.proof.length?<details><summary>{m.label}</summary>
    {m.proof.map((s,i)=><small key={i}>{s}</small>)}</details>:m.label}</th>
    <td>{m.before}</td><td><strong>{m.current}</strong></td><td data-progress={m.highlight}>{m.change}</td></tr>
}
function Preview({row,previous}:{row:Draft;previous:string}){
  return <article className="nk-month-sheet" aria-label="Bản nháp phiếu tháng">
    <header><strong>LỚP TOÁN NK</strong><span>{row.workflow?.approved?row.status.toUpperCase():'NHÁP'}</span></header>
    <h3>Phiếu theo dõi học tập tháng {title(row.month)}</h3>
    <p><b>{row.name}</b> · {row.studentId} · Lớp {row.classId}</p>
    {row.provisional && <p className="nk-month-note">Tạm tính đến ngày {formatDate(row.provisional)}</p>}
    {row.periods.length>0 && row.warnings.length>0 && <small>Thời gian học trong kỳ · {row.periods.map(r=>formatDate(r.start)+' – '+formatDate(r.end)).join(', ')}</small>}
    {row.warnings.map(text=><p className="nk-month-note" key={text}>{text}</p>)}
    {!row.metrics.length?<p>{row.status}</p>:<>
      <table><thead><tr><th>Tiêu chí</th><th>{title(previous)}</th><th>{title(row.month)}</th><th>Thay đổi</th></tr></thead>
      <tbody>{row.metrics.map(m=><Measure m={m} key={m.key}/>)}</tbody></table>
      <small>Chọn tiêu chí để xem minh chứng. Dấu — biểu thị chưa có dữ liệu.</small>
      {!row.workflow && row.comment && <div className="nk-month-comment"><h4>Nhận xét gợi ý</h4><p>{row.comment}</p></div>}
    </>}
    {!!row.missing.length && <small>Chưa ghi nhận · {row.missing.join(', ')}</small>}
  </article>
}

type Props={read:MonthlyReader;studentId?:string;month?:string;chooseMonth?:(month:string)=>void;onChanged?:()=>void}
export function MonthlyDrafts({read,studentId,month,chooseMonth,onChanged}:Props){
  const edits=useRef(new Map<string,Edits>())
  const [notice,say]=useState('')
  const todayDay=businessDay360(new Date().toISOString())
  const today=todayDay.slice(0,7)
  const maxBackfill=prevMonthOf(today)
  const [local,setLocal]=useState(today)
  const period=month||local
  const [open,setOpen]=useState(false)
  const [result,setResult]=useState<MonthlyResult>()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [request,reload]=useState(0)
  const [selected,select]=useState('')
  const [find,setFind]=useState('')
  const [cls,setClass]=useState('')
  const [status,setStatus]=useState('')
  const [runOverride,setRunOverride]=useState<PeriodRunState>()
  const [runBusy,setRunBusy]=useState('')
  const [runError,setRunError]=useState('')
  const [runNotice,setRunNotice]=useState('')
  const [backfillOpen,setBackfillOpen]=useState(false)
  const [backfillMonth,setBackfillMonth]=useState(maxBackfill)
  const root=useRef<HTMLDetailsElement>(null)
  const anchor=useRef<HTMLElement|null>(null)
  useEffect(()=>{
    if(!open||period>today)return
    let active=true
    setBusy(true);setResult(undefined);setError('')
    read(period,studentId).then(data=>{
      if(!active)return
      setResult(data)
      if(data.runState)setRunOverride(data.runState)
      if(studentId && data.rows.length===1)select(data.rows[0].key)
    }).catch((e:unknown)=>{
      if(active)setError(String((e as {code?:string}).code).includes('permission-denied')?
        'Bạn chưa có quyền đọc báo cáo của lớp.':'Không tải được nguồn báo cáo. Vui lòng thử lại.')
    }).finally(()=>{if(active)setBusy(false)})
    return ()=>{active=false}
  },[open,read,period,studentId,request,today])
  useEffect(()=>{
    select('');setStatus('');setClass('');setFind('');say('')
    setRunOverride(undefined);setRunError('');setRunNotice('');setBackfillOpen(false)
  },[period,studentId])
  const rows=result?.month===period?result.rows:[]
  const runState=runOverride?.month===period?runOverride:(result?.month===period?result.runState:undefined)
  useEffect(()=>{
    if(studentId||!open||!read.automate||!runState?.running)return
    let active=true
    const timer=window.setInterval(()=>{
      void read.automate!({action:'status',month:period,classId:cls}).then(res=>{
        if(!active||!('running' in res))return
        setRunOverride(res)
        if(!res.running)reload(n=>n+1)
      }).catch(()=>{})
    },2000)
    return ()=>{active=false;window.clearInterval(timer)}
  },[studentId,open,read,runState?.running,period,cls])
  const classes=[...new Set(rows.map(r=>r.classId))].sort()
  const classScope=rows.filter(r=>!cls||r.classId===cls)
  const scope=classScope.filter(r=>search(r.name+' '+r.studentId).includes(search(find.trim())))
  const shown=scope.filter(r=>!status||r.status===status)
  const activeRow=rows.find(r=>r.key===selected)
  const current=shown.findIndex(r=>r.key===selected)
  const pick=(row:Draft)=>{
    say('')
    if(!activeRow)anchor.current=root.current?.querySelector<HTMLElement>('[data-draft-index="'+shown.indexOf(row)+'"]')||null
    select(row.key)
    requestAnimationFrame(()=>root.current?.scrollIntoView({block:'start'}))
  }
  const latestRun=runState?.latest||null
  const lastSuccessRun=runState?.lastSuccess||null
  const failedErrors=(latestRun?.errors||[]).filter(e=>!cls||e.classId===cls)
  const canAutomate=!studentId&&!!read.automate&&!!runState?.canGenerate&&
    (!cls||runState.generateClasses===null||runState.generateClasses.includes(cls))
  const runStatusInfo=(()=>{
    if(error||runError)return {label:'Chưa cập nhật được dữ liệu',tone:'danger' as const}
    if(runState?.running||runBusy)return {label:'Đang tổng hợp',tone:'info' as const}
    if(!latestRun){
      if(rows.length>0&&rows.every(r=>r.status==='Chưa đủ dữ liệu'))return {label:'Chưa đủ dữ liệu',tone:'warning' as const}
      return {label:'Chưa chạy',tone:'neutral' as const}
    }
    if(latestRun.status==='failed')return {label:'Có lỗi',tone:'danger' as const}
    if(latestRun.status==='partial')return {label:'Hoàn thành một phần',tone:'warning' as const}
    if(rows.length>0&&rows.every(r=>r.status==='Chưa đủ dữ liệu'))return {label:'Chưa đủ dữ liệu',tone:'warning' as const}
    return {label:'Hoàn thành',tone:'success' as const}
  })()
  async function runAutomation(action:'generate'|'retry',targetMonth:string,trigger?:'manual'|'backfill'){
    if(!read.automate||runBusy)return
    setRunBusy(action);setRunError('');setRunNotice('')
    try{
      const payload:MonthlyRunRequest=action==='retry'&&latestRun
        ?{action:'retry',month:targetMonth,runId:latestRun.runId,classId:cls,requestId:createRequestId()}
        :{action:'generate',month:targetMonth,classId:cls,trigger,requestId:createRequestId()}
      const summary=await read.automate(payload) as RunSummary
      const c=summary.counts
      setRunNotice(`Đã xử lý ${c.processed}/${c.total} phiếu (tạo mới ${c.created}, cập nhật ${c.updated}, giữ nguyên ${c.preserved}${c.failed?`, lỗi ${c.failed}`:''}).`)
      setBackfillOpen(false)
      if(targetMonth!==period){
        ;(chooseMonth||setLocal)(targetMonth)
      }else{
        const nextState=await read.automate({action:'status',month:targetMonth,classId:cls}) as PeriodRunState
        setRunOverride(nextState)
        reload(n=>n+1)
      }
      onChanged?.()
    }catch(e:unknown){
      const msg=String((e as {message?:string}).message||'')
      const code=String((e as {code?:string}).code||'')
      if(code.includes('permission-denied'))setRunError('Bạn chưa được cấp quyền tổng hợp báo cáo tháng.')
      else if(code.includes('aborted'))setRunError('Đang có tác vụ tổng hợp tháng này đang chạy. Vui lòng chờ hoàn tất.')
      else if(code.includes('failed-precondition'))setRunError('Ghi báo cáo đang khóa trên hệ thống.')
      else setRunError(msg||'Không thể chạy tổng hợp báo cáo tháng. Dữ liệu cũ vẫn được giữ nguyên.')
    }finally{
      setRunBusy('')
    }
  }
  const statCounts={
    students:new Set(classScope.map(r=>r.studentId)).size,
    reports:classScope.length,
    draft:classScope.filter(r=>r.status==='Nháp').length,
    review:classScope.filter(r=>r.status==='Cần xem').length,
    approved:classScope.filter(r=>r.status==='Đã duyệt').length,
    sent:classScope.filter(r=>r.status==='Đã gửi').length,
    insufficient:classScope.filter(r=>r.status==='Chưa đủ dữ liệu').length,
    verify:classScope.filter(r=>r.status==='Cần xác minh').length,
    failed:failedErrors.length,
  }
  const columns:DataTableColumn<Draft>[]=[
    {key:'name',label:'Học sinh',render:(_,r,i)=><button className="nk-month-name" data-draft-index={i} type="button" onClick={e=>{e.stopPropagation();pick(r)}}>{r.name}<small>{r.studentId} · {r.classId}</small></button>},
    {key:'attendance',label:'Chuyên cần',render:(_,r)=>value(r,'attendance')},
    {key:'homework',label:'BTVN',render:(_,r)=>value(r,'homework')},
    {key:'score',label:'TB NK',render:(_,r)=>value(r,'score')},
    {key:'difference',label:'So với tháng trước',render:(_,r)=>diff(r)},
    {key:'status',label:'Trạng thái',render:(_,r)=>badge(r)},
  ]

  return <details className="nk-month" ref={root} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{!studentId && <small>Đào tạo · </small>}Báo cáo tháng <small>· {title(period)}</small></summary>
    {open && <div className="nk-month-body">
      <div className="nk-month-tools">
        <input type="month" aria-label="Kỳ báo cáo học tập" min="1901-01" max={today} value={period}
          onChange={e=>{const next=e.target.value;if(next>='1901-01'&&next<=today)(chooseMonth||setLocal)(next)}}/>
        <Button variant="outline" size="sm" disabled={busy||period>today} onClick={()=>reload(n=>n+1)}>{error?'Thử lại':'Tải lại dữ liệu'}</Button>
        {result?.month===period && <small>Đọc lúc {new Date(result.generated).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})} · {result.version?'Cấu hình '+result.version:'Ngưỡng mặc định'}</small>}
      </div>
      {!studentId && period<=today && <section className="nk-month-run" aria-label="Trạng thái tổng hợp báo cáo tháng">
        <div className="nk-month-run-head">
          <div>
            <strong>BÁO CÁO HỌC TẬP THÁNG {title(period)}</strong>
            <small>
              {latestRun
                ? `Tổng hợp gần nhất: ${formatVnTime(latestRun.completedAt||latestRun.updatedAt)} · ${triggerLabel(latestRun.trigger)}`
                : 'Chưa có lần tổng hợp lưu trữ cho kỳ này'}
            </small>
            {(latestRun?.status==='failed'||latestRun?.status==='partial'||runError) && lastSuccessRun &&
              <small>Lần thành công gần nhất: {formatVnTime(lastSuccessRun.completedAt||lastSuccessRun.updatedAt)}</small>}
          </div>
          <StatusBadge status={runStatusInfo.label} label={runStatusInfo.label} tone={runStatusInfo.tone}/>
        </div>
        {(runState?.running||runBusy) && <p role="status" className="nk-month-note">
          {latestRun && latestRun.counts.total>0
            ? `Đang tổng hợp ${latestRun.counts.processed}/${latestRun.counts.total} phiếu…`
            : 'Đang tổng hợp dữ liệu báo cáo tháng…'}
        </p>}
        {result?.month===period && !busy && <div className="nk-month-stats">
          <span><b>{statCounts.students}</b> học sinh</span>
          <span><b>{statCounts.reports}</b> phiếu</span>
          <span><b>{statCounts.draft}</b> nháp</span>
          <span><b>{statCounts.review}</b> cần xem</span>
          <span><b>{statCounts.approved}</b> đã duyệt</span>
          <span><b>{statCounts.sent}</b> đã gửi</span>
          <span><b>{statCounts.insufficient}</b> chưa đủ dữ liệu</span>
          {statCounts.verify>0 && <span><b>{statCounts.verify}</b> cần xác minh</span>}
          <span><b>{statCounts.failed}</b> lỗi</span>
        </div>}
        {canAutomate && <div className="nk-month-tools">
          <Button size="sm" disabled={busy||!!runBusy||!!runState?.running} loading={runBusy==='generate'}
            onClick={()=>void runAutomation('generate',period,'manual')}>
            {latestRun?'Cập nhật dữ liệu':'Tạo nháp'}
          </Button>
          <Button size="sm" variant="outline" disabled={busy||!!runBusy||!!runState?.running}
            onClick={()=>setBackfillOpen(v=>!v)}>Chạy bù</Button>
          {failedErrors.length>0 && <Button size="sm" variant="outline" disabled={busy||!!runBusy||!!runState?.running} loading={runBusy==='retry'}
            onClick={()=>void runAutomation('retry',period)}>
            Thử lại mục lỗi ({failedErrors.length})
          </Button>}
        </div>}
        {backfillOpen && canAutomate && <div className="nk-month-tools nk-month-backfill">
          <label>Tháng cần chạy bù
            <input type="month" aria-label="Tháng cần chạy bù" min="1901-01" max={maxBackfill} value={backfillMonth}
              onChange={e=>{const next=e.target.value;if(next>='1901-01'&&next<=maxBackfill)setBackfillMonth(next)}}/>
          </label>
          <Button size="sm" disabled={!backfillMonth||backfillMonth>maxBackfill||!!runBusy} loading={runBusy==='generate'}
            onClick={()=>void runAutomation('generate',backfillMonth,'backfill')}>Chạy bù tháng này</Button>
        </div>}
        {runNotice && <p role="status">{runNotice}</p>}
        {runError && <p role="alert">{runError}</p>}
        {latestRun && <details className="nk-month-run-detail">
          <summary>Xem chi tiết tác vụ</summary>
          <p>Nguồn: {triggerLabel(latestRun.trigger)} · Thực hiện: {latestRun.actorName} · Bắt đầu {formatVnTime(latestRun.startedAt)}{latestRun.completedAt?` · Xong ${formatVnTime(latestRun.completedAt)}`:''}</p>
          <p>Xử lý {latestRun.counts.processed}/{latestRun.counts.total} · Tạo mới {latestRun.counts.created} · Cập nhật {latestRun.counts.updated} · Giữ nguyên {latestRun.counts.preserved} · Thiếu dữ liệu {latestRun.counts.insufficient} · Cần xác minh {latestRun.counts.needsVerification} · Lỗi {latestRun.counts.failed}</p>
          {latestRun.resumedFromRunId && <small>Đã tiếp tục sau tác vụ gián đoạn {latestRun.resumedFromRunId}.</small>}
          {failedErrors.length>0 && <ul className="nk-month-errors">
            {failedErrors.map(e=><li key={e.key}><b>{e.name}</b> ({e.studentId} · {e.classId}): {e.message}</li>)}
          </ul>}
        </details>}
      </section>}
      {period>today?<p>Chưa thể lập phiếu cho tháng tương lai.</p>:busy?<p role="status">Đang đối chiếu đăng ký và dữ liệu học tập…</p>:
        error?<p role="alert">{error}</p>:null}
      {result?.month===period && !busy && !error && <>
        {!rows.length?<p>Không có đăng ký trong kỳ thuộc phạm vi được xem.</p>:<>
          <div hidden={!!activeRow}>
            {!studentId && <div className="nk-month-tools">
              <input type="search" placeholder="Tên hoặc mã học sinh" aria-label="Tìm học sinh trên phiếu" value={find} onChange={e=>setFind(e.target.value)}/>
              <select aria-label="Lớp báo cáo" value={cls} onChange={e=>setClass(e.target.value)}><option value="">Tất cả lớp</option>
                {classes.map(c=><option key={c}>{c}</option>)}</select>
              <select aria-label="Trạng thái phiếu" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Tất cả trạng thái</option>
                {['Nháp','Cần xem','Đã duyệt','Đã gửi','Chưa đủ dữ liệu','Cần xác minh'].map(s=><option key={s} value={s}>{s} ({scope.filter(r=>r.status===s).length})</option>)}</select>
            </div>}
            <p>{shown.length} phiếu · {new Set(shown.map(r=>r.studentId)).size} học sinh</p>
            {!studentId && read.run && rows.some(r=>r.workflow?.batch) && (cls?
              <ClassPdf key={cls} run={read.run} rows={rows.filter(r=>r.classId===cls)}/>:
              <small>Chọn một lớp để xuất PDF nội bộ.</small>)}
            <div className="nk-month-table"><DataTable data={shown} columns={columns} rowKey="key" onRowClick={pick} emptyText="Không có phiếu phù hợp"/></div>
            <div className="nk-month-cards">
              {!shown.length && <p>Không có phiếu phù hợp.</p>}
              {shown.map((r,i)=><MobileCard key={r.key} title={<span data-draft-index={i}>{r.name}</span>} subtitle={r.studentId+' · Lớp '+r.classId} badge={badge(r)}
                rows={[{label:'Chuyên cần',value:value(r,'attendance')},{label:'BTVN',value:value(r,'homework')},
                  {label:'TB NK',value:value(r,'score')},{label:'Thay đổi',value:diff(r)}]} onClick={()=>pick(r)}/>)}
            </div>
          </div>
          {activeRow && <>
            {(!studentId||shown.length>1) && <div className="nk-month-tools">
              <Button size="sm" variant="ghost" onClick={()=>{select('');requestAnimationFrame(()=>{
                if(anchor.current?.getClientRects().length)anchor.current.scrollIntoView({block:'center'})
                else if(current>=0)root.current?.querySelectorAll<HTMLElement>('[data-draft-index="'+current+'"]').forEach(el=>{
                  if(el.getClientRects().length)el.scrollIntoView({block:'center'})
                })
              })}}>Danh sách</Button>
              {current>=0 ? <>
                <Button size="sm" variant="outline" disabled={!current} onClick={()=>pick(shown[current-1])}>Trước</Button>
                <small>{current+1}/{shown.length}</small>
                <Button size="sm" variant="outline" disabled={current===shown.length-1} onClick={()=>pick(shown[current+1])}>Tiếp</Button>
              </> : <small>Phiếu này đã đổi trạng thái khỏi bộ lọc hiện tại.</small>}
            </div>}
            {notice&&<p role="status">{notice}</p>}
            <Preview row={activeRow} previous={result.previous}/>
            {read.run&&activeRow.workflow&&<ReportActions key={activeRow.key} row={activeRow} run={read.run}
              edits={edits.current} refresh={message=>{say(message);reload(n=>n+1);onChanged?.()}}/>}
          </>}
        </>}
      </>}
    </div>}
  </details>
}
