import React, { useEffect, useRef, useState } from 'react';
import { Button, Input, Select } from './dsComponents';
import { fmtVND, localDateStr, formatDate } from './helpers';
import type { TuitionAgreementRecord } from './types';

export type TuitionRateAction = (action: string, form: Record<string, unknown>) => Promise<any>;
export function TuitionRateFields({scope,targetId,agreements,currentAmount,onAction,onBusy,onSaved}: {
 scope:'class'|'student';targetId:string;agreements?:TuitionAgreementRecord[];currentAmount:number;
 onAction?:TuitionRateAction;onBusy?:(busy:boolean)=>void;onSaved?:(result:any)=>void;
}) {
 const asOf=localDateStr();
 const active=(agreements||[]).filter(a=>a.studentId===targetId&&a.effectiveFrom<=asOf&&(!a.effectiveUntil||a.effectiveUntil>asOf)&&a.status==='active');
 const current=active.length===1?active[0]:undefined;
 const [mode,setMode]=useState<'class'|'student'>(current?.rateScope==='class'?'class':'student');
 const [amount,setAmount]=useState(String(current?.amount||currentAmount||''));
 const [notBefore,setNotBefore]=useState(asOf);
 const [preview,setPreview]=useState<any>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const locked=useRef(false);
 useEffect(()=>{setMode(current?.rateScope==='class'?'class':'student');setAmount(String(current?.amount||currentAmount||''));setNotBefore(localDateStr());setPreview(null);setMessage('');},[targetId]);
 const update=(fn:()=>void)=>{fn();setPreview(null);setMessage('');};
 const run=async(save:boolean)=>{
  if(locked.current||!onAction)return;locked.current=true;setBusy(true);onBusy?.(true);
  try{
   const input={scope,targetId,mode,amount:Number(amount),notBefore,...(save?{previewToken:preview.previewToken,expectedVersion:preview.classVersion}:{})};
   const result=await onAction(save?'saveTuitionRateChange':'previewTuitionRateChange',input);
   if(!result)throw Error('Không nhận được kết quả. Hãy thử lại.');
   if(save){if(!result.readBackVerified)throw Error('Chưa xác minh được mức học phí.');setMessage(`Đã lưu học phí · ${result.applied.length} học sinh áp dụng${result.blocked.length?` · ${result.blocked.length} chưa áp dụng`:''}`);setPreview(null);onSaved?.(result);}
   else {setPreview(result);setMessage('');}
  }catch(e){setMessage(e instanceof Error?e.message:'Không lưu được học phí.');}
  finally{locked.current=false;setBusy(false);onBusy?.(false);}
 };
 return <section className="ltn-quick-card soft">
  <p style={{margin:'0 0 8px',fontSize:12,color:'#64748b'}}>Đang áp dụng: {fmtVND(current?.amount||currentAmount)} / kỳ{scope==='student'?` · ${current?.rateScope==='class'?'Theo lớp':current?.rateScope==='student'?'Mức riêng':'Chưa chọn nguồn mức phí'}`:''}</p>
  {!targetId?<p>Lưu thông tin trước để thiết lập học phí.</p>:<>
   <div className="ltn-quick-grid three">
    {scope==='student'&&<Select disabled={busy} label="Học phí" value={mode} onChange={v=>update(()=>setMode(v as 'class'|'student'))} options={[{value:'class',label:'Theo lớp'},{value:'student',label:'Mức riêng'}]}/>}
    {(scope==='class'||mode==='student')&&<Input disabled={busy} label="Học phí mỗi kỳ" type="number" value={amount} onChange={v=>update(()=>setAmount(v))}/>}
    <Input disabled={busy} label="Áp dụng từ kỳ bắt đầu từ" type="date" value={notBefore} onChange={v=>update(()=>setNotBefore(v))}/>
   </div>
   <p style={{margin:'6px 0',fontSize:11,color:'#64748b'}}>Đổi phí từ kỳ kế tiếp. Hồ sơ chưa có lịch sử: khởi tạo từ ngày bắt đầu học; xem danh sách trước khi lưu.</p>
   {preview&&<div style={{fontSize:12,maxHeight:180,overflowY:'auto',margin:'8px 0'}}>
    <strong>Áp dụng {preview.applied.length} · Giữ nguyên {preview.preserved.length} · Chưa áp dụng {preview.blocked.length}</strong>
    {preview.applied.map((r:any)=><p key={r.studentId} style={{margin:'4px 0'}}>{r.name}: {fmtVND(r.beforeAmount)} → {fmtVND(r.amount)} · từ {formatDate(r.effectiveFrom)}</p>)}
    {[...preview.preserved,...preview.blocked].map((r:any)=><p key={r.studentId} style={{margin:'4px 0',color:'#64748b'}}>{r.name}: {r.reason}</p>)}
   </div>}
   {message&&<p role="status" style={{fontSize:12,margin:'8px 0'}}>{message}</p>}
   <Button size="sm" variant="outline" loading={busy} disabled={!onAction||busy} onClick={()=>void run(Boolean(preview))}>{preview?'Lưu học phí':'Xem trước học phí'}</Button>
  </>}
 </section>;
}

