import React,{useRef,useState} from 'react'
import type {Draft} from '../functions/src/shared/monthlyDrafts'
import pub,{type ReportRequest,type ReportResponse,type Sheet,type Message} from '../functions/src/shared/monthlyPublication'
import {Button} from './dsComponents'
import {formatDate} from './helpers'
import {businessDay360} from './student360'
import {createRequestId} from './data/contracts/common'

export type Run=(p:ReportRequest)=>Promise<ReportResponse>
export type Edits={comment:string;topics:string;nextMonthPlan:string}
const edit=(m:Message):Edits=>({...m,topics:m.topics.join('\n')})
const prepare=(e:Edits):Message=>({...e,topics:e.topics.split('\n').map(s=>s.trim()).filter(Boolean)})
const when=(at:number)=>new Date(at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})
const failure=(e:unknown)=>{
  const code=String((e as {code?:string}).code)
  if(code.includes('aborted'))return 'Số liệu hoặc phiên bản đã thay đổi. Tải lại để đối chiếu trước khi tiếp tục.'
  if(code.includes('permission-denied'))return 'Chưa được cấp quyền thực hiện thao tác này.'
  if(code.includes('invalid-argument'))return 'Kiểm tra nội dung, kênh và ngày gửi.'
  return 'Chưa hoàn tất thao tác. Kiểm tra kết nối và thử lại.'
}
function Body({message}:{message:Message}){
  return <div className="nk-month-text">
    {!!message.topics.length&&<><b>Kiến thức cần củng cố</b><p>{message.topics.join('\n')}</p></>}
    {message.comment&&<><b>Nhận xét của giáo viên</b><p>{message.comment}</p></>}
    {message.nextMonthPlan&&<><b>Hướng hỗ trợ tháng tới</b><p>{message.nextMonthPlan}</p></>}
  </div>
}
export function ReportArchive({run,record}:{run:Run;record:Pick<Draft,'month'|'studentId'|'classId'>}){
  const [items,set]=useState<Sheet[]>()
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  async function read(){
    const {studentId,classId,month}=record
    wait(true);fail('')
    try{set((await run({action:'history',studentId,classId,month})).sheets)}
    catch(e){fail(failure(e))}
    finally{wait(false)}
  }
  return <div className="nk-month-archive">
    <Button variant="outline" size="sm" loading={busy} onClick={()=>items?set(undefined):void read()}>{items?'Ẩn lịch sử':'Xem bản đã duyệt'}</Button>
    {error&&<p role="alert">{error}</p>}
    {items?.map(s=><details key={s.number}>
      <summary>Phiên bản {s.number} · {s.sent?'Đã gửi qua '+s.sent.channel+' ngày '+formatDate(s.sent.date):'Đã duyệt'}</summary>
      <p>{s.name} · {s.classId} · Tháng {pub.monthLabel(s.month)}</p>
      <small>{s.author} duyệt {when(s.approvedAt)}{s.previous?' · Điều chỉnh từ bản '+s.previous:''}</small>
      <p>{s.periods.map(p=>formatDate(p.start)+' – '+formatDate(p.end)).join(', ')}</p>
      {s.metrics.map(m=><p key={m.key}>{m.label} · {m.before} → {m.current} · {m.change}</p>)}
      <Body message={s}/>
    </details>)}
  </div>
}
export function ReportActions({row,run,edits,refresh}:{row:Draft;run:Run;edits:Map<string,Edits>;refresh:(text:string)=>void}){
  const w=row.workflow!
  const [fields,set]=useState(()=>edits.get(row.key)||edit(w.message))
  const [editing,toggle]=useState(!w.approved||edits.has(row.key))
  const [confirm,ask]=useState('')
  const [busy,wait]=useState('')
  const [error,fail]=useState('')
  const [notice,say]=useState('')
  const today=businessDay360(new Date().toISOString())
  const [date,setDate]=useState(today)
  const [channel,setChannel]=useState('')
  const request=useRef({body:'',id:''})
  const lock=useRef(false)
  const changed=fields.comment!==w.message.comment||fields.nextMonthPlan!==w.message.nextMonthPlan||fields.topics!==w.message.topics.join('\n')
  function update(p:Partial<Edits>){
    const next={...fields,...p}
    set(next);edits.set(row.key,next);ask('');say('')
  }
  const msg=prepare(fields)
  const invalid=msg.topics.length>10||msg.topics.some(s=>s.length>160)
  async function perform(action:'save'|'approve'|'send'|'pdf'|'png'|'zalo'){
    if(lock.current)return
    lock.current=true;wait(action);fail('');say('')
    const ref=pub.reference(row)
    try{
      if(action==='pdf'||action==='png'||action==='zalo'){
        const {sheets}=await run({action:'export',refs:[ref]})
        if(action==='zalo'){
          const text=pub.zalo(sheets[0])
          try{await navigator.clipboard.writeText(text)}
          catch{say(text);ask('copy');return}
        }else await (await import('./monthlyExport')).exportReports(sheets,action)
        say(action==='zalo'?'Đã sao chép nội dung Zalo.':'Đã tạo tệp '+action.toUpperCase()+'.')
        return
      }
      const data={action,ref,...(action==='save'?{message:msg}:action==='send'?{channel,date}:{})}
      const body=JSON.stringify(data)
      if(request.current.body!==body)request.current={body,id:createRequestId()}
      await run({...data,requestId:request.current.id})
      edits.delete(row.key)
      refresh(action==='save'?'Đã lưu nháp.':action==='approve'?'Đã duyệt phiên bản '+(w.number+1)+'.':'Đã ghi nhận gửi qua '+channel+'.')
    }catch(e){fail(failure(e))}
    finally{lock.current=false;wait('')}
  }
  const editable=w.edit&&!!row.metrics.length
  return <fieldset className="nk-month-actions" disabled={!!busy}>
    {w.changed&&<div className="nk-month-note">
      Số liệu nguồn đã thay đổi. Kiểm tra lời nhắn trước khi lưu lại.
      {w.original&&<details><summary>Đối chiếu với bản lưu trước</summary>
        {w.original.metrics.map(m=><p key={m.key}>{m.label} · {m.current} → {row.metrics.find(n=>n.key===m.key)?.current||'—'}</p>)}
        <p>{w.original.comment}</p></details>}
    </div>}
    {w.approved&&<p><b>Phiên bản {w.number}</b> · {w.sent?'Đã gửi qua '+w.sent.channel+' ngày '+formatDate(w.sent.date):'Đã duyệt'}</p>}
    {editing&&editable?<div className="nk-month-edit">
      <label>Nhận xét của giáo viên<textarea rows={4} maxLength={3000} value={fields.comment} onChange={e=>update({comment:e.target.value})}/></label>
      <label>Kiến thức cần củng cố · Mỗi dòng một chủ đề đã xác minh<textarea rows={2} value={fields.topics} onChange={e=>update({topics:e.target.value})}/></label>
      <label>Hướng hỗ trợ tháng tới<textarea rows={2} maxLength={1500} value={fields.nextMonthPlan} onChange={e=>update({nextMonthPlan:e.target.value})}/></label>
      {changed&&w.revision>0&&<details><summary>Đối chiếu với nội dung đã lưu</summary><Body message={w.message}/></details>}
      {invalid&&<p role="alert">Tối đa 10 chủ đề, mỗi chủ đề không quá 160 ký tự.</p>}
      <small>Chỉ nhập nội dung gửi gia đình. Không ghi thông tin liên hệ, học phí hay ghi chú nội bộ.</small>
      <div className="nk-month-tools">
        <Button size="sm" disabled={invalid||(!changed&&!w.changed)} onClick={()=>void perform('save')}>Lưu nháp</Button>
        <Button size="sm" variant="outline" onClick={()=>ask('restore')}>Khôi phục mẫu</Button>
        {(changed||w.approved)&&<Button size="sm" variant="ghost" onClick={()=>{set(edit(w.message));edits.delete(row.key);toggle(!w.approved);ask('')}}>Hủy sửa</Button>}
      </div>
      {confirm==='restore'&&<div className="nk-month-confirm"><b>Nhận xét hiện tại</b><p>{fields.comment||'Để trống'}</p><b>Mẫu thay thế nhận xét</b><p>{row.comment}</p>
        <Button size="sm" onClick={()=>update({comment:row.comment})}>Dùng mẫu này</Button></div>}
    </div>:<Body message={w.message}/>}
    {w.approved&&editable&&!editing&&<Button size="sm" variant="outline" onClick={()=>{toggle(true);ask('')}}>Tạo bản điều chỉnh</Button>}
    {w.approve&&!w.approved&&!w.changed&&!changed&&!row.provisional&&!!row.metrics.length&&
      <Button size="sm" onClick={()=>ask('approve')}>Duyệt phiếu</Button>}
    {confirm==='approve'&&<div className="nk-month-confirm"><b>Xem lại nội dung gửi gia đình cùng số liệu phía trên</b>
      <Body message={msg}/><Button size="sm" onClick={()=>void perform('approve')}>Xác nhận duyệt</Button></div>}
    {w.publish&&w.approved&&!editing&&<div className="nk-month-tools">
      <Button size="sm" onClick={()=>void perform('png')}>Tải PNG</Button>
      <Button size="sm" onClick={()=>void perform('pdf')}>Tải PDF</Button>
      <Button size="sm" variant="outline" onClick={()=>void perform('zalo')}>Sao chép Zalo</Button>
      {!w.sent&&<Button size="sm" variant="outline" onClick={()=>ask('send')}>Xác nhận đã gửi</Button>}
    </div>}
    {confirm==='send'&&<div className="nk-month-confirm">
      <p>Chỉ ghi nhận sau khi thầy đã gửi bản {w.number} cho gia đình.</p>
      <div className="nk-month-tools"><select aria-label="Kênh gửi" value={channel} onChange={e=>setChannel(e.target.value)}>
        <option value="">Chọn kênh</option>{pub.channels.map(c=><option key={c}>{c}</option>)}</select>
        <input type="date" aria-label="Ngày gửi" max={today} value={date} onChange={e=>setDate(e.target.value)}/>
        <Button size="sm" disabled={!date||date>today||!channel} onClick={()=>void perform('send')}>Ghi nhận đã gửi</Button></div></div>}
    {['approve','send','restore'].includes(confirm)&&<Button size="sm" variant="ghost" onClick={()=>ask('')}>Quay lại</Button>}
    {confirm==='copy'?<label>Sao chép thủ công<textarea rows={6} readOnly value={notice} onFocus={e=>e.target.select()}/></label>:notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error} <button type="button" onClick={()=>refresh('Đã yêu cầu tải lại. Nội dung đang nhập được giữ.')}>Tải lại để đối chiếu</button></p>}
    {w.number>0&&<ReportArchive run={run} record={row}/>}
  </fieldset>
}

export function ClassPdf({rows,run}:{rows:Draft[];run:Run}){
  const eligible=rows.filter(r=>r.workflow?.approved&&r.workflow.batch)
  const [chosen,choose]=useState(eligible.map(r=>r.key))
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const selected=eligible.filter(r=>chosen.includes(r.key))
  const skipped=rows.filter(r=>!selected.includes(r))
  async function download(){
    if(!selected.length||busy)return
    setBusy(true);setNotice('')
    try{
      const {sheets}=await run({action:'batch',refs:selected.map(pub.reference)})
      await (await import('./monthlyExport')).exportReports(sheets,'batch')
      setNotice('Đã tạo PDF nội bộ cho '+sheets.length+' học sinh.')
    }catch(e){setNotice(failure(e))}
    finally{setBusy(false)}
  }
  return <details className="nk-month-batch">
    <summary>PDF cả lớp · Nội bộ</summary>
    <p>Lớp {rows[0].classId} · Chọn {selected.length}/{rows.length} phiếu. Mỗi em bắt đầu ở trang mới.</p>
    {eligible.map(r=><label key={r.key}><input type="checkbox" disabled={busy} checked={chosen.includes(r.key)}
      onChange={e=>choose(e.target.checked?[...chosen,r.key]:chosen.filter(k=>k!==r.key))}/> {r.name} · {r.studentId} · v{r.workflow!.number}</label>)}
    {skipped.length>0&&<p>Bỏ qua {skipped.length} phiếu · {skipped.map(r=>r.name+' ('+r.studentId+', '+r.status+')').join(', ')}</p>}
    <Button size="sm" disabled={!selected.length||selected.length>200} loading={busy} onClick={()=>void download()}>Xuất PDF nội bộ</Button>
    {selected.length>200&&<small>Chọn tối đa 200 phiếu mỗi lần.</small>}
    {notice&&<p role="status">{notice}</p>}
  </details>
}
