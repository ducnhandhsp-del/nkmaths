/**
 * OverviewTab.tsx - dashboard dieu hanh hang ngay.
 */
import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Plus,
  ReceiptText,
  School,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { fixVietnameseText, normalizeCaDayLabel, normalizeClassCode, parseDMY, isStudentActive, isLessonOffLog } from './helpers';
import {
  calcStudentAbsenceStreak,
  calcStudentAttendance,
  getAttendanceRisk,
  getPaymentReceiptPeriod,
  isConfirmedPayment,
  normalizeAttendanceStatus,
} from './measures';
import { ActionableKpi, ActionableKpiGrid, EmptyState, MoneyText, PageToolbar } from './uiSystem';
import type { Student, Payment, Expense, TeachingLog, TrainingSub, OperationsSub, FinanceSub, TuitionAgreementRecord, TuitionPeriodRecord } from './types';
import { buildFinanceDebtScope, isCollectibleDebt, hasActionableFinanceReview } from './financeDebtScope';

import { parseScheduleSlot as parseSlot, resolveScheduledLog } from './scheduleClock';

const DAYS_VN = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const CA_MINS: Record<string, number> = {
  '7h30': 7 * 60 + 30,
  '9h15': 9 * 60 + 15,
  '14h': 14 * 60,
  '15h30': 15 * 60 + 30,
  '17h30': 17 * 60 + 30,
  '19h30': 19 * 60 + 30,
};

function norm(raw: unknown) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function slotMinute(caDay: string) {
  if (CA_MINS[caDay] != null) return CA_MINS[caDay];
  const match = caDay.match(/(\d{1,2})h(\d{0,2})/);
  if (!match) return 0;
  return Number(match[1]) * 60 + (match[2] ? Number(match[2]) : 0);
}

function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function parseDateValue(raw: unknown) {
  const value = String(raw || '').trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [y, m, d] = value.slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const ts = parseDMY(value.includes(' - ') ? value.split(' - ')[1] : value);
  return ts ? new Date(ts) : null;
}

function getClassId(c: Record<string, any>) {
  return normalizeClassCode(c);
}

function getClassName(c: Record<string, any>) {
  return getClassId(c);
}

function getClassTeacher(c: Record<string, any>) {
  return fixVietnameseText(c.GiaoVien || c['Giáo viên'] || c['GiÃ¡o viÃªn'] || c['GiÃƒÂ¡o viÃƒÂªn'] || c.MaGV || c.teacherName || c.teacherId || '');
}

function getClassSlots(c: Record<string, any>) {
  return [
    c['Buổi 1'] || c['Buá»•i 1'] || c['BuÃ¡Â»â€¢i 1'] || c.Buoi1,
    c['Buổi 2'] || c['Buá»•i 2'] || c['BuÃ¡Â»â€¢i 2'] || c.Buoi2,
    c['Buổi 3'] || c['Buá»•i 3'] || c['BuÃ¡Â»â€¢i 3'] || c.Buoi3,
  ].filter(Boolean).map(fixVietnameseText);
}

function paymentInReceiptMonth(p: Payment, mo: number, yr: number) {
  if (!isConfirmedPayment(p) || Number(p.amount) <= 0) return false;
  const period = getPaymentReceiptPeriod(p);
  return period?.m === mo && period?.y === yr;
}

function studentStartedInMonth(s: Student, mo: number, yr: number) {
  const ts = parseDMY(s.startDate || '');
  if (!ts) return false;
  const d = new Date(ts);
  return d.getMonth() + 1 === mo && d.getFullYear() === yr;
}

function dateInMonth(raw: unknown, mo: number, yr: number) {
  const d = parseDateValue(raw);
  return !!d && d.getMonth() + 1 === mo && d.getFullYear() === yr;
}

interface TodaySlot {
  date: Date;
  isoDate: string;
  classId: string;
  className: string;
  caDay: string;
  teacher: string;
  logged: boolean;
  timeConflict: boolean;
}



const PANEL_STYLE: React.CSSProperties = {
  background: 'white',
  border: '1px solid #e2e8f0',
  borderRadius: 14,
  boxShadow: '0 2px 16px rgba(79,70,229,0.08)',
  overflow: 'hidden',
};

function Panel({ children, style, onClick, className }: { children: React.ReactNode; style?: React.CSSProperties; onClick?: () => void; className?: string }) {
  return (
    <div
      className={className}
      onClick={onClick}
      style={{
        ...PANEL_STYLE,
        padding: 14,
        cursor: onClick ? 'pointer' : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 10 }}>
      <p style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em', margin: 0 }}>{title}</p>
      {action && onAction && (
        <button onClick={onAction} style={{ border: 'none', background: 'transparent', color: '#4f46e5', fontSize: 11, fontWeight: 800, cursor: 'pointer', padding: 0 }}>
          {action}
        </button>
      )}
    </div>
  );
}

function InsightItem({
  icon,
  label,
  value,
  sub,
  tone,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub: string;
  tone: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minWidth: 0,
        width: '100%',
        border: '1px solid #eef2f7',
        borderRadius: 12,
        background: '#fff',
        padding: '10px 11px',
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      <div style={{ width: 34, height: 34, borderRadius: 10, background: `${tone}14`, color: tone, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {icon}
      </div>
      <div style={{ minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</p>
        <p style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>{value}</p>
        <p style={{ margin: '2px 0 0', fontSize: 11, color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</p>
      </div>
    </button>
  );
}

interface Props {
  attention?: React.ReactNode;
  students: Student[];
  payments: Payment[];
  expenses?: Expense[];
  tuitionAgreements?: TuitionAgreementRecord[];
  tuitionPeriods?: TuitionPeriodRecord[];
  tlogs: TeachingLog[];
  uClasses: Record<string, any>[];
  curMo: number;
  curYr: number;
  baseTuition: number;
  goTraining: (sub?: TrainingSub, studentFilter?: 'active' | 'all' | 'inactive' | 'unassigned' | 'missing_info') => void;
  goOperations: (sub?: OperationsSub) => void;
  goFinance: (sub?: FinanceSub, debtFilter?: string) => void;
  isPaid: (sid: string, mo: number, yr: number) => boolean;
  onAddDiary: (classId?: string, date?: string, caDay?: string) => void;
  onAddIncome: () => void;
  onAddExpense: () => void;
}

export default function OverviewTab({
  attention,
  students,
  payments,
  expenses = [],
  tuitionAgreements = [],
  tuitionPeriods = [],
  tlogs,
  uClasses,
  curMo,
  curYr,
  baseTuition,
  goTraining,
  goOperations,
  goFinance,
  onAddDiary,
  onAddIncome,
  onAddExpense,
}: Props) {
  const [quickOpen, setQuickOpen] = useState(false);
  const activeStudents = useMemo(() => students.filter(isStudentActive), [students]);
  const debtScope = useMemo(() => buildFinanceDebtScope({
    month: '',
    students,
    agreements: tuitionAgreements,
    periods: tuitionPeriods,
    payments,
    expenses,
  }), [expenses, payments, students, tuitionAgreements, tuitionPeriods]);
  const billableStudents = useMemo(() => students.filter(student => debtScope.rowsByStudent.has(student.id)), [students, debtScope]);
  const unpaidStudents = useMemo(() => {
    const ids = new Set(debtScope.rows.filter(isCollectibleDebt).map(row => row.studentId));
    return students.filter(student => ids.has(student.id));
  }, [students, debtScope]);
  const debtAmount = useMemo(() => debtScope.rows.filter(isCollectibleDebt).reduce((sum, row) => sum + row.balance, 0), [debtScope]);
  const debtReviewCount = useMemo(() => students.filter(student => {
    const rows = debtScope.rowsByStudent.get(student.id) || [];
    return hasActionableFinanceReview(rows);
  }).length, [students, debtScope]);

  const activeClasses = useMemo(
    () => uClasses.filter(c => !['inactive', 'nghi', 'da nghi', 'dong'].includes(norm(c.status || c.TrangThai))),
    [uClasses],
  );
  const monthPayments = useMemo(() => payments.filter(p => paymentInReceiptMonth(p, curMo, curYr)), [payments, curMo, curYr]);
  const monthRevenue = useMemo(() => monthPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0), [monthPayments]);

  const todayLabel = useMemo(() => {
    const today = new Date();
    return `${DAYS_VN[today.getDay()]}, ${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
  }, []);

  const todaySlots = useMemo(() => {
    const today = new Date();
    const dayCode = DAYS_VN[today.getDay()];
    const slots: TodaySlot[] = [];

    activeClasses.forEach(c => {
      const classId = getClassId(c);
      getClassSlots(c).forEach(rawSlot => {
        const parsed = parseSlot(rawSlot);
        if (!parsed || parsed.day !== dayCode || !classId) return;
        const slot: TodaySlot = {
          date: today,
          isoDate: toISO(today),
          classId,
          className: getClassName(c),
          caDay: parsed.caDay,
          teacher: getClassTeacher(c),
          logged: false,
          timeConflict: false,
        };
        const match = resolveScheduledLog(slot, tlogs);
        slot.logged = Boolean(match.log) && !match.timeConflict;
        slot.timeConflict = match.timeConflict;
        slots.push(slot);
      });
    });

    return slots.sort((a, b) => slotMinute(a.caDay) - slotMinute(b.caDay) || a.classId.localeCompare(b.classId));
  }, [activeClasses, tlogs]);

  const dueUnrecordedToday = useMemo(() => {
    const now = new Date();
    return todaySlots.filter(slot => {
      const startsAt = new Date(slot.date);
      const minutes = slotMinute(slot.caDay);
      startsAt.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
      return !slot.logged && startsAt <= now;
    });
  }, [todaySlots]);

  const recordedToday = useMemo(() => todaySlots.filter(slot => slot.logged).length, [todaySlots]);

  const newStudentsThisMonth = useMemo(
    () => students.filter(s => studentStartedInMonth(s, curMo, curYr)),
    [students, curMo, curYr],
  );

  const monthLoggedLessons = useMemo(
    () => tlogs.filter(log => !isLessonOffLog(log) && dateInMonth(log.rawDate || log.date, curMo, curYr)).length,
    [tlogs, curMo, curYr],
  );

  const monthlyAttendancePct = useMemo(() => {
    let present = 0;
    let total = 0;
    tlogs.forEach(log => {
      if (isLessonOffLog(log) || !dateInMonth(log.rawDate || log.date, curMo, curYr)) return;
      (log.attendanceList || []).forEach((entry: any) => {
        const status = normalizeAttendanceStatus(entry.trangThai || entry['Trạng thái'] || entry.TrangThai || '');
        total++;
        if (status === 'present') present++;
      });
    });
    return total > 0 ? Math.round((present / total) * 100) : null;
  }, [tlogs, curMo, curYr]);

  const frequentAbsentees = useMemo(() => {
    const period = { m: curMo, y: curYr };
    return activeStudents
      .map(student => {
        const attendance = calcStudentAttendance(tlogs, student.id, period);
        const streak = calcStudentAbsenceStreak(tlogs, student.id, student.classId, period);
        return { student, absent: attendance.absent, streak, risk: getAttendanceRisk({ ...attendance, streak }) };
      })
      .filter(row => row.risk.tone === 'danger' || row.risk.tone === 'warning')
      .sort((a, b) => b.absent - a.absent || b.streak - a.streak);
  }, [activeStudents, tlogs, curMo, curYr]);

  const debtSummaryAlerts = useMemo(() => {
    const collectible = debtScope.rows.filter(isCollectibleDebt);
    const todayMs = Date.parse(`${debtScope.asOfDate}T00:00:00Z`);
    const studentById = new Map(students.map(s => [s.id, s]));
    const formatShortDue = (endExclusive: string) => {
      const ms = Date.parse(`${endExclusive}T00:00:00Z`);
      if (!Number.isFinite(ms)) return '';
      const d = new Date(ms - 86_400_000);
      return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    };

    const upcomingByStudent = new Map<string, { name: string; dueDate: string; daysLeft: number; amount: number }>();
    const overdueByStudent = new Map<string, { name: string; amount: number }>();

    for (const row of collectible) {
      const name = studentById.get(row.studentId)?.name || row.studentId;
      if (row.status === 'overdue') {
        const prev = overdueByStudent.get(row.studentId);
        overdueByStudent.set(row.studentId, { name, amount: (prev?.amount || 0) + row.balance });
        continue;
      }
      const endMs = Date.parse(`${row.periodEndExclusive}T00:00:00Z`);
      if (!Number.isFinite(todayMs) || !Number.isFinite(endMs)) continue;
      const daysLeft = Math.floor((endMs - todayMs) / 86_400_000) - 1;
      if (daysLeft >= 0 && daysLeft <= 5) {
        const prev = upcomingByStudent.get(row.studentId);
        const dueDate = formatShortDue(row.periodEndExclusive);
        if (!prev || daysLeft < prev.daysLeft) {
          upcomingByStudent.set(row.studentId, { name, dueDate, daysLeft, amount: (prev?.amount || 0) + row.balance });
        } else {
          upcomingByStudent.set(row.studentId, { ...prev, amount: prev.amount + row.balance });
        }
      }
    }

    const upcoming = [...upcomingByStudent.values()].sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name, 'vi'));
    const overdue = [...overdueByStudent.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'vi'));
    return {
      upcoming,
      upcomingAmount: upcoming.reduce((s, r) => s + r.amount, 0),
      overdue,
      overdueAmount: overdue.reduce((s, r) => s + r.amount, 0),
    };
  }, [debtScope, students]);

  const missingInfoAlert = useMemo(() => {
    let missingPhone = 0;
    let missingSchool = 0;
    let missingDob = 0;
    let missingGoal = 0;
    let totalStudents = 0;
    for (const s of activeStudents) {
      const noPhone = !String(s.parentPhone || '').trim();
      const noSchool = !String(s.school || '').trim() || s.school === '---';
      const noDob = !String(s.dob || '').trim() || s.dob === '---';
      const noGoal = !String(s.goal || '').trim();
      if (noPhone) missingPhone++;
      if (noSchool) missingSchool++;
      if (noDob) missingDob++;
      if (noGoal) missingGoal++;
      if (noPhone || noSchool || noDob || noGoal) totalStudents++;
    }
    const parts = [
      missingPhone > 0 && `Thiếu SĐT PH (${missingPhone})`,
      missingSchool > 0 && `Thiếu trường (${missingSchool})`,
      missingDob > 0 && `Thiếu ngày sinh (${missingDob})`,
      missingGoal > 0 && `Thiếu mục tiêu (${missingGoal})`,
    ].filter(Boolean) as string[];
    return { totalStudents, detail: parts.join(' · ') };
  }, [activeStudents]);

  const workItems = useMemo(() => {
    const classIds = new Set(activeClasses.map(getClassId).filter(Boolean));
    const unassigned = activeStudents.filter(s => !s.classId || s.classId === '---' || !classIds.has(s.classId)).length;
    const missingTeacher = activeClasses.filter(c => !getClassTeacher(c) || getClassTeacher(c) === '---').length;
    const missingSchedule = activeClasses.filter(c => getClassSlots(c).length === 0).length;
    const previewNames = (list: { name: string; dueDate?: string }[], limit = 3) => {
      const shown = list.slice(0, limit).map(item => item.dueDate ? `${item.name} (${item.dueDate})` : item.name).join(', ');
      return list.length > limit ? `${shown} và ${list.length - limit} em khác` : shown;
    };

    return [
      debtReviewCount > 0 && { id: 'debt-review', tone: '#f59e0b', title: `${debtReviewCount} hồ sơ học phí cần kiểm tra`, sub: 'Đối chiếu thỏa thuận và kỳ tháng trước khi xác nhận công nợ', onClick: () => goFinance('debt') },
      dueUnrecordedToday.length > 0 && { id: 'attendance', tone: '#6366f1', title: `${dueUnrecordedToday.length} buổi đã tới giờ chưa ghi`, sub: 'Mở lịch dạy để ghi ngay', onClick: () => goOperations('schedule') },
      debtSummaryAlerts.upcoming.length > 0 && {
        id: 'debt-upcoming',
        tone: '#f59e0b',
        title: `${debtSummaryAlerts.upcoming.length} học sinh sắp đến hạn nộp (5 ngày tới)`,
        sub: <>{previewNames(debtSummaryAlerts.upcoming)} · <MoneyText value={debtSummaryAlerts.upcomingAmount} tone="warning" /></>,
        onClick: () => goFinance('debt', 'due'),
      },
      debtSummaryAlerts.overdue.length > 0 && {
        id: 'debt-overdue',
        tone: '#e11d48',
        title: `${debtSummaryAlerts.overdue.length} học sinh quá hạn học phí`,
        sub: <>{previewNames(debtSummaryAlerts.overdue)} · <MoneyText value={debtSummaryAlerts.overdueAmount} tone="danger" /></>,
        onClick: () => goFinance('debt', 'overdue'),
      },
      debtSummaryAlerts.upcoming.length === 0 && debtSummaryAlerts.overdue.length === 0 && unpaidStudents.length > 0 && { id: 'debt', tone: '#e11d48', title: `${unpaidStudents.length} học sinh đang cần thu học phí`, sub: <><MoneyText value={debtAmount} tone="danger" /> cần thu theo dữ liệu học phí hiện tại</>, onClick: () => goFinance('debt', 'all') },
      unassigned > 0 && { id: 'unassigned', tone: '#f59e0b', title: `${unassigned} học sinh chờ xếp lớp`, sub: 'Cần gán lớp học', onClick: () => goTraining('students', 'unassigned') },
      missingInfoAlert.totalStudents > 0 && { id: 'missing-info', tone: '#f59e0b', title: `${missingInfoAlert.totalStudents} học sinh thiếu thông tin hồ sơ`, sub: missingInfoAlert.detail, onClick: () => goTraining('students', 'missing_info') },
      missingTeacher > 0 && { id: 'teacher', tone: '#ef4444', title: `${missingTeacher} lớp thiếu giáo viên`, sub: 'Cần phân công giáo viên', onClick: () => goTraining('classes') },
      missingSchedule > 0 && { id: 'schedule', tone: '#f97316', title: `${missingSchedule} lớp thiếu lịch học`, sub: 'Cần bổ sung Buổi 1/2/3', onClick: () => goTraining('classes') },
      !attention && frequentAbsentees.length > 0 && { id: 'absence', tone: '#f97316', title: `${frequentAbsentees.length} học sinh nghỉ nhiều`, sub: 'Vắng nhiều hoặc vắng liên tiếp trong tháng', onClick: () => goOperations('attendance') },
    ].filter(Boolean) as { id: string; tone: string; title: string; sub: React.ReactNode; onClick: () => void }[];
  }, [attention, activeClasses, activeStudents, curMo, debtAmount, debtReviewCount, debtSummaryAlerts, dueUnrecordedToday.length, frequentAbsentees.length, goTraining, goOperations, goFinance, missingInfoAlert, unpaidStudents.length]);

  const renderQuickAdd = (className: string) => (
    <div className={className} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setQuickOpen(v => !v)}
        style={{ minWidth: 82, height: 34, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '0 12px', borderRadius: 10, border: '1px solid #4f46e5', background: '#4f46e5', color: '#fff', fontSize: 13, fontWeight: 900, cursor: 'pointer', boxShadow: '0 8px 20px rgba(79,70,229,.22)' }}
      >
        <Plus size={14} />
        Thêm nhanh
      </button>
      {quickOpen && (
        <div style={{ position: 'absolute', top: 40, right: 0, zIndex: 20, width: 178, padding: 6, borderRadius: 12, border: '1px solid #e2e8f0', background: '#fff', boxShadow: '0 18px 42px rgba(15,23,42,.16)', display: 'grid', gap: 4 }}>
          {[
            { label: 'Điểm danh', icon: <CalendarCheck size={14} />, onClick: () => onAddDiary() },
            { label: 'Phiếu thu', icon: <ReceiptText size={14} />, onClick: onAddIncome },
            { label: 'Phiếu chi', icon: <TrendingDown size={14} />, onClick: onAddExpense },
          ].map(action => (
            <button
              key={action.label}
              type="button"
              onClick={() => { setQuickOpen(false); action.onClick(); }}
              style={{ width: '100%', minHeight: 34, display: 'flex', alignItems: 'center', gap: 9, padding: '7px 9px', borderRadius: 9, border: 'none', background: '#fff', color: '#0f172a', fontSize: 13, fontWeight: 850, cursor: 'pointer', textAlign: 'left' }}
            >
              <span style={{ width: 24, height: 24, borderRadius: 8, background: '#eef2ff', color: '#4f46e5', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{action.icon}</span>
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <style>{`
        .overview-toolbar-desktop-actions{display:flex;align-items:center;gap:8}
        .overview-mobile-quick-add{display:none}
        @media(min-width:768px){
          .overview-quick-panel{display:none!important}
        }
        @media(max-width:767px){
          .overview-toolbar-title{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:12px!important;width:calc(100vw - 84px)!important}
          .overview-toolbar-title h2{font-size:20px!important;line-height:1.1!important}
          .overview-toolbar-title p{display:none!important}
          .overview-toolbar-chip{display:none!important}
          .overview-mobile-quick-add{display:none!important}
          .overview-mobile-quick-add button{min-width:88px!important;justify-content:center!important}
          .overview-quick-actions{display:grid!important;grid-template-columns:1fr 1fr!important;width:100%!important}
          .overview-quick-actions button{width:100%!important}
          .overview-kpi-grid > div{grid-template-columns:repeat(2,minmax(0,1fr))!important}
          .overview-insights{grid-template-columns:1fr 1fr!important}
          .overview-panel{min-height:0!important;padding:12px!important}
          .overview-panel .ltn-empty-state{min-height:70px!important}
        }
      `}</style>

      <PageToolbar
        style={{ position: 'relative' }}
        title={(
          <div className="overview-toolbar-title">
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: 24, fontWeight: 900, color: '#1a1d2e', textTransform: 'uppercase', letterSpacing: '0.04em', margin: 0 }}>Tổng quan</h2>
              <p style={{ fontSize: 13, color: '#6b7280', margin: '3px 0 0' }}>{todayLabel}</p>
            </div>
            {renderQuickAdd('overview-mobile-quick-add')}
          </div>
        )}
        actions={(
          <>
            <span className="overview-toolbar-chip" style={{ border: '1px solid #dbeafe', background: '#eff6ff', color: '#1d4ed8', borderRadius: 999, padding: '7px 10px', fontSize: 12, fontWeight: 900 }}>
              {todaySlots.length} buổi hôm nay
            </span>
            <span className="overview-toolbar-chip" style={{ border: '1px solid #fee2e2', background: dueUnrecordedToday.length ? '#fff1f2' : '#f0fdf4', color: dueUnrecordedToday.length ? '#be123c' : '#047857', borderRadius: 999, padding: '7px 10px', fontSize: 12, fontWeight: 900 }}>
              {dueUnrecordedToday.length} cần ghi
            </span>
            {renderQuickAdd('overview-toolbar-desktop-actions')}
          </>
        )}
      />

      <div className="overview-kpi-grid">
        <ActionableKpiGrid>
          <ActionableKpi
            icon={Users}
            value={activeStudents.length}
            label="Học sinh đang học"
            sub={`${students.length} tổng hồ sơ`}
            tone="primary"
            onClick={() => goTraining('students')}
            actionLabel="Xem"
          />
          <ActionableKpi
            icon={School}
            value={todaySlots.length}
            label="Buổi hôm nay"
            sub={`${recordedToday} đã ghi · ${dueUnrecordedToday.length} cần ghi`}
            tone="info"
            onClick={() => goOperations('schedule')}
            actionLabel="Xem"
          />
          <ActionableKpi
            icon={TrendingUp}
            value={<MoneyText value={monthRevenue} compact tone="success" />}
            label="Đã thu trong tháng"
            sub="Theo ngày phiếu thu"
            tone="success"
            onClick={() => goFinance('ledger')}
            actionLabel="Xem"
          />
          <ActionableKpi
            icon={AlertTriangle}
            value={tuitionPeriods.length ? <MoneyText value={debtAmount} compact tone={debtAmount > 0 ? 'danger' : 'success'} /> : '—'}
            label="Học phí cần thu"
            sub={debtReviewCount > 0 ? `${unpaidStudents.length} học sinh cần thu · ${debtReviewCount} cần kiểm tra` : debtAmount > 0 ? `${unpaidStudents.length}/${billableStudents.length} học sinh cần thu` : 'Không có học sinh cần thu'}
            tone={debtAmount > 0 ? 'danger' : 'success'}
            onClick={() => goFinance('debt')}
            actionLabel="Xem"
          />
        </ActionableKpiGrid>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 14 }}>
        {attention}
        <Panel className="overview-panel" style={{ minHeight: 210 }}>
          <SectionTitle title="Việc cần xử lý" />
          {workItems.length === 0 ? (
            <EmptyState icon={CheckCircle2} text="Không có việc cần xử lý" sub="Dữ liệu hiện tại đang ổn định." compact />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {workItems.slice(0, 6).map(item => (
                <button key={item.id} onClick={item.onClick} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 11px', border: '1px solid #eef2f7', borderRadius: 10, background: '#fff', textAlign: 'left', cursor: 'pointer' }}>
                  <span style={{ width: 9, height: 9, borderRadius: 999, background: item.tone, flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 900, color: '#0f172a' }}>{item.title}</span>
                    <span style={{ display: 'block', marginTop: 2, fontSize: 11, color: '#64748b' }}>{item.sub}</span>
                  </span>
                  <span style={{ color: '#94a3b8', fontSize: 16 }}>›</span>
                </button>
              ))}
            </div>
          )}
        </Panel>

        <Panel className="overview-panel" style={{ minHeight: 210 }}>
          <SectionTitle title="Lịch dạy hôm nay" action="Lịch dạy →" onAction={() => goOperations('schedule')} />
          {todaySlots.length === 0 ? (
            <EmptyState icon={CalendarCheck} text="Không có buổi học hôm nay" sub="Bạn có thể kiểm tra lịch dạy trong tab Vận hành." compact />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {todaySlots.slice(0, 5).map(slot => {
                const startsAt = new Date(slot.date);
                const minutes = slotMinute(slot.caDay);
                startsAt.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
                const isFuture = startsAt > new Date();
                const statusLabel = slot.timeConflict ? 'Kiểm tra giờ' : slot.logged ? 'Đã ghi' : isFuture ? 'Sắp tới' : 'Cần ghi';
                const statusBg = slot.logged ? '#ecfdf5' : isFuture ? '#eef2ff' : '#fffbeb';
                const statusColor = slot.logged ? '#047857' : isFuture ? '#4f46e5' : '#b45309';
                return (
                  <div key={`${slot.classId}-${slot.caDay}`} onClick={() => goOperations('schedule')} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', border: '1px solid #eef2f7', borderRadius: 10, cursor: 'pointer', background: '#fff' }}>
                    <div style={{ width: 38, height: 38, borderRadius: 9, background: statusBg, color: statusColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {slot.logged ? <CheckCircle2 size={18} /> : <Clock size={18} />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: 900, color: '#0f172a' }}>{slot.className || slot.classId} · {slot.caDay || '---'}</p>
                      <p style={{ margin: '2px 0 0', fontSize: 11, color: '#64748b' }}>
                        {slot.teacher || 'Chưa có giáo viên'} · {statusLabel}
                      </p>
                    </div>
                    <span style={{ border: `1px solid ${slot.logged ? '#bbf7d0' : isFuture ? '#c7d2fe' : '#fde68a'}`, background: statusBg, color: statusColor, borderRadius: 999, padding: '4px 8px', fontSize: 11, fontWeight: 900, flexShrink: 0 }}>
                      {statusLabel}
                    </span>
                    {!slot.logged && !slot.timeConflict && !isFuture && (
                      <button
                        onClick={e => { e.stopPropagation(); onAddDiary(slot.classId, slot.isoDate, slot.caDay); }}
                        style={{ border: '1px solid #fde68a', background: '#fffbeb', color: '#92400e', borderRadius: 8, padding: '5px 9px', fontSize: 11, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}
                      >
                        Ghi
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <Panel className="overview-panel">
        <SectionTitle title="Thông tin nổi bật" />
        <div className="overview-insights" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 14 }}>
          <InsightItem
            icon={<Users size={17} />}
            label="Học sinh mới"
            value={newStudentsThisMonth.length}
            sub={`Theo ngày bắt đầu T${curMo}/${curYr}`}
            tone="#10b981"
            onClick={() => goTraining('students')}
          />
          <InsightItem
            icon={<ReceiptText size={17} />}
            label="Phiếu thu"
            value={monthPayments.length}
            sub="Theo ngày thu trong tháng"
            tone="#0ea5e9"
            onClick={() => goFinance('ledger')}
          />
          <InsightItem
            icon={<CalendarCheck size={17} />}
            label="Buổi đã ghi"
            value={monthLoggedLessons}
            sub="Bỏ qua buổi nghỉ"
            tone="#6366f1"
            onClick={() => goOperations('lessons')}
          />
          <InsightItem
            icon={<CheckCircle2 size={17} />}
            label="Chuyên cần"
            value={monthlyAttendancePct == null ? '---' : `${monthlyAttendancePct}%`}
            sub="Có mặt / tổng lượt"
            tone="#f97316"
            onClick={() => goOperations('attendance')}
          />
        </div>
      </Panel>

    </div>
  );
}
