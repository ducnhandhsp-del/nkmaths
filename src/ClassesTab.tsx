/**
 * ClassesTab.tsx — màn quản lý dữ liệu lớp học gốc.
 */
import React, { useState, useMemo } from 'react';
import { Archive, BookOpenCheck, ClipboardCheck, Plus } from 'lucide-react';
import { compareClassCode, fixVietnameseText, isStudentActive, normalizeCaDayLabel, normalizeClassCode, normalizeScheduleCaText, resolveTeacher } from './helpers';
import { getClassTuition, getPaymentReceiptPeriod, isConfirmedPayment, getTuitionAccountState, getUniquePaidStudentIdsByReceiptPeriod, hasLegacyTuitionEvidence } from './measures';
import { buildFinanceDebtScope, hasActionableFinanceReview, isCollectibleDebt } from './financeDebtScope';
import { Button, SearchBar, Select } from './dsComponents';
import { DataTable, DetailMetric, DetailModal, EmptyState, MobileRecordList, MobileRecordMarker, MobileRecordRow, MobileRecordTextAction, MoneyText, PageToolbar, ResponsiveDataViews, StatusBadge } from './uiSystem';
import type { Student, ClassRecord, Payment, DeleteTarget, TeachingLog, Expense, TuitionAgreementRecord, TuitionPeriodRecord } from './types';

interface Props {
  uClasses: ClassRecord[]; students: Student[];
  payments?: Payment[];
  expenses?: Expense[];
  tuitionPeriods?: TuitionPeriodRecord[];
  tuitionAgreements?: TuitionAgreementRecord[];
  tlogs?: TeachingLog[];
  baseTuition: number;
  curMo: number; curYr: number;
  qCls: string; setQCls: (v: string) => void;
  fClsTeacher: string; setFClsTeacher: (v: string) => void;
  onEditClass: (c: ClassRecord) => void; onDeleteClass?: (t: DeleteTarget) => void; onAddClass: () => void; uniqueBranches: string[];
  onAddDiary?: (classId?: string) => void;
  onViewScores?: (classId: string) => void;
  onViewStudent?: (s: Student) => void;
  embedded?: boolean;
  toolbarPrefix?: React.ReactNode;
}

function paymentClassId(p: Payment, students: Student[]): string {
  const raw = p as any;
  return String(raw.maLop || raw.MaLop || raw.classId || students.find(s => s.id === p.studentId)?.classId || '').trim();
}

function tuitionTone(total: number, pct: number): 'emerald' | 'amber' | 'rose' | 'slate' {
  if (total === 0) return 'slate';
  if (pct >= 80) return 'emerald';
  if (pct >= 50) return 'amber';
  return 'rose';
}

type ClassStatus = 'active' | 'missingTeacher' | 'missingSchedule' | 'inactive';

function normalizeText(value: unknown) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function readClassField(c: any, keys: string[]) {
  for (const key of keys) {
    const value = c?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return fixVietnameseText(value);
  }
  return '';
}

function getClassTeacher(c: any) {
  return readClassField(c, ['Giáo viên', 'GiaoVien', 'Giao Vien', 'teacherName', 'teacher']);
}

function getClassBranch(c: any) {
  return readClassField(c, ['Cơ sở', 'CoSo', 'Co So', 'branch']);
}

function getClassScheduleSlots(c: any) {
  return [
    { label: 'Buổi 1', value: normalizeScheduleCaText(readClassField(c, ['Buổi 1', 'Buoi 1', 'Buoi1'])) },
    { label: 'Buổi 2', value: normalizeScheduleCaText(readClassField(c, ['Buổi 2', 'Buoi 2', 'Buoi2'])) },
    { label: 'Buổi 3', value: normalizeScheduleCaText(readClassField(c, ['Buổi 3', 'Buoi 3', 'Buoi3'])) },
  ];
}

function getClassSchedule(c: any) {
  const slots = getClassScheduleSlots(c).map(slot => slot.value).filter(Boolean);
  return slots.length > 0 ? slots.join(' | ') : readClassField(c, ['Ca học', 'Ca hoc', 'CaHoc']) || '---';
}

function getClassTitle(c: ClassRecord) {
  return normalizeClassCode(c) || 'Lớp học';
}

function classStatusMeta(status: ClassStatus): { label: string; tone: 'success' | 'warning' | 'neutral' } {
  if (status === 'missingTeacher') return { label: 'Thiếu GV', tone: 'warning' };
  if (status === 'missingSchedule') return { label: 'Thiếu lịch', tone: 'warning' };
  if (status === 'inactive') return { label: 'Tạm dừng', tone: 'neutral' };
  return { label: 'Đang mở', tone: 'success' };
}

function compactScheduleLabel(schedule: string) {
  const raw = String(schedule || '').trim();
  if (!raw || raw === '---') return '';

  const parts = raw.split(/\s*[|,;]\s*/).map(part => part.trim()).filter(Boolean);
  const days: string[] = [];
  const times: string[] = [];

  parts.forEach(part => {
    const normalizedPart = part.replace(/\s+/g, ' ').replace(/\bT\s+([2-7])\b/gi, 'T$1');
    const day = normalizedPart.match(/\b(T[2-7]|CN)\b/i)?.[1]?.toUpperCase();
    const time = normalizedPart.match(/(\d{1,2})\s*(?:h|:)\s*(\d{0,2})/i);

    if (day && !days.includes(day)) days.push(day);
    if (time) {
      const hour = Number(time[1]);
      const minute = time[2] ? String(Number(time[2])).padStart(2, '0') : '00';
      const label = normalizeCaDayLabel(`${hour}h${minute}`);
      if (!times.includes(label)) times.push(label);
    }
  });

  if (days.length && times.length === 1) return `${days.join('/')} · ${times[0]}`;
  if (days.length && times.length > 1) return parts.slice(0, 3).join(' · ');
  return raw.length > 36 ? `${raw.slice(0, 33)}...` : raw;
}

function ClassDetailModal({ cls, curMo, curYr, students, classes, payments = [], expenses = [], tuitionPeriods = [], tuitionAgreements = [], tlogs = [], baseTuition, debtScope, onClose, onEdit, onDelete, onViewScores, onViewStudent }: {
  cls: ClassRecord & { studentCount?: number; paidCount?: number; pct?: number };
  curMo: number; curYr: number;
  students: Student[];
  classes: ClassRecord[];
  payments?: Payment[];
  expenses?: Expense[];
  tuitionPeriods?: TuitionPeriodRecord[];
  tuitionAgreements?: TuitionAgreementRecord[];
  tlogs?: TeachingLog[];
  baseTuition: number;
  debtScope?: ReturnType<typeof buildFinanceDebtScope> | null;
  onClose: () => void; onEdit: () => void; onDelete?: () => void;
  onViewScores?: () => void;
  onViewStudent?: (s: Student) => void;
}) {
  // Chỉ tính HS đang học — bỏ qua HS đã nghỉ
  const clsStudents = students.filter(s =>
    s.classId === normalizeClassCode(cls) &&
    isStudentActive(s)
  );
  const monthlyIds = new Set(tuitionPeriods.map(period => period.studentId));
  const resolvedDebtScope = debtScope !== undefined
    ? debtScope
    : (tuitionPeriods.length
      ? buildFinanceDebtScope({ month: '', students, agreements: tuitionAgreements, periods: tuitionPeriods, payments, expenses })
      : null);
  const legacyStates = new Map(
    clsStudents
      .filter(student => !monthlyIds.has(student.id) && hasLegacyTuitionEvidence(student.id, payments, tlogs))
      .map(student => [student.id, getTuitionAccountState({ student, classes, payments, tlogs, baseTuition })]),
  );
  const paidIds = getUniquePaidStudentIdsByReceiptPeriod(payments, { m: curMo, y: curYr });
  const paid = clsStudents.filter(student => paidIds.has(student.id));
  const unpaid = clsStudents.filter(student => {
    if (monthlyIds.has(student.id)) {
      const scoped = (resolvedDebtScope?.rowsByStudent.get(student.id) || []).filter(r => r.status !== 'cancelled');
      return scoped.some(isCollectibleDebt);
    }
    const legacy = legacyStates.get(student.id);
    return !!legacy && (legacy.status === 'due' || legacy.status === 'overdue');
  });
  const reviewCount = clsStudents.filter(student => {
    if (monthlyIds.has(student.id)) {
      const scoped = (resolvedDebtScope?.rowsByStudent.get(student.id) || []).filter(r => r.status !== 'cancelled');
      return hasActionableFinanceReview(scoped);
    }
    const legacy = legacyStates.get(student.id);
    return !!legacy && (legacy.status === 'needs_review' || Boolean(legacy.reviewReasons.length));
  }).length;
  const pct = clsStudents.length > 0 ? Math.round(paid.length / clsStudents.length * 100) : 0;
  const feeTone = tuitionTone(clsStudents.length, pct);
  const feeBg = feeTone === 'emerald' ? '#ecfdf5' : feeTone === 'amber' ? '#fefce8' : feeTone === 'rose' ? '#fff1f2' : '#f8fafc';
  const feeBorder = feeTone === 'emerald' ? '#a7f3d0' : feeTone === 'amber' ? '#fde68a' : feeTone === 'rose' ? '#fecaca' : '#e2e8f0';
  const feeColor = feeTone === 'emerald' ? '#059669' : feeTone === 'amber' ? '#d97706' : feeTone === 'rose' ? '#e11d48' : '#64748b';
  const classCode = normalizeClassCode(cls);
  const teacherName = resolveTeacher(getClassTeacher(cls)) || 'Chưa phân công';
  const scheduleSlots = getClassScheduleSlots(cls);
  const [feeListMode, setFeeListMode] = useState<'unpaid' | 'paid'>('unpaid');
  const visibleFeeStudents = feeListMode === 'unpaid' ? unpaid : paid;

  return (
    <DetailModal
      onClose={onClose}
      title={`Lớp ${classCode || '---'}`}
      subtitle={`Giáo viên ${teacherName} · ${getClassBranch(cls) || 'Chưa rõ cơ sở'}`}
      primaryAction={<>
        {onViewScores && <Button intent="neutral" variant="outline" size="sm" onClick={onViewScores}>Mở sổ điểm</Button>}
        <Button intent="primary" variant="outline" size="sm" onClick={onEdit}>Chỉnh sửa</Button>
        {onDelete && <Button intent="danger" variant="outline" size="sm" icon={<Archive size={14}/>} disabled={clsStudents.length > 0} onClick={onDelete}>Bế giảng lớp</Button>}
      </>}
      width={800}
      summary={(
        <div className="ltn-class-detail-summary" style={{ display:'grid',gridTemplateColumns:'repeat(4,minmax(0,1fr))',gap:8 }}>
            <DetailMetric label="Sĩ số" value={clsStudents.length} tone="sky" />
            <DetailMetric label="Cần thu" value={unpaid.length} tone="amber" />
            <DetailMetric label="Đã thu tháng" value={`${paid.length}/${clsStudents.length}`} tone="emerald" />
            <DetailMetric label="Cần kiểm tra" value={reviewCount} tone="rose" />
        </div>
      )}
    >
        <div style={{ display:'flex',flexDirection:'column',gap:14 }}>

          <section className="ltn-detail-section">
            <p className="ltn-section-title" style={{ textAlign:'left' }}>Chi tiết lớp</p>
            <div className="ltn-info-grid">
              {[
                { label:'Giáo viên', value: teacherName },
                { label:'Học phí mỗi kỳ', value: getClassTuition(cls)>0 ? getClassTuition(cls).toLocaleString('vi-VN')+'đ' : 'Chưa thiết lập' },
                { label:'Cơ sở',     value: getClassBranch(cls) || '---' },
                { label:'Lịch học',  value: scheduleSlots.filter(slot => slot.value).length ? `${scheduleSlots.filter(slot => slot.value).length} buổi/tuần` : 'Chưa có lịch' },
              ].map(row => (
                <div key={row.label} className="ltn-info-cell compact">
                  <p>{row.label}</p>
                  <p>{row.value}</p>
                </div>
              ))}
            </div>
            <div style={{ display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8 }}>
              {scheduleSlots.map(slot => (
                <div key={slot.label} className="ltn-info-cell" style={{ gridColumn:'auto', background:slot.value ? '#f8fafc' : '#fff', borderStyle:slot.value ? 'solid' : 'dashed' }}>
                  <p>{slot.label}</p>
                  <p>{slot.value || 'Chưa có lịch'}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="ltn-detail-section soft" style={{ borderColor: feeBorder, background: feeBg }}>
            <p className="ltn-section-title">Thu theo ngày phiếu T{curMo}</p>
            <div style={{ display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8 }}>
              <span style={{ fontSize:12,fontWeight:700,color:'#374151' }}>Đã thu trong tháng / sĩ số</span>
              <span style={{ fontSize:16,fontWeight:800,color:feeColor }}>{paid.length}/{clsStudents.length} · {pct}%</span>
            </div>
            <div style={{ height:6,background:'rgba(0,0,0,0.08)',borderRadius:3,overflow:'hidden' }}>
              <div style={{ width:`${pct}%`,height:'100%',background:feeTone==='slate'?'#94a3b8':pct>=80?'#10b981':pct>=50?'#f59e0b':'#ef4444',borderRadius:3,transition:'width 0.4s' }}/>
            </div>
          </section>

          <section className="ltn-detail-section">
            <p style={{ fontSize:11,fontWeight:800,color:'#94a3b8',textTransform:'uppercase',letterSpacing:'0.08em',margin:'0 0 8px' }}>
              Danh sách trạng thái thu · Cần thu {unpaid.length} · Đã thu tháng {paid.length}
            </p>
            <div style={{ display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:8 }}>
              <button type="button" aria-pressed={feeListMode==='unpaid'} onClick={() => setFeeListMode('unpaid')} style={{ minHeight:54,padding:'10px 12px',borderRadius:12,border:`${feeListMode==='unpaid'?'2px':'1px'} solid #fecaca`,background:'#fff5f5',textAlign:'left',cursor:'pointer',boxShadow:feeListMode==='unpaid'?'0 0 0 2px rgba(225,29,72,.08)':'none' }}>
                <span style={{ display:'block',fontSize:18,fontWeight:950,color:'#be123c' }}>{unpaid.length}</span>
                <span style={{ display:'block',fontSize:12,fontWeight:900,color:'#7f1d1d' }}>Xem cần thu</span>
              </button>
              <button type="button" aria-pressed={feeListMode==='paid'} onClick={() => setFeeListMode('paid')} style={{ minHeight:54,padding:'10px 12px',borderRadius:12,border:`${feeListMode==='paid'?'2px':'1px'} solid #a7f3d0`,background:'#f0fdf4',textAlign:'left',cursor:'pointer',boxShadow:feeListMode==='paid'?'0 0 0 2px rgba(5,150,105,.08)':'none' }}>
                <span style={{ display:'block',fontSize:18,fontWeight:950,color:'#047857' }}>{paid.length}</span>
                <span style={{ display:'block',fontSize:12,fontWeight:900,color:'#065f46' }}>Xem đã thu tháng</span>
              </button>
            </div>
            <div style={{ maxHeight:280,overflowY:'auto',display:'grid',gap:6,marginTop:10,paddingRight:2 }}>
              {visibleFeeStudents.length === 0 ? (
                <div style={{ padding:'18px 10px',textAlign:'center',fontSize:12,fontWeight:800,color:'#94a3b8' }}>
                  {feeListMode === 'unpaid' ? 'Không có học sinh cần thu' : 'Chưa có học sinh đã thu trong tháng'}
                </div>
              ) : visibleFeeStudents.map(student => {
                const isUnpaid = feeListMode === 'unpaid';
                return (
                  <div
                    key={student.id}
                    onClick={onViewStudent ? () => { onClose(); onViewStudent(student); } : undefined}
                    title={onViewStudent ? 'Mở hồ sơ học sinh' : undefined}
                    style={{ display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:8,alignItems:'center',padding:'9px 10px',background:isUnpaid?'#fff5f5':'#f0fdf4',borderRadius:10,border:`1px solid ${isUnpaid?'#fecaca':'#a7f3d0'}`,cursor:onViewStudent?'pointer':'default' }}
                  >
                    <div style={{ minWidth:0 }}>
                      <p style={{ fontSize:13,fontWeight:850,color:'#0f172a',margin:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap' }}>{student.name}</p>
                      <p style={{ fontSize:11,color:'#64748b',fontWeight:750,margin:'2px 0 0' }}>{student.id}{student.parentPhone ? ` · ${student.parentPhone}` : ''}</p>
                    </div>
                    <span style={{ fontSize:11,fontWeight:900,color:isUnpaid?'#be123c':'#047857',background:isUnpaid?'#fee2e2':'#dcfce7',padding:'4px 8px',borderRadius:999,whiteSpace:'nowrap' }}>
                      {isUnpaid ? 'Cần thu' : 'Đã thu tháng'}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {clsStudents.length === 0 && (
            <div style={{ textAlign:'center',padding:'24px 0',color:'#94a3b8',fontStyle:'italic',fontSize:13 }}>Chưa có học sinh trong lớp này</div>
          )}
        </div>

    </DetailModal>
  );
}

export default function ClassesTab({ uClasses,students,payments=[],expenses=[],tuitionPeriods=[],tuitionAgreements=[],tlogs=[],baseTuition,curMo,curYr,qCls,setQCls,fClsTeacher,setFClsTeacher,onEditClass,onDeleteClass,onAddClass,onAddDiary,onViewScores,onViewStudent,embedded=false,toolbarPrefix }: Props) {
  const [detailCls, setDetailCls] = useState<any>(null);

  // FIX C4: memoize getSchedule helper (stable reference)
  const getSchedule = React.useCallback((c: any) => {
    return getClassSchedule(c);
  }, []);

  const getClassStatus = React.useCallback((c: ClassRecord): ClassStatus => {
    const rawStatus = normalizeText(c.status || c.TrangThai || c['Trạng thái']);
    if (rawStatus.includes('nghi') || rawStatus.includes('tam dung') || rawStatus.includes('dong') || rawStatus.includes('inactive')) return 'inactive';
    const teacherName = resolveTeacher(getClassTeacher(c));
    if (!teacherName || teacherName === '---') return 'missingTeacher';
    const schedule = getSchedule(c);
    if (!schedule || schedule === '---') return 'missingSchedule';
    return 'active';
  }, [getSchedule]);

  const paidStudentIds = useMemo(
    () => getUniquePaidStudentIdsByReceiptPeriod(payments, { m: curMo, y: curYr }),
    [payments, curMo, curYr]
  );
  const debtScope = useMemo(
    () => (tuitionPeriods.length
      ? buildFinanceDebtScope({ month: '', students, agreements: tuitionAgreements, periods: tuitionPeriods, payments, expenses })
      : null),
    [expenses, payments, students, tuitionAgreements, tuitionPeriods],
  );
  const monthlyIds = useMemo(() => new Set(tuitionPeriods.map(period => period.studentId)), [tuitionPeriods]);
  const legacyStateById = useMemo(() => new Map(
    students
      .filter(s => isStudentActive(s) && !monthlyIds.has(s.id) && hasLegacyTuitionEvidence(s.id, payments, tlogs))
      .map(student => [student.id, getTuitionAccountState({ student, classes: uClasses, payments, tlogs, baseTuition })]),
  ), [baseTuition, monthlyIds, payments, students, tlogs, uClasses]);

  const teacherOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: { value: string; label: string }[] = [];
    uClasses.forEach(c => {
      const name = resolveTeacher(getClassTeacher(c));
      if (name && name !== '---' && !seen.has(name)) {
        seen.add(name);
        list.push({ value: name, label: name });
      }
    });
    list.sort((a, b) => a.label.localeCompare(b.label, 'vi'));
    return [{ value: '', label: 'Giáo viên' }, ...list];
  }, [uClasses]);

  const clsStats = React.useMemo(() => uClasses.map(c => {
    const classId = normalizeClassCode(c);
    const cls = students.filter(s =>
      s.classId === classId &&
      isStudentActive(s)
    );
    const paidCount = cls.filter(student => paidStudentIds.has(student.id)).length;
    const collectionCount = cls.filter(student => {
      if (monthlyIds.has(student.id)) {
        const scoped = (debtScope?.rowsByStudent.get(student.id) || []).filter(r => r.status !== 'cancelled');
        return scoped.some(isCollectibleDebt);
      }
      const legacy = legacyStateById.get(student.id);
      return !!legacy && (legacy.status === 'due' || legacy.status === 'overdue');
    }).length;
    const reviewCount = cls.filter(student => {
      if (monthlyIds.has(student.id)) {
        const scoped = (debtScope?.rowsByStudent.get(student.id) || []).filter(r => r.status !== 'cancelled');
        return hasActionableFinanceReview(scoped);
      }
      const legacy = legacyStateById.get(student.id);
      return !!legacy && (legacy.status === 'needs_review' || Boolean(legacy.reviewReasons.length));
    }).length;
    const billableCount = cls.filter(student => {
      if (monthlyIds.has(student.id)) return true;
      return !!legacyStateById.get(student.id)?.billable;
    }).length;
    const pct = billableCount > 0 ? Math.round(paidCount / billableCount * 100) : 0;
    const paidAmount = payments
      .filter(p => {
        const period = getPaymentReceiptPeriod(p);
        return isConfirmedPayment(p) && Number(p.amount) > 0 && paymentClassId(p, students) === classId && period?.m === curMo && period?.y === curYr;
      })
      .reduce((sum, p) => sum + (p.amount || 0), 0);
    return { ...c, studentCount: cls.length, billableCount, paidCount, collectionCount, reviewCount, pct, paidAmount };
  }).sort((a, b) => compareClassCode(normalizeClassCode(a), normalizeClassCode(b))),
  [uClasses, students, payments, paidStudentIds, monthlyIds, debtScope, legacyStateById, curMo, curYr]);

  const filtCls = useMemo(() => {
    const q = normalizeText(qCls);
    return clsStats.filter(c => {
      if (fClsTeacher && resolveTeacher(getClassTeacher(c)) !== fClsTeacher) return false;
      if (!q) return true;
      const haystack = normalizeText(`${normalizeClassCode(c)} ${resolveTeacher(getClassTeacher(c))} ${getClassBranch(c)} ${getSchedule(c)}`);
      return haystack.includes(q);
    });
  }, [clsStats, fClsTeacher, getSchedule, qCls]);

  const hasActiveFilter = !!qCls.trim() || !!fClsTeacher;
  const emptyText = hasActiveFilter ? 'Không tìm thấy lớp phù hợp' : 'Chưa có lớp học';
  const emptySub = hasActiveFilter ? 'Thử đổi từ khóa tìm kiếm hoặc giáo viên.' : 'Tạo lớp đầu tiên để gán học sinh, giáo viên và lịch học.';

  const classColumns = useMemo(() => [
    {
      key: 'code',
      label: 'Lớp',
      align: 'center' as const,
      width: 72,
      cellStyle: { whiteSpace: 'nowrap', paddingLeft: 8, paddingRight: 8 },
      headerStyle: { paddingLeft: 8, paddingRight: 8 },
      render: (_: unknown, c: ClassRecord) => {
        const status = getClassStatus(c);
        const meta = classStatusMeta(status);
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' }}>
            <span style={{ minWidth: 0, fontSize: 13, fontWeight: 900, color: '#4f46e5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
              {normalizeClassCode(c) || '—'}
            </span>
            {status !== 'active' && <StatusBadge domain="general" status={status} label={meta.label} tone={meta.tone} />}
          </span>
        );
      },
    },
    {
      key: 'schedule',
      label: 'Lịch học',
      width: '25%',
      render: (_: unknown, c: ClassRecord) => {
        const schedule = compactScheduleLabel(getSchedule(c));
        return schedule ? (
          <span style={{ display: 'block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#475569', fontSize: 13, fontWeight: 900 }}>
            {schedule}
          </span>
        ) : (
          <span style={{ color: '#94a3b8', fontWeight: 800, whiteSpace: 'nowrap' }}>Chưa có lịch</span>
        );
      },
    },
    {
      key: 'teacher',
      label: 'Giáo viên',
      width: '19%',
      render: (_: unknown, c: ClassRecord) => {
        const teacherName = resolveTeacher(getClassTeacher(c));
        return teacherName ? (
          <span style={{ fontSize: 13, fontWeight: 900, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{teacherName}</span>
        ) : (
          <span style={{ color: '#94a3b8', fontWeight: 800, whiteSpace: 'nowrap' }}>Chưa phân công</span>
        );
      },
    },
    {
      key: 'students',
      label: 'Sĩ số',
      align: 'center' as const,
      width: 76,
      render: (_: unknown, c: ClassRecord & { studentCount?: number }) => (
        <span style={{ fontSize: 13, fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap' }}>
          {c.studentCount || 0} HS
        </span>
      ),
    },
    {
      key: 'tuitionRate',
      label: 'HS còn nợ',
      align: 'center' as const,
      width: 110,
      render: (_: unknown, c: ClassRecord & { collectionCount?: number; paidAmount?: number }) => {
        const collectionCount = c.collectionCount || 0;
        return (
          <StatusBadge
            domain="tuition"
            status={collectionCount > 0 ? 'due' : 'paid'}
            label={`${collectionCount} HS`}
            tone={collectionCount > 0 ? 'warning' : 'success'}
          />
        );
      },
    },
    {
      key: 'tuitionAmount',
      label: `Đã thu T${curMo}/${curYr}`,
      align: 'right' as const,
      width: '12%',
      render: (_: unknown, c: ClassRecord & { paidAmount?: number }) => (
        <MoneyText value={c.paidAmount || 0} compact tone={(c.paidAmount || 0) > 0 ? 'success' : 'neutral'} />
      ),
    },
    ...(onAddDiary || onViewScores ? [{
      key: 'actions',
      label: 'Thao tác',
      align: 'center' as const,
      width: 96,
      render: (_: unknown, c: ClassRecord) => {
        const classId = normalizeClassCode(c);
        const hasSchedule = !!compactScheduleLabel(getSchedule(c));
        return (
          <div onClick={e => e.stopPropagation()} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
            {onAddDiary && hasSchedule && (
              <button
                type="button"
                title={`Ghi buổi học ${classId}`}
                aria-label={`Ghi buổi ${classId}`}
                onClick={() => onAddDiary(classId)}
                style={{ width: 30, height: 30, borderRadius: 999, border: '1px solid #bbf7d0', background: '#ecfdf5', color: '#047857', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <ClipboardCheck size={14} />
              </button>
            )}
            {onViewScores && (
              <button
                type="button"
                title={`Sổ điểm lớp ${classId}`}
                aria-label={`Sổ điểm ${classId}`}
                onClick={() => onViewScores(classId)}
                style={{ width: 30, height: 30, borderRadius: 999, border: '1px solid #ddd6fe', background: '#f5f3ff', color: '#6d28d9', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <BookOpenCheck size={14} />
              </button>
            )}
          </div>
        );
      },
    }] : []),
  ], [curMo, curYr, getClassStatus, getSchedule, onAddDiary, onViewScores]);

  const emptyState = (
    <div style={{ display:'flex',flexDirection:'column',alignItems:'center',gap:12,padding:'28px 12px' }}>
      <EmptyState text={emptyText} sub={emptySub} compact />
      {!embedded && <Button intent="success" size="sm" icon={<Plus size={13}/>} onClick={onAddClass}>Thêm lớp đầu tiên</Button>}
    </div>
  );
  const titleNode = embedded ? 'Lớp học' : (
    <h2 className="ltn-page-toolbar-title" style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em', margin: 0 }}>Lớp học</h2>
  );

  return (
    <div style={{ display:'flex',flexDirection:'column',gap: embedded ? 8 : 12 }}>
      <style>{`
        .class-toolbar-filters{display:flex;align-items:center;gap:8px;flex-wrap:nowrap}
        .class-toolbar-teacher{width:146px;min-width:120px;flex-shrink:0}
        .class-toolbar-reset{height:32px;padding:0 9px;border-radius:999px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-size:12px;font-weight:900;cursor:pointer;white-space:nowrap;flex-shrink:0}
        .class-toolbar-reset:hover{border-color:#cbd5e1;background:#f8fafc}
        @media(max-width:767px){
          .class-toolbar-filters{width:100%;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}
          .class-toolbar-filters > *{width:100%!important;min-width:0!important}
          .class-toolbar-reset{grid-column:1/-1}
        }
      `}</style>
      <PageToolbar
        title={titleNode}
        embedded={embedded}
        hideActionsOnMobile
        actions={!embedded && (
          <Button intent="success" size="sm" icon={<Plus size={13}/>} onClick={onAddClass}>Thêm lớp</Button>
        )}
      >
        {toolbarPrefix}
        <div className="class-toolbar-filters">
          <SearchBar value={qCls} onChange={setQCls} placeholder="Tìm lớp..." size="sm" width={136} />
          <div className="class-toolbar-teacher">
            <Select value={fClsTeacher} onChange={setFClsTeacher} options={teacherOptions} size="sm" style={{ width: '100%' }} />
          </div>
          {hasActiveFilter && (
            <button type="button" className="class-toolbar-reset" onClick={() => { setQCls(''); setFClsTeacher(''); }}>
              Xóa lọc
            </button>
          )}
        </div>
      </PageToolbar>

      <ResponsiveDataViews
        desktop={(
        <div>
          <DataTable
            columns={classColumns}
            data={filtCls}
            rowKey={(c) => normalizeClassCode(c) || getClassTitle(c)}
            emptyText={emptyText}
            emptySub={emptySub}
            emptyAction={!embedded ? { label: 'Thêm lớp đầu tiên', onClick: onAddClass, intent: 'success' } : undefined}
            onRowClick={setDetailCls}
            scrollX={false}
            density="compact"
          />
        </div>
        )}
        mobile={(
        <div style={{ padding: 6 }}>
          {filtCls.length === 0 ? emptyState : <MobileRecordList>{filtCls.map((c, idx) => {
            const classId = normalizeClassCode(c);
            const schedule = compactScheduleLabel(getSchedule(c));
            const hasSchedule = !!schedule;
            const teacherName = resolveTeacher(getClassTeacher(c));
            const branch = getClassBranch(c);
            const status = getClassStatus(c);
            const meta = classStatusMeta(status);
            const tuitionLabel = `Còn nợ: ${c.collectionCount || 0} HS`;
            return (
              <MobileRecordRow
                key={classId || idx}
                marker={<MobileRecordMarker tone={meta.tone}>{classId || 'Lớp'}</MobileRecordMarker>}
                title={schedule || 'Chưa có lịch'}
                right={tuitionLabel}
                meta={status !== 'active'
                  ? <StatusBadge domain="general" status={status} label={meta.label} tone={meta.tone} />
                  : `Địa chỉ: ${branch || 'Chưa rõ'}`}
                note={`GV: ${teacherName || 'Chưa phân công'}`}
                tone={meta.tone}
                onClick={() => setDetailCls(c)}
                actions={(
                  <>
                    {onAddDiary && hasSchedule && (
                      <MobileRecordTextAction title={`Ghi buổi ${classId}`} tone="success" onClick={() => onAddDiary(classId)}>
                        Ghi
                      </MobileRecordTextAction>
                    )}
                  </>
                )}
              />
            );
          })}</MobileRecordList>}
        </div>
        )}
      />
      {detailCls && <ClassDetailModal
        cls={detailCls}
        curMo={curMo}
        curYr={curYr}
        students={students}
        classes={uClasses}
        payments={payments}
        expenses={expenses}
        tuitionPeriods={tuitionPeriods}
        tuitionAgreements={tuitionAgreements}
        tlogs={tlogs}
        baseTuition={baseTuition}
        debtScope={debtScope}
        onClose={()=>setDetailCls(null)}
        onEdit={()=>{onEditClass(detailCls);setDetailCls(null);}}
        onViewScores={onViewScores ? () => { onViewScores(normalizeClassCode(detailCls)); setDetailCls(null); } : undefined}
        onViewStudent={onViewStudent}
        onDelete={onDeleteClass ? () => {
          const id = normalizeClassCode(detailCls);
          if (!id) return;
          onDeleteClass({ type: 'class', id, name: id, lifecycle: 'class-close' });
          setDetailCls(null);
        } : undefined}
      />}
    </div>
  );
}
