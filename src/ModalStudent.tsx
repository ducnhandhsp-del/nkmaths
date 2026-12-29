import { retryableLazy } from './AppErrorBoundary';
import React, { useState, useEffect, useRef } from 'react';
import { Save, UserCheck, Activity, UserX, ExternalLink, ArrowRightLeft } from 'lucide-react';
import { fmtVND, formatDate, capitalizeName, compareClassCode, isValidPhone, isValidDateDMY, toInputDate } from './helpers';
import { Button, Input, Select } from './dsComponents';
import { DetailMetric, DetailModal, FormModalBoundary, ResponsiveDataViews } from './uiSystem';
import { calcStudentAttendance } from './measures';
import { getClassTuition } from './measures';
import type { Student, Payment } from './types';
import type { TuitionAgreementRecord } from './types';
import { TuitionRateFields, type TuitionRateAction } from './TuitionRateFields';

const MODAL_STYLE: React.CSSProperties = {
  position:'fixed', inset:0, zIndex:200,
  display:'flex', alignItems:'center', justifyContent:'center',
  padding:'12px', background:'rgba(15,23,42,0.65)', backdropFilter:'blur(5px)',
};
function nextStudentId(existingIds: string[]): string {
  const used = new Set(existingIds.map(id => String(id || '').trim().toUpperCase()));
  const maxNo = existingIds.reduce((max, id) => {
    const m = String(id || '').trim().toUpperCase().match(/^HS0*(\d+)$/);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  let nextNo = maxNo + 1;
  let nextId = `HS${String(nextNo).padStart(3, '0')}`;
  while (used.has(nextId)) {
    nextNo += 1;
    nextId = `HS${String(nextNo).padStart(3, '0')}`;
  }
  return nextId;
}

function gradeFromClassId(classId: string): string {
  return String(classId || '').trim().match(/\d+/)?.[0] || '';
}

export function StudentModal({
  open, onClose, editing, uniqueClasses, uniqueBranches, isSaving, onSave, existingIds = [], tuitionAgreements = [], onTuitionAction,
}: {
  open:boolean; onClose:()=>void; editing:Student|null;
  uniqueClasses:any[]; uniqueBranches:string[]; isSaving:boolean; onSave:(f:any)=>Promise<void>;
  existingIds?: string[];
  tuitionAgreements?: TuitionAgreementRecord[]; onTuitionAction?: TuitionRateAction;
}) {
  const [tuitionBusy,setTuitionBusy]=useState(false);
  const preferredBranch = 'Đào Tấn';
  const defaultBranch = uniqueBranches.find(b => b.trim().toLowerCase() === preferredBranch.toLowerCase()) || preferredBranch;
  const generatedId = nextStudentId(existingIds);
  const [f,setF]       = useState<any>({});
  const [errors,setErrors] = useState<Record<string,string>>({});
  const previousFormRef = useRef<{ open: boolean; id?: string }>({ open: false });
  const submitRef = useRef(false);
  const attemptedIdRef = useRef<string | null>(null);

  useEffect(()=>{
    const previous = previousFormRef.current;
    previousFormRef.current = { open, id: editing?.id };
    if (open && (!previous.open || previous.id !== editing?.id)) {
      setF(editing??{id:generatedId,branch:defaultBranch,academicLevel:'Khá',startDate:new Date().toISOString().split('T')[0],tuitionMode:'class'});
      setErrors({}); attemptedIdRef.current = null;
    }
  },[editing,open,defaultBranch,generatedId]);
  if(!open) return null;

  const u=(k:string,v:string)=>{ setF((p:any)=>({...p,[k]:v})); if(errors[k]) setErrors(prev=>({...prev,[k]:''})); };

  const validate=():boolean=>{
    const err:Record<string,string>={};
    const rawId = f.id?.trim() || '';
    const normalId = rawId.replace(/\s+/g,'').toUpperCase();
    if(!normalId) err.id='Mã HS không được để trống';
    else if(!editing && !/^HS\d{3}$/.test(normalId)) err.id='Mã HS phải có dạng HS001';
    else if(editing && !/^[A-Z0-9_\-]+$/i.test(normalId)) err.id='Chỉ chứa chữ, số, gạch ngang';
    else if(!editing && attemptedIdRef.current !== normalId && existingIds.some(id => String(id).trim().toUpperCase() === normalId)) err.id='Mã HS đã tồn tại trong hệ thống';
    if(!f.name?.trim()) err.name='Họ và tên không được để trống';
    else if(f.name.trim().length<3) err.name='Ít nhất 3 ký tự';
    if(f.parentPhone&&!isValidPhone(f.parentPhone)) err.parentPhone='SĐT không hợp lệ';
    if(f.studentPhone&&!isValidPhone(f.studentPhone)) err.studentPhone='SĐT không hợp lệ';
    if(f.dob&&!isValidDateDMY(f.dob)) err.dob='Dạng DD/MM/YYYY';
    if(!editing&&f.classId){
      const fee=f.tuitionMode==='student'?Number(f.tuitionAmount):getClassTuition(uniqueClasses.find(c=>c.MaLop===f.classId));
      if(!Number.isSafeInteger(fee)||fee<=0)err.tuition='Thiết lập học phí lớp hoặc chọn Mức riêng lớn hơn 0.';
    }
    setErrors(err); return Object.keys(err).length===0;
  };

  const classOptions=[
    {value:'',label:'Chọn lớp'},
    ...uniqueClasses
      .map(c=>({value:c.MaLop,label:c.MaLop}))
      .filter(o=>o.value)
      .sort((a,b)=>compareClassCode(a.value,b.value))
  ];
  const academicOptions=['Xuất sắc','Giỏi','Khá','Trung bình','Yếu'].map(v=>({value:v,label:v}));
  const branchValues=[defaultBranch,...(uniqueBranches.length>0?uniqueBranches:['Nguyễn Quang Bích'])].filter((b,i,arr)=>b&&arr.indexOf(b)===i);
  const branchOptions=branchValues.map(b=>({value:b,label:b}));

  const handleSave = async () => {
    if (submitRef.current || isSaving || tuitionBusy) return;
    if(validate()) {
      submitRef.current = true;
      const normalId = (f.id||'').trim().replace(/\s+/g,'').toUpperCase();
      if (!editing) attemptedIdRef.current = normalId;
      try { await onSave({
        ...f,
        id: normalId,
        status: f.status || 'active',
        grade: gradeFromClassId(f.classId) || String(f.grade ?? '').trim(),
        parentPhone: String(f.parentPhone ?? '').trim(),
        studentPhone: String(f.studentPhone ?? '').trim(),
      }); } catch (error) {
        const code = String((error as {code?: string})?.code || '').replace(/^functions\//, '');
        if (['invalid-argument','permission-denied','unauthenticated','aborted','failed-precondition','not-found','already-exists'].includes(code)) attemptedIdRef.current = null;
        /* Keep every field; domain handler reports failure. */
      } finally { submitRef.current = false; }
    }
  };

  return (
    <FormModalBoundary label={editing ? 'Sửa học sinh' : 'Thêm học sinh'} onClose={onClose} busy={isSaving || tuitionBusy} style={MODAL_STYLE}>
      <div className="ltn-quick-modal">
        <header className="ltn-quick-head">
          <div className="ltn-quick-title-row">
            <div className="ltn-quick-title">
              <div className="ltn-quick-icon">HS</div>
              <div>
                <h2>{editing ? 'Sửa học sinh' : 'Thêm học sinh'}</h2>
              </div>
            </div>
            <button className="ltn-quick-close" onClick={onClose} disabled={isSaving || tuitionBusy} aria-label="Đóng">×</button>
          </div>
        </header>

        <div className="ltn-quick-body">
          <section className="ltn-quick-card">
            <p className="ltn-section-title">Hồ sơ</p>
            <div className="ltn-grid-12">
              <div className="span-2"><Input label="Mã HS *" value={f.id||''} onChange={v=>u('id',v)} placeholder="HS001" error={errors.id} disabled size="lg"/></div>
              <div className="span-4"><Input label="Họ tên học sinh *" value={f.name||''} onChange={v=>u('name',v)} placeholder="Nguyễn Văn A" error={errors.name} size="lg"/></div>
              <div className="span-3"><Input label="Ngày sinh" value={f.dob||''} onChange={v=>u('dob',v)} placeholder="15/08/2010" error={errors.dob} size="lg"/></div>
              <div className="span-3"><Input label="Bắt đầu học" type="date" value={toInputDate(f.startDate||'')} onChange={v=>u('startDate',v)} size="lg"/></div>
            </div>

            <p className="ltn-section-title">Học tập</p>
            <div className="ltn-grid-12">
              <div className="span-2" title={editing ? 'Dùng thao tác Chuyển lớp để đổi lớp' : undefined}><Select label="Lớp" value={f.classId||''} onChange={v=>u('classId',v)} options={classOptions} disabled={!!editing} size="lg"/></div>
              <div className="span-4"><Input label="Trường" value={f.school||''} onChange={v=>u('school',v)} size="lg"/></div>
              <div className="span-2"><Select label="Học lực" value={f.academicLevel||'Khá'} onChange={v=>u('academicLevel',v)} options={academicOptions} size="lg"/></div>
              <div className="span-4"><Select label="Cơ sở" value={f.branch||defaultBranch} onChange={v=>u('branch',v)} options={branchOptions} size="lg"/></div>
              <div className="span-12"><Input label="Mục tiêu" value={f.goal||''} onChange={v=>u('goal',v)} placeholder="VD: Đạt 8.5+ Toán HK2, chắc hình học..." size="lg"/></div>
            </div>

            <p className="ltn-section-title">Liên hệ & ghi chú</p>
            <div className="ltn-grid-12">
              <div className="span-4"><Input label="Phụ huynh" value={f.parentName||''} onChange={v=>u('parentName',v)} size="lg"/></div>
              <div className="span-4"><Input label="SĐT phụ huynh" value={f.parentPhone||''} onChange={v=>u('parentPhone',v)} placeholder="09xxxxxxxx" error={errors.parentPhone} size="lg"/></div>
              <div className="span-4"><Input label="SĐT học sinh" value={f.studentPhone||''} onChange={v=>u('studentPhone',v)} placeholder="09xxxxxxxx" error={errors.studentPhone} size="lg"/></div>
              <div className="span-12 ltn-quick-field">
                <label>Nhận xét GV</label>
                <textarea value={f.notes||''} onChange={e=>u('notes',e.target.value)} rows={2} placeholder="Học lực, thái độ, lịch mong muốn..." />
              </div>
            </div>
          </section>

          {editing?<TuitionRateFields scope="student" targetId={editing.id} currentAmount={0} agreements={tuitionAgreements} onAction={onTuitionAction} onBusy={setTuitionBusy}/>:<section className="ltn-quick-card soft"><div className="ltn-quick-grid three">
            <Select label="Học phí" value={f.tuitionMode||'class'} onChange={v=>u('tuitionMode',v)} options={[{value:'class',label:'Theo lớp'},{value:'student',label:'Mức riêng'}]}/>
            {f.tuitionMode==='student'?<Input label="Học phí mỗi kỳ" type="number" value={String(f.tuitionAmount||'')} onChange={v=>u('tuitionAmount',v)}/>:<p>{fmtVND(getClassTuition(uniqueClasses.find(c=>c.MaLop===f.classId)))} / kỳ</p>}
          </div>{errors.tuition&&<p role="alert">{errors.tuition}</p>}<p style={{fontSize:11,color:'#64748b'}}>Tạo kỳ từ ngày bắt đầu học.</p></section>}
          {Object.keys(errors).length>0&&(
            <div style={{ display:'flex',alignItems:'center',gap:10,padding:'12px 16px',borderRadius:10,background:'#fff1f2',border:'1px solid #fecaca' }}>
              <span style={{ fontSize:18 }}>⚠️</span>
              <span style={{ fontSize:14,fontWeight:600,color:'#be123c' }}>Vui lòng kiểm tra lại thông tin đã nhập</span>
            </div>
          )}
        </div>

        <div className="ltn-quick-foot">
          <Button variant="outline" intent="neutral" size="lg" disabled={isSaving || tuitionBusy} onClick={onClose}>Hủy</Button>
          <Button intent={editing ? 'primary' : 'success'} size="lg" disabled={tuitionBusy} loading={isSaving} icon={<Save size={16}/>} onClick={handleSave}>
            {isSaving ? 'Đang lưu...' : editing ? 'Cập nhật' : 'Thêm mới'}
          </Button>
        </div>
      </div>
    </FormModalBoundary>
  );
}

export const StudentDetailModal = retryableLazy(() =>
  import('./StudentProfileDetail').then(m => ({ default: m.StudentProfileDetail }))
);
