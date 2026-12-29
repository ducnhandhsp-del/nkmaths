import React, { useMemo, useRef, useState } from 'react';
import { Copy, Download, Check, QrCode, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from './dsComponents';
import { FormModalBoundary } from './uiSystem';
import { capitalizeName, fmtVND, formatDate } from './helpers';
import { attendanceIndex, attendanceSummary, isSamePeriod, type Period } from './measures';
import { businessDay360 } from './student360';
import { profileHistory, type ProfileSource } from './studentProfileHistory';
import { studentDebt } from './financeDebtScope';
import type { Expense, Payment, Student, TeachingLog, TuitionAgreementRecord, TuitionPeriodRecord } from './types';

const HOMEWORK_PRESETS = [
  'Làm đầy đủ, chủ động',
  'Cơ bản đầy đủ, còn vài bài chưa kỹ',
  'Còn thiếu 1–2 buổi BTVN',
  'Cần nhắc thêm về BTVN ở nhà',
];

function stripVietnamese(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function periodRangeLabel(start: string, endExclusive: string): string {
  const ms = Date.parse(`${endExclusive}T00:00:00Z`);
  if (!Number.isFinite(ms)) return `${formatDate(start)} – ${formatDate(endExclusive)}`;
  const end = new Date(ms - 86_400_000).toISOString().slice(0, 10);
  return `${formatDate(start)} – ${formatDate(end)}`;
}

export function noticeAttendance(student: Student, logs: TeachingLog[], period: Period, today: string, source?: ProfileSource) {
  if (!source?.contractReady) return attendanceIndex(logs, period).byStudent.get(student.id) || attendanceSummary();
  const { sessions } = profileHistory(student.id, student.classId, logs, source, today);
  const rows = sessions.filter(row => isSamePeriod(row.date, period));
  return attendanceSummary(rows.filter(r => r.status === 'present').length, rows.filter(r => r.status === 'absent').length,
    rows.filter(r => r.status === 'excused').length);
}

export interface MonthlyNoticeModalProps {
  scoreDomain?: ProfileSource;
  open: boolean;
  onClose: () => void;
  student: Student;
  tlogs: TeachingLog[];
  payments: Payment[];
  expenses?: Expense[];
  tuitionAgreements?: TuitionAgreementRecord[];
  tuitionPeriods?: TuitionPeriodRecord[];
  centerName?: string;
  bankId?: string;
  accountNo?: string;
  accountName?: string;
}

export function MonthlyNoticeModal({
  open,
  onClose,
  student,
  scoreDomain,
  tlogs,
  payments,
  expenses = [],
  tuitionAgreements = [],
  tuitionPeriods = [],
  centerName = 'LỚP TOÁN NK',
  bankId = '',
  accountNo = '',
  accountName = '',
}: MonthlyNoticeModalProps) {
  const today = businessDay360(new Date().toISOString());
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [homework, setHomework] = useState(HOMEWORK_PRESETS[0]);
  const [note, setNote] = useState(() => (student.notes || '').trim());
  const [savingPng, setSavingPng] = useState(false);
  const [copied, setCopied] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  const [yr, mo] = month.split('-').map(Number);
  const monthLabel = `${String(mo || 1).padStart(2, '0')}/${yr || new Date().getFullYear()}`;

  const attendance = useMemo(
    () => noticeAttendance(student, tlogs, { m: mo, y: yr }, today, scoreDomain),
    [tlogs, student, mo, yr, today, scoreDomain],
  );

  const tuition = useMemo(() => studentDebt(student, {
    today, periods: tuitionPeriods, agreements: tuitionAgreements, payments, expenses,
  }), [today, student, tuitionAgreements, tuitionPeriods, payments, expenses]);

  if (!open) return null;

  const transferNote = `${student.id} ${stripVietnamese(student.name)} HP T${mo}`.slice(0, 50);
  const hasBank = Boolean(bankId.trim() && accountNo.trim());
  const qrUrl = hasBank && tuition.totalDue > 0
    ? `https://img.vietqr.io/image/${encodeURIComponent(bankId.trim())}-${encodeURIComponent(accountNo.trim())}-compact2.png?amount=${Math.round(tuition.totalDue)}&addInfo=${encodeURIComponent(transferNote)}${accountName.trim() ? `&accountName=${encodeURIComponent(accountName.trim())}` : ''}`
    : '';

  const buildZaloMessage = () => {
    const lines = [
      `[${centerName.toUpperCase()}] THÔNG BÁO THÁNG ${monthLabel}`,
      `Học sinh: ${capitalizeName(student.name)} (${student.id}${student.classId ? ` · Lớp ${student.classId}` : ''})`,
      '',
      '1. TÌNH HÌNH HỌC TẬP:',
      attendance.total > 0
        ? `- Chuyên cần: Có mặt ${attendance.present}/${attendance.total} buổi${attendance.absent ? `, Vắng ${attendance.absent} buổi` : ''}${attendance.excused ? `, Có phép ${attendance.excused} buổi` : ''}`
        : '- Chuyên cần: Chưa có buổi điểm danh trong tháng',
      homework.trim() ? `- Bài tập về nhà: ${homework.trim()}` : '',
      note.trim() ? `- Ghi chú GV: ${note.trim()}` : '',
      '',
      '2. HỌC PHÍ:',
      tuition.totalDue > 0
        ? `- Cần thu: ${fmtVND(tuition.totalDue)} (${tuition.openRows.map(r => periodRangeLabel(r.periodStart, r.periodEndExclusive)).join(', ')})`
        : '- Học phí: Đã hoàn thành các kỳ hiện tại. Cảm ơn quý phụ huynh!',
      tuition.totalDue > 0 && hasBank
        ? `- Chuyển khoản: ${bankId.trim()} · STK ${accountNo.trim()}${accountName.trim() ? ` · ${accountName.trim()}` : ''} · Nội dung: ${transferNote}`
        : '',
    ];
    return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
  };

  const handleCopyZalo = async () => {
    const text = buildZaloMessage();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    toast.success('Đã sao chép tin nhắn Zalo.');
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleSavePng = async () => {
    if (!sheetRef.current || savingPng) return;
    setSavingPng(true);
    try {
      const sheet = sheetRef.current;
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(sheet, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        logging: false,
      });
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png', 1));
      if (!blob) throw new Error('Không tạo được ảnh phiếu.');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Phieu_Thang_${month}_${student.id}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.success('Đã lưu ảnh phiếu PNG.');
    } catch {
      toast.error('Không xuất được ảnh PNG (thử lại hoặc dùng Sao chép Zalo).');
    } finally {
      setSavingPng(false);
    }
  };

  return (
    <FormModalBoundary
      label="Phiếu thông báo cuối tháng"
      onClose={onClose}
      busy={savingPng}
      style={{
        position: 'fixed', inset: 0, zIndex: 230,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 12, background: 'rgba(15,23,42,0.65)', backdropFilter: 'blur(5px)',
      }}
    >
      <div className="ltn-quick-modal" style={{ maxWidth: 'min(880px, 100%)', width: '100%', overflow: 'hidden', boxSizing: 'border-box' }}>
        <header className="ltn-quick-head">
          <div className="ltn-quick-title-row">
            <div className="ltn-quick-title">
              <div className="ltn-quick-icon"><QrCode size={18} /></div>
              <div>
                <h2>Phiếu thông báo cuối tháng</h2>
                <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                  {capitalizeName(student.name)} · {student.id}{student.classId ? ` · Lớp ${student.classId}` : ''}
                </p>
              </div>
            </div>
            <button className="ltn-quick-close" onClick={onClose} disabled={savingPng} aria-label="Đóng">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="ltn-quick-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: 14, alignItems: 'start' }}>
          {/* Left: Quick editor */}
          <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
            <div className="ltn-quick-card" style={{ display: 'grid', gap: 10 }}>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Tháng thông báo
                <input
                  type="month"
                  value={month}
                  max={today.slice(0, 7)}
                  onChange={e => e.target.value && setMonth(e.target.value)}
                  style={{ height: 36, padding: '0 10px', border: '1px solid #cbd5e1', borderRadius: 9, font: 'inherit', fontWeight: 600 }}
                />
              </label>

              <div style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>Bài tập về nhà</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {HOMEWORK_PRESETS.map(preset => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setHomework(preset)}
                      style={{
                        padding: '5px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
                        border: homework === preset ? '1px solid #4f46e5' : '1px solid #cbd5e1',
                        background: homework === preset ? '#eef2ff' : '#fff',
                        color: homework === preset ? '#4338ca' : '#475569',
                      }}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  value={homework}
                  onChange={e => setHomework(e.target.value)}
                  placeholder="Hoặc gõ nhận xét BTVN..."
                  style={{ height: 36, padding: '0 10px', border: '1px solid #cbd5e1', borderRadius: 9, font: 'inherit' }}
                />
              </div>

              <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: '#334155' }}>
                Ghi chú / Nhận xét giáo viên
                <textarea
                  rows={3}
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder="Nhận xét nhanh gửi phụ huynh (VD: Con tiếp thu tốt, cần cẩn thận hơn khi tính toán...)"
                  style={{ padding: 9, border: '1px solid #cbd5e1', borderRadius: 9, font: 'inherit', resize: 'vertical' }}
                />
              </label>
            </div>
          </div>

          {/* Right: Printable / PNG sheet preview */}
          <div
            ref={sheetRef}
            style={{
              minWidth: 0,
              maxWidth: '100%',
              boxSizing: 'border-box',
              overflowWrap: 'anywhere',
              background: '#fff',
              border: '1px solid #e2e8f0',
              borderTop: '4px solid #4f46e5',
              borderRadius: 14,
              padding: 18,
              display: 'grid',
              gap: 12,
              boxShadow: '0 6px 20px rgba(15,23,42,0.06)',
              color: '#0f172a',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, background: '#eef2ff', padding: '8px 12px', borderRadius: 9 }}>
              <strong style={{ fontSize: 13, color: '#3730a3', letterSpacing: '0.04em' }}>{centerName.toUpperCase()}</strong>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: '#4338ca' }}>THÁNG {monthLabel}</span>
            </div>

            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 850, color: '#0f172a' }}>PHIẾU THÔNG BÁO CUỐI THÁNG</h3>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: '#334155' }}>
                Học sinh: <strong>{capitalizeName(student.name)}</strong> · {student.id}{student.classId ? ` · Lớp ${student.classId}` : ''}
              </p>
            </div>

            <div style={{ display: 'grid', gap: 6, padding: 12, borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 13 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#4338ca', textTransform: 'uppercase', letterSpacing: '0.04em' }}>1. Tình hình học tập</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ color: '#64748b' }}>Chuyên cần:</span>
                <strong style={{ color: attendance.absent >= 2 ? '#be123c' : '#047857', textAlign: 'right' }}>
                  {attendance.total > 0
                    ? `Có mặt ${attendance.present}/${attendance.total} buổi${attendance.absent ? ` · Vắng ${attendance.absent}` : ''}${attendance.excused ? ` · Phép ${attendance.excused}` : ''}`
                    : 'Chưa có buổi điểm danh'}
                </strong>
              </div>
              {homework.trim() && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: '#64748b', flexShrink: 0 }}>Bài tập về nhà:</span>
                  <span style={{ fontWeight: 650, textAlign: 'right' }}>{homework.trim()}</span>
                </div>
              )}
              {note.trim() && (
                <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: 6, marginTop: 2 }}>
                  <span style={{ color: '#64748b', fontSize: 12 }}>Ghi chú GV: </span>
                  <span style={{ whiteSpace: 'pre-wrap' }}>{note.trim()}</span>
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 10, background: tuition.totalDue > 0 ? '#fffbeb' : '#ecfdf5', border: `1px solid ${tuition.totalDue > 0 ? '#fde68a' : '#a7f3d0'}`, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: tuition.totalDue > 0 ? '#b45309' : '#047857', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  2. Học phí
                </span>
                <strong style={{ fontSize: 16, color: tuition.totalDue > 0 ? '#be123c' : '#047857' }}>
                  {tuition.totalDue > 0 ? fmtVND(tuition.totalDue) : 'Đã hoàn thành'}
                </strong>
              </div>
              {tuition.openRows.length > 0 && (
                <div style={{ display: 'grid', gap: 3, fontSize: 12, color: '#475569' }}>
                  {tuition.openRows.map(r => (
                    <div key={r.periodId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span>Kỳ {periodRangeLabel(r.periodStart, r.periodEndExclusive)}</span>
                      <strong>{fmtVND(r.balance)}</strong>
                    </div>
                  ))}
                </div>
              )}
              {qrUrl && (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 4, paddingTop: 8, borderTop: '1px dashed #fcd34d' }}>
                  <img
                    src={qrUrl}
                    alt="Mã QR chuyển khoản học phí"
                    style={{ width: 116, height: 116, borderRadius: 8, background: '#fff', border: '1px solid #e2e8f0', objectFit: 'contain', flexShrink: 0 }}
                  />
                  <div style={{ fontSize: 12, color: '#334155', display: 'grid', gap: 2, minWidth: 0, flex: '1 1 160px' }}>
                    <strong>Quét mã VietQR chuyển khoản</strong>
                    <span>Ngân hàng: <b>{bankId.trim()}</b></span>
                    <span>STK: <b>{accountNo.trim()}</b></span>
                    {accountName.trim() && <span>Chủ TK: <b>{accountName.trim()}</b></span>}
                    <span>Nội dung: <b>{transferNote}</b></span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="ltn-quick-foot" style={{ flexWrap: 'wrap', gap: 8 }}>
          <Button variant="outline" intent="neutral" size="md" onClick={onClose} disabled={savingPng}>Đóng</Button>
          <Button variant="outline" intent="primary" size="md" icon={copied ? <Check size={15} /> : <Copy size={15} />} onClick={() => void handleCopyZalo()}>
            {copied ? 'Đã sao chép Zalo' : 'Sao chép tin nhắn Zalo'}
          </Button>
          <Button intent="primary" size="md" icon={<Download size={15} />} loading={savingPng} onClick={() => void handleSavePng()}>
            {savingPng ? 'Đang xuất PNG...' : 'Lưu ảnh PNG'}
          </Button>
        </div>
      </div>
    </FormModalBoundary>
  );
}
