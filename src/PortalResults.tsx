import React, { useMemo } from 'react';
import { AlertTriangle, CalendarCheck, CheckCircle2, WalletCards } from 'lucide-react';

import { fmtVND, parseDMY, isLessonOffLog } from './helpers';
import { uniqueSnapshots } from './student360';
import { checkedAttendanceStatus, attendanceSummary, isCashReceipt, getPaymentTuitionPeriod, getTuitionAccountState, type Period } from './measures';
import type { ClassRecord, Payment, Student, TeachingLog } from './types';

type PortalStudent = Pick<Student, 'id' | 'name' | 'classId' | 'grade' | 'school' | 'parentName' | 'status' | 'startDate' | 'endDate'>;

interface PortalPayment extends Pick<Payment, 'id' | 'date' | 'docNum' | 'amount' | 'method' | 'note'> {
  thangHP?: number;
  namHP?: number;
  maLop?: string;
  status?: string;
}

interface PortalAttendance {
  lessonId: string;
  date: string;
  classId: string;
  caDay: string;
  status: string;
  note: string;
  type: string;
  content?: string;
}

export interface PortalResult {
  student: PortalStudent;
  tuitionAmount?: number;
  payments: PortalPayment[];
  attendance: PortalAttendance[];
  tuitionCycle?: {
    target: number;
    collectionThreshold: number;
  };
  generatedAt?: string;
}

const norm = (value: unknown) => String(value || '').trim();

const sortByDateDesc = <T extends { date?: string }>(items: T[]): T[] =>
  [...items].sort((a, b) => parseDMY(b.date || '') - parseDMY(a.date || ''));

const paymentPeriodOf = (payment: PortalPayment, fallbackYear: number): Period | null => {
  const m = Number(payment.thangHP);
  const y = Number(payment.namHP);
  if (m >= 1 && m <= 12 && y >= 2000) return { m, y };
  return getPaymentTuitionPeriod(payment as Payment, fallbackYear);
};

const statusTone = (status: string) => {
  if (status === 'Có mặt') return 'good';
  if (status === 'Có phép') return 'warn';
  return 'bad';
};

export function portalAttendance(input: PortalAttendance[]) {
  const named = input.filter(row => row.lessonId);
  const unique = uniqueSnapshots(named, row => row.lessonId, () => {});
  const rows = sortByDateDesc([...unique.values(), ...input.filter(row => !row.lessonId)].flatMap(row => {
    const status = checkedAttendanceStatus(row.status);
    if (!status || isLessonOffLog(row) || row.type === 'extra') return [];
    return [{ ...row, status: { present: 'Có mặt', absent: 'Vắng', excused: 'Có phép' }[status] }];
  }));
  const summary = attendanceSummary(rows.filter(r => r.status === 'Có mặt').length,
    rows.filter(r => r.status === 'Vắng').length, rows.filter(r => r.status === 'Có phép').length);
  return { rows, recent: rows.slice(0, 10), ...summary, rate: summary.pct ?? 0 };
}

export default function PortalResults({ result, period, baseTuition }: {
  result: PortalResult;
  period: Period;
  baseTuition: number;
}) {
  const tuition = useMemo(() => {
    if (!result?.student) return null;
    const target = Number(result.tuitionCycle?.target) || 0;
    const slotCount = target >= 12 ? 3 : target >= 8 ? 2 : target >= 4 ? 1 : 0;
    const classRecord = {
      MaLop: result.student.classId,
      Buoi1: slotCount >= 1 ? 'slot-1' : '',
      Buoi2: slotCount >= 2 ? 'slot-2' : '',
      Buoi3: slotCount >= 3 ? 'slot-3' : '',
    } as unknown as ClassRecord;
    const cyclePayments = result.payments.map(payment => ({
      ...payment,
      studentId: result.student.id,
    })) as Payment[];
    const cycleLogs = result.attendance.map(row => ({
      id: row.lessonId,
      maBuoi: row.lessonId,
      rawDate: row.date,
      date: row.date,
      classId: row.classId,
      attendanceList: [{ maHS: result.student.id, trangThai: row.status }],
    })) as TeachingLog[];
    const state = getTuitionAccountState({
      student: result.student as Student,
      classes: [classRecord],
      payments: cyclePayments,
      tlogs: cycleLogs,
      baseTuition: Number(result.tuitionAmount) || baseTuition,
    });
    return state;
  }, [baseTuition, period, result]);

  const attendance = useMemo(() => portalAttendance(result?.attendance || []), [result]);

  const sortedPayments = useMemo(() => sortByDateDesc((result?.payments || []).filter(p => isCashReceipt(p as Payment))).slice(0, 8), [result]);
  const tuitionMeta = tuition?.status === 'overdue'
    ? { label: 'Quá hạn', tone: 'bad', message: `Có ${tuition.unpaidCollectibleCycles.length} chu kỳ cần thanh toán. Vui lòng liên hệ trung tâm để đối soát học phí.` }
    : tuition?.status === 'due'
      ? { label: 'Cần thu', tone: 'warn', message: `Kỳ học phí hiện tại đang cần thanh toán. Có ${tuition.unpaidCollectibleCycles.length} chu kỳ tham khảo cần đối soát.` }
      : tuition?.status === 'paid'
      ? { label: 'Đã thu', tone: 'good', message: 'Phiếu thu gần nhất đã được ghi nhận và số dư kỳ hiện tại đã đủ.' }
        : tuition?.status === 'needs_review'
          ? { label: 'Cần kiểm tra', tone: 'warn', message: 'Dữ liệu chu kỳ cần được trung tâm kiểm tra trước khi kết luận học phí.' }
          : tuition?.status === 'not_due'
            ? { label: 'Chưa đến kỳ', tone: 'good', message: 'Chưa có kỳ học phí hiện tại cần thanh toán.' }
            : tuition?.status === 'no_schedule'
              ? { label: 'Chưa có lịch', tone: 'warn', message: 'Lớp chưa có lịch học để xác định chu kỳ học phí.' }
              : tuition?.status === 'not_started'
                ? { label: 'Chưa nhập học', tone: 'warn', message: 'Học sinh chưa bắt đầu học tại thời điểm hiện tại.' }
                : { label: 'Đã nghỉ', tone: 'warn', message: 'Học sinh hiện không còn trong kỳ học đang hoạt động.' };

  if (!tuition) return null;
  return (
    <div className="portal-grid">
      <section className="portal-card portal-section">
        <div className="portal-section-head">
          <h2 className="portal-section-title"><WalletCards size={18} /> Trạng thái học phí hiện tại</h2>
          <span className="portal-pill">{result.student.classId || 'Chưa có lớp'}</span>
        </div>
        <div className="portal-kpis">
          <div className={`portal-kpi ${tuitionMeta.tone}`}><span>Trạng thái</span><strong>{tuitionMeta.label}</strong></div>
          <div className="portal-kpi"><span>Chu kỳ {tuition.currentCycle.cycleIndex}</span><strong>{tuition.target > 0 ? `${tuition.currentCycle.done}/${tuition.target}` : '—'}</strong></div>
          <div className={tuition.totalOutstandingAmount > 0 ? 'portal-kpi bad' : 'portal-kpi good'}><span>Cần thu</span><strong>{fmtVND(tuition.totalOutstandingAmount)}</strong></div>
        </div>
        <div className="portal-lines">
          <div className="portal-line"><span>Học sinh</span><strong>{result.student.name}</strong></div>
          <div className="portal-line"><span>Mã học sinh</span><strong>{result.student.id}</strong></div>
          <div className="portal-line"><span>Buổi tham khảo</span><strong>{tuition.target > 0 ? `${tuition.currentCycle.done}/${tuition.target} buổi` : '—'}</strong></div>
          <div className="portal-line"><span>Chu kỳ cần thanh toán</span><strong>{tuition.unpaidCollectibleCycles.length || 'Không có'}</strong></div>
          <div className="portal-line"><span>Phiếu gần nhất</span><strong>{tuition.lastPayment ? `${tuition.lastPayment.date} · ${fmtVND(Number(tuition.lastPayment.amount || 0))}` : 'Chưa có'}</strong></div>
        </div>
        <div className="portal-note" style={{ borderTop: 0, borderRadius: 8, background: tuitionMeta.tone === 'good' ? '#ecfdf5' : tuitionMeta.tone === 'bad' ? '#fff1f2' : '#fff7ed', color: tuitionMeta.tone === 'good' ? '#047857' : tuitionMeta.tone === 'bad' ? '#be123c' : '#9a3412' }}>
          {tuitionMeta.tone === 'good' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{tuitionMeta.message}</span>
        </div>
      </section>

      <section className="portal-card portal-section">
        <div className="portal-section-head">
          <h2 className="portal-section-title"><CalendarCheck size={18} /> Điểm danh</h2>
          <span className="portal-pill">{attendance.total} buổi</span>
        </div>
        <div className="portal-kpis">
          <div className="portal-kpi good"><span>Có mặt</span><strong>{attendance.present}</strong></div>
          <div className="portal-kpi bad"><span>Vắng</span><strong>{attendance.absent}</strong></div>
          <div className="portal-kpi warn"><span>Có phép</span><strong>{attendance.excused}</strong></div>
        </div>
        <div className="portal-kpi"><span>Tỷ lệ có mặt</span><strong>{attendance.rate}%</strong></div>
      </section>

      <section className="portal-card portal-section">
        <div className="portal-section-head">
          <h2 className="portal-section-title">Phiếu thu gần đây</h2>
        </div>
        {sortedPayments.length ? (
          <div className="portal-table">
            {sortedPayments.map(payment => {
              const p = paymentPeriodOf(payment, period.y);
              const adjusted = Number(payment.amount || 0) !== (Number(result.tuitionAmount) || baseTuition);
              return (
                <div className="portal-row" key={payment.id || payment.docNum}>
                  <strong className="portal-row-date">{payment.date || '---'}</strong>
                  <div className="portal-row-main">
                    <p className="portal-row-title">{p ? `Học phí T${p.m}/${p.y}` : 'Phiếu thu học phí'}</p>
                    <p className="portal-row-sub">{payment.method || '---'}{adjusted ? ' · Số tiền điều chỉnh' : ''}{payment.note ? ` · ${payment.note}` : ''}</p>
                  </div>
                  <span className="portal-badge good">{fmtVND(Number(payment.amount) || 0)}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="portal-empty">Chưa có phiếu thu nào được ghi nhận cho học sinh này.</div>
        )}
      </section>

      <section className="portal-card portal-section">
        <div className="portal-section-head">
          <h2 className="portal-section-title">10 buổi học gần nhất</h2>
        </div>
        {attendance.recent.length ? (
          <div className="portal-table">
            {attendance.recent.map(row => (
              <div className="portal-row" key={`${row.lessonId}-${row.date}-${row.classId}`}>
                <strong className="portal-row-date">{row.date || '---'}</strong>
                <div className="portal-row-main">
                  <p className="portal-row-title">{row.classId || result.student.classId || '---'} · {row.caDay || '---'}</p>
                  <p className="portal-row-sub">{norm(row.note) || norm(row.content) || 'Đã ghi điểm danh'}</p>
                </div>
                <span className={`portal-badge ${statusTone(row.status)}`}>{row.status || '---'}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="portal-empty">Chưa có dữ liệu điểm danh cho học sinh này.</div>
        )}
      </section>
    </div>
  );
}
