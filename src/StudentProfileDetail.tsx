import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from './dsComponents';
import { DetailModal, DetailActionMenu } from './uiSystem';
import { StickyNote, BadgeDollarSign, ReceiptText, BookOpen, ArrowRightLeft, UserX, QrCode } from 'lucide-react';
import { StudentLearningHistory, useStudentHistory } from './StudentLearningHistory';
import type { ProfileSource } from './studentProfileHistory';
import { useStudentJournal } from './StudentJournalForm';
import type { JournalApi } from './studentJournal';
import type { MonthlyReader } from './MonthlyDrafts';
import { MonthlyNoticeModal } from './MonthlyNoticeModal';
import { capitalizeName, fmtVND, formatDate, localDateStr, normalizeClassCode, parseDMY, resolveTeacher } from './helpers';
import { isConfirmedPayment } from './measures';
import { periodLabel } from './monthlyTuition';
import { buildTuitionAsOfReport, summarizeTuitionRows } from './monthlyTuitionReporting';
import { receiptHistoryTitle } from './receiptHistory';
import type { Student, Payment, ClassRecord, TuitionAgreementRecord, TuitionPeriodRecord, Expense } from './types';
import './studentProfileDetail.css';

 export type StudentDetailProps = {
 monthlyReader?:MonthlyReader;
 centerName?:string; bankId?:string; accountNo?:string; accountName?:string;
 initialSection?:Section;
 journalApi?:JournalApi; journalWritable?:boolean;
 scoreDomain?:ProfileSource; schoolYear?:string; historyOffline?:boolean;
 student:Student; onClose:()=>void; tlogs?:any[]; payments?:Payment[]; classes?:ClassRecord[];
 tuitionAgreements?:TuitionAgreementRecord[]; tuitionPeriods?:TuitionPeriodRecord[]; expenses?:Expense[];
 dataError?:string; dataPending?:boolean; hidden?:boolean; onRetry?:()=>void;
 onToggleStatus?:(student:Student,endDate?:string)=>Promise<void>;
 onSaveNote?:(student:Student,value:string)=>Promise<void>; onSaveFacebook?:(student:Student,value:string)=>Promise<void>;
 onEdit?:(student:Student)=>void; onTransfer?:(student:Student)=>void; onViewScores?:(student:Student)=>void;
 onCollectFee?:(draft:Record<string,unknown>)=>void; onViewInvoice?:(payment:Payment,view?:'detail'|'preview')=>void;
};
type Section='overview'|'learning'|'finance';
export function StudentProfileDetail(p:StudentDetailProps){
 const {student:s,payments=[],tuitionPeriods=[],tuitionAgreements=[],classes=[],expenses=[]}=p;
 const [section,setSection]=useState<Section>(p.initialSection || 'overview');
 const journal=useStudentJournal(s,p.journalApi,!p.hidden&&!p.historyOffline&&!p.dataPending&&!p.dataError,
   !!p.journalWritable,p.onRetry);
 const [expandedNote,setExpandedNote]=useState(false);
 const [editor,setEditor]=useState<'note'|'facebook'|null>(null);
 const [note,setNote]=useState(s.notes||''),[facebook,setFacebook]=useState(s.facebookUrl||'');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[endPicker,setEndPicker]=useState(false),[endDate,setEndDate]=useState(localDateStr());
 const [noticeOpen,setNoticeOpen]=useState(false);
 const body=useRef<HTMLDivElement|null>(null),positions=useRef<Record<Section,number>>({overview:0,learning:0,finance:0}),saving=useRef(false);
 useEffect(()=>{setSection(p.initialSection || 'overview');setExpandedNote(false);setEditor(null);setNote(s.notes||'');setFacebook(s.facebookUrl||'');setError('');setEndPicker(false);positions.current={overview:0,learning:0,finance:0};},[s.id,p.initialSection]);
 useEffect(()=>{if(editor!=='note')setNote(s.notes||'');if(editor!=='facebook')setFacebook(s.facebookUrl||'');},[s.notes,s.facebookUrl,editor]);
 useLayoutEffect(()=>{
  const node=body.current;
  if(p.hidden||!node)return;
  node.scrollTop=positions.current[section];
 },[p.hidden,section,s.id]);
 const openChild=(fn:()=>void)=>{if(body.current)positions.current[section]=body.current.scrollTop;fn();};
 const dirty=editor==='note'?note!==(s.notes||''):editor==='facebook'?facebook!==(s.facebookUrl||''):false;
 const leave=(fn:()=>void)=>{if(!busy&&!journal.busy&&(!(dirty||journal.dirty)||window.confirm('Bỏ thay đổi chưa lưu?')))fn();};
 const run=async(fn:()=>Promise<void>,done?:()=>void)=>{if(saving.current)return;saving.current=true;setBusy(true);setError('');try{await fn();done?.();}catch(e){setError(e instanceof Error?e.message:'Không lưu được. Nội dung đang nhập được giữ lại.');}finally{saving.current=false;setBusy(false);}};
 const changeSection=(next:Section)=>{if(body.current)positions.current[section]=body.current.scrollTop;setSection(next);};
 const klass=classes.find(c=>normalizeClassCode(c)===s.classId);
 const teacher=resolveTeacher(String(klass?.GiaoVien||klass?.['Giáo viên']||s.teacher||''));
 const branch=String(klass?.CoSo||klass?.['Cơ sở']||s.branch||'');
 const inactive=s.status==='inactive'||Boolean(s.endDate&&s.endDate!=='---');
 const status=inactive?'Đã nghỉ':s.status==='onleave'?'Tạm nghỉ':'Đang học';
 const history=useStudentHistory({student:s,logs:p.tlogs,payments,tuitionPeriods,scoreDomain:p.scoreDomain,schoolYear:p.schoolYear,pending:p.dataPending,error:p.dataError||(p.historyOffline?'offline':''),retry:p.onRetry,journal});
 useEffect(()=>{history.reset();},[s.id]);
 const today=localDateStr();
 const missingFields=[
  !String(s.parentPhone||'').trim()&&'SĐT phụ huynh',
  (!String(s.school||'').trim()||s.school==='---')&&'Trường',
  (!String(s.dob||'').trim()||s.dob==='---')&&'Ngày sinh',
  !String(s.goal||'').trim()&&'Mục tiêu',
 ].filter(Boolean) as string[];
 const levelTone=(v?:string)=>{const n=String(v||'').toLowerCase();if(n.includes('xuất')||n.includes('giỏi'))return 'good';if(n.includes('khá'))return 'info';if(n.includes('trung'))return 'warn';if(n.includes('yếu'))return 'danger';return 'neutral';};
 const field=(label:string,value?:React.ReactNode)=> <div className="ltn-info-cell student-profile-field"><dt>{label}</dt><dd>{value||'Chưa cập nhật'}</dd></div>;
 const renderFinance=()=>{
   const agreements=tuitionAgreements.filter(a=>a.studentId===s.id&&a.status==='active');
   const current=agreements.filter(a=>a.effectiveFrom<=today&&(!a.effectiveUntil||a.effectiveUntil>today));
   const pending=agreements.filter(a=>a.effectiveFrom>today).sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom));
   const periods=tuitionPeriods.filter(t=>t.studentId===s.id);
   const report=buildTuitionAsOfReport({asOfDate:today,students:[s],agreements:tuitionAgreements,periods,payments,expenses});
   const summary=summarizeTuitionRows(s.id,report.rows,periods.length>0);
   const open=report.rows.filter(r=>!r.requiresReview&&!r.outsideEnrollment&&['unpaid','partial','overdue'].includes(r.status)&&r.balance>0).sort((a,b)=>a.periodStart.localeCompare(b.periodStart));
   const receipts=payments.filter(r=>r.studentId===s.id).sort((a,b)=>parseDMY(b.date)-parseDMY(a.date));
   const confirmed=receipts.filter(isConfirmedPayment),other=receipts.filter(r=>!isConfirmedPayment(r));
   const receiptRows=(rows:Payment[])=>rows.map(r=><button type="button" className="student-profile-receipt" key={r.id||r.docNum} disabled={!p.onViewInvoice} onClick={()=>openChild(()=>p.onViewInvoice?.(r,'detail'))}>
    <span>{formatDate(r.date)}<small>Ngày thu</small></span><span>{receiptHistoryTitle(r,periods.find(t=>t.id===r.tuitionPeriodId))}<small>{r.method||'Chưa có hình thức'}{!isConfirmedPayment(r)?` · ${r.status==='draft'?'Chưa xác nhận':r.status==='voided'?'Đã hủy':r.status}`:''}</small></span><strong>{fmtVND(r.amount)}</strong>
   </button>);
     return (p.dataError?<section role="alert"><p>Không tải được học phí.</p><Button size="sm" onClick={p.onRetry}>Thử lại</Button></section>:<>
      <section className="ltn-detail-section student-profile-block"><div className="s360-toolbar"><h4><BadgeDollarSign size={16} aria-hidden="true"/>Mức học phí</h4>{p.onEdit&&<Button size="sm" variant="outline" onClick={()=>openChild(()=>p.onEdit?.(s))}>Sửa học phí</Button>}</div>{current.length===1?<p><strong>{fmtVND(current[0].amount)} / kỳ</strong> · {(current[0] as TuitionAgreementRecord & {rateScope?:string}).rateScope==='class'?'Theo lớp':(current[0] as TuitionAgreementRecord & {rateScope?:string}).rateScope==='student'?'Mức riêng':'Chưa xác định nguồn mức phí'} · từ {formatDate(current[0].effectiveFrom)}</p>:<p>Chưa xác định mức đang áp dụng</p>}{pending.map(a=><p key={a.id}>Chờ áp dụng: {fmtVND(a.amount)} từ {formatDate(a.effectiveFrom)}</p>)}</section>
      <section className="ltn-detail-section student-profile-block"><h4><BadgeDollarSign size={16} aria-hidden="true"/>Kỳ cần thu{periods.length?` · ${open.length} kỳ · ${fmtVND(summary.outstanding)}`:''}</h4>{!periods.length?<p>Chưa có dữ liệu kỳ để xác nhận công nợ.</p>:open.length===0?<p>Không có kỳ cần thu theo dữ liệu đã xác minh.</p>:open.map(r=><div className="student-profile-period" key={r.periodId}><span>{periodLabel(r)}<small>{r.status==='overdue'?'Quá hạn':'Cần thu'}</small></span><strong>{fmtVND(r.balance)}</strong>{p.onCollectFee&&<Button size="sm" intent="success" onClick={()=>p.onCollectFee!({maHS:s.id,maLop:s.classId,soTien:r.balance,remainingAmount:r.balance,tuitionPeriodId:r.periodId,agreementId:periods.find(t=>t.id===r.periodId)?.agreementId||'',periodStart:r.periodStart,periodEndExclusive:r.periodEndExclusive,thangHP:r.tuitionMonth,namHP:r.tuitionYear})}>Thu</Button>}</div>)}{report.rows.some(r=>r.requiresReview||r.outsideEnrollment)&&<p>Có kỳ cần kiểm tra thông tin; xem tại màn Đối soát.</p>}</section>
      <section className="ltn-detail-section student-profile-block"><h4><ReceiptText size={16} aria-hidden="true"/>Lịch sử phiếu thu</h4><p>Toàn bộ phiếu đã ghi nhận: {confirmed.length} phiếu · <strong>{fmtVND(confirmed.reduce((sum,r)=>sum+r.amount,0))}</strong></p>{confirmed.length?receiptRows(confirmed):<p>Chưa có phiếu đã ghi nhận.</p>}{other.length>0&&<details><summary>Phiếu khác ({other.length})</summary>{receiptRows(other)}</details>}</section>
     </>);
 };
 const tabs:[Section,string][]=[['overview','Tổng quan'],['learning','Học tập'],['finance','Học phí']];
 return <><DetailModal open={!p.hidden && !noticeOpen} title={capitalizeName(s.name)} subtitle={`${s.id} · ${s.classId?`Lớp ${s.classId}`:'Chưa xếp lớp'}`} status={<span className={`student-profile-status ${inactive?'inactive':s.status==='onleave'?'onleave':'active'}`}>{status}</span>} onClose={()=>leave(p.onClose)} busy={busy||journal.busy} panelClassName="student-profile-panel" footer={<></>}
  primaryAction={<><Button size="sm" variant="outline" intent="primary" icon={<QrCode size={14}/>} onClick={()=>leave(()=>setNoticeOpen(true))}>Phiếu cuối tháng</Button>{p.onEdit&&<Button size="sm" variant="outline" onClick={()=>leave(()=>openChild(()=>p.onEdit?.(s)))}>Sửa hồ sơ</Button>}<DetailActionMenu label="Thao tác khác"
   actions={p.onTransfer&&!inactive?[{label:'Chuyển lớp',icon:<ArrowRightLeft size={14}/>,disabled:busy,onClick:()=>leave(()=>openChild(()=>p.onTransfer?.(s)))}]:[]}
   dangerActions={p.onToggleStatus&&!inactive?[{label:'Nghỉ học',icon:<UserX size={14}/>,disabled:busy,onClick:()=>setEndPicker(true)}]:[]}
  /></>}
  summary={<nav role="tablist" aria-label="Chi tiết học sinh" className="student-profile-tabs">{tabs.map(([key,label],index)=><button key={key} id={`student-tab-${key}`} role="tab" aria-selected={section===key} aria-controls={`student-panel-${key}`} tabIndex={section===key?0:-1} onClick={()=>changeSection(key)} onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?2:(index+(e.key==='ArrowRight'?1:2))%3;changeSection(tabs[next][0]);document.getElementById(`student-tab-${tabs[next][0]}`)?.focus();}}}>{label}</button>)}</nav>}
 >
  <div onClickCapture={()=>{if(body.current)positions.current[section]=body.current.scrollTop;}} ref={node=>{body.current=node?.parentElement as HTMLDivElement|null;}}>
   {error&&<p role="alert" className="student-profile-error">{error}</p>}
   {section==='finance'&&p.dataPending&&<p role="status">Đang xác minh dữ liệu mới nhất…</p>}
   {endPicker&&<section className="ltn-detail-section student-profile-block"><label>Ngày học cuối cùng <input type="date" value={endDate} onChange={e=>setEndDate(e.target.value)} disabled={busy}/></label><p>Học sinh vẫn thuộc lớp trong ngày này; công nợ không tính sau ngày này.</p><Button size="sm" intent="danger" loading={busy} onClick={()=>void run(()=>p.onToggleStatus!(s,endDate),()=>setEndPicker(false))}>Xác nhận nghỉ</Button> <Button size="sm" variant="ghost" onClick={()=>setEndPicker(false)}>Hủy</Button></section>}
   <div role="tabpanel" id={`student-panel-${section}`} aria-labelledby={`student-tab-${section}`}>
   {section==='overview'&&!inactive&&missingFields.length>0&&<div className="s360-missing-banner" role="status"><span><strong>Thiếu thông tin hồ sơ:</strong> {missingFields.join(', ')}</span>{p.onEdit&&<Button size="sm" variant="outline" onClick={()=>leave(()=>openChild(()=>p.onEdit?.(s)))}>Bổ sung ngay</Button>}</div>}
   {section!=='finance'&&<StudentLearningHistory model={history} run={p.monthlyReader?.run} overview={section==='overview'} open={target=>{
     history.show(target);positions.current.learning=0;changeSection('learning');
   }}/>}
   {section==='overview'&&<>
    <details className="ltn-detail-section student-profile-block s360-fold" open><summary>Thông tin học</summary><dl className="student-profile-fields">{field('Bắt đầu học',formatDate(s.startDate))}{s.endDate&&s.endDate!=='---'&&field('Ngày nghỉ',formatDate(s.endDate))}{field('Trường',s.school)}{field('Giáo viên',teacher)}{field('Cơ sở',branch)}{s.dob&&field('Ngày sinh',formatDate(s.dob))}</dl></details>
    <details className="ltn-detail-section student-profile-block s360-fold" open><summary>Liên hệ</summary><dl className="student-profile-fields">{field('Phụ huynh',s.parentName)}{field('Điện thoại phụ huynh',s.parentPhone?<a href={`tel:${s.parentPhone}`}>{s.parentPhone}</a>:'Chưa có số điện thoại')}{s.studentPhone&&field('Điện thoại học sinh',<a href={`tel:${s.studentPhone}`}>{s.studentPhone}</a>)}</dl>
     {editor==='facebook'?<div className="student-profile-editor"><label>Facebook<input value={facebook} disabled={busy} onChange={e=>setFacebook(e.target.value)}/></label><Button size="sm" loading={busy} onClick={()=>void run(()=>p.onSaveFacebook!(s,facebook.trim()),()=>setEditor(null))}>Lưu</Button><Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setFacebook(s.facebookUrl||'');setEditor(null);}}>Hủy</Button></div>:<p>{/^https?:\/\//i.test(s.facebookUrl||'')&&<a href={s.facebookUrl} target="_blank" rel="noopener noreferrer">Mở Facebook</a>} {p.onSaveFacebook&&<Button size="sm" variant="ghost" onClick={()=>leave(()=>{setEditor('facebook');setFacebook(s.facebookUrl||'');})}>{s.facebookUrl?'Sửa Facebook':'Thêm Facebook'}</Button>}</p>}
    </details>
    <section className="ltn-detail-section student-profile-block"><h4><StickyNote size={16} aria-hidden="true"/>Nhận xét</h4>{editor==='note'?<div className="student-profile-editor"><textarea aria-label="Nhận xét" rows={4} value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/><Button size="sm" loading={busy} onClick={()=>void run(()=>p.onSaveNote!(s,note),()=>setEditor(null))}>Lưu</Button><Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setNote(s.notes||'');setEditor(null);}}>Hủy</Button></div>:<><p style={{whiteSpace:'pre-wrap'}}>{expandedNote?s.notes:(s.notes||'').slice(0,240)||'Chưa có nhận xét'}{!expandedNote&&(s.notes||'').length>240?'…':''}</p>{(s.notes||'').length>240&&<Button size="sm" variant="ghost" onClick={()=>setExpandedNote(v=>!v)}>{expandedNote?'Thu gọn':'Xem thêm'}</Button>}{p.onSaveNote&&<Button size="sm" variant="ghost" onClick={()=>leave(()=>{setEditor('note');setNote(s.notes||'');})}>{s.notes?'Sửa nhận xét':'Thêm nhận xét'}</Button>}</>}</section>
    <Button size="sm" variant="outline" onClick={()=>changeSection('finance')}>Xem học phí</Button>
   </>}
   {section==='learning'&&<>
    <section className="ltn-detail-section student-profile-block">
     <div className="s360-toolbar">
      <h4><BookOpen size={16} aria-hidden="true"/>Học lực & Mục tiêu</h4>
      <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
       {p.onEdit&&<Button size="sm" variant="outline" onClick={()=>leave(()=>openChild(()=>p.onEdit?.(s)))}>Cập nhật</Button>}
       {p.onViewScores&&<Button size="sm" variant="outline" onClick={()=>leave(()=>p.onViewScores?.(s))}>Xem bảng điểm</Button>}
      </div>
     </div>
     <div className="s360-profile-learn-grid">
      <div className="s360-learn-item"><span>Học lực</span><strong className="s360-level-pill" data-tone={levelTone(s.academicLevel)}>{s.academicLevel||'Chưa cập nhật'}</strong></div>
      <div className="s360-goal-box"><span>Mục tiêu</span><p>{s.goal||'Chưa cập nhật mục tiêu học tập'}</p></div>
     </div>
    </section>
   </>}
   {section==='finance'&&renderFinance()}
   </div>
  </div>
 </DetailModal>
 {noticeOpen && <MonthlyNoticeModal
   open={noticeOpen}
   onClose={()=>setNoticeOpen(false)}
   student={s}
   tlogs={p.tlogs||[]}
   payments={payments}
   expenses={expenses}
   tuitionAgreements={tuitionAgreements}
   tuitionPeriods={tuitionPeriods}
   centerName={p.centerName}
   bankId={p.bankId}
   accountNo={p.accountNo}
   accountName={p.accountName}
 />}
 </>;
}
