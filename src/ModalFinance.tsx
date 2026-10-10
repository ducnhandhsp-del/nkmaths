import React, { useState, useEffect, useMemo, useRef, forwardRef } from 'react';
import toast from 'react-hot-toast';
import { receiptHistoryTitle } from './receiptHistory';
import html2canvas from 'html2canvas';
import { Save, DollarSign, Download, TrendingDown, Pencil, ReceiptText, Trash2 } from 'lucide-react';
import { fmtVND, formatDate, toInputDate, localDateStr, normalizePaymentMethod, fixVietnameseText, compareClassCode, digitsOnlyPhone, normalizeClassCode, parseDMY } from './helpers';
import { getClassTuition, getPaymentCollectorName, getPaymentTuitionPeriod, getTuitionAccountState, isConfirmedPayment, tuitionCycleIdFromOrdinal, tuitionCycleOrdinal } from './measures';
import { agreementPeriodAt, getTuitionPeriodMonth, getTuitionPeriodStatus, periodLabel } from './monthlyTuition';
import { buildTuitionAsOfReport } from './monthlyTuitionReporting';
import { Button, FilterTabs } from './dsComponents';
import { DetailModal, FormModalBoundary, ZaloMark } from './uiSystem';
import type { Student, Payment, Expense, ClassRecord, TeachingLog, FinanceAdjustment, TuitionPeriodRecord } from './types';

/* ─── Layout constants (same pattern as DiaryModal) ──────────────── */
const FS_WRAP: React.CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 200, display: 'flex',
  alignItems: 'flex-end', justifyContent: 'center',
  background: 'rgba(15,23,42,0.65)', backdropFilter: 'blur(5px)',
};
const FS_DLG: React.CSSProperties = {
  background: 'white', width: '100%', maxWidth: 900,
  maxHeight: '95dvh', borderRadius: '12px 12px 0 0',
  overflow: 'hidden', display: 'flex', flexDirection: 'column',
  boxShadow: '0 -8px 40px rgba(0,0,0,0.28)',
};

const extractStudentId = (raw: unknown) => {
  const s = String(raw || '').trim();
  const match = s.match(/^([^\s-]+)\s*-/);
  return match ? match[1].trim() : s;
};

const classIdOf = (c: ClassRecord | any) => normalizeClassCode(c);

export function initialPaymentAmount(initialPayment: any, baseTuition: number): number | string {
  if (initialPayment?.isAdditionalReceipt || initialPayment?.periodSelectionRequired) return '';
  return initialPayment?.soTien ?? baseTuition;
}

export function selectedPeriodPaymentAmount(period: any): number | string {
  const balance = Number(period?.balance ?? 0);
  if (balance <= 0) return '';
  return balance;
}

export const safeFilePart = (value: unknown, fallback: string) => {
  const normalized = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  return normalized.replace(/[<>:"/\\|?*\x00-\x1F]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80) || fallback;
};

const waitForDocumentAssets = async (node: HTMLElement) => {
  if (document.fonts?.ready) await document.fonts.ready;
  const images = Array.from(node.querySelectorAll('img'));
  await Promise.all(images.map(async image => {
    if (!image.complete || !image.naturalWidth) await new Promise<void>((resolve, reject) => {
      image.addEventListener('load', () => resolve(), { once: true });
      image.addEventListener('error', () => reject(new Error(`Không tải được ảnh ${image.alt || 'trong chứng từ'}.`)), { once: true });
    });
    if (typeof image.decode === 'function') await image.decode();
  }));
};

export const saveDocumentPng = async (node: HTMLElement | null, filename: string) => {
  if (!node) throw new Error('Không tìm thấy vùng nội dung chứng từ để tạo ảnh.');
  const previousWidth = node.style.width;
  const previousMaxWidth = node.style.maxWidth;
  const exportWidth = Number(node.dataset.financeDocumentWidth || 760);
  try {
    node.style.width = `${exportWidth}px`;
    node.style.maxWidth = 'none';
    await waitForDocumentAssets(node);
    const canvas = await html2canvas(node, { backgroundColor: '#ffffff', scale: 2, useCORS: true, logging: false, width: node.scrollWidth, height: node.scrollHeight, windowWidth: node.scrollWidth, windowHeight: node.scrollHeight });
    if (!canvas.width || !canvas.height) throw new Error('Ảnh chứng từ tạo ra không có nội dung.');
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png', 1));
    if (!blob?.size) throw new Error('Không thể tạo file PNG hợp lệ.');
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } finally {
    node.style.width = previousWidth;
    node.style.maxWidth = previousMaxWidth;
  }
};

export const FinanceDocumentTemplate = forwardRef<HTMLDivElement, { children: React.ReactNode; width?: number }>(({ children, width = 760 }, ref) => (
  <div ref={ref} data-finance-document data-finance-document-width={width} style={{ width: '100%', minWidth: 0, background: '#fff' }}>{children}</div>
));
FinanceDocumentTemplate.displayName = 'FinanceDocumentTemplate';

type FinanceDocumentRow = { label: string; value: React.ReactNode };

function FinanceDocumentModal({ kind, centerName, documentNumber, rows, amount, amountLabel, filename, saveLabel, successMessage, errorMessage, onClose }: {
  kind: 'receipt' | 'expense';
  centerName: string;
  documentNumber: string;
  rows: FinanceDocumentRow[];
  amount: number;
  amountLabel: string;
  filename: string;
  saveLabel: string;
  successMessage: string;
  errorMessage: string;
  onClose: () => void;
}) {
  const documentRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const isReceipt = kind === 'receipt';
  const saveImage = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await saveDocumentPng(documentRef.current, filename);
      toast.success(successMessage);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : errorMessage);
    } finally { setExporting(false); }
  };

  return (
    <div className="ltn-form-modal-overlay" style={FS_WRAP}>
      <div style={{ position: 'absolute', inset: 0 }} onClick={onClose} />
      <div className="ltn-finance-document-modal" style={{ position: 'relative' }}>
        <FinanceDocumentTemplate ref={documentRef} width={400}>
          <article className={`ltn-finance-document ltn-finance-document-${kind}`}>
            <header className="ltn-finance-document-header">
              <div>
                <div className="ltn-finance-document-type">
                  <span className="ltn-finance-document-icon">{isReceipt ? <DollarSign size={15}/> : <TrendingDown size={15}/>}</span>
                  <span>{isReceipt ? 'Phiếu thu' : 'Phiếu chi'}</span>
                </div>
                <h2>{centerName}</h2>
              </div>
              <div className="ltn-finance-document-number"><span>Số CT</span><strong>{documentNumber || '---'}</strong></div>
            </header>
            <div className="ltn-finance-document-body">
              <div className="ltn-finance-document-rows">
                {rows.map(item => (
                  <div className="ltn-finance-document-row" key={item.label}>
                    <span>{item.label}</span><strong>{item.value}</strong>
                  </div>
                ))}
              </div>
              <div className="ltn-finance-document-amount">
                <span>{amountLabel}</span><strong>{fmtVND(amount)}</strong>
              </div>
            </div>
          </article>
        </FinanceDocumentTemplate>
        <footer className="ltn-finance-document-actions print:hidden">
          <Button intent={isReceipt ? 'primary' : 'danger'} fullWidth size="lg" loading={exporting} icon={<Download size={15}/>} onClick={saveImage}>{exporting ? 'Đang tạo ảnh...' : saveLabel}</Button>
          <button onClick={onClose}>Đóng lại</button>
        </footer>
      </div>
    </div>
  );
}

function FinanceRecordDetailModal({ kind, title, subtitle, status, rows, amount, previewLabel, onPreview, secondaryLabel, onSecondary, correctionLabel, onCorrection, onVoid, onClose }: {
  kind: 'receipt' | 'expense';
  title: string;
  subtitle: string;
  status: 'draft' | 'confirmed' | 'voided';
  rows: FinanceDocumentRow[];
  amount: number;
  previewLabel: string;
  onPreview: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  correctionLabel?: string;
  onCorrection?: () => void;
  onVoid?: () => void;
  onClose: () => void;
}) {
  const isReceipt = kind === 'receipt';
  const statusMeta = status === 'draft'
    ? { label: 'Phiếu chưa xác nhận', color: '#b45309', background: '#fffbeb' }
    : status === 'voided'
      ? { label: 'Đã hủy', color: '#be123c', background: '#fff1f2' }
      : { label: 'Đã ghi nhận', color: '#047857', background: '#ecfdf5' };
  return (
    <DetailModal
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      status={<span className="ltn-finance-record-status" style={{ color: statusMeta.color, background: statusMeta.background }}>{statusMeta.label}</span>}
      width={680}
      panelClassName={`ltn-finance-record-detail ltn-finance-record-detail--${kind}`}
      footer={(
        <div className="ltn-finance-record-footer">
          <Button intent={isReceipt ? 'primary' : 'danger'} size="sm" icon={<ReceiptText size={15}/>} onClick={onPreview}>{previewLabel}</Button>
          {onSecondary && <Button intent="neutral" variant="outline" size="sm" icon={<Pencil size={15}/>} onClick={onSecondary}>{secondaryLabel}</Button>}
          {onCorrection && <Button intent="warning" variant="outline" size="sm" icon={<Pencil size={15}/>} onClick={onCorrection}>{correctionLabel}</Button>}
          {onVoid && <button type="button" className="ltn-finance-icon-action ltn-finance-icon-action--danger" aria-label={isReceipt ? 'Hủy phiếu thu' : 'Hủy phiếu chi'} title={isReceipt ? 'Hủy phiếu thu' : 'Hủy phiếu chi'} onClick={onVoid}><Trash2 size={16}/></button>}
          <Button intent="neutral" variant="outline" size="sm" onClick={onClose}>Đóng</Button>
        </div>
      )}
    >
      <div className="ltn-finance-record-grid">
        {rows.map(item => (
          <div className="ltn-finance-record-field" key={item.label}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </div>
        ))}
        <div className={`ltn-finance-record-amount ltn-finance-record-amount--${kind}`}>
          <span>{isReceipt ? 'Số tiền thu' : 'Số tiền chi'}</span>
          <strong>{fmtVND(amount)}</strong>
        </div>
      </div>
    </DetailModal>
  );
}

const teacherOf = (c: ClassRecord | any) =>
  fixVietnameseText(c?.['Giáo viên'] || c?.['GiÃ¡o viÃªn'] || c?.GiaoVien || c?.teacherName || '');

const monthOptions = () => Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Tháng ${i + 1}` }));
const yearOptions = (curYr: number) => [curYr - 1, curYr, curYr + 1].map(y => ({ value: String(y), label: String(y) }));

function FinanceFormShell({
  title,
  subtitle,
  icon,
  tone,
  onClose,
  children,
  footer,
  width = 680,
  busy = false,
}: {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  tone: 'income' | 'expense';
  onClose: () => void;
  children: React.ReactNode;
  footer: React.ReactNode;
  width?: number;
  busy?: boolean;
}) {
  return (
    <FormModalBoundary label={title} onClose={onClose} busy={busy} style={FS_WRAP}>
      <div className={`ltn-quick-modal ltn-finance-modal ltn-voucher-modal ${tone}`} style={{ width: `min(${width}px, calc(100vw - 40px))` }}>
        <header className="ltn-quick-head ltn-voucher-head">
          <div className="ltn-quick-title-row">
            <div className="ltn-quick-title">
              <div className="ltn-quick-icon">{icon}</div>
              <div>
                <h2>{title}</h2>
                {subtitle && <p>{subtitle}</p>}
              </div>
            </div>
            <button className="ltn-quick-close" onClick={onClose} aria-label="Đóng">×</button>
          </div>
        </header>
        <div className="ltn-quick-body">{children}</div>
        <div className="ltn-quick-foot ltn-finance-foot">{footer}</div>
      </div>
    </FormModalBoundary>
  );
}

export function PaymentFormModal({
  open,
  onClose,
  students,
  classes = [],
  teacherList = [],
  payments = [],
  tlogs = [],
  tuitionAgreements = [],
  tuitionPeriods = [],
  isSaving,
  onSave,
  baseTuition,
  editingPayment,
  initialPayment,
  canConfirm = true,
  canSave = true,
}: {
  open: boolean;
  onClose: () => void;
  students: Student[];
  classes?: ClassRecord[];
  teacherList?: string[];
  payments?: Payment[];
  tlogs?: TeachingLog[];
  tuitionAgreements?: any[];
  tuitionPeriods?: any[];
  isSaving: boolean;
  onSave: (f: any) => Promise<void>;
  baseTuition: number;
  editingPayment?: Payment | null;
  initialPayment?: any | null;
  canConfirm?: boolean;
  canSave?: boolean;
}) {
  const today = localDateStr();
  const curMo = new Date().getMonth() + 1;
  const curYr = new Date().getFullYear();
  const [form, setForm] = useState<any>({});
  const [manualPayer, setManualPayer] = useState(false);
  const [manualClass, setManualClass] = useState(false);
  const [manualCollector, setManualCollector] = useState(false);
  const initialAdditionalReceipt = Boolean(initialPayment?.isAdditionalReceipt);

  useEffect(() => {
    if (!open) return;
    if (editingPayment) {
      setForm({
        maHS: editingPayment.studentId || '',
        nguoiNop: editingPayment.payer || '',
        soTien: editingPayment.amount || baseTuition,
        method: normalizePaymentMethod(editingPayment.method || 'Chuyển khoản'),
        thangHP: (editingPayment as any).thangHP || curMo,
        namHP: (editingPayment as any).namHP || curYr,
        maLop: (editingPayment as any).maLop || '',
        nguoiThu: getPaymentCollectorName(editingPayment),
        note: editingPayment.note || '',
        date: toInputDate(editingPayment.date),
        docNum: editingPayment.docNum || '',
        tuitionCycleId: editingPayment.tuitionCycleId || '',
        tuitionPeriodId: editingPayment.tuitionPeriodId || '',
        description: editingPayment.description || '',
        periodStart: editingPayment.documentSnapshot?.periodStart || '',
        periodEndExclusive: editingPayment.documentSnapshot?.periodEndExclusive || '',
      });
      setManualPayer(!!editingPayment.payer);
      setManualClass(!!(editingPayment as any).maLop);
      setManualCollector(!!getPaymentCollectorName(editingPayment));
    } else {
      setForm({
        method: normalizePaymentMethod(initialPayment?.method || 'Chuyển khoản'),
        date: initialPayment?.date ? toInputDate(initialPayment.date) : today,
        soTien: initialPaymentAmount(initialPayment, baseTuition),
        thangHP: initialPayment?.thangHP || curMo,
        namHP: initialPayment?.namHP || curYr,
        maHS: initialPayment?.maHS || '',
        maLop: initialPayment?.maLop || '',
        nguoiThu: initialPayment?.nguoiThu || '',
        nguoiNop: initialPayment?.nguoiNop || '',
        note: initialPayment?.note || '',
        // Keep the receipt identity across retries, including unknown commit outcomes.
        docNum: initialPayment?.docNum || `PT-${today.replace(/-/g, '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        tuitionCycleId: initialPayment?.tuitionCycleId || '',
        tuitionPeriodId: initialPayment?.tuitionPeriodId || '',
        periodStart: initialPayment?.periodStart || '',
        periodEndExclusive: initialPayment?.periodEndExclusive || '',
        periodLabel: initialPayment?.periodLabel || '',
        remainingAmount: initialPayment?.remainingAmount,
        additionalReceipt: initialAdditionalReceipt,
        periodSelectionRequired: Boolean(initialPayment?.periodSelectionRequired),
      });
      setManualPayer(!!initialPayment?.nguoiNop);
      setManualClass(!!initialPayment?.maLop);
      setManualCollector(!!initialPayment?.nguoiThu);
    }
  }, [open, editingPayment, initialPayment, initialAdditionalReceipt, baseTuition, today, curMo, curYr]);

  const update = (key: string, value: any) => {
    setForm((prev: any) => ({ ...prev, [key]: value }));
    if (key === 'maHS') {
      setManualPayer(false);
      setManualClass(false);
      setManualCollector(false);
    }
    if (key === 'nguoiNop') setManualPayer(true);
    if (key === 'maLop') {
      setManualClass(true);
      setManualCollector(false);
    }
    if (key === 'nguoiThu') setManualCollector(true);
  };

  const rawStudentId = extractStudentId(form.maHS);
  const selectedStudent = students.find(s => s.id === rawStudentId);
  const selectedClass = classes.find(c => classIdOf(c) === String(form.maLop || selectedStudent?.classId || '').trim());
  const selectedAccount = useMemo(() => (
    selectedStudent
      ? getTuitionAccountState({ student: selectedStudent, classes, payments, tlogs, baseTuition })
      : null
  ), [baseTuition, classes, payments, selectedStudent, tlogs]);
  const studentPeriods = useMemo(() => tuitionPeriods
    .filter(item => String(item.studentId || '') === String(selectedStudent?.id || ''))
    .filter(item => String(item.status || '') !== 'cancelled')
    .sort((a, b) => String(a.periodStart || '').localeCompare(String(b.periodStart || ''))), [selectedStudent?.id, tuitionPeriods]);
  const selectableStudentPeriods = useMemo(() => studentPeriods.filter(period => {
    const isCurrentEditPeriod = Boolean(editingPayment?.tuitionPeriodId) && String(editingPayment?.tuitionPeriodId) === String(period.id);
    return isCurrentEditPeriod || (getTuitionPeriodStatus(period) !== 'paid' && Number(period.balance ?? 0) > 0);
  }), [editingPayment?.tuitionPeriodId, studentPeriods]);
  const studentHasMonthlyRecords = tuitionPeriods.some(item => String(item.studentId || '') === String(selectedStudent?.id || ''));
  const monthlyModelAvailable = editingPayment ? Boolean(editingPayment.tuitionPeriodId) : studentHasMonthlyRecords || Boolean(form.tuitionPeriodId || (form.agreementId && form.periodStart));
  const classTuition = getClassTuition(selectedClass, baseTuition);
  const intendedCycle = useMemo(() => {
    if (!selectedAccount || selectedAccount.target <= 0) return null;
    if (editingPayment) {
      const cycleIndex = Number(editingPayment.tuitionCycleOrdinal) || tuitionCycleOrdinal(editingPayment.tuitionCycleId) || 0;
      const cycle = selectedAccount.cycles.find(item => item.cycleIndex === cycleIndex);
      if (!cycleIndex) return null;
      return cycle || {
        cycleId: tuitionCycleIdFromOrdinal(cycleIndex),
        cycleIndex,
        done: 0,
        target: selectedAccount.target,
        startAttendanceIndex: (cycleIndex - 1) * selectedAccount.target + 1,
        endAttendanceIndex: cycleIndex * selectedAccount.target,
      };
    }
    if (!editingPayment && Number(initialPayment?.cycleIndex) > 0) {
      const cycleIndex = Number(initialPayment.cycleIndex);
      return {
        cycleId: String(initialPayment.tuitionCycleId || tuitionCycleIdFromOrdinal(cycleIndex)),
        cycleIndex,
        done: Number(initialPayment.cycleDone) || 0,
        target: Number(initialPayment.cycleTarget) || selectedAccount.target,
        startAttendanceIndex: Number(initialPayment.cycleStartAttendanceIndex) || 1,
        endAttendanceIndex: Number(initialPayment.cycleEndAttendanceIndex) || selectedAccount.target,
      };
    }
    const unpaid = selectedAccount.cycles.find(cycle => !cycle.paid);
    const cycleIndex = unpaid?.cycleIndex || selectedAccount.paidCycleCount + 1;
    const done = cycleIndex === selectedAccount.currentCycle.cycleIndex ? selectedAccount.currentCycle.done : 0;
    return {
      cycleId: unpaid?.cycleId || tuitionCycleIdFromOrdinal(cycleIndex),
      cycleIndex,
      done,
      target: selectedAccount.target,
      startAttendanceIndex: (cycleIndex - 1) * selectedAccount.target + 1,
      endAttendanceIndex: cycleIndex * selectedAccount.target,
    };
  }, [editingPayment, initialPayment, selectedAccount]);

  useEffect(() => {
    if (!open || monthlyModelAvailable || !intendedCycle?.cycleId) return;
    setForm((prev: any) => prev.tuitionCycleId === intendedCycle.cycleId
      ? prev
      : { ...prev, tuitionCycleId: intendedCycle.cycleId });
  }, [intendedCycle?.cycleId, monthlyModelAvailable, open]);

  useEffect(() => {
    if (!open || !selectedStudent || editingPayment?.status === 'confirmed') return;
    const nextPayer = selectedStudent.parentName?.trim() || selectedStudent.name?.trim() || '';
    const nextClass = selectedStudent.classId || '';
    const nextCollector = teacherOf(selectedClass) || selectedStudent.teacher || '';
    setForm((prev: any) => ({
      ...prev,
      ...(!manualPayer && nextPayer ? { nguoiNop: nextPayer } : {}),
      ...(!manualClass && nextClass ? { maLop: nextClass } : {}),
      ...(!manualCollector && nextCollector ? { nguoiThu: nextCollector } : {}),
    }));
  }, [open, selectedStudent, selectedClass, manualPayer, manualClass, manualCollector, editingPayment]);

  useEffect(() => {
    if (!open || editingPayment || !selectedStudent || form.tuitionPeriodId || initialPayment?.tuitionPeriodId || initialPayment?.periodSelectionRequired) return;
    // A monthly student must stay on the monthly path even when every period is
    // already paid.  The operator can then choose the exact historical period.
    const openPeriods = studentPeriods
      .filter(item => ['unpaid', 'partial', 'overdue', 'reviewRequired'].includes(getTuitionPeriodStatus(item)))
      .filter(item => Number(item.balance ?? 0) > 0);
    const preferred = openPeriods[0];
    if (preferred) {
      const periodMonth = getTuitionPeriodMonth(preferred);
      setForm(prev => ({
        ...prev,
        agreementId: preferred.agreementId || prev.agreementId || '',
        periodStart: preferred.periodStart || '',
        periodEndExclusive: preferred.periodEndExclusive || '',
        periodLabel: periodLabel(preferred),
        tuitionPeriodId: preferred.id,
        ...(periodMonth ? { thangHP: periodMonth.m, namHP: periodMonth.y } : {}),
        remainingAmount: Number(preferred.balance ?? 0),
        ...(!prev.soTien || Number(prev.soTien) === baseTuition ? { soTien: Number(preferred.balance || preferred.amountDue || 0) } : {}),
      }));
      return;
    }
    if (studentPeriods.length > 0 || studentHasMonthlyRecords) return;
    const serviceDate = String(today).slice(0, 10);
    const agreement = tuitionAgreements
      .filter(item => String(item.studentId || '') === selectedStudent.id && String(item.status || 'active') === 'active')
      .filter(item => String(item.effectiveFrom || '') <= serviceDate)
      .filter(item => !item.effectiveUntil || String(item.effectiveUntil) > serviceDate)
      .sort((a, b) => String(b.effectiveFrom || '').localeCompare(String(a.effectiveFrom || '')))[0];
    if (!agreement) return;
    const bounds = agreementPeriodAt(agreement, serviceDate);
    if (!bounds) return;
    const existing = tuitionPeriods.find(item => item.studentId === selectedStudent.id && item.periodStart === bounds.start);
    const lastServiceDate = new Date(`${bounds.endExclusive}T00:00:00Z`);
    lastServiceDate.setUTCDate(lastServiceDate.getUTCDate() - 1);
    const generatedPeriodLabel = `${bounds.start.split('-').reverse().join('/')}–${lastServiceDate.toISOString().slice(0, 10).split('-').reverse().join('/')}`;
    if (form.agreementId === agreement.id && form.periodStart === bounds.start && (!existing?.id || form.tuitionPeriodId === existing.id)) return;
    setForm((prev: any) => ({
      ...prev,
      agreementId: agreement.id,
      periodStart: bounds.start,
      periodEndExclusive: bounds.endExclusive,
      periodLabel: generatedPeriodLabel,
      ...(existing?.id ? { tuitionPeriodId: existing.id } : {}),
      ...(!prev.soTien || Number(prev.soTien) === baseTuition ? { soTien: Number(existing?.amountDue || agreement.amount || 0) } : {}),
    }));
  }, [baseTuition, editingPayment, form.date, form.tuitionPeriodId, initialPayment?.periodSelectionRequired, initialPayment?.tuitionPeriodId, open, selectedStudent, studentHasMonthlyRecords, studentPeriods, today, tuitionAgreements]);

  useEffect(() => {
    if (!open || editingPayment || monthlyModelAvailable || initialAdditionalReceipt || initialPayment?.periodSelectionRequired || form.additionalReceipt || !selectedStudent || !classTuition) return;
    setForm((prev: any) => Number(prev.soTien) === baseTuition || !prev.soTien
      ? { ...prev, soTien: classTuition }
      : prev);
  }, [baseTuition, classTuition, editingPayment, form.additionalReceipt, initialAdditionalReceipt, initialPayment?.periodSelectionRequired, monthlyModelAvailable, open, selectedStudent]);

  if (!open) return null;

  const selectableStudents = students
    .filter(s => (s as any).legacyTombstone !== true)
    .sort((a, b) => compareClassCode(a.classId, b.classId) || a.name.localeCompare(b.name, 'vi'));
  const collectorOptions = Array.from(new Set([
    // Preserve a historical collector even when no longer in the teacher roster.
    String(form.nguoiThu ?? '').trim(),
    ...[
      ...teacherList,
      ...classes.map(c => teacherOf(c)).filter(Boolean),
      ...students.map(s => String(s.teacher || '').trim()).filter(Boolean),
    ].map(fixVietnameseText).map(name => name.trim()),
  ].filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'vi'));
  const tuitionPeriodValue = form.thangHP && form.namHP ? `${Number(form.thangHP)}/${Number(form.namHP)}` : '';
  const monthlyPeriod = monthlyModelAvailable;
  const tuitionPeriodOptions = yearOptions(curYr).flatMap(year =>
    monthOptions().map(month => ({
      value: `${month.value}/${year.value}`,
      label: `T${month.value}/${year.value}`,
    })),
  );

  const submit = async () => {
    if (!canSave) { toast.error('Chưa sẵn sàng ghi nhận phiếu. Vui lòng kiểm tra kết nối và quyền thao tác.'); return; }
    const maHS = rawStudentId;
    if (!maHS) { toast.error('Vui lòng nhập mã học sinh'); return; }
    if (!editingPayment && !monthlyPeriod) { toast.error('Chưa có kỳ học phí tháng hợp lệ. Vui lòng kiểm tra thỏa thuận và kỳ của học sinh.'); return; }
    if (!form.date) { toast.error('Vui lòng chọn ngày thu'); return; }
    if (!form.soTien || Number(form.soTien) <= 0) { toast.error('Số tiền không hợp lệ'); return; }
    if (monthlyPeriod && !form.tuitionPeriodId) { toast.error('Vui lòng chọn kỳ học phí cụ thể'); return; }
    if (!monthlyPeriod && !form.thangHP) { toast.error('Vui lòng chọn tháng học phí'); return; }
    if (!monthlyPeriod && editingPayment?.status !== 'confirmed' && (!intendedCycle?.cycleId || !form.tuitionCycleId)) { toast.error('Chưa xác định được chu kỳ học phí hợp lệ'); return; }
    if (!monthlyPeriod && editingPayment?.status !== 'confirmed' && form.tuitionCycleId !== intendedCycle?.cycleId) { toast.error('Chu kỳ học phí đã thay đổi. Vui lòng mở lại form.'); return; }
    if (!editingPayment && Number(initialPayment?.cycleIndex) > 0) {
      const liveCycle = selectedAccount?.oldestUnpaidCollectibleCycle || selectedAccount?.currentCycle;
      if (!liveCycle || liveCycle.cycleIndex !== Number(initialPayment.cycleIndex)) {
        toast.error('Chu kỳ công nợ đã thay đổi. Vui lòng đóng form và mở lại từ danh sách công nợ.');
        return;
      }
    }
    const maLop = String(form.maLop || selectedStudent?.classId || '').trim();
    const nguoiThu = editingPayment?.status === 'confirmed' ? String(form.nguoiThu ?? '').trim() : String(form.nguoiThu || selectedStudent?.teacher || teacherOf(selectedClass) || '').trim();
    try {
      await onSave({ ...form, maHS, maLop, MaLop: maLop, classId: maLop, ...(monthlyPeriod || editingPayment?.status === 'confirmed' ? {} : { tuitionCycleId: intendedCycle!.cycleId }), nguoiThu, collector: nguoiThu });
      onClose();
    } catch {
      // Domain layer đã hiển thị lỗi; giữ modal và dữ liệu để người dùng thử lại.
    }
  };

  return (
    <FinanceFormShell
      title={editingPayment ? 'Sửa phiếu thu' : 'Phiếu thu'}
      icon={<DollarSign size={18} />}
      tone="income"
      onClose={onClose}
      busy={isSaving}
      width={700}
      footer={(
        <>
          <Button variant="outline" intent="neutral" onClick={onClose}>Hủy</Button>
          <Button intent={editingPayment ? 'primary' : 'success'} loading={isSaving} disabled={!canSave} icon={<Save size={14} />} onClick={submit}>
            {isSaving ? 'Đang lưu...' : 'Lưu'}
          </Button>
        </>
      )}
    >
      <section className="ltn-quick-card">
        {monthlyPeriod && <div style={{ padding: '10px 12px', marginBottom: 12, borderRadius: 12, border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1e3a8a', fontSize: 13 }}>
          <strong>Kỳ học phí: {form.periodLabel || `${form.periodStart} – ${form.periodEndExclusive}`}</strong><br />Còn phải thu: {fmtVND(Number(form.remainingAmount || 0))}. Ngày thu được ghi riêng trên biên lai.
        </div>}
        {!editingPayment && !monthlyPeriod && intendedCycle && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, padding: '10px 12px', marginBottom: 12, borderRadius: 12, border: '1px solid #c7d2fe', background: '#eef2ff' }}>
            <div><span style={{ display: 'block', color: '#64748b', fontSize: 10, fontWeight: 900, textTransform: 'uppercase' }}>Thanh toán</span><strong style={{ color: '#3730a3', fontSize: 13 }}>{intendedCycle.cycleIndex > selectedAccount.currentCycle.cycleIndex ? 'Thu trước ' : ''}Chu kỳ {intendedCycle.cycleIndex}</strong></div>
            <div><span style={{ display: 'block', color: '#64748b', fontSize: 10, fontWeight: 900, textTransform: 'uppercase' }}>Phạm vi</span><strong style={{ color: '#3730a3', fontSize: 13 }}>Buổi {intendedCycle.startAttendanceIndex}–{intendedCycle.endAttendanceIndex}</strong></div>
            <div><span style={{ display: 'block', color: '#64748b', fontSize: 10, fontWeight: 900, textTransform: 'uppercase' }}>Tiến độ</span><strong style={{ color: '#3730a3', fontSize: 13 }}>{intendedCycle.done}/{intendedCycle.target} buổi</strong></div>
          </div>
        )}
        {!editingPayment && !monthlyPeriod && intendedCycle && intendedCycle.done < Math.ceil(intendedCycle.target / 2) && (
          <div style={{ margin: '-4px 0 12px', padding: '9px 12px', borderRadius: 10, border: '1px solid #fde68a', background: '#fffbeb', color: '#92400e', fontSize: 12, lineHeight: 1.45 }}>
            Học sinh chưa tới mốc nhắc thu {Math.ceil(intendedCycle.target / 2)}/{intendedCycle.target} buổi. Bạn vẫn có thể thu trước và ghi nhận phiếu bình thường.
          </div>
        )}
        <div className="ltn-grid-12">
          <div className="ltn-quick-field span-4">
            <label>Mã học sinh</label>
            <input value={form.maHS || ''} onChange={e => update('maHS', extractStudentId(e.target.value))} placeholder="HS001" list="payment-students" autoComplete="off" readOnly={!!editingPayment || monthlyPeriod} />
            <datalist id="payment-students">
              {selectableStudents.map(s => <option key={s.id} value={`${s.id} - ${s.name}${s.status === 'inactive' ? ' · đã nghỉ' : ''}`} />)}
            </datalist>
          </div>
          <div className="ltn-quick-field span-4">
            <label>Tên học sinh</label>
            <input value={selectedStudent?.name || ''} readOnly placeholder="Tự điền theo mã HS" />
          </div>
          {monthlyPeriod && <div className="ltn-quick-field span-4">
            <label>Kỳ học phí</label>
            <select value={form.tuitionPeriodId || ''} onChange={e => {
              const period = selectableStudentPeriods.find(item => String(item.id) === e.target.value);
              if (!period) {
                update('tuitionPeriodId', '');
                return;
              }
              const oldPeriod = studentPeriods.find(item => String(item.id) === String(form.tuitionPeriodId));
              const previousDefault = oldPeriod ? `Học phí kỳ ${periodLabel(oldPeriod)}` : '';
              setForm(prev => ({
                ...prev,
                tuitionPeriodId: period.id,
                agreementId: period.agreementId || '',
                periodStart: period.periodStart || '',
                periodEndExclusive: period.periodEndExclusive || '',
                periodLabel: periodLabel(period),
                ...(getTuitionPeriodMonth(period) ? { thangHP: getTuitionPeriodMonth(period)!.m, namHP: getTuitionPeriodMonth(period)!.y } : {}),
                remainingAmount: Number(period.balance ?? 0),
                additionalReceipt: Number(period.balance ?? 0) <= 0,
                soTien: editingPayment ? prev.soTien : selectedPeriodPaymentAmount(period),
                ...(editingPayment && (!prev.description || prev.description === previousDefault) ? { description: `Học phí kỳ ${periodLabel(period)}` } : {}),
              }));
            }}>
              <option value="">Chọn kỳ học phí</option>
                {selectableStudentPeriods.map(period => {
                  const label = periodLabel(period);
                  const compact = label.replace(/^(\d{2}\/\d{2})\/(\d{4})([–—-])(\d{2}\/\d{2})\/\2$/, '$1$3$4/$2');
                  return <option key={period.id} value={period.id}>{compact}</option>;
                })}
            </select>
            <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontSize: 11, lineHeight: 1.35 }}>
              Chọn đúng kỳ học phí; ngày thu và số tiền có thể khác kỳ.
            </span>
          </div>}
          {!monthlyPeriod && <div className="ltn-quick-field span-4">
            <label>Kỳ học phí</label>
            <select disabled={Boolean(editingPayment?.status === 'confirmed')} value={tuitionPeriodValue} onChange={e => {
              const [m, y] = e.target.value.split('/').map(Number);
              update('thangHP', m);
              update('namHP', y);
            }}>
              {tuitionPeriodOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <span style={{ display: 'block', marginTop: 4, color: '#64748b', fontSize: 11, lineHeight: 1.35 }}>
              Kỳ học phí độc lập với ngày thu; thu bù T6/T7 trong tháng 8 thì chọn đúng T6/T7 ở đây.
            </span>
          </div>}
          <div className="ltn-quick-field span-4">
            <label>Số tiền</label>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              value={form.soTien ?? ''}
              onChange={e => update('soTien', e.target.value)}
              placeholder="0"
            />
          </div>
          <div className="ltn-quick-field span-4">
            <label>Hình thức</label>
            <select value={normalizePaymentMethod(form.method || 'Chuyển khoản')} onChange={e => update('method', e.target.value)}>
              <option value="Chuyển khoản">Chuyển khoản</option>
              <option value="Tiền mặt">Tiền mặt</option>
            </select>
          </div>
          <div className="ltn-quick-field span-4"><label>Ngày thu</label><input type="date" value={form.date || ''} onChange={e => update('date', e.target.value)} /></div>
          <div className="ltn-quick-field span-4"><label>Người nộp</label><input value={form.nguoiNop || ''} onChange={e => update('nguoiNop', e.target.value)} placeholder="Phụ huynh / học sinh" /></div>
          <div className="ltn-quick-field span-4">
            <label>Người thu</label>
            <select value={form.nguoiThu || ''} onChange={e => update('nguoiThu', e.target.value)}>
              <option value="">Tự động theo lớp</option>
              {collectorOptions.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
          <div className="ltn-quick-field span-4 compact-note"><label>Ghi chú</label><textarea value={form.note || ''} onChange={e => update('note', e.target.value)} rows={1} placeholder="Đóng trễ, đóng bù..." /></div>
          {editingPayment?.status === 'confirmed' && <div className="ltn-quick-field full"><label>Nội dung thu</label><textarea value={form.description || ''} onChange={e => update('description', e.target.value)} rows={2} /></div>}
        </div>
      </section>
    </FinanceFormShell>
  );
}

/* ══════════════════════════════════════════════════════════════════
   FABModal – Form thu/chi, thiết kế chuẩn DiaryModal
══════════════════════════════════════════════════════════════════ */
export function ExpenseFormModal({
  open,
  onClose,
  expenses = [],
  isSaving,
  onSave,
  editingExpense,
  canConfirm = true,
  canSave = true,
}: {
  open: boolean;
  onClose: () => void;
  expenses?: Expense[];
  isSaving: boolean;
  onSave: (f: any) => Promise<void>;
  editingExpense?: Expense | null;
  canConfirm?: boolean;
  canSave?: boolean;
}) {
  const today = localDateStr();
  const [form, setForm] = useState<any>({});
  const [manualSpender, setManualSpender] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingExpense) {
      setForm({
        description: editingExpense.description || '',
        amount: editingExpense.amount || '',
        category: editingExpense.category || '',
        spender: editingExpense.spender || '',
        date: toInputDate(editingExpense.date),
        docNum: editingExpense.docNum || '',
        note: editingExpense.note || '',
        method: editingExpense.method || '',
      });
      setManualSpender(!!editingExpense.spender);
    } else {
      setForm({ date: today, category: '', amount: '', spender: '', description: '', docNum: `PC-${today.replace(/-/g, '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}` });
      setManualSpender(false);
    }
  }, [open, editingExpense, today]);

  const update = (key: string, value: any) => {
    setForm((prev: any) => ({ ...prev, [key]: value }));
    if (key === 'category') setManualSpender(false);
    if (key === 'spender') setManualSpender(true);
  };
  const categoryOptions = Array.from(new Set(['Vận hành', 'In ấn', 'Trang thiết bị', 'Lương', 'Khác', ...expenses.map(e => e.category).filter(Boolean)])).sort((a, b) => a.localeCompare(b, 'vi'));
  const spenderOptions = Array.from(new Set(expenses.map(e => e.spender).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'vi'));
  const suggestedSpender = form.category
    ? expenses.find(e => e.category === form.category && e.spender)?.spender || ''
    : '';

  useEffect(() => {
    if (!open || manualSpender || form.spender || !suggestedSpender) return;
    setForm((prev: any) => ({ ...prev, spender: suggestedSpender }));
  }, [open, manualSpender, form.spender, suggestedSpender]);

  if (!open) return null;

  const submit = async () => {
    if (!canSave) { toast.error('Chưa sẵn sàng ghi nhận phiếu. Vui lòng kiểm tra kết nối và quyền thao tác.'); return; }
    if (!form.description?.trim()) { toast.error('Vui lòng nhập nội dung chi'); return; }
    if (!form.amount || Number(form.amount) <= 0) { toast.error('Số tiền không hợp lệ'); return; }
    if (!form.date) { toast.error('Vui lòng chọn ngày chi'); return; }
    try {
      await onSave(form);
      onClose();
    } catch {
      // Domain layer đã hiển thị lỗi; giữ modal và dữ liệu để người dùng thử lại.
    }
  };

  return (
    <FinanceFormShell
      title={editingExpense ? 'Sửa phiếu chi' : 'Phiếu chi'}
      icon={<TrendingDown size={18} />}
      tone="expense"
      onClose={onClose}
      busy={isSaving}
      width={640}
      footer={(
        <>
          <Button variant="outline" intent="neutral" onClick={onClose}>Hủy</Button>
          <Button intent={editingExpense ? 'primary' : 'danger'} loading={isSaving} disabled={!canSave} icon={<Save size={14} />} onClick={submit}>
            {isSaving ? 'Đang lưu...' : 'Lưu'}
          </Button>
        </>
      )}
    >
      <section className="ltn-quick-card">
        <div className="ltn-quick-grid">
          <div className="ltn-quick-field"><label>Ngày chi</label><input type="date" value={form.date || ''} onChange={e => update('date', e.target.value)} /></div>
          <div className="ltn-quick-field"><label>Số tiền</label><input type="number" value={form.amount || ''} onChange={e => update('amount', e.target.value)} placeholder="0" /></div>
          <div className="ltn-quick-field">
            <label>Hạng mục</label>
            <input value={form.category || ''} onChange={e => update('category', e.target.value)} list="expense-categories" placeholder="Nhập hoặc chọn" />
            <datalist id="expense-categories">{categoryOptions.map(item => <option key={item} value={item} />)}</datalist>
          </div>
          <div className="ltn-quick-field">
            <label>Người chi</label>
            <input value={form.spender || ''} onChange={e => update('spender', e.target.value)} list="expense-spenders" placeholder="Tên người chi" />
            <datalist id="expense-spenders">{spenderOptions.map(item => <option key={item} value={item} />)}</datalist>
          </div>
          <div className="ltn-quick-field full"><label>Nội dung chi</label><textarea value={form.description || ''} onChange={e => update('description', e.target.value)} rows={3} placeholder="VD: In đề kiểm tra, mua bút, trả lương..." /></div>
          <div className="ltn-quick-field"><label>Hình thức</label><select value={form.method || ''} onChange={e => update('method', e.target.value)}><option value="">Chưa ghi nhận</option><option value="cash">Tiền mặt</option><option value="bank">Chuyển khoản</option></select></div>
          <div className="ltn-quick-field"><label>Ghi chú</label><input value={form.note || ''} onChange={e => update('note', e.target.value)} /></div>
        </div>
      </section>
    </FinanceFormShell>
  );
}

export function FinanceAdjustmentModal({
  open,
  payment,
  student,
  monthlyPeriod = false,
  classes = [],
  isSaving,
  adjustments = [],
  canReverse = false,
  onClose,
  onSave,
  onReverse,
}: {
  open: boolean;
  payment: Payment | null;
  student?: Student;
  monthlyPeriod?: boolean;
  classes?: ClassRecord[];
  isSaving: boolean;
  adjustments?: FinanceAdjustment[];
  canReverse?: boolean;
  onClose: () => void;
  onSave: (form: any) => Promise<void>;
  onReverse?: (form: any) => Promise<void>;
}) {
  const [form, setForm] = useState<any>({});
  const [reverseForm, setReverseForm] = useState<any>(null);
  useEffect(() => {
    if (!open || !payment) return;
    setForm({
      type: monthlyPeriod ? 'refund' : 'cycle_transfer',
      targetClassId: student?.classId || '',
      direction: 'increase',
      amount: '',
      effectiveDate: localDateStr(),
      reason: '',
    });
    setReverseForm(null);
  }, [open, payment, student?.classId, monthlyPeriod]);
  if (!open || !payment) return null;
  const update = (key: string, value: any) => setForm((previous: any) => ({ ...previous, [key]: value }));
  const history = adjustments.filter(item => item.paymentId === payment.id).slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || b.id.localeCompare(a.id));
  const reversedIds = new Set(history.filter(item => item.type === 'reversal').map(item => item.reversesAdjustmentId || ''));
  const activeRefundAmount = history.filter(item => item.type === 'refund' && !reversedIds.has(item.id)).reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const refundableAmount = Math.max(0, Number(payment.amount || 0) - Number(payment.refundedAmount || 0) - activeRefundAmount);
  const latestActiveId = history.find(item => item.type !== 'reversal' && !reversedIds.has(item.id))?.id;
  const adjustmentLabel = (item: FinanceAdjustment) => item.type === 'cycle_transfer' ? 'Chuyển khoản thu' : item.type === 'fee_adjustment' ? 'Điều chỉnh học phí' : item.type === 'refund' ? 'Hoàn tiền' : `Đảo ${item.originalType === 'cycle_transfer' ? 'chuyển khoản thu' : item.originalType === 'fee_adjustment' ? 'điều chỉnh học phí' : 'hoàn tiền'}`;
  const submit = async () => {
    if (!form.effectiveDate) { toast.error('Vui lòng chọn ngày hiệu lực'); return; }
    if (!String(form.reason || '').trim()) { toast.error('Vui lòng nhập lý do điều chỉnh'); return; }
    if (form.type === 'cycle_transfer' && !form.targetClassId) { toast.error('Vui lòng chọn lớp đích'); return; }
    if (form.type !== 'cycle_transfer' && (!Number.isSafeInteger(Number(form.amount)) || Number(form.amount) <= 0)) { toast.error('Số tiền điều chỉnh không hợp lệ'); return; }
    if (form.type === 'refund' && Number(form.amount) > refundableAmount) { toast.error('Số tiền hoàn vượt quá số tiền còn có thể hoàn'); return; }
    try {
      await onSave({ ...form, paymentId: payment.id });
      onClose();
    } catch {
      // Domain layer keeps the modal open and shows the server validation error.
    }
  };
  const submitReverse = async () => {
    if (!reverseForm || !onReverse) return;
    if (!String(reverseForm.reason || '').trim()) { toast.error('Vui lòng nhập lý do đảo điều chỉnh'); return; }
    try {
      await onReverse(reverseForm);
      setReverseForm(null);
    } catch {
      // Keep the form visible so the owner can correct the server validation issue.
    }
  };
  return (
    <FinanceFormShell
      title="Điều chỉnh phiếu thu"
      icon={<DollarSign size={18} />}
      tone="income"
      onClose={onClose}
      busy={isSaving}
      width={640}
      footer={(
        <>
          <Button variant="outline" intent="neutral" onClick={onClose}>Hủy</Button>
          <Button intent="primary" loading={isSaving} icon={<Save size={14} />} onClick={submit}>Xác nhận điều chỉnh</Button>
        </>
      )}
    >
      <section className="ltn-quick-card">
        <div style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 13, color: '#475569' }}>
          Phiếu <strong>{payment.docNum || payment.id}</strong> · {payment.studentName} · {fmtVND(payment.amount)}. Phiếu gốc không bị sửa; hệ thống sẽ tạo một chứng từ điều chỉnh mới.
        </div>
        <div className="ltn-quick-grid">
          <div className="ltn-quick-field span-6">
            <label>Loại điều chỉnh</label>
            <select value={form.type || 'cycle_transfer'} onChange={event => update('type', event.target.value)}>
              {!monthlyPeriod && <option value="cycle_transfer">Chuyển khoản thu sang lớp/kỳ khác</option>}
              {!monthlyPeriod && <option value="fee_adjustment">Điều chỉnh mức học phí</option>}
              <option value="refund">Hoàn tiền</option>
            </select>
          </div>
          <div className="ltn-quick-field span-6"><label>Ngày hiệu lực</label><input type="date" value={form.effectiveDate || ''} onChange={event => update('effectiveDate', event.target.value)} /></div>
          {form.type === 'cycle_transfer' && (
            <div className="ltn-quick-field full">
              <label>Lớp đích</label>
              <select value={form.targetClassId || ''} onChange={event => update('targetClassId', event.target.value)}>
                <option value="">Chọn lớp hiện tại của học sinh</option>
                {classes.filter(item => item.status !== 'inactive').map(item => {
                  const classId = normalizeClassCode(item);
                  return <option key={classId} value={classId}>{fixVietnameseText((item as any).TenLop || (item as any).name || classId)}</option>;
                })}
              </select>
            </div>
          )}
          {form.type === 'fee_adjustment' && (
            <>
              <div className="ltn-quick-field span-6"><label>Chiều điều chỉnh</label><select value={form.direction || 'increase'} onChange={event => update('direction', event.target.value)}><option value="increase">Tăng phí</option><option value="decrease">Giảm phí</option></select></div>
              <div className="ltn-quick-field span-6"><label>Số tiền điều chỉnh</label><input type="number" min="1" value={form.amount || ''} onChange={event => update('amount', event.target.value)} /></div>
            </>
          )}
          {form.type === 'refund' && (
            <div className="ltn-quick-field full"><label>Số tiền hoàn · tối đa {fmtVND(refundableAmount)}</label><input type="number" min="1" max={refundableAmount} value={form.amount || ''} onChange={event => update('amount', event.target.value)} /></div>
          )}
          <div className="ltn-quick-field full"><label>Lý do</label><textarea rows={3} value={form.reason || ''} onChange={event => update('reason', event.target.value)} placeholder="Ghi rõ căn cứ chuyển lớp, đổi mức phí hoặc hoàn tiền" /></div>
        </div>
      </section>
      <section className="ltn-quick-card" style={{ marginTop: 14 }}>
        <div style={{ fontWeight: 900, marginBottom: 10 }}>Lịch sử điều chỉnh ({history.length})</div>
        {!history.length && <div style={{ color: '#64748b', fontSize: 13 }}>Chưa có chứng từ điều chỉnh.</div>}
        <div style={{ display: 'grid', gap: 8 }}>
          {history.map(item => {
            const isReversed = item.type !== 'reversal' && reversedIds.has(item.id);
            return (
              <div key={item.id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px', background: isReversed ? '#f8fafc' : '#fff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontWeight: 800 }}>{adjustmentLabel(item)} · {item.adjustmentNumber || item.id}</div>
                    <div style={{ color: '#64748b', fontSize: 12, marginTop: 3 }}>{formatDate(item.effectiveDate)} · {item.createdBy || 'Hệ thống'}{isReversed ? ' · Đã đảo' : ''}</div>
                    <div style={{ fontSize: 13, marginTop: 5 }}>{item.reason}</div>
                    {item.type !== 'cycle_transfer' && <div style={{ fontWeight: 800, marginTop: 4 }}>{fmtVND(Math.abs(Number(item.amount || item.signedAmount || 0)))}</div>}
                  </div>
                  {canReverse && item.id === latestActiveId && !reverseForm && (
                    <Button variant="outline" intent="danger" size="sm" onClick={() => setReverseForm({ adjustmentId: item.id, effectiveDate: localDateStr(), reason: '' })}>Đảo</Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {reverseForm && (
          <div style={{ marginTop: 12, padding: 12, borderRadius: 10, border: '1px solid #fecaca', background: '#fff7f7' }}>
            <div style={{ fontWeight: 900, marginBottom: 8 }}>Tạo chứng từ đảo mới</div>
            <div className="ltn-quick-grid">
              <div className="ltn-quick-field span-6"><label>Ngày hiệu lực</label><input type="date" value={reverseForm.effectiveDate} onChange={event => setReverseForm((prev: any) => ({ ...prev, effectiveDate: event.target.value }))} /></div>
              <div className="ltn-quick-field full"><label>Lý do đảo</label><textarea rows={2} value={reverseForm.reason} onChange={event => setReverseForm((prev: any) => ({ ...prev, reason: event.target.value }))} /></div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
              <Button variant="outline" intent="neutral" size="sm" onClick={() => setReverseForm(null)}>Hủy</Button>
              <Button intent="danger" size="sm" loading={isSaving} onClick={submitReverse}>Xác nhận đảo</Button>
            </div>
          </div>
        )}
      </section>
    </FinanceFormShell>
  );
}

export function FABModal({
  open, onClose, students, classes = [], isSaving, onSaveFee, onSaveExpense,
  baseTuition, editingPayment, editingExpense, initialTab, payments = [], tlogs = [],
}: {
  open: boolean; onClose: () => void; students: Student[]; classes?: ClassRecord[]; isSaving: boolean;
  onSaveFee: (f: any) => Promise<void>; onSaveExpense: (f: any) => Promise<void>;
  baseTuition: number; editingPayment?: Payment | null;
  editingExpense?: any | null; initialTab?: 'income' | 'expense'; payments?: Payment[]; tlogs?: TeachingLog[];
}) {
  const today = localDateStr(), curMo = new Date().getMonth() + 1, curYr = new Date().getFullYear();
  const [tab, setTab] = useState<'income' | 'expense'>('income');
  const [fee, setFee] = useState<any>({});
  const [exp, setExp] = useState<any>({});
  const [manualPayer, setManualPayer] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);

  /* ── Khởi tạo state khi mở modal ─────────────────────────────── */
  useEffect(() => {
    if (open) {
      setShowReceipt(false);
      if (!editingPayment && !editingExpense && initialTab) setTab(initialTab);
      if (editingPayment) {
        setTab('income');
        const parsedMo = (editingPayment as any).thangHP || (editingPayment.description ? (() => {
          const d2 = String(editingPayment.description || '').toLowerCase();
          const mm = d2.match(/th[aá]ng\s*0?(\d{1,2})/) || d2.match(/\bt0?(\d{1,2})\b/i);
          if (mm) { const v = parseInt(mm[1]); if (v >= 1 && v <= 12) return v; }
          return null;
        })() : null) || curMo;
        setFee({
          maHS: editingPayment.studentId,
          nguoiNop: editingPayment.payer,
          soTien: editingPayment.amount,
          method: normalizePaymentMethod(editingPayment.method),
          thangHP: parsedMo,
          namHP: (editingPayment as any).namHP || curYr,
          note: editingPayment.note || '',
          date: toInputDate(editingPayment.date),
          docNum: editingPayment.docNum,
        });
        setManualPayer(!!editingPayment.payer);
      } else if (editingExpense) {
        setTab('expense');
        setExp({
          description: editingExpense.description,
          amount: editingExpense.amount,
          category: editingExpense.category,
          spender: editingExpense.spender,
          date: toInputDate(editingExpense.date),
          docNum: editingExpense.docNum,
        });
      } else {
        setFee({ method: 'Chuyển khoản', date: today, soTien: baseTuition, thangHP: curMo, namHP: curYr, note: '' });
        setExp({ date: today, category: 'Vận hành', amount: '', spender: '', description: '' });
        setManualPayer(false);
      }
    }
  }, [open, baseTuition, editingPayment, editingExpense, initialTab]);

  /* ── Tự động điền người nộp khi chọn mã học sinh ─────────────── */
  useEffect(() => {
    if (tab === 'income' && fee.maHS && !manualPayer) {
      const student = students.find(s => s.id === fee.maHS);
      if (student) {
        const defaultPayer = student.parentName?.trim() || student.name?.trim() || '';
        if (defaultPayer && fee.nguoiNop !== defaultPayer)
          setFee((prev: any) => ({ ...prev, nguoiNop: defaultPayer }));
      }
    }
  }, [fee.maHS, tab, students, manualPayer]);

  /* ── Ngày thu thay đổi → cập nhật tháng/năm ──────────────────── */
  useEffect(() => {
    if (tab === 'income' && fee.date) {
      const [y, m] = fee.date.split('-').map(Number);
      setFee((prev: any) => ({ ...prev, thangHP: m, namHP: y }));
    }
  }, [fee.date, tab]);

  if (!open) return null;

  const uf = (k: string, v: any) => { setFee((p: any) => ({ ...p, [k]: v })); if (k === 'nguoiNop') setManualPayer(true); };
  const ue = (k: string, v: any) => setExp((p: any) => ({ ...p, [k]: v }));
  const isEditing = !!(editingPayment || editingExpense);
  const isIncome = tab === 'income';

  const monthOptions = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Tháng ${i + 1}` }));
  const yearOptions = [curYr - 1, curYr, curYr + 1].map(y => ({ value: String(y), label: String(y) }));
  const methodOptions = [{ value: 'Chuyển khoản', label: 'Chuyển khoản' }, { value: 'Tiền mặt', label: 'Tiền mặt' }];
  const categoryOptions = ['Vận hành', 'In ấn', 'Trang thiết bị', 'Lương', 'Khác'];
  const rawFeeId = String(fee.maHS || '').includes(' - ') ? String(fee.maHS).split(' - ')[0].trim() : String(fee.maHS || '').trim();
  const selectedStudent = students.find(s => s.id === rawFeeId);
  const selectedClass = classes.find(c => normalizeClassCode(c) === normalizeClassCode(selectedStudent?.classId));
  const collectorName = String((fee as any).nguoiThu || selectedStudent?.teacher || selectedClass?.GiaoVien || selectedClass?.['Giáo viên'] || '').trim() || '---';
  const receiptAmount = Number(fee.soTien || 0);
  const receiptClassId = String(selectedStudent?.classId || classIdOf(selectedClass) || '').trim();

  return (
    <FormModalBoundary label={isEditing ? 'Cập nhật thu chi' : 'Thêm thu chi'} onClose={onClose} busy={isSaving} style={FS_WRAP}>
      {showReceipt && (
        <div className="ltn-receipt-modal">
          <article className="ltn-receipt-paper" id="inv">
            <header className="ltn-receipt-top">
              <div className="ltn-receipt-brand">
                <div className="ltn-receipt-logo">Σ</div>
                <div>
                  <h2>LỚP TOÁN NK</h2>
                  <p>Biên lai học phí nội bộ</p>
                </div>
            </div>
            <div className="ltn-receipt-meta">
              <strong>{fee.docNum || 'PT-TAM-TINH'}</strong>
            </div>
            </header>
            <div className="ltn-receipt-body">
              <div className="ltn-receipt-grid">
                <div className="ltn-receipt-info">
                  <div className="ltn-receipt-cell"><span>Học sinh</span><strong>{selectedStudent?.name || rawFeeId || '---'}</strong></div>
                  <div className="ltn-receipt-cell"><span>Lớp</span><strong>{receiptClassId || '---'}</strong></div>
                  <div className="ltn-receipt-cell"><span>Học phí</span><strong>{receiptAmount > 0 ? fmtVND(receiptAmount) : '---'}</strong></div>
                  <div className="ltn-receipt-cell"><span>Kỳ học phí</span><strong>Tháng {fee.thangHP || curMo}/{fee.namHP || curYr}</strong></div>
                  <div className="ltn-receipt-cell"><span>Ngày thu</span><strong>{formatDate(fee.ngay || fee.date || today)}</strong></div>
                  <div className="ltn-receipt-cell"><span>Hình thức</span><strong>{normalizePaymentMethod(fee.method || 'Chuyển khoản')}</strong></div>
                  <div className="ltn-receipt-cell"><span>Người nộp</span><strong>{fee.nguoiNop || selectedStudent?.parentName || 'Phụ huynh học sinh'}</strong></div>
                  <div className="ltn-receipt-cell"><span>Người thu</span><strong>{collectorName}</strong></div>
                </div>
                <aside className="ltn-receipt-qr-card">
                  <svg className="ltn-qr-box" viewBox="0 0 120 120" aria-label="QR biên lai học phí">
                    <rect width="120" height="120" fill="#fff"/>
                    <rect x="8" y="8" width="28" height="28" fill="#0f172a"/><rect x="14" y="14" width="16" height="16" fill="#fff"/><rect x="18" y="18" width="8" height="8" fill="#0f172a"/>
                    <rect x="84" y="8" width="28" height="28" fill="#0f172a"/><rect x="90" y="14" width="16" height="16" fill="#fff"/><rect x="94" y="18" width="8" height="8" fill="#0f172a"/>
                    <rect x="8" y="84" width="28" height="28" fill="#0f172a"/><rect x="14" y="90" width="16" height="16" fill="#fff"/><rect x="18" y="94" width="8" height="8" fill="#0f172a"/>
                    <rect x="44" y="8" width="8" height="8" fill="#0f172a"/><rect x="60" y="8" width="8" height="8" fill="#0f172a"/><rect x="72" y="16" width="8" height="8" fill="#0f172a"/>
                    <rect x="44" y="28" width="8" height="8" fill="#0f172a"/><rect x="56" y="28" width="16" height="8" fill="#0f172a"/><rect x="76" y="32" width="8" height="8" fill="#0f172a"/>
                    <rect x="44" y="44" width="8" height="8" fill="#0f172a"/><rect x="56" y="44" width="8" height="8" fill="#0f172a"/><rect x="72" y="44" width="16" height="8" fill="#0f172a"/><rect x="96" y="44" width="8" height="8" fill="#0f172a"/>
                    <rect x="8" y="48" width="8" height="8" fill="#0f172a"/><rect x="24" y="48" width="8" height="8" fill="#0f172a"/><rect x="40" y="56" width="24" height="8" fill="#0f172a"/><rect x="76" y="56" width="8" height="8" fill="#0f172a"/><rect x="100" y="56" width="12" height="8" fill="#0f172a"/>
                    <rect x="48" y="68" width="8" height="8" fill="#0f172a"/><rect x="64" y="68" width="8" height="8" fill="#0f172a"/><rect x="84" y="68" width="20" height="8" fill="#0f172a"/>
                    <rect x="44" y="84" width="12" height="8" fill="#0f172a"/><rect x="64" y="84" width="8" height="8" fill="#0f172a"/><rect x="80" y="84" width="8" height="8" fill="#0f172a"/><rect x="96" y="84" width="16" height="8" fill="#0f172a"/>
                    <rect x="44" y="100" width="8" height="8" fill="#0f172a"/><rect x="60" y="96" width="20" height="8" fill="#0f172a"/><rect x="88" y="100" width="8" height="8" fill="#0f172a"/><rect x="104" y="104" width="8" height="8" fill="#0f172a"/>
                  </svg>
                </aside>
              </div>
            </div>
          </article>
          <footer className="ltn-receipt-foot">
            <Button variant="outline" intent="neutral" onClick={() => setShowReceipt(false)}>Đóng</Button>
            <span style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>Ảnh biên lai chỉ lưu sau khi phiếu được xác nhận.</span>
          </footer>
        </div>
      )}

      {!showReceipt && (
      <div className="ltn-quick-modal narrow ltn-finance-modal">
        <header className="ltn-quick-head">
          <div className="ltn-quick-title-row">
            <div className="ltn-quick-title">
              <div className="ltn-quick-icon">{isIncome ? '$' : '-'}</div>
              <div>
                <h2>{isEditing ? (isIncome ? 'Cập nhật phiếu thu' : 'Cập nhật phiếu chi') : (isIncome ? 'Thu học phí' : 'Ghi phiếu chi')}</h2>
                <p>{isIncome ? 'Xác nhận học sinh, kỳ phí, số tiền và hình thức thanh toán.' : 'Ghi nhận khoản chi vận hành của lớp.'}</p>
              </div>
            </div>
            <button className="ltn-quick-close" onClick={onClose} aria-label="Đóng">×</button>
          </div>
          <div className="ltn-quick-context">
            {isIncome ? (
              <>
                <span className="ltn-context-chip"><strong>T{fee.thangHP || curMo}/{fee.namHP || curYr}</strong></span>
                <span className="ltn-context-chip">{selectedStudent?.classId || 'Chưa chọn lớp'}</span>
                <span className="ltn-context-chip">Chỉ Chuyển khoản / Tiền mặt</span>
              </>
            ) : (
              <>
                <span className="ltn-context-chip">Ngày chi: <strong>{formatDate(exp.date || today)}</strong></span>
                <span className="ltn-context-chip">{exp.category || 'Chưa chọn hạng mục'}</span>
              </>
            )}
          </div>
        </header>

        {!isEditing && (
          <div style={{ padding:'12px 24px 0' }}>
            <FilterTabs
              variant="segment"
              size="sm"
              active={tab}
              onChange={id => setTab(id as any)}
              tabs={[
                { id: 'income', label: 'Thu phí' },
                { id: 'expense', label: 'Ghi chi' },
              ]}
            />
          </div>
        )}

        <div className="ltn-quick-body">
          {isIncome ? (
            <>
              <section className="ltn-quick-card">
                <div className="ltn-quick-grid">
                  <div className="ltn-quick-field">
                    <label>Học sinh</label>
                    <input
                      value={fee.maHS || ''}
                      onChange={e => { const raw = e.target.value; const match = raw.match(/^([^\s-]+)\s*-/); uf('maHS', match ? match[1].trim() : raw); }}
                      placeholder="HS001"
                      list="fab-hs-v5"
                      autoComplete="off"
                    />
                    <datalist id="fab-hs-v5">
                      {students
                        .filter(s => s.status !== 'inactive' && (!s.endDate || s.endDate === '---' || s.endDate === ''))
                        .sort((a, b) => compareClassCode(a.classId, b.classId) || a.name.localeCompare(b.name, 'vi'))
                        .map(s => <option key={s.id} value={`${s.id} - ${s.name}`} />)}
                    </datalist>
                  </div>
                  <div className="ltn-quick-field">
                    <label>Kỳ phí</label>
                    <select value={String(fee.thangHP || '')} onChange={e => uf('thangHP', Number(e.target.value))}>
                      {monthOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                </div>
                <div className="ltn-inline-pair">
                  <div className="ltn-quick-field"><label>Số tiền</label><input type="number" value={fee.soTien || ''} onChange={e => uf('soTien', e.target.value)} placeholder="0" /></div>
                  <div className="ltn-quick-field"><label>Ngày thu</label><input type="date" value={fee.date || ''} onChange={e => uf('date', e.target.value)} /></div>
                </div>
                <div className="ltn-quick-field full">
                  <label>Hình thức</label>
                  <div className="ltn-pay-choice">
                    {methodOptions.map(o => <button key={o.value} className={normalizePaymentMethod(fee.method || 'Chuyển khoản') === o.value ? 'active' : ''} onClick={() => uf('method', o.value)} type="button">{o.label}</button>)}
                  </div>
                </div>
                <div className="ltn-quick-grid">
                  <div className="ltn-quick-field"><label>Năm</label><select value={String(fee.namHP || '')} onChange={e => uf('namHP', Number(e.target.value))}>{yearOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
                  <div className="ltn-quick-field"><label>Người nộp</label><input value={fee.nguoiNop || ''} onChange={e => uf('nguoiNop', e.target.value)} placeholder="Phụ huynh / HS" /></div>
                  <div className="ltn-quick-field full">
                    <label>Ghi chú</label>
                    <textarea
                      value={fee.note || ''}
                      onChange={e => uf('note', e.target.value)}
                      rows={1}
                      placeholder="Đóng trễ, thiếu..."
                      style={{ minHeight: 50, height: 50, resize: 'vertical' }}
                    />
                  </div>
                </div>
              </section>
            </>
          ) : (
            <section className="ltn-quick-card">
              <div className="ltn-quick-grid">
                <div className="ltn-quick-field"><label>Ngày chi</label><input type="date" value={exp.date || ''} onChange={e => ue('date', e.target.value)} /></div>
                <div className="ltn-quick-field"><label>Hạng mục</label><select value={exp.category || ''} onChange={e => ue('category', e.target.value)}><option value="">-- Chọn hạng mục --</option>{categoryOptions.map(cat => <option key={cat} value={cat}>{cat}</option>)}</select></div>
                <div className="ltn-quick-field"><label>Số tiền</label><input type="number" value={exp.amount || ''} onChange={e => ue('amount', e.target.value)} placeholder="0" /></div>
                <div className="ltn-quick-field"><label>Người chi</label><input value={exp.spender || ''} onChange={e => ue('spender', e.target.value)} placeholder="Ai chi?" /></div>
                <div className="ltn-quick-field full"><label>Lý do</label><textarea value={exp.description || ''} onChange={e => ue('description', e.target.value)} placeholder="Mua bút, in đề, tiền điện..." /></div>
              </div>
            </section>
          )}
        </div>

        <div className={`ltn-quick-foot ltn-finance-foot ${isIncome ? 'has-receipt' : ''}`}>
          <Button variant="outline" intent="neutral" onClick={onClose}>Hủy</Button>
          {isIncome && <Button variant="outline" intent="neutral" onClick={() => setShowReceipt(true)}>Xem biên lai</Button>}
          {isIncome ? (
            <Button
              intent={isEditing ? 'primary' : 'success'}
              loading={isSaving}
              icon={<Save size={14} />}
              onClick={() => {
                const maHS = rawFeeId;
                if (!maHS) { toast.error('⚠️ Vui lòng nhập mã học sinh!'); return; }
                if (!fee.date) { toast.error('⚠️ Vui lòng chọn ngày thu!'); return; }
                if (!fee.soTien || Number(fee.soTien) <= 0) { toast.error('⚠️ Số tiền không hợp lệ!'); return; }
                if (!fee.thangHP) { toast.error('⚠️ Vui lòng chọn tháng học phí!'); return; }
                const maLop = selectedStudent?.classId || '';
                onClose(); onSaveFee({ ...fee, maHS, maLop, MaLop: maLop, classId: maLop, nguoiThu: collectorName, collector: collectorName });
              }}
            >
              {isSaving ? 'Đang lưu...' : 'Lưu'}
            </Button>
          ) : (
            <Button
              intent={isEditing ? 'primary' : 'danger'}
              loading={isSaving}
              icon={<Save size={14} />}
              onClick={() => {
                if (!exp.description?.trim()) { toast.error('⚠️ Vui lòng nhập lý do chi!'); return; }
                if (!exp.amount || Number(exp.amount) <= 0) { toast.error('⚠️ Số tiền không hợp lệ!'); return; }
                if (!exp.date) { toast.error('⚠️ Vui lòng chọn ngày chi!'); return; }
                onClose(); onSaveExpense(exp);
              }}
            >
              {isSaving ? 'Đang lưu...' : 'Lưu'}
            </Button>
          )}
        </div>
      </div>
      )}
    </FormModalBoundary>
  );
}

/* ══════════════════════════════════════════════════════════════════
   InvoiceModal – Hiển thị chi tiết phiếu thu (giữ nguyên)
══════════════════════════════════════════════════════════════════ */
export function InvoiceModal({ payment, onClose, centerName, bankId, accountNo, students = [], classes = [], initialView = 'detail', onEditDraft, onEditConfirmed, onVoid }: {
  payment: Payment; onClose: () => void; centerName: string;
  bankId: string; accountNo: string; accountName: string;
  students?: Student[]; classes?: ClassRecord[];
  initialView?: 'detail' | 'preview';
  onEditDraft?: () => void; onEditConfirmed?: () => void; onVoid?: () => void;
}) {
  const r = payment;
  const [view, setView] = useState<'detail' | 'preview'>(initialView);
  useEffect(() => { setView(initialView); }, [initialView, r.id, r.docNum]);
  const snapshot = r.documentSnapshot || {};
  const collectorName = String(snapshot.collectorName || (r as any).collector || (r as any).nguoiThu || centerName).trim() || centerName;
  const receiptClassId = String(snapshot.className || snapshot.classId || r.maLop || (r as any).classId || '').trim();
  const studentName = String(snapshot.studentName || r.studentName || r.studentId || '---');
  const documentNumber = String(snapshot.documentNumber || r.docNum || r.id);
  const documentDate = String(snapshot.documentDate || r.date || '');
  const documentAmount = Number(snapshot.amount ?? r.amount ?? 0);
  const tuitionMonth = Number(snapshot.tuitionMonth ?? r.thangHP ?? (r as any).ThangHP ?? 0);
  const tuitionYear = Number(snapshot.tuitionYear ?? r.namHP ?? (r as any).NamHP ?? 0);
  const payerName = String(snapshot.payerName || r.payer || '---');
  const method = String(snapshot.method || r.method || '');
  const previewRows: FinanceDocumentRow[] = [
    { label: 'Ngày thu', value: formatDate(documentDate) },
    { label: 'Học sinh', value: studentName },
    { label: 'Lớp', value: receiptClassId || '---' },
    { label: 'Học phí', value: tuitionMonth ? `Tháng ${tuitionMonth}/${tuitionYear || ''}` : '---' },
    { label: 'Hình thức', value: normalizePaymentMethod(method) },
    { label: 'Người nộp', value: payerName },
    { label: 'Người thu', value: collectorName },
  ];
  const detailRows: FinanceDocumentRow[] = [
    { label: 'Mã phiếu thu', value: documentNumber || '---' },
    { label: 'Ngày thu', value: formatDate(documentDate) },
    { label: 'Học sinh', value: studentName },
    { label: 'Lớp khi thu', value: receiptClassId || '---' },
    { label: 'Kỳ học phí', value: tuitionMonth ? `Tháng ${tuitionMonth}/${tuitionYear || ''}` : '---' },
    { label: 'Hình thức', value: normalizePaymentMethod(method) },
    { label: 'Người nộp', value: payerName },
    { label: 'Người thu', value: collectorName },
    { label: 'Nội dung', value: String(snapshot.content || r.description || r.note || '---') },
  ];
  if (view === 'detail') return <FinanceRecordDetailModal
    kind="receipt"
    title="Chi tiết phiếu thu"
    subtitle={documentNumber || 'Chưa có mã chứng từ'}
    status={r.status || 'confirmed'}
    rows={detailRows}
    amount={documentAmount}
    previewLabel="Xem biên lai"
    onPreview={() => setView('preview')}
    secondaryLabel="Sửa"
    onSecondary={r.status === 'draft' ? onEditDraft : onEditConfirmed}
    onVoid={onVoid}
    onClose={onClose}
  />;
  return <FinanceDocumentModal
    kind="receipt" centerName={centerName} documentNumber={documentNumber} rows={previewRows}
    amount={documentAmount} amountLabel="Số tiền thu"
    filename={`phieu-thu-${safeFilePart(documentNumber, 'chung-tu')}-${safeFilePart(studentName, 'hoc-sinh')}-${safeFilePart(documentDate, 'khong-ngay')}.png`}
    saveLabel="Lưu ảnh biên lai" successMessage="Đã lưu ảnh biên lai PNG."
    errorMessage="Không thể tạo ảnh biên lai."
    onClose={onClose}
  />;
}

/* ══════════════════════════════════════════════════════════════════
   ExpenseModal – Hiển thị chi tiết phiếu chi + in
══════════════════════════════════════════════════════════════════ */
export function ExpenseModal({ expense, onClose, centerName, initialView = 'detail', onEditDraft, onEditConfirmed, onVoid }: {
  expense: Expense; onClose: () => void; centerName: string;
  initialView?: 'detail' | 'preview';
  onEditDraft?: () => void; onEditConfirmed?: () => void; onVoid?: () => void;
}) {
  const e = expense;
  const [view, setView] = useState<'detail' | 'preview'>(initialView);
  useEffect(() => { setView(initialView); }, [initialView, e.id, e.docNum]);
  const snapshot = e.documentSnapshot || {};
  const documentNumber = String(snapshot.documentNumber || e.docNum || e.id);
  const documentDate = String(snapshot.documentDate || e.date || '');
  const documentAmount = Number(snapshot.amount ?? e.amount ?? 0);
  const previewRows: FinanceDocumentRow[] = [
    { label: 'Ngày chi', value: formatDate(documentDate) },
    { label: 'Nội dung', value: snapshot.content || e.description || '---' },
    { label: 'Hạng mục', value: snapshot.category || e.category || '---' },
    { label: 'Người chi', value: snapshot.spenderName || e.spender || '---' },
  ];
  const detailRows: FinanceDocumentRow[] = [
    { label: 'Mã phiếu chi', value: documentNumber || '---' },
    { label: 'Ngày chi', value: formatDate(documentDate) },
    { label: 'Nội dung', value: snapshot.content || e.description || '---' },
    { label: 'Hạng mục', value: snapshot.category || e.category || '---' },
    { label: 'Người chi', value: snapshot.spenderName || e.spender || '---' },
    { label: 'Loại chứng từ', value: e.sourceType === 'tuition_refund' ? 'Hoàn học phí' : e.sourceType === 'tuition_refund_reversal' ? 'Hoàn tác hoàn phí' : 'Phiếu chi' },
  ];
  if (view === 'detail') return <FinanceRecordDetailModal
    kind="expense"
    title="Chi tiết phiếu chi"
    subtitle={documentNumber || 'Chưa có mã chứng từ'}
    status={e.status || 'confirmed'}
    rows={detailRows}
    amount={documentAmount}
    previewLabel="Xem phiếu chi"
    onPreview={() => setView('preview')}
    secondaryLabel="Sửa"
    onSecondary={e.status === 'draft' ? onEditDraft : onEditConfirmed}
    onVoid={onVoid}
    onClose={onClose}
  />;
  return <FinanceDocumentModal
    kind="expense" centerName={centerName} documentNumber={documentNumber} rows={previewRows}
    amount={documentAmount} amountLabel="Số tiền chi"
    filename={`phieu-chi-${safeFilePart(documentNumber, 'chung-tu')}-${safeFilePart(documentDate, 'khong-ngay')}.png`}
    saveLabel="Lưu ảnh phiếu chi" successMessage="Đã lưu ảnh phiếu chi PNG."
    errorMessage="Không thể tạo ảnh phiếu chi."
    onClose={onClose}
  />;
}

/* ══════════════════════════════════════════════════════════════════
   FinanceDetailModal – Chi tiết tài chính học sinh (giữ nguyên)
══════════════════════════════════════════════════════════════════ */
/** Display the linked service period, never infer allocation from receipt date or legacy text. */
export { receiptHistoryTitle } from './receiptHistory';

export function FinanceDetailModal({ student, classes, payments, expenses = [], tlogs, tuitionPeriods = [], baseTuition, onCollectFee, onPeriodDecision, onAccountReview, onViewInvoice, onClose }: {
  student: Student; payments: Payment[]; onClose: () => void;
  expenses?: Expense[];
  classes: ClassRecord[];
  tlogs: TeachingLog[];
  tuitionPeriods?: TuitionPeriodRecord[];
  baseTuition: number;
  onCollectFee?: (draft: Record<string, unknown>) => void;
  onPeriodDecision?: (period: TuitionPeriodRecord, decision: 'waive' | 'restore', reason: string) => Promise<TuitionPeriodRecord>;
  onAccountReview?: (decision: 'checked' | 'open') => Promise<NonNullable<Student['tuitionReview']>>;
  onViewInvoice?: (payment: Payment, view?: 'detail' | 'preview') => void;
}) {
  const s = student;
  const [periodOverrides, setPeriodOverrides] = useState<Record<string, TuitionPeriodRecord>>({});
  const [decisionForm, setDecisionForm] = useState<{period: TuitionPeriodRecord; decision: 'waive' | 'restore'} | null>(null);
  const [decisionReason, setDecisionReason] = useState('Học thử');
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [accountReview, setAccountReview] = useState(student.tuitionReview);
  const [confirmReview, setConfirmReview] = useState(false);
  const decisionLock = useRef(false);
  const submitDecision = async () => {
    if (!decisionForm || !onPeriodDecision || decisionLock.current) return;
    const reason = decisionForm.decision === 'restore' ? 'Khôi phục thu kỳ đã xác nhận không thu' : decisionReason;
    if (!reason || reason.length > 240) { toast.error('Nhập lý do từ 1 đến 240 ký tự.'); return; }
    decisionLock.current = true; setDecisionBusy(true);
    try {
      const period = await onPeriodDecision(decisionForm.period, decisionForm.decision, reason);
      setPeriodOverrides(prev => ({...prev, [period.id]: period}));
      setDecisionForm(null);
      toast.success(decisionForm.decision === 'waive' ? 'Đã xác nhận không thu kỳ này.' : 'Đã khôi phục khoản cần thu.');
    } catch { /* Domain save reports the error once; preserve selection for retry. */ }
    finally { decisionLock.current = false; setDecisionBusy(false); }
  };
  const cycle = useMemo(
    () => getTuitionAccountState({ student, classes, payments, tlogs, baseTuition }),
    [baseTuition, classes, payments, student, tlogs]
  );
  const currentCycle = cycle.currentCycle;
  const studentMonthlyPeriods = useMemo(
    () => tuitionPeriods.map(period => period.studentId === s.id && periodOverrides[period.id]?.studentId === s.id && Number(periodOverrides[period.id]?.version || 0) > period.version ? periodOverrides[period.id] : period).filter(period => String(period.studentId || '') === String(s.id || '') && period.status !== 'cancelled'),
    [s.id, tuitionPeriods, periodOverrides],
  );
  const monthlyReport = useMemo(() => studentMonthlyPeriods.length > 0
    ? buildTuitionAsOfReport({ asOfDate: localDateStr(), students: [student], agreements: [], periods: studentMonthlyPeriods, payments, expenses })
    : null, [expenses, payments, s.id, student, studentMonthlyPeriods]);
  const monthlyRows = monthlyReport?.rows || [];
  const monthlyOpenRows = monthlyRows.filter(row => ['unpaid', 'partial', 'overdue'].includes(row.status) && row.balance > 0);
  const monthlyLatestRow = monthlyRows.slice().sort((a, b) => b.periodStart.localeCompare(a.periodStart))[0];
  const monthlyLatestPayment = payments
    .filter(payment => payment.studentId === s.id)
    .slice()
    .sort((a, b) => parseDMY((b as Payment & { paidDate?: string }).paidDate || b.date) - parseDMY((a as Payment & { paidDate?: string }).paidDate || a.date))[0];
  const monthlyModel = Boolean(monthlyReport);
  const sPayments = payments
    .filter(p => p.studentId === s.id)
    .sort((a, b) => parseDMY((b as Payment & { paidDate?: string }).paidDate || b.date) - parseDMY((a as Payment & { paidDate?: string }).paidDate || a.date));
  const totalPaid = sPayments.filter(isConfirmedPayment).reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const latestPayment = monthlyModel ? monthlyLatestPayment : sPayments[0];
  const currentPeriodPayment = monthlyModel
    ? sPayments.find(payment => isConfirmedPayment(payment) && payment.tuitionPeriodId === monthlyLatestRow?.periodId)
    : latestPayment;
  const contactPhone = digitsOnlyPhone(s.parentPhone || s.studentPhone);
  const genericPaymentDraft = { maHS: s.id, maLop: s.classId || '', periodSelectionRequired: true };
  const collectibleCycle = cycle.oldestUnpaidCollectibleCycle;
  const monthlyCollectible = monthlyOpenRows[0];
  const collectDraft = collectibleCycle ? {
    maHS: s.id,
    maLop: s.classId || '',
    soTien: collectibleCycle.outstandingAmount || baseTuition,
    tuitionCycleId: collectibleCycle.cycleId,
    cycleIndex: collectibleCycle.cycleIndex,
    cycleDone: collectibleCycle.done,
    cycleTarget: collectibleCycle.target,
    cycleStartAttendanceIndex: collectibleCycle.startAttendanceIndex,
    cycleEndAttendanceIndex: collectibleCycle.endAttendanceIndex,
  } : null;
  const monthlyCollectDraftFor = (row: any) => ({
    maHS: s.id,
    maLop: s.classId || '',
    soTien: row.balance,
    tuitionPeriodId: row.periodId,
    agreementId: studentMonthlyPeriods.find(period => period.id === row.periodId)?.agreementId || '',
    periodStart: row.periodStart,
    periodEndExclusive: row.periodEndExclusive,
    periodLabel: periodLabel(studentMonthlyPeriods.find(period => period.id === row.periodId) || row),
    thangHP: row.tuitionMonth,
    namHP: row.tuitionYear,
    remainingAmount: row.balance,
  });
  const monthlyCollectDraft = monthlyCollectible ? monthlyCollectDraftFor(monthlyCollectible) : null;
  const detailStatus = monthlyModel
    ? monthlyOpenRows.some(row => row.status === 'overdue') ? 'Quá hạn'
      : monthlyOpenRows.length ? 'Cần thu'
      : monthlyRows.length && monthlyRows.every(row => row.status === 'waived') ? 'Không thu' : monthlyRows.some(row => row.status === 'reviewRequired') ? 'Cần kiểm tra' : monthlyRows.length ? 'Không còn nợ' : 'Chưa có kỳ'
    : '';
  const monthlyStatusMeta = monthlyOpenRows.some(row => row.status === 'overdue')
    ? { color: '#be123c', bg: '#fff1f2' }
    : monthlyOpenRows.length
      ? { color: '#b45309', bg: '#fffbeb' }
      : { color: '#047857', bg: '#ecfdf5' };
  const cycleMeta = cycle.status === 'overdue'
    ? { label: 'Quá hạn', color: '#be123c', bg: '#fff1f2' }
    : cycle.status === 'due'
      ? { label: 'Cần thu', color: '#b45309', bg: '#fffbeb' }
      : cycle.status === 'paid'
        ? { label: 'Đã thu', color: '#047857', bg: '#ecfdf5' }
        : cycle.status === 'needs_review'
          ? { label: 'Cần kiểm tra', color: '#b45309', bg: '#fffbeb' }
          : cycle.status === 'not_due'
            ? { label: 'Chưa đến hạn', color: '#475569', bg: '#f8fafc' }
            : cycle.status === 'no_schedule'
              ? { label: 'Chưa có lịch', color: '#64748b', bg: '#f8fafc' }
              : cycle.status === 'not_started'
                ? { label: 'Chưa nhập học', color: '#64748b', bg: '#f8fafc' }
                : { label: 'Đã nghỉ', color: '#64748b', bg: '#f8fafc' };

  return (
    <DetailModal
      onClose={onClose}
      title={s.name}
      subtitle={`${s.id || 'Chưa có mã'} · Lớp ${s.classId || 'Chưa xếp lớp'}`}
      status={<span style={{ fontSize:11,fontWeight:850,color: monthlyModel ? monthlyStatusMeta.color : cycleMeta.color,background: monthlyModel ? monthlyStatusMeta.bg : cycleMeta.bg,border:'1px solid #e2e8f0',padding:'3px 8px',borderRadius:999,whiteSpace:'nowrap' }}>{monthlyModel ? detailStatus : cycleMeta.label}</span>}
      primaryAction={(
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {onCollectFee && <Button intent="success" size="sm" disabled={decisionBusy} icon={<ReceiptText size={15}/>} onClick={() => onCollectFee(monthlyModel ? (monthlyCollectDraft || genericPaymentDraft) : (collectDraft || genericPaymentDraft))}>{(monthlyModel ? monthlyCollectDraft : collectDraft) ? 'Thu học phí' : 'Thêm phiếu thu'}</Button>}
          {latestPayment && onViewInvoice && <Button intent="primary" variant="outline" size="sm" icon={<ReceiptText size={15}/>} onClick={() => onViewInvoice(latestPayment, 'preview')}>Biên lai</Button>}
          {contactPhone.length >= 9 && <button type="button" className="ltn-finance-icon-action" aria-label="Mở Zalo phụ huynh" title="Mở Zalo phụ huynh" onClick={() => window.open(`https://zalo.me/${contactPhone}`, '_blank', 'noopener,noreferrer')}><ZaloMark size={18}/></button>}
        </div>
      )}
      width={760}
      busy={decisionBusy}
      summary={(
        <div className="ltn-finance-detail-summary" style={{ display:'grid',gridTemplateColumns:'repeat(4,minmax(0,1fr))',gap:8 }}>
              {[
                { label: monthlyModel ? 'Kỳ gần nhất' : `Kỳ tham khảo ${currentCycle.cycleIndex}`, value: monthlyModel ? (monthlyLatestRow ? `Tháng ${monthlyLatestRow.tuitionMonth}/${monthlyLatestRow.tuitionYear}` : '—') : (cycle.target > 0 ? `${currentCycle.done}/${cycle.target} buổi` : 'Chưa xác định'), tone: '#4f46e5', bg: '#eef2ff' },
                { label: `Cần thu · ${monthlyModel ? monthlyOpenRows.length : cycle.unpaidCollectibleCycles.length} kỳ`, value: fmtVND(monthlyModel ? monthlyOpenRows.reduce((sum, row) => sum + row.balance, 0) : cycle.totalOutstandingAmount), tone: (monthlyModel ? monthlyOpenRows.length : cycle.totalOutstandingAmount) ? '#e11d48' : '#059669', bg: (monthlyModel ? monthlyOpenRows.length : cycle.totalOutstandingAmount) ? '#fff1f2' : '#ecfdf5' },
                { label: 'Tổng đã thu', value: fmtVND(totalPaid), tone: '#059669', bg: '#ecfdf5' },
                { label: 'Phiếu thu', value: sPayments.length, tone: '#0284c7', bg: '#f0f9ff' },
              ].map(item => (
                <div key={item.label} style={{ minWidth:0,borderRadius:8,background:item.bg,padding:'10px 8px',textAlign:'center' }}>
                  <p style={{ margin: 0, fontSize: 10.5, color: '#64748b', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '.06em' }}>{item.label}</p>
                  <p style={{ margin:'4px 0 0',fontSize:16,color:item.tone,fontWeight:950,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis' }}>{item.value}</p>
                </div>
              ))}
        </div>
      )}
    >
        <div style={{ display:'grid',gap:14 }}>
          {onAccountReview && accountReview && <section className="ltn-detail-section">
            <p className="ltn-section-title">Kiểm tra hồ sơ công nợ</p>
            {accountReview.valid ? <p>Đã kiểm tra · Không còn khoản cần thu<br /><small>{accountReview.checkedByName || 'Quản trị viên'} · {formatDate(accountReview.checkedAt || '')}</small></p> : <p>Chỉ xác nhận khi không còn khoản cần thu. Không thay đổi tiền hoặc phiếu đã thu.</p>}
            {confirmReview && <p><strong>Xác nhận: Không còn khoản cần thu?</strong></p>}
            {!accountReview.valid && !accountReview.eligible && <p>Vẫn có kỳ còn khoản phải thu. Hãy thu hoặc xác nhận Không thu từng kỳ trước.</p>}
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              {confirmReview && <Button size="sm" disabled={decisionBusy} onClick={() => setConfirmReview(false)}>Hủy</Button>}
              <Button size="sm" disabled={decisionBusy || (!accountReview.valid && !accountReview.eligible)} onClick={async () => {
                if (!accountReview.valid && !confirmReview) { setConfirmReview(true); return; }
                if (decisionLock.current) return;
                decisionLock.current = true; setDecisionBusy(true);
                try { setAccountReview(await onAccountReview(accountReview.valid ? 'open' : 'checked')); setConfirmReview(false); toast.success(accountReview.valid ? 'Đã mở lại kiểm tra.' : 'Đã xác nhận kiểm tra.'); }
                catch { /* Domain save reports the error once. */ }
                finally { decisionLock.current = false; setDecisionBusy(false); }
              }}>{decisionBusy ? 'Đang lưu…' : accountReview.valid ? 'Mở lại kiểm tra' : confirmReview ? 'Xác nhận' : 'Đã kiểm tra'}</Button>
            </div>
          </section>}

          <section className="ltn-detail-section soft">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <p className="ltn-section-title">{monthlyModel ? 'Kỳ học phí hiện tại' : 'Kỳ tham khảo hiện tại'}</p>
              {latestPayment && <span style={{ fontSize: 12, fontWeight: 900, color: '#059669' }}>Lần thu gần nhất: {formatDate(latestPayment.date)}</span>}
            </div>
            <div className="ltn-finance-cycle-grid">
              <div className="ltn-info-cell"><p>{monthlyModel ? 'Kỳ học phí' : 'Phạm vi tham khảo'}</p><p>{monthlyModel ? (monthlyLatestRow ? periodLabel(studentMonthlyPeriods.find(period => period.id === monthlyLatestRow.periodId) || monthlyLatestRow) : '—') : `Buổi ${currentCycle.startAttendanceIndex}–${currentCycle.endAttendanceIndex}`}</p></div>
              <div className="ltn-info-cell"><p>{monthlyModel ? 'Trạng thái kỳ' : 'Buổi tham khảo'}</p><p>{monthlyModel ? (monthlyLatestRow?.status === 'waived' ? 'Không thu' : monthlyLatestRow?.status === 'reviewRequired' ? 'Cần kiểm tra' : monthlyLatestRow?.status === 'paid' ? 'Đã thu' : monthlyLatestRow?.status === 'overdue' ? 'Quá hạn' : monthlyLatestRow?.status === 'partial' ? 'Chưa thu đủ' : 'Cần thu') : (cycle.target > 0 ? `${currentCycle.done}/${cycle.target} buổi` : '—')}</p></div>
              <div className="ltn-info-cell"><p>{monthlyModel ? 'Phiếu của kỳ này' : 'Phiếu gần nhất'}</p><p>{currentPeriodPayment ? `${formatDate(currentPeriodPayment.date)} · ${fmtVND(Number(currentPeriodPayment.amount || 0))}` : 'Chưa có phiếu'}</p></div>
            </div>
          </section>

          {monthlyModel && <section className="ltn-detail-section" style={{ overflow: 'hidden', padding: 0 }}>
            <div style={{ padding: '10px 14px', background: '#fff7ed', borderBottom: '1px solid #fed7aa', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <p className="ltn-section-title">Kỳ còn thiếu</p>
              <span style={{ color: '#b45309', fontSize: 12, fontWeight: 900 }}>{monthlyOpenRows.length} kỳ</span>
            </div>
            {monthlyOpenRows.length === 0 ? (
              <p style={{ padding: 14, margin: 0, color: '#047857', fontSize: 13, fontWeight: 750 }}>Không còn kỳ nào thiếu tiền.</p>
            ) : monthlyOpenRows.map(row => {
              const statusLabel = row.status === 'overdue' ? 'Quá hạn' : row.status === 'partial' ? 'Chưa thu đủ' : 'Chưa thu';
              return <div key={row.periodId} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', gap: 10, alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #f1f5f9' }}>
                <div style={{ minWidth: 0 }}>
                  <strong style={{ display: 'block', color: '#334155', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{periodLabel(studentMonthlyPeriods.find(period => period.id === row.periodId) || row)}</strong>
                  <span style={{ display: 'block', marginTop: 2, color: row.status === 'overdue' ? '#be123c' : '#64748b', fontSize: 11, fontWeight: 750 }}>{statusLabel}</span>
                </div>
                <strong style={{ color: '#be123c', fontSize: 13, whiteSpace: 'nowrap' }}>{fmtVND(row.balance)}</strong>
                <div style={{display:'flex', gap:6, flexWrap:'wrap', justifyContent:'flex-end'}}>
                  {onCollectFee && <Button intent="success" size="sm" disabled={decisionBusy} onClick={() => onCollectFee(monthlyCollectDraftFor(row))}>Thu</Button>}
                  {onPeriodDecision && <Button size="sm" disabled={decisionBusy || Number(studentMonthlyPeriods.find(p => p.id === row.periodId)?.amountPaid || 0) > 0} onClick={() => { setDecisionReason('Học thử'); setDecisionForm({period:studentMonthlyPeriods.find(p => p.id === row.periodId)!,decision:'waive'}); }}>Không thu</Button>}
                </div>
              </div>;
            })}
          </section>}

          {studentMonthlyPeriods.some(p => p.status === 'waived' || p.status === 'reviewRequired') && <section className="ltn-detail-section">
            <p className="ltn-section-title">Kỳ đã kiểm tra / cần kiểm tra</p>
            {studentMonthlyPeriods.filter(p => p.status === 'waived' || p.status === 'reviewRequired').map(period => <div key={period.id} style={{display:'flex',gap:8,alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',padding:'8px 0'}}>
              <div><strong>{periodLabel(period)}</strong><div style={{fontSize:12,color:'#64748b'}}>{period.status === 'waived' ? 'Không thu' : 'Cần kiểm tra'}{period.adjustmentReason ? ` · ${period.adjustmentReason}` : ''}</div></div>
              {onPeriodDecision && <Button size="sm" disabled={decisionBusy || Number(period.amountPaid || 0) > 0} onClick={() => { setDecisionReason('Học thử'); setDecisionForm({period,decision:period.status === 'waived' ? 'restore' : 'waive'}); }}>{period.status === 'waived' ? 'Khôi phục thu' : 'Không thu'}</Button>}
            </div>)}
          </section>}
          {decisionForm && <section className="ltn-detail-section" role="region" aria-label="Xác nhận khoản thu">
            <strong>{decisionForm.decision === 'waive' ? 'Không thu kỳ này' : 'Khôi phục thu'} · {periodLabel(decisionForm.period)}</strong>
            {decisionForm.decision === 'waive' && <select aria-label="Lý do không thu" value={decisionReason} disabled={decisionBusy} onChange={e => setDecisionReason(e.target.value)} style={{display:'block',width:'100%',marginTop:8,padding:8}}>{['Miễn','Khác','Học thử'].map(reason => <option key={reason}>{reason}</option>)}</select>}
            <p style={{fontSize:12,color:'#64748b'}}>{decisionForm.decision === 'waive' ? 'Chỉ áp dụng kỳ này. Không tạo phiếu thu, không đổi các kỳ khác.' : 'Khôi phục mức phải thu ngay trước khi xác nhận không thu.'}</p>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><Button size="sm" disabled={decisionBusy} onClick={()=>setDecisionForm(null)}>Hủy</Button><Button intent="primary" size="sm" disabled={decisionBusy} onClick={()=>void submitDecision()}>{decisionBusy ? 'Đang lưu…' : 'Xác nhận'}</Button></div>
          </section>}
          <section className="ltn-detail-section" style={{ overflow: 'hidden', padding: 0 }}>
            <div style={{ padding: '10px 14px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <p className="ltn-section-title">Lịch sử phiếu thu</p>
              <span style={{ color: '#64748b', fontSize: 12, fontWeight: 900 }}>{sPayments.length} giao dịch</span>
            </div>
            <div style={{ maxHeight: 230, overflowY: 'auto' }}>
              {sPayments.length === 0 ? (
                <p style={{ padding: 22, textAlign: 'center', color: '#94a3b8', fontStyle: 'italic', fontSize: 14, margin: 0 }}>Chưa có giao dịch</p>
              ) : (
                sPayments.map((p, i) => (
                  <div key={p.id || p.docNum || i} role={onViewInvoice ? 'button' : undefined} tabIndex={onViewInvoice ? 0 : undefined} onClick={() => onViewInvoice?.(p, 'detail')} onKeyDown={event => { if (onViewInvoice && (event.key === 'Enter' || event.key === ' ')) onViewInvoice(p, 'detail'); }} style={{ display: 'grid', gridTemplateColumns: 'minmax(86px,105px) minmax(0,1fr) auto', gap: 10, alignItems: 'center', padding: '11px 14px', borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? 'white' : '#fafafa', cursor: onViewInvoice ? 'pointer' : 'default' }}>
                    <div>
                      <p style={{ fontSize: 13, fontWeight: 900, color: '#0f172a', margin: 0 }}>{formatDate(p.date)}</p>
                      <p style={{ fontSize: 11, color: '#64748b', margin: '2px 0 0', fontWeight: 800 }}>Ngày thu</p>
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <p title={receiptHistoryTitle(p, studentMonthlyPeriods.find(item => item.id === p.tuitionPeriodId))} style={{ fontSize: 13, fontWeight: 800, color: '#334155', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{receiptHistoryTitle(p, studentMonthlyPeriods.find(item => item.id === p.tuitionPeriodId))}</p>
                      <p style={{ fontSize: 11, color: '#94a3b8', margin: '2px 0 0', fontWeight: 800 }}>{normalizePaymentMethod(p.method || '') || '—'}</p>
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 950, color: '#059669', background: '#ecfdf5', padding: '5px 9px', borderRadius: 999, border: '1px solid #a7f3d0', whiteSpace: 'nowrap' }}>+{fmtVND(p.amount)}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
    </DetailModal>
  );
}
