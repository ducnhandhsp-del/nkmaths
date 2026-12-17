/**
 * TeachersTab.tsx
 * Tab giáo viên theo hướng vận hành: hồ sơ, lớp phụ trách, buổi dạy,
 * học sinh, học phí và chi tiết công việc trong tháng.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Clock3,
  Edit3,
  Phone,
  Plus,
  Save,
  School,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';

import { digitsOnlyPhone, formatDate, isLessonOffLog, isValidDateDMY, isValidPhone, normalizeCaDayLabel, normalizeClassCode, parseDMY } from './helpers';
import { getPaymentReceiptPeriod, isConfirmedPayment, getTuitionAccountState, getUniquePaidStudentIdsByReceiptPeriod, hasLegacyTuitionEvidence, isStudentActiveInMonth } from './measures';
import { buildFinanceDebtScope, hasActionableFinanceReview, isCollectibleDebt } from './financeDebtScope';
import { Button, SearchBar, Select } from './dsComponents';
import { DataTable, DetailMetric, DetailModal, EmptyState, FormModalBoundary, MobileRecordAction, MobileRecordList, MobileRecordMarker, MobileRecordRow, MoneyText, PageToolbar, ResponsiveDataViews, StatusBadge } from './uiSystem';
import type { ClassRecord, DeleteTarget, Payment, Student, Teacher, TeachingLog, Expense, TuitionAgreementRecord, TuitionPeriodRecord } from './types';

import { paymentAssignedToTeacher } from './teacherPaymentAttribution';

type TeacherStatus = 'active' | 'inactive' | 'onleave' | string;

interface TeacherRow {
  id: string;
  teacher: Teacher;
  official: boolean;
  classes: ClassRecord[];
  activeStudents: Student[];
  monthLogs: TeachingLog[];
  recentLogs: TeachingLog[];
  billableStudents: Student[];
  monthRevenue: number;
  totalRevenue: number;
  paidCount: number;
  unpaidCount: number;
  reviewCount: number;
  projectedCost: number;
  hasCostData: boolean;
  attendancePct: number | null;
  attendanceText: string;
}

interface Props {
  teachers: Teacher[];
  students: Student[];
  payments: Payment[];
  expenses?: Expense[];
  tuitionPeriods?: TuitionPeriodRecord[];
  tuitionAgreements?: TuitionAgreementRecord[];
  uClasses: ClassRecord[];
  tlogs: TeachingLog[];
  curMo: number;
  curYr: number;
  baseTuition: number;
  onSave: (f: any) => void | Promise<void>;
  onDeleteTeacher?: (t: DeleteTarget) => void;
  isSaving: boolean;
  focusFilter?: 'all' | 'active';
  embedded?: boolean;
  addTrigger?: number;
  onAddTriggerConsumed?: () => void;
  toolbarPrefix?: React.ReactNode;
}

const TEACHER_STATUS: Record<string, 'active' | 'onleave' | 'inactive'> = {
  active: 'active',
  inactive: 'inactive',
  onleave: 'onleave',
};

const PANEL: React.CSSProperties = {
  background: 'white',
  border: '1px solid #e2e8f0',
  borderRadius: 12,
  boxShadow: '0 1px 3px rgba(15,23,42,0.05)',
};

const norm = (raw: any) =>
  String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

const teacherNameKey = (raw: any) =>
  norm(raw).replace(/^(thay|co|gv|giao vien)\s+/, '').trim();

const isNamedTeacher = (raw: any) => {
  const s = String(raw || '').trim();
  return !!s && s !== '---' && s !== 'Chưa xác định';
};

const teacherMatches = (raw: any, teacherName: string) => {
  if (!isNamedTeacher(raw) || !teacherName) return false;
  const a = norm(raw);
  const b = norm(teacherName);
  if (!a || !b) return false;
  if (a === b) return true;
  const last = b.split(/\s+/).filter(Boolean).pop() || '';
  return last.length >= 2 && a.includes(last);
};

const stableSyntheticId = (name: string) => `SYN-${norm(name).replace(/[^a-z0-9]+/g, '-')}`;

const getClassId = (c: ClassRecord) => normalizeClassCode(c);
const getClassTeacherId = (c: ClassRecord) => String((c as any).MaGV || (c as any).teacherId || '');
const getClassTeacherName = (c: ClassRecord) => String(c['Giáo viên'] || (c as any).GiaoVien || '');
const getLogTeacherId = (l: TeachingLog) => String((l as any).maGV || (l as any).MaGV || (l as any).teacherId || '');
const teacherStatus = (raw: any): 'active' | 'onleave' | 'inactive' => {
  const s = norm(raw);
  if (s.includes('nghi phep') || s.includes('tam nghi') || s.includes('onleave')) return 'onleave';
  if (s.includes('da nghi') || s.includes('nghi viec') || s.includes('inactive') || s.includes('ngung')) return 'inactive';
  return TEACHER_STATUS[s] || 'active';
};
const teacherStatusLabel = (status: 'active' | 'onleave' | 'inactive') =>
  status === 'onleave' ? 'Tạm nghỉ' : status === 'inactive' ? 'Đã nghỉ' : 'Đang dạy';

const getClassSlotCount = (c: ClassRecord) =>
  [c['Buổi 1'], c['Buổi 2'], c['Buổi 3']]
    .filter(v => String(v || '').trim())
    .length;
const weeksInMonth = (mo: number, yr: number) => {
  const days = new Date(yr, mo, 0).getDate();
  return Math.ceil(days / 7);
};

const sameMonth = (raw: any, mo: number, yr: number) => {
  const ts = parseDMY(raw || '');
  if (!ts) return false;
  const d = new Date(ts);
  return d.getMonth() + 1 === mo && d.getFullYear() === yr;
};

const paymentInReceiptMonth = (p: Payment, mo: number, yr: number) => {
  const period = getPaymentReceiptPeriod(p);
  return period?.m === mo && period?.y === yr;
};

function teacherMatchesRecord(rawName: any, rawId: any, teacher: Teacher) {
  const id = String(rawId || '').trim();
  if (id) return norm(id) === norm(teacher.id);
  return teacherMatches(rawName, teacher.name);
}

function TeacherModal({
  open,
  onClose,
  editing,
  onSave,
  isSaving,
}: {
  open: boolean;
  onClose: () => void;
  editing: Teacher | null;
  onSave: (f: any) => void | Promise<void>;
  isSaving: boolean;
}) {
  const blank: Partial<Teacher> = {
    status: 'active',
    gender: 'male',
    experience: 0,
    baseSalary: 0,
    hourlyRate: 0,
    allowance: 0,
    specialization: 'Toán',
    qualification: '',
    classes: [],
  };
  const [f, setF] = useState<Partial<Teacher>>(blank);
  const [localSaving, setLocalSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!open) return;
    setF(editing ?? { ...blank, createdAt: new Date().toISOString() });
    setErrors({});
  }, [open, editing]);

  if (!open) return null;

  const u = (k: keyof Teacher | string, v: any) => {
    setF(p => ({ ...p, [k]: v }));
    setErrors(prev => {
      if (!prev[k]) return prev;
      const next = { ...prev };
      delete next[k];
      return next;
    });
  };
  const save = async () => {
    if (localSaving || isSaving) return;
    const nextErrors: Record<string, string> = {};
    const name = String(f.name || '').trim();
    const email = String(f.email || '').trim();
    if (!name) nextErrors.name = 'Vui lòng nhập họ tên giáo viên';
    else if (name.length < 3) nextErrors.name = 'Họ tên cần ít nhất 3 ký tự';
    if (f.phone && !isValidPhone(f.phone)) nextErrors.phone = 'Số điện thoại không hợp lệ';
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) nextErrors.email = 'Email không hợp lệ';
    if (f.dob && !isValidDateDMY(String(f.dob))) nextErrors.dob = 'Dùng định dạng DD/MM/YYYY';
    (['experience', 'hourlyRate', 'baseSalary', 'allowance'] as const).forEach(key => {
      const value = Number(f[key] || 0);
      if (!Number.isFinite(value) || value < 0) nextErrors[key] = 'Giá trị không được âm';
    });
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setLocalSaving(true);
    try {
      await Promise.resolve(onSave({
        ...f,
        experience: Number(f.experience || 0),
        baseSalary: Number(f.baseSalary || 0),
        hourlyRate: Number(f.hourlyRate || 0),
        allowance: Number(f.allowance || 0),
      }));
      onClose();
    } finally {
      setLocalSaving(false);
    }
  };

  return (
    <FormModalBoundary label={editing ? 'Sửa giáo viên' : 'Thêm giáo viên'} onClose={onClose} busy={localSaving} style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(4px)' }}>
      <div className="ltn-quick-modal narrow">
        <header className="ltn-quick-head">
          <div className="ltn-quick-title-row">
            <div className="ltn-quick-title">
              <div className="ltn-quick-icon">GV</div>
              <div>
                <h2>{editing?.id?.startsWith('SYN-') ? 'Bổ sung giáo viên' : editing ? 'Sửa giáo viên' : 'Thêm giáo viên'}</h2>
              </div>
            </div>
            <button className="ltn-quick-close" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </header>

        <div className="ltn-quick-body">
          <section className="ltn-quick-card">
            <p className="ltn-section-title">Hồ sơ</p>
            <div className="ltn-grid-12">
              <div className="ltn-quick-field span-4">
                <label>Họ tên</label>
                <input value={f.name || ''} onChange={e=>u('name', e.target.value)} placeholder="Lê Đức Nhân" aria-invalid={!!errors.name} />
                {errors.name && <span className="ltn-field-error">{errors.name}</span>}
              </div>
              <div className="ltn-quick-field span-3">
                <label>Số điện thoại</label>
                <input value={f.phone || ''} onChange={e=>u('phone', e.target.value)} placeholder="09xxxxxxxx" aria-invalid={!!errors.phone} />
                {errors.phone && <span className="ltn-field-error">{errors.phone}</span>}
              </div>
              <div className="ltn-quick-field span-3">
                <label>Email</label>
                <input type="email" value={f.email || ''} onChange={e=>u('email', e.target.value)} placeholder="email@..." aria-invalid={!!errors.email} />
                {errors.email && <span className="ltn-field-error">{errors.email}</span>}
              </div>
              <div className="ltn-quick-field span-2">
                <label>Trạng thái</label>
                <select value={f.status || 'active'} onChange={e=>u('status', e.target.value as TeacherStatus)}>
                  <option value="active">Đang dạy</option>
                  <option value="onleave">Tạm nghỉ</option>
                  <option value="inactive">Đã nghỉ</option>
                </select>
              </div>
            </div>

            <p className="ltn-section-title">Chuyên môn</p>
            <div className="ltn-grid-12">
              <div className="ltn-quick-field span-4">
                <label>Chuyên môn</label>
                <input value={f.specialization || ''} onChange={e=>u('specialization', e.target.value)} placeholder="Toán" />
              </div>
              <div className="ltn-quick-field span-4">
                <label>Bằng cấp</label>
                <input value={f.qualification || ''} onChange={e=>u('qualification', e.target.value)} placeholder="Đại học / Thạc sĩ..." />
              </div>
              <div className="ltn-quick-field span-2">
                <label>Ngày sinh</label>
                <input value={f.dob || ''} onChange={e=>u('dob', e.target.value)} placeholder="dd/mm/yyyy" aria-invalid={!!errors.dob} />
                {errors.dob && <span className="ltn-field-error">{errors.dob}</span>}
              </div>
              <div className="ltn-quick-field span-2">
                <label>Kinh nghiệm</label>
                <input type="number" min="0" value={String(f.experience || 0)} onChange={e=>u('experience', Number(e.target.value || 0))} aria-invalid={!!errors.experience} />
                {errors.experience && <span className="ltn-field-error">{errors.experience}</span>}
              </div>
            </div>

            <p className="ltn-section-title">Tài chính</p>
            <div className="ltn-grid-12">
              <div className="ltn-quick-field span-4">
                <label>Đơn giá/buổi</label>
                <input type="number" min="0" value={String(f.hourlyRate || 0)} onChange={e=>u('hourlyRate', Number(e.target.value || 0))} aria-invalid={!!errors.hourlyRate} />
                {errors.hourlyRate && <span className="ltn-field-error">{errors.hourlyRate}</span>}
              </div>
              <div className="ltn-quick-field span-4">
                <label>Lương cơ bản</label>
                <input type="number" min="0" value={String(f.baseSalary || 0)} onChange={e=>u('baseSalary', Number(e.target.value || 0))} aria-invalid={!!errors.baseSalary} />
                {errors.baseSalary && <span className="ltn-field-error">{errors.baseSalary}</span>}
              </div>
              <div className="ltn-quick-field span-4">
                <label>Phụ cấp</label>
                <input type="number" min="0" value={String(f.allowance || 0)} onChange={e=>u('allowance', Number(e.target.value || 0))} aria-invalid={!!errors.allowance} />
                {errors.allowance && <span className="ltn-field-error">{errors.allowance}</span>}
              </div>
            </div>

            <p className="ltn-section-title">Ghi chú</p>
            <div className="ltn-grid-12">
              <div className="ltn-quick-field span-12">
                <label>Ghi chú nghiệp vụ</label>
                <textarea value={f.notes || ''} onChange={e=>u('notes', e.target.value)} rows={3} placeholder="Thế mạnh giảng dạy, lớp phù hợp, lưu ý phối hợp..." />
              </div>
            </div>
          </section>
        </div>

        <div className="ltn-quick-foot">
          <Button variant="outline" intent="neutral" onClick={onClose}>Hủy</Button>
          <Button intent={editing ? 'primary' : 'success'} loading={isSaving || localSaving} icon={<Save size={15} />} onClick={() => { void save(); }} disabled={!f.name?.trim() || isSaving || localSaving}>
            {isSaving || localSaving ? 'Đang lưu...' : editing ? 'Cập nhật giáo viên' : 'Lưu giáo viên'}
          </Button>
        </div>
      </div>
    </FormModalBoundary>
  );
}

export default function TeachersTab({
  teachers,
  students,
  payments,
  expenses = [],
  tuitionPeriods = [],
  tuitionAgreements = [],
  uClasses,
  tlogs,
  curMo,
  curYr,
  baseTuition,
  onSave,
  onDeleteTeacher,
  isSaving,
  embedded = false,
  addTrigger = 0,
  onAddTriggerConsumed,
  toolbarPrefix,
}: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [teacherQuery, setTeacherQuery] = useState('');
  const [teacherStatusFilter, setTeacherStatusFilter] = useState<'active' | 'all' | 'onleave' | 'inactive' | 'noClass'>('active');
  const debtScope = useMemo(
    () => (tuitionPeriods.length
      ? buildFinanceDebtScope({ month: '', students, agreements: tuitionAgreements, periods: tuitionPeriods, payments, expenses })
      : null),
    [expenses, payments, students, tuitionAgreements, tuitionPeriods],
  );
  const monthlyIds = useMemo(() => new Set(tuitionPeriods.map(period => period.studentId)), [tuitionPeriods]);
  const legacyStateById = useMemo(() => new Map(
    students
      .filter(student => isStudentActiveInMonth(student, { m: curMo, y: curYr }) && !monthlyIds.has(student.id) && hasLegacyTuitionEvidence(student.id, payments, tlogs))
      .map(student => [student.id, getTuitionAccountState({ student, classes: uClasses, payments, tlogs, baseTuition })]),
  ), [baseTuition, curMo, curYr, monthlyIds, payments, students, tlogs, uClasses]);

  const rows = useMemo<TeacherRow[]>(() => {
    const names = new Map<string, string>();
    const addName = (name: any) => {
      if (!isNamedTeacher(name)) return;
      const label = String(name).trim();
      const key = teacherNameKey(label);
      if (!names.has(key)) names.set(key, label);
    };

    teachers.forEach(t => addName(t.name));
    uClasses.forEach(c => addName(getClassTeacherName(c)));
    students.forEach(s => addName(s.teacher));
    tlogs.forEach(l => addName(l.teacherName));

    const officialByName = new Map(teachers.filter(t => isNamedTeacher(t.name)).map(t => [teacherNameKey(t.name), t]));
    const studentById = new Map(students.map(s => [s.id, s]));

    return Array.from(names.values()).map(name => {
      const official = officialByName.get(teacherNameKey(name));
      const teacher: Teacher = official ?? {
        id: stableSyntheticId(name),
        name,
        phone: '',
        email: '',
        gender: 'other',
        specialization: 'Toán',
        qualification: '',
        experience: 0,
        baseSalary: 0,
        hourlyRate: 0,
        allowance: 0,
        status: 'active',
        classes: [],
        notes: '',
        createdAt: '',
      };

      const classMap = new Map<string, ClassRecord>();
      uClasses.forEach(c => {
        const classId = getClassId(c);
        if (!classId) return;
        if (teacherMatchesRecord(getClassTeacherName(c), getClassTeacherId(c), teacher) || (!getClassTeacherId(c) && !getClassTeacherName(c) && (teacher.classes || []).includes(classId))) {
          classMap.set(classId, c);
        }
      });
      const classes = [...classMap.values()];
      const classIds = new Set(classes.map(getClassId).filter(Boolean));
      const activeStudents = students.filter(s =>
        isStudentActiveInMonth(s, { m: curMo, y: curYr }) && (teacherMatches(s.teacher, name) || classIds.has(s.classId))
      );
      const billableStudents = activeStudents.filter(student => {
        if (monthlyIds.has(student.id)) {
          return (debtScope?.rowsByStudent.get(student.id) || []).some(r => r.status !== 'cancelled');
        }
        return !!legacyStateById.get(student.id)?.billable;
      });
      const teacherPayments = payments.filter(p => isConfirmedPayment(p) && Number(p.amount) > 0
        && paymentAssignedToTeacher(p, teacher.id, classIds, studentById.get(p.studentId), teacherMatches(studentById.get(p.studentId)?.teacher, name)));
      const logs = tlogs.filter(l => teacherMatchesRecord(l.teacherName, getLogTeacherId(l), teacher) || classIds.has(l.classId));
      const monthLogs = logs.filter(l => sameMonth(l.rawDate || l.date, curMo, curYr) && !isLessonOffLog(l));
      const recentLogs = [...logs].sort((a, b) => parseDMY(b.rawDate || b.date) - parseDMY(a.rawDate || a.date)).slice(0, 5);
      const monthRevenue = teacherPayments
        .filter(p => paymentInReceiptMonth(p, curMo, curYr))
        .reduce((s, p) => s + p.amount, 0);
      const totalRevenue = teacherPayments.reduce((s, p) => s + p.amount, 0);
      const paidStudentIds = getUniquePaidStudentIdsByReceiptPeriod(teacherPayments, { m: curMo, y: curYr });
      const paidCount = activeStudents.filter(student => paidStudentIds.has(student.id)).length;
      const unpaidCount = activeStudents.filter(student => {
        if (monthlyIds.has(student.id)) {
          const scoped = (debtScope?.rowsByStudent.get(student.id) || []).filter(r => r.status !== 'cancelled');
          return scoped.some(isCollectibleDebt);
        }
        const legacy = legacyStateById.get(student.id);
        return !!legacy && (legacy.status === 'due' || legacy.status === 'overdue');
      }).length;
      const reviewCount = activeStudents.filter(student => {
        if (monthlyIds.has(student.id)) {
          const scoped = (debtScope?.rowsByStudent.get(student.id) || []).filter(r => r.status !== 'cancelled');
          return hasActionableFinanceReview(scoped);
        }
        const legacy = legacyStateById.get(student.id);
        return !!legacy && (legacy.status === 'needs_review' || Boolean(legacy.reviewReasons.length));
      }).length;
      const attendanceTotal = monthLogs.reduce((s, l) => s + (l.present || 0) + (l.absent || 0) + (l.excused || 0), 0);
      const attendancePresent = monthLogs.reduce((s, l) => s + (l.present || 0), 0);
      const attendancePct = attendanceTotal > 0 ? Math.round((attendancePresent / attendanceTotal) * 100) : null;
      const plannedSessions = classes.reduce((s, c) => s + getClassSlotCount(c), 0) * weeksInMonth(curMo, curYr);
      const baseSalary = Number(teacher.baseSalary || 0);
      const hourlyRate = Number(teacher.hourlyRate || 0);
      const allowance = Number(teacher.allowance || 0);
      const hasCostData = baseSalary > 0 || hourlyRate > 0 || allowance > 0;
      const projectedCost = hasCostData ? baseSalary + allowance + hourlyRate * plannedSessions : 0;

      return {
        id: teacher.id,
        teacher,
        official: !!official,
        classes,
        activeStudents,
        billableStudents,
        monthLogs,
        recentLogs,
        monthRevenue,
        totalRevenue,
        paidCount,
        unpaidCount,
        reviewCount,
        projectedCost,
        hasCostData,
        attendancePct,
        attendanceText: attendancePct == null ? 'Chưa có dữ liệu' : `${attendancePct}% hiện diện`,
      };
    }).sort((a, b) => {
      const aActive = teacherStatus(a.teacher.status) === 'active' ? 1 : 0;
      const bActive = teacherStatus(b.teacher.status) === 'active' ? 1 : 0;
      if (bActive !== aActive) return bActive - aActive;
      if (b.monthLogs.length !== a.monthLogs.length) return b.monthLogs.length - a.monthLogs.length;
      return a.teacher.name.localeCompare(b.teacher.name, 'vi');
    });
  }, [teachers, uClasses, students, tlogs, payments, monthlyIds, debtScope, legacyStateById, curMo, curYr]);

  const visibleRows = useMemo(() => {
    const q = teacherQuery.trim().toLowerCase();
    return rows.filter(row => {
      const status = teacherStatus(row.teacher.status);
      if (teacherStatusFilter === 'active' && status !== 'active') return false;
      if (teacherStatusFilter === 'onleave' && status !== 'onleave') return false;
      if (teacherStatusFilter === 'inactive' && status !== 'inactive') return false;
      if (teacherStatusFilter === 'noClass' && row.classes.length > 0) return false;
      if (!q) return true;
      const haystack = `${row.teacher.name || ''} ${row.teacher.id || ''} ${row.teacher.phone || ''} ${row.teacher.specialization || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, teacherQuery, teacherStatusFilter]);

  const detailRow = detailId ? rows.find(r => r.id === detailId) ?? null : null;

  const openAdd = () => {
    setEditing(null);
    setShowModal(true);
  };

  useEffect(() => {
    if (addTrigger <= 0) return;
    openAdd();
    onAddTriggerConsumed?.();
  }, [addTrigger, onAddTriggerConsumed]);

  const openEdit = (teacher: Teacher) => {
    setEditing(teacher);
    setShowModal(true);
  };

  const emptyText = 'Chưa có giáo viên';
  const emptySub = 'Thêm giáo viên đầu tiên để theo dõi lớp phụ trách.';

  const teacherColumns = useMemo(() => [
    {
      key: 'id',
      label: 'STT',
      align: 'center' as const,
      width: '6%',
      render: (_: unknown, _r: TeacherRow, idx: number) => (
        <span style={{ fontSize: 13, fontWeight: 900, color: '#64748b', whiteSpace: 'nowrap' }}>
          {idx + 1}
        </span>
      ),
    },
    {
      key: 'teacher',
      label: 'Giáo viên',
      width: '20%',
      render: (_: unknown, r: TeacherRow) => {
        const t = r.teacher;
        return (
          <p style={{ fontSize: 14, fontWeight: 900, color: '#0f172a', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {t.name || '—'}
          </p>
        );
      },
    },
    {
      key: 'classes',
      label: 'Số lớp',
      align: 'center' as const,
      width: '9%',
      render: (_: unknown, r: TeacherRow) => {
        return <span style={{ fontSize: 13, fontWeight: 900, color: r.classes.length ? '#0f172a' : '#94a3b8', whiteSpace: 'nowrap' }}>{r.classes.length} lớp</span>;
      },
    },
    {
      key: 'students',
      label: 'HS trong tháng',
      align: 'center' as const,
      width: '11%',
      render: (_: unknown, r: TeacherRow) => (
        <span style={{ fontSize: 13, fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap' }}>{r.activeStudents.length} HS</span>
      ),
    },
    {
      key: 'paidRate',
      label: 'Cần thu',
      align: 'center' as const,
      width: '14%',
      render: (_: unknown, r: TeacherRow) => (
        <StatusBadge
          domain="tuition"
          status={r.unpaidCount > 0 ? 'due' : 'paid'}
          label={`${r.unpaidCount} HS`}
          tone={r.unpaidCount > 0 ? 'warning' : 'success'}
        />
      ),
    },
    {
      key: 'attendanceRate',
      label: 'Tỉ lệ CC',
      align: 'center' as const,
      width: '9%',
      render: (_: unknown, r: TeacherRow) => {
        if (r.attendancePct == null) {
          return <span style={{ color: '#94a3b8', fontWeight: 900 }}>—</span>;
        }
        return (
          <StatusBadge
            domain="attendance"
            status={`${r.attendancePct}%`}
            label={`${r.attendancePct}%`}
            tone={r.attendancePct >= 80 ? 'success' : r.attendancePct >= 60 ? 'warning' : 'danger'}
          />
        );
      },
    },
    {
      key: 'revenue',
      label: `Đã thu T${curMo}/${curYr}`,
      align: 'right' as const,
      width: '18%',
      render: (_: unknown, r: TeacherRow) => <MoneyText value={r.monthRevenue} compact tone={r.monthRevenue > 0 ? 'success' : 'neutral'} />,
    },
    {
      key: 'actions',
      label: 'Thao tác',
      align: 'center' as const,
      width: '8%',
      render: (_: unknown, r: TeacherRow) => {
        const phone = digitsOnlyPhone(r.teacher.phone);
        return (
          <div onClick={e => e.stopPropagation()} style={{ display: 'flex', justifyContent: 'center', gap: 6, flexWrap: 'wrap' }}>
            {phone.length >= 9 && (
              <a href={`tel:${phone}`} title={`Gọi ${r.teacher.name}`} aria-label={`Gọi ${r.teacher.name}`} style={{ width: 32, height: 32, borderRadius: 999, border: '1px solid #bfdbfe', color: '#2563eb', background: '#eff6ff', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                <Phone size={14} />
              </a>
            )}
            {phone.length < 9 && <span title="Chưa có số điện thoại" aria-label={`Chưa có số điện thoại ${r.teacher.name}`} style={{ color: '#cbd5e1', fontWeight: 900 }}>—</span>}
          </div>
        );
      },
    },
  ], [curMo]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: embedded ? 8 : 12 }}>
      <style>{`
        .teacher-toolbar-filters{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
        @media(max-width:767px){
          .teacher-toolbar-filters{display:grid;width:100%;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}
          .teacher-toolbar-filters > *{width:100%!important;min-width:0!important}
          .teacher-toolbar-filters input,.teacher-toolbar-filters select{width:100%!important}
        }
      `}</style>

      <PageToolbar
        title="Giáo viên"
        embedded={embedded}
        hideActionsOnMobile
        actions={<Button intent="success" size="sm" icon={<Plus size={14} />} onClick={openAdd}>Thêm giáo viên</Button>}
      >
        {toolbarPrefix}
        <div className="teacher-toolbar-filters">
          <SearchBar value={teacherQuery} onChange={setTeacherQuery} placeholder="Giáo viên" width={136} />
          <Select
            value={teacherStatusFilter}
            onChange={v => setTeacherStatusFilter(v as typeof teacherStatusFilter)}
            options={[
              { value: 'active', label: 'Đang dạy' },
              { value: 'all', label: 'Tất cả' },
              { value: 'onleave', label: 'Tạm nghỉ' },
              { value: 'inactive', label: 'Đã nghỉ' },
              { value: 'noClass', label: 'Chưa có lớp' },
            ]}
            style={{ width: 124, minWidth: 116 }}
          />
        </div>
      </PageToolbar>
      <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>T{curMo}/{curYr} · Học sinh có học trong tháng · Đã thu theo ngày phiếu</p>
      <ResponsiveDataViews
        desktop={(
        <div>
          <DataTable
            columns={teacherColumns}
            data={visibleRows}
            rowKey="id"
            emptyText={emptyText}
            emptySub={emptySub}
            emptyAction={{ label: 'Thêm giáo viên', onClick: openAdd, intent: 'success' }}
            onRowClick={r => setDetailId(r.id)}
            scrollX={false}
            density="compact"
          />
        </div>
        )}
        mobile={(
        <div style={{ padding: 6 }}>
          {visibleRows.length === 0 ? (
            <div style={{ padding: '28px 12px' }}>
              <EmptyState text={emptyText} sub={emptySub} compact />
            </div>
          ) : <MobileRecordList>{visibleRows.map(r => {
            const t = r.teacher;
            const status = teacherStatus(t.status);
            const phone = digitsOnlyPhone(t.phone);
            const classIds = r.classes.map(getClassId).filter(Boolean);
            const attendanceText = r.attendancePct == null ? 'Chưa có CC' : `CC ${r.attendancePct}%`;
            const tuitionText = `Cần thu: ${r.unpaidCount} HS`;
            return (
              <MobileRecordRow
                key={r.id}
                marker={<MobileRecordMarker tone={status === 'active' ? 'warning' : 'neutral'}>GV</MobileRecordMarker>}
                title={t.name}
                right={<StatusBadge domain="teacher" status={status} label={teacherStatusLabel(status)} />}
                meta={`${classIds.length} lớp · ${r.activeStudents.length} HS · ${attendanceText}`}
                noteWrap
                note={(
                  <span style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 6px', whiteSpace: 'normal' }}>
                    <span>{tuitionText}</span>
                    {r.monthRevenue > 0 && <span>· Đã thu T{curMo}: <MoneyText value={r.monthRevenue} compact tone="success" /></span>}
                  </span>
                )}
                tone={status === 'active' ? 'warning' : 'neutral'}
                muted={status !== 'active'}
                onClick={() => setDetailId(r.id)}
                actions={(
                  <>
                    {phone.length >= 9 && (
                      <MobileRecordAction href={`tel:${phone}`} title={`Gọi ${t.name}`} tone="info">
                        <Phone size={15} />
                      </MobileRecordAction>
                    )}
                  </>
                )}
              />
            );
          })}</MobileRecordList>}
        </div>
        )}
      />

      {detailRow && (
        <DetailModal
          onClose={() => setDetailId(null)}
          title={detailRow.teacher.name}
          subtitle={detailRow.teacher.qualification || `${detailRow.teacher.id || 'Chưa có mã'} · Tháng ${curMo}/${curYr}`}
          status={<span style={{ fontSize:11,fontWeight:850,color:teacherStatus(detailRow.teacher.status)==='active'?'#047857':'#64748b',background:teacherStatus(detailRow.teacher.status)==='active'?'#ecfdf5':'#f8fafc',border:'1px solid #e2e8f0',padding:'3px 8px',borderRadius:999,whiteSpace:'nowrap' }}>{teacherStatusLabel(teacherStatus(detailRow.teacher.status))}</span>}
          primaryAction={<>
            <Button intent="primary" variant="outline" size="sm" icon={<Edit3 size={14} />} onClick={() => { openEdit(detailRow.teacher); setDetailId(null); }}>{detailRow.official ? 'Sửa hồ sơ' : 'Bổ sung'}</Button>
            {onDeleteTeacher && detailRow.official && teacherStatus(detailRow.teacher.status) === 'active' && <Button intent="danger" variant="outline" size="sm" icon={<UserX size={14}/>} disabled={detailRow.classes.length > 0} onClick={()=>{ onDeleteTeacher({ type:'teacher', id:detailRow.teacher.id, name:detailRow.teacher.name, lifecycle:'teacher-stop' }); setDetailId(null); }}>Ngừng giảng dạy</Button>}
          </>}
          width={800}
          summary={(
            <div className="ltn-teacher-detail-summary" style={{ display:'grid',gridTemplateColumns:'repeat(4,minmax(0,1fr))',gap:8 }}>
                  <DetailMetric label="Lớp" value={detailRow.classes.length} tone="sky" />
                  <DetailMetric label="Học sinh" value={detailRow.activeStudents.length} tone="emerald" />
                  <DetailMetric label="Buổi dạy" value={detailRow.monthLogs.length} tone="violet" />
                  <DetailMetric label="Cần thu" value={detailRow.unpaidCount} tone="amber" />
            </div>
          )}
        >

              <section className="ltn-detail-section soft" style={{ marginBottom: 14 }}>
                <p className="ltn-section-title" style={{ textAlign: 'left' }}>Thông tin liên hệ</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8 }}>
                  {[
                    { label: 'SĐT', val: detailRow.teacher.phone },
                    { label: 'Email', val: detailRow.teacher.email },
                    { label: 'Kinh nghiệm', val: `${detailRow.teacher.experience || 0} năm` },
                    { label: 'Lương cơ bản', val: <MoneyText value={detailRow.teacher.baseSalary ?? 0} tone="neutral" /> },
                  ].map(row => (
                    <div key={row.label} className="ltn-info-cell" style={{ gridColumn: 'auto' }}>
                      <div>
                        <p>{row.label}</p>
                        <p>{row.val || '---'}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section style={{ ...PANEL, padding: 14, marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <School size={16} color="#4f46e5" />
                  <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0f172a' }}>Lớp đang phụ trách</h4>
                  </div>
                  <span style={{ color: '#64748b', fontSize: 12, fontWeight: 800 }}>{detailRow.classes.length} lớp</span>
                </div>
                {detailRow.classes.length === 0 ? (
                  <p style={{ margin: 0, color: '#94a3b8', fontSize: 13, fontStyle: 'italic' }}>Chưa gán lớp cho giáo viên này.</p>
                ) : (
                  <div style={{ display: 'grid', gap: 6 }}>
                    {detailRow.classes.map(c => {
                      const classId = getClassId(c);
                      const slots = [c['Buổi 1'], c['Buổi 2'], c['Buổi 3']].filter(Boolean);
                      return (
                        <div key={classId} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '9px 10px', display: 'grid', gridTemplateColumns: 'minmax(86px,120px) minmax(0,1fr) auto', alignItems: 'center', gap: 10, background: '#fff' }}>
                          <div style={{ minWidth: 0 }}>
                            <p style={{ margin: 0, fontSize: 13, fontWeight: 900, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{classId}</p>
                            <p style={{ margin: '2px 0 0', fontSize: 11, color: '#64748b', fontWeight: 750, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {c['Cơ sở'] || 'Chưa rõ cơ sở'}
                            </p>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                            {slots.length > 0 ? slots.map(slot => (
                              <span key={`${classId}-${slot}`} style={{ minHeight: 26, display: 'inline-flex', alignItems: 'center', padding: '4px 8px', borderRadius: 999, background: '#f8fafc', border: '1px solid #e2e8f0', color: '#475569', fontSize: 11, fontWeight: 850, whiteSpace: 'nowrap' }}>
                                {String(slot)}
                              </span>
                            )) : (
                              <span style={{ color: '#94a3b8', fontSize: 12, fontWeight: 800 }}>Chưa có lịch</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section style={{ ...PANEL, padding: 14, marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Clock3 size={16} color="#7c3aed" />
                  <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0f172a' }}>Buổi học gần nhất</h4>
                  </div>
                  <span style={{ color: '#64748b', fontSize: 12, fontWeight: 800 }}>{detailRow.recentLogs.length} buổi</span>
                </div>
                {detailRow.recentLogs.length === 0 ? (
                  <p style={{ margin: 0, color: '#94a3b8', fontSize: 13, fontStyle: 'italic' }}>Chưa có nhật ký buổi học.</p>
                ) : (
                  <div style={{ display: 'grid', gap: 6 }}>
                    {detailRow.recentLogs.map(log => (
                      <div key={`${log.date}-${log.classId}-${log.caDay}`} style={{ border: '1px solid #e9d5ff', borderLeft: '3px solid #8b5cf6', padding: '9px 10px', background: '#fbf8ff', borderRadius: 8, display: 'grid', gridTemplateColumns: 'minmax(118px,150px) minmax(0,1fr)', alignItems: 'center', gap: 10 }}>
                        <div>
                          <p style={{ margin: 0, fontSize: 12, fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap' }}>{formatDate(log.rawDate || log.date)}</p>
                          <p style={{ margin: '3px 0 0', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <span style={{ color: '#5b21b6', background: '#f3e8ff', border: '1px solid #e9d5ff', borderRadius: 999, padding: '2px 7px', fontSize: 11, fontWeight: 900 }}>{log.classId || '—'}</span>
                            {log.caDay && <span style={{ color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 999, padding: '2px 7px', fontSize: 11, fontWeight: 900 }}>{normalizeCaDayLabel(log.caDay)}</span>}
                          </p>
                        </div>
                        <p style={{ margin: 0, fontSize: 12, color: '#475569', lineHeight: 1.45, fontWeight: 750, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {log.content || '---'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {detailRow.teacher.notes && (
                <section style={{ ...PANEL, padding: 14, marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <UserCheck size={16} color="#059669" />
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#0f172a' }}>Ghi chú quản lý</h4>
                  </div>
                  <p style={{ margin: 0, color: '#475569', fontSize: 13, lineHeight: 1.55 }}>{detailRow.teacher.notes}</p>
                </section>
              )}

        </DetailModal>
      )}

      <TeacherModal
        open={showModal}
        onClose={() => setShowModal(false)}
        editing={editing}
        onSave={onSave}
        isSaving={isSaving}
      />
    </div>
  );
}
