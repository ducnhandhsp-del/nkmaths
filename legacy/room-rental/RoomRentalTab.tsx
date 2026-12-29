import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Banknote, CalendarDays, DollarSign, Download, Pencil, Plus, ReceiptText, Save, Wallet } from 'lucide-react';

import { Button, Input, Select } from '../../src/dsComponents';
import { fmtVND, formatDate, normalizePhoneWithLeadingZero } from '../../src/helpers';
import type { RentalMonthlyPeriod, RentalPayment, RentalPricePlan, RentalSlot } from './types';
import type { RentalMonthlyPaymentInput, RentalSlotInput, RentalVoidPaymentInput, RentalEndSlotInput } from './useRoomRental';
import { ActionableKpi, ActionableKpiGrid, DataTable, DetailMetric, DetailModal, FormModalBoundary, MobileCard, ModalForm, MoneyText, PageToolbar, ResponsiveDataViews, StatusBadge, ToolbarTabs, ZaloMark } from '../../src/uiSystem';
import { FinanceDocumentTemplate, safeFilePart, saveDocumentPng } from '../../src/ModalFinance';

type OperationsSub = 'schedule' | 'lessons' | 'rental';

type Props = {
  centerName: string;
  sub: OperationsSub;
  setSub: (sub: OperationsSub) => void;
  month: string;
  setMonth: (month: string) => void;
  slots: RentalSlot[];
  monthlyPeriods: RentalMonthlyPeriod[];
  payments: RentalPayment[];
  pricePlans: RentalPricePlan[];
  loading: boolean;
  loadError: string;
  saving: boolean;
  readOnly: boolean;
  source: 'gas' | 'firebase';
  onReload: () => Promise<void>;
  onSaveMonthlyPayment: (input: RentalMonthlyPaymentInput) => Promise<void>;
  onSaveSlot: (input: RentalSlotInput) => Promise<void>;
  onVoidPayment?: (input: RentalVoidPaymentInput) => Promise<void>;
  onEndSlot?: (input: RentalEndSlotInput) => Promise<void>;
};

type RentalRow = RentalSlot & { period: RentalMonthlyPeriod };

const localYmd = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const dmy = (value: string) => value.includes('-') ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : value;
const inputDate = (value: string) => /^\d{2}\/\d{2}\/\d{4}$/.test(value) ? `${value.slice(6, 10)}-${value.slice(3, 5)}-${value.slice(0, 2)}` : value.slice(0, 10);
function rentalMonthOptions(value: string) {
  const selectedYear = Number(value.slice(0, 4)) || new Date().getFullYear();
  return [selectedYear - 1, selectedYear, selectedYear + 1].flatMap(year =>
    Array.from({ length: 12 }, (_, index) => ({
      value: `${year}-${String(index + 1).padStart(2, '0')}`,
      label: `T${index + 1}/${year}`,
    })),
  );
}

function expandedRuleLines(rule: string) {
  const lines: string[] = [];
  rule.split(';').map(item => item.trim()).filter(Boolean).forEach(item => {
    const match = item.match(/^((?:T?\d)(?:\s*,\s*T?\d)*)\s+(.+)$/i);
    if (!match) {
      lines.push(item);
      return;
    }
    match[1].split(',').forEach(day => {
      const normalizedDay = day.trim().toUpperCase().startsWith('T') ? day.trim().toUpperCase() : `T${day.trim()}`;
      lines.push(`${normalizedDay} · ${match[2].trim()}`);
    });
  });
  return lines;
}

const defaultSchedules = [
  { weekday: 2, startTime: '09:15', endTime: '10:45' },
  { weekday: 6, startTime: '09:15', endTime: '10:45' },
  { weekday: 4, startTime: '13:30', endTime: '15:00' },
];

function parseRuleSchedules(rule: string) {
  return rule.split(';').map(item => item.trim()).filter(Boolean).flatMap(item => {
    const match = item.match(/^((?:T?\d)(?:\s*,\s*T?\d)*)\s+(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/i);
    if (!match) return [];
    return match[1].split(',').map(day => {
      const weekday = Number(day.trim().replace(/^T/i, '')) - 1;
      return weekday >= 1 && weekday <= 6 ? { weekday, startTime: match[2], endTime: match[3] } : null;
    }).filter((entry): entry is { weekday: number; startTime: string; endTime: string } => !!entry);
  });
}

const pricePlanValue = (plan: RentalPricePlan) => plan.id || `amount:${plan.amount}`;
const pricePlanLabel = (plan: RentalPricePlan) => `${fmtVND(plan.amount)} — ${plan.airConditioning ? 'Có điều hòa' : 'Không điều hòa'}`;

const FIXED_RENTAL_SCHEDULES = [
  {
    matchKey: 'nhi',
    teacher: 'Cô Nhi — Ngữ văn',
    totalLabel: '10 buổi/tuần',
    tone: '#4f46e5',
    bg: '#eef2ff',
    border: '#c7d2fe',
    groups: [
      { label: 'Ngữ văn 10', slots: ['T7: 17h45 – 19h15', 'CN: 9h15 – 10h45'] },
      { label: 'Ngữ văn 9', slots: ['T3: 19h15 – 20h45', 'T4: 19h30 – 21h', 'T7: 19h15 – 20h45', 'CN: 7h30 – 9h'] },
      { label: 'Ngữ văn 8', slots: ['T2 – T6: 18h – 19h30'] },
      { label: 'Ngữ văn 6', slots: ['T2: 19h30 – 21h', 'T6: 9h – 10h30'] },
    ],
  },
  {
    matchKey: 'bach',
    teacher: 'Thầy Bách',
    totalLabel: '2 buổi/tuần',
    tone: '#047857',
    bg: '#ecfdf5',
    border: '#a7f3d0',
    groups: [
      { label: 'Lịch cố định', slots: ['Chiều T5: 17h30', 'Chiều CN: 17h45'] },
    ],
  },
];

const normText = (v: string) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();

const statusBadge = (status: string) => {
  if (status === 'paid') return <StatusBadge status="paid" label="Đã thu" tone="success"/>;
  if (status === 'overdue') return <StatusBadge status="overdue" label="Quá hạn" tone="danger"/>;
  return <StatusBadge status="unpaid" label="Chưa thu" tone="warning"/>;
};

function PaymentModal({ period, saving, onClose, onSave }: {
  period: RentalMonthlyPeriod | null;
  saving: boolean;
  onClose: () => void;
  onSave: (input: RentalMonthlyPaymentInput) => Promise<void>;
}) {
  const [date, setDate] = useState(localYmd());
  const [method, setMethod] = useState<'cash' | 'bank'>('cash');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!period) return;
    setDate(localYmd());
    setMethod('cash');
    setNote('');
  }, [period]);

  if (!period) return null;

  const submit = async () => {
    if (period.balance <= 0) return;
    try {
      await onSave({ periodId: period.id, date: dmy(date), method, note: note.trim() });
      onClose();
    } catch {}
  };

  return (
    <FormModalBoundary label="Lập phiếu thu tiền thuê" onClose={onClose} busy={saving} style={{ position: 'fixed', inset: 0, zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ position: 'absolute', inset: 0 }} onClick={saving ? undefined : onClose}/>
      <div className="ltn-quick-modal narrow ltn-finance-modal rental-payment-modal" style={{ position: 'relative' }}>
        <header className="ltn-quick-head">
          <div className="ltn-quick-title-row">
            <div className="ltn-quick-title">
              <div className="ltn-quick-icon"><ReceiptText size={20}/></div>
              <div>
                <h2>Lập phiếu thu tiền thuê</h2>
                <p>Xác nhận kỳ thuê, số tiền và hình thức thanh toán.</p>
              </div>
            </div>
            <button className="ltn-quick-close" onClick={onClose} aria-label="Đóng">×</button>
          </div>
          <div className="ltn-quick-context">
            <span className="ltn-context-chip"><strong>{period.name}</strong></span>
            <span className="ltn-context-chip">{period.startDate}–{period.endDate}</span>
            <span className="ltn-context-chip">Chỉ thu đủ một lần</span>
          </div>
        </header>

        <div className="ltn-quick-body">
          <section className="ltn-quick-card">
            <div className="rental-payment-summary">
              <div>
                <span>Số tiền phiếu thu</span>
                <strong>{fmtVND(period.balance)}</strong>
              </div>
              <small>{period.plannedSessions} buổi · {fmtVND(period.unitPrice)}/buổi</small>
            </div>

            <div className="ltn-inline-pair">
              <div className="ltn-quick-field">
                <label>Ngày thu</label>
                <input type="date" value={date} onChange={event => setDate(event.target.value)}/>
              </div>
              <div className="ltn-quick-field">
                <label>Kỳ thu</label>
                <input value={period.startDate + '–' + period.endDate} readOnly/>
              </div>
            </div>

            <div className="ltn-quick-field full">
              <label>Hình thức</label>
              <div className="ltn-pay-choice">
                <button type="button" className={method === 'bank' ? 'active' : ''} onClick={() => setMethod('bank')}>Chuyển khoản</button>
                <button type="button" className={method === 'cash' ? 'active' : ''} onClick={() => setMethod('cash')}>Tiền mặt</button>
              </div>
            </div>

            <div className="ltn-quick-field full">
              <label>Ghi chú</label>
              <textarea value={note} onChange={event => setNote(event.target.value)} rows={2} placeholder="Nội dung thu hoặc thông tin cần lưu" style={{ minHeight: 58, resize: 'vertical' }}/>
            </div>
          </section>
        </div>

        <div className="ltn-quick-foot ltn-finance-foot">
          <Button variant="outline" intent="neutral" onClick={onClose}>Hủy</Button>
          <Button intent="success" loading={saving} icon={<Save size={14}/>} onClick={() => void submit()}>
            {saving ? 'Đang lưu...' : 'Lưu phiếu thu'}
          </Button>
        </div>
      </div>
    </FormModalBoundary>
  );
}

const RentalReceiptImageTemplate = forwardRef<HTMLDivElement, { payment: RentalPayment; row: RentalRow; centerName: string }>(({ payment, row, centerName }, ref) => {
  const receiptNumber = payment.receiptNumber || payment.id;
  const paymentMethod = payment.method === 'bank' ? 'Chuyển khoản' : 'Tiền mặt';
  const rows = [
    ['Ngày thu', dmy(payment.date)],
    ['Người nộp', row.renterName || '---'],
    ['Phòng / suất thuê', `${row.roomName || 'Phòng học'} · ${row.name}`],
    ['Kỳ thu', `${dmy(row.period.startDate)} – ${dmy(row.period.endDate)}`],
    ['Số buổi / đơn giá', `${row.period.plannedSessions} buổi · ${fmtVND(row.period.unitPrice)}`],
    ['Hình thức', paymentMethod],
    ['Ghi chú', payment.note || 'Không có'],
  ];
  return <FinanceDocumentTemplate ref={ref} width={400}>
    <article className="ltn-finance-document ltn-finance-document-receipt">
      <header className="ltn-finance-document-header">
        <div><div className="ltn-finance-document-type"><span className="ltn-finance-document-icon"><DollarSign size={15}/></span><span>Phiếu thu</span></div><h2>{centerName}</h2></div>
        <div className="ltn-finance-document-number"><span>Số CT</span><strong>{receiptNumber}</strong></div>
      </header>
      <div className="ltn-finance-document-body">
        <div className="ltn-finance-document-rows">{rows.map(([label, value]) => <div className="ltn-finance-document-row" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
        <div className="ltn-finance-document-amount"><span>Số tiền đã thu</span><strong>{fmtVND(payment.amount)}</strong></div>
      </div>
    </article>
  </FinanceDocumentTemplate>;
});
RentalReceiptImageTemplate.displayName = 'RentalReceiptImageTemplate';

function RentalReceiptModal({ payment, row, centerName, onClose }: {
  payment: RentalPayment;
  row: RentalRow;
  centerName: string;
  onClose: () => void;
}) {
  const documentRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const saveImage = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const receiptNumber = payment.receiptNumber || payment.id;
      const filename = `phieu-thu-thue-phong-${safeFilePart(receiptNumber, 'phieu')}-${safeFilePart(row.renterName, 'nguoi-thue')}-${safeFilePart(payment.date, 'ngay-thu')}.png`;
      await saveDocumentPng(documentRef.current, filename);
      toast.success('Đã lưu ảnh phiếu thu thuê phòng PNG.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tạo ảnh phiếu thu thuê phòng.');
    } finally { setExporting(false); }
  };

  return (
    <div className="ltn-form-modal-overlay" style={{ position: 'fixed', inset: 0, zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ position: 'absolute', inset: 0 }} onClick={onClose}/>
      <div className="ltn-finance-document-modal" style={{ position: 'relative' }}>
        <RentalReceiptImageTemplate ref={documentRef} payment={payment} row={row} centerName={centerName}/>
        <footer className="ltn-finance-document-actions print:hidden">
          <Button intent="primary" fullWidth size="lg" loading={exporting} icon={<Download size={15}/>} onClick={saveImage}>{exporting ? 'Đang tạo ảnh...' : 'Lưu ảnh biên lai'}</Button>
          <button onClick={onClose}>Đóng lại</button>
        </footer>
      </div>
    </div>
  );
}

function VoidPaymentModal({ payment, saving, onClose, onSave }: {
  payment: RentalPayment | null;
  saving: boolean;
  onClose: () => void;
  onSave: (input: RentalVoidPaymentInput) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (payment) { setReason(''); setError(''); } }, [payment]);
  const submit = async () => {
    if (!payment) return;
    if (reason.trim().length < 5) { setError('Cần nhập lý do hủy ít nhất 5 ký tự.'); return; }
    try {
      await onSave({ paymentId: payment.id, reason: reason.trim() });
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Không thể hủy phiếu thu.');
    }
  };
  return <ModalForm open={!!payment} onClose={onClose} onSubmit={submit} title="Hủy phiếu thu" subtitle={payment ? `${dmy(payment.date)} · ${fmtVND(payment.amount)}` : ''} submitLabel="Xác nhận hủy" isSaving={saving}>
    <div style={{ padding: '10px 12px', marginBottom: 12, border: '1px solid #fecaca', borderRadius: 10, background: '#fff7f7', color: '#9f1239', fontSize: 12, fontWeight: 750 }}>Hủy phiếu sẽ trả kỳ thuê về chưa thu và được lưu audit.</div>
    {error && <div style={{ color: '#be123c', fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{error}</div>}
    <Input label="Lý do hủy" value={reason} onChange={setReason}/>
  </ModalForm>;
}

function EndSlotModal({ slot, saving, onClose, onSave }: { slot: RentalSlot | null; saving: boolean; onClose: () => void; onSave: (input: RentalEndSlotInput) => Promise<void> }) {
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('Ngừng thuê');
  const [error, setError] = useState('');
  useEffect(() => { if (slot) { const date = localYmd() < inputDate(slot.startDate) ? inputDate(slot.startDate) : localYmd(); setEndDate(date > inputDate(slot.endDate) ? inputDate(slot.endDate) : date); setReason('Ngừng thuê'); setError(''); } }, [slot]);
  const submit = async () => {
    if (!slot || saving) return;
    if (!slot.version || endDate < inputDate(slot.startDate) || endDate > inputDate(slot.endDate) || !reason.trim()) { setError('Chọn ngày trong thời hạn thuê và lý do hủy.'); return; }
    try { await onSave({ slotId: slot.id, expectedVersion: slot.version, endDate, reason: reason.trim() }); onClose(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Không thể hủy suất thuê.'); }
  };
  return <ModalForm open={!!slot} onClose={onClose} onSubmit={submit} title="Hủy suất thuê" subtitle={slot?.name} submitLabel="Xác nhận hủy" isSaving={saving}>
    <p>Ngừng thuê sau ngày cuối cùng bên dưới. Phiếu đã thu giữ nguyên; phần chưa thu được tính lại.</p>
    <Input label="Ngày thuê cuối cùng" type="date" value={endDate} onChange={setEndDate}/>
    <Select label="Lý do" value={reason} onChange={setReason} options={['Ngừng thuê', 'Đổi lịch thuê', 'Nhập nhầm', 'Khác'].map(value => ({ value, label: value }))}/>
    {error && <p role="alert">{error}</p>}
  </ModalForm>;
}

function SlotFormModal({ open, editing, pricePlans, saving, onClose, onSave }: {
  open: boolean;
  editing: RentalSlot | null;
  pricePlans: RentalPricePlan[];
  saving: boolean;
  onClose: () => void;
  onSave: (input: RentalSlotInput) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [renterName, setRenterName] = useState('');
  const [phone, setPhone] = useState('');
  const [startDate, setStartDate] = useState(localYmd());
  const [endDate, setEndDate] = useState('2027-05-31');
  const [effectiveFrom, setEffectiveFrom] = useState(localYmd());
  const [priceKey, setPriceKey] = useState('');
  const [count, setCount] = useState('2');
  const [schedules, setSchedules] = useState(defaultSchedules);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const availablePlans = useMemo(() => {
    const active = pricePlans.filter(plan => plan.status === 'active' && plan.amount > 0).sort((a, b) => a.order - b.order || a.amount - b.amount);
    if (editing?.unitPrice && !active.some(plan => plan.amount === editing.unitPrice)) {
      return [...active, { id: '', name: 'Đơn giá hiện tại', amount: editing.unitPrice, durationMinutes: 90, airConditioning: editing.unitPrice >= 70_000, status: 'active' as const, order: 999, note: '' }];
    }
    return active;
  }, [editing?.unitPrice, pricePlans]);
  const selectedPlan = availablePlans.find(plan => pricePlanValue(plan) === priceKey) || null;
  const basePlan = availablePlans.filter(plan => !plan.airConditioning).sort((a, b) => a.amount - b.amount)[0] || selectedPlan;

  useEffect(() => {
    if (!open) return;
    const parsedSchedules = editing ? parseRuleSchedules(editing.weeklyRule) : [];
    const nextSchedules = [...parsedSchedules, ...defaultSchedules].slice(0, 3);
    const targetPlan = availablePlans.find(plan => plan.amount === (editing?.unitPrice || 60_000)) || availablePlans[0];
    setName(editing?.name || '');
    setRenterName(editing?.renterName || '');
    setPhone(editing?.renterPhone || '');
    setStartDate(editing ? inputDate(editing.startDate) : localYmd());
    setEndDate(editing ? inputDate(editing.endDate) : '2027-05-31');
    setEffectiveFrom(editing && localYmd() < inputDate(editing.startDate) ? inputDate(editing.startDate) : localYmd());
    setPriceKey(targetPlan ? pricePlanValue(targetPlan) : '');
    setCount(String(Math.max(parsedSchedules.length, editing?.weeklySessions || 0, 2) >= 3 ? 3 : 2));
    setSchedules(nextSchedules);
    setNote(editing?.note || '');
    setError('');
  }, [availablePlans, editing, open]);

  const updateSchedule = (index: number, patch: Partial<(typeof schedules)[number]>) => setSchedules(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  const weekdayOptions = [1, 2, 3, 4, 5, 6].map(value => ({ value: String(value), label: `Thứ ${value + 1}` }));

  const submit = async () => {
    const selected = schedules.slice(0, Number(count));
    const normalizedPhone = normalizePhoneWithLeadingZero(phone);
    if (!name.trim() || !renterName.trim() || normalizedPhone.length < 9 || !selectedPlan) {
      setError('Cần nhập đủ tên suất, giáo viên, số điện thoại và bảng giá.');
      return;
    }
    if (endDate < startDate || (editing && (effectiveFrom < startDate || effectiveFrom > endDate)) || selected.some(item => item.endTime <= item.startTime)) {
      setError('Ngày kết thúc hoặc khung giờ chưa hợp lệ.');
      return;
    }
    try {
      await onSave({
        id: editing?.id,
        expectedVersion: editing?.version,
        effectiveFrom: editing ? effectiveFrom : undefined,
        name: name.trim(),
        renterName: renterName.trim(),
        renterPhone: normalizedPhone,
        roomName: 'Phòng học',
        startDate: dmy(startDate),
        endDate: dmy(endDate),
        unitPrice: selectedPlan.amount,
        pricePlanId: selectedPlan.id,
        scheduleSlots: selected,
        note: note.trim(),
      });
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : editing ? 'Không thể cập nhật suất thuê.' : 'Không thể tạo suất thuê.');
    }
  };

  return (
    <ModalForm open={open} onClose={onClose} onSubmit={submit} title={editing ? 'Sửa suất thuê' : 'Thêm suất thuê'} subtitle="Lịch cố định được dùng để tự tính số buổi từng tháng." submitLabel={editing ? 'Lưu thay đổi' : 'Tạo suất thuê'} isSaving={saving}>
      {error && <div style={{ color: '#be123c', fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{error}</div>}
      {editing && <div style={{ padding: '9px 11px', marginBottom: 12, border: '1px solid #c7d2fe', borderRadius: 10, background: '#eef2ff', color: '#4338ca', fontSize: 12, fontWeight: 750 }}>Kỳ đã thu được giữ nguyên. Lịch và giá mới chỉ tính lại các kỳ chưa thu.</div>}
      <div style={{ display: 'grid', gap: 12 }}>
        <section style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 12, background: '#fff' }}>
          <div style={{ marginBottom: 10, fontSize: 12, fontWeight: 900, color: '#475569' }}>Thông tin suất</div>
          <div className="rental-slot-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 12 }}>
            <Input label="Tên suất" value={name} onChange={setName}/>
            <Input label="Giáo viên" value={renterName} onChange={setRenterName}/>
            <Input label="Số điện thoại" value={phone} onChange={setPhone}/>
            <Input label="Ghi chú" value={note} onChange={setNote}/>
          </div>
        </section>
        <section style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 12, background: '#f8fafc' }}>
          <div style={{ marginBottom: 10, fontSize: 12, fontWeight: 900, color: '#475569' }}>Thời hạn và đơn giá</div>
          <div className="rental-slot-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 12 }}>
            <Input label="Ngày bắt đầu" type="date" value={startDate} onChange={setStartDate}/>
            <Input label="Ngày kết thúc" type="date" value={endDate} onChange={setEndDate}/>
            {editing && <Input label="Áp dụng thay đổi từ" type="date" value={effectiveFrom} onChange={setEffectiveFrom}/>}
            <Select label="Bảng giá" value={priceKey} onChange={setPriceKey} options={availablePlans.map(plan => ({ value: pricePlanValue(plan), label: pricePlanLabel(plan) }))}/>
            <Select label="Số buổi/tuần" value={count} onChange={setCount} options={[{ value: '2', label: '2 buổi/tuần' }, { value: '3', label: '3 buổi/tuần' }]}/>
          </div>
          {selectedPlan && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 10, padding: '9px 11px', borderRadius: 9, background: selectedPlan.airConditioning ? '#fff7ed' : '#ecfdf5', color: '#475569', fontSize: 12, fontWeight: 750 }}>
            <span>{selectedPlan.airConditioning && basePlan ? `${fmtVND(basePlan.amount)} + ${fmtVND(selectedPlan.amount - basePlan.amount)} điều hòa` : 'Không điều hòa'}</span>
            <MoneyText value={selectedPlan.amount}/>
          </div>}
        </section>
      </div>
      <section style={{ display: 'grid', gap: 10, marginTop: 12, padding: 12, border: '1px solid #e2e8f0', borderRadius: 12, background: '#fff' }}>
        <div style={{ fontSize: 12, fontWeight: 900, color: '#475569' }}>Lịch cố định</div>
        {schedules.slice(0, Number(count)).map((item, index) => (
          <div key={index} className="rental-schedule-input-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
            <Select label={`Lịch ${index + 1}`} value={String(item.weekday)} onChange={value => updateSchedule(index, { weekday: Number(value) })} options={weekdayOptions}/>
            <Input label="Bắt đầu" type="time" value={item.startTime} onChange={value => updateSchedule(index, { startTime: value })}/>
            <Input label="Kết thúc" type="time" value={item.endTime} onChange={value => updateSchedule(index, { endTime: value })}/>
          </div>
        ))}
      </section>
    </ModalForm>
  );
}

export default function RoomRentalTab(props: Props) {
  const [selected, setSelected] = useState<RentalRow | null>(null);
  const [collecting, setCollecting] = useState<RentalMonthlyPeriod | null>(null);
  const [slotFormOpen, setSlotFormOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<RentalSlot | null>(null);
  const [voidingPayment, setVoidingPayment] = useState<RentalPayment | null>(null);
  const [endingSlot, setEndingSlot] = useState<RentalSlot | null>(null);
  const [receipt, setReceipt] = useState<{ payment: RentalPayment; row: RentalRow } | null>(null);

  const slotById = useMemo(() => Object.fromEntries(props.slots.map(slot => [slot.id, slot])), [props.slots]);
  const rows = useMemo(() => props.monthlyPeriods.map(period => {
    const slot = slotById[period.slotId];
    return slot ? { ...slot, period } : null;
  }).filter((row): row is RentalRow => !!row && !(row.status === 'ended' && row.period.due === 0 && row.period.paid === 0 && row.period.balance === 0)), [props.monthlyPeriods, slotById]);

  const totalSessions = rows.reduce((sum, row) => sum + row.period.plannedSessions, 0);
  const totalDue = rows.reduce((sum, row) => sum + row.period.due, 0);
  const totalPaid = rows.reduce((sum, row) => sum + row.period.paid, 0);
  const totalBalance = rows.reduce((sum, row) => sum + row.period.balance, 0);
  const monthOptions = useMemo(() => rentalMonthOptions(props.month), [props.month]);

  const paymentsForSelected = selected ? props.payments.filter(payment => payment.monthlyPeriodId === selected.period.id) : [];
  const selectedPricePlan = selected ? props.pricePlans.find(plan => plan.amount === selected.unitPrice) : null;
  const openZalo = (phone: string) => window.open(`https://zalo.me/${normalizePhoneWithLeadingZero(phone)}`, '_blank', 'noopener,noreferrer');
  const openCollect = (period: RentalMonthlyPeriod) => { if (!props.readOnly && period.balance > 0) setCollecting(period); };
  const openAdd = () => { if (!props.readOnly) { setEditingSlot(null); setSlotFormOpen(true); } };
  const openEdit = (slot: RentalSlot) => { if (!props.readOnly) { setSelected(null); setEditingSlot(slot); setSlotFormOpen(true); } };
  const openEnd = (slot: RentalSlot) => { if (!props.readOnly && props.onEndSlot && slot.status !== 'ended') { setSelected(null); setEndingSlot(slot); } };

  const columns = [
    { key: 'name', label: 'Suất thuê', width: 130, render: (_: unknown, row: RentalRow) => <strong>{row.name}</strong> },
    { key: 'schedule', label: 'Lịch', width: 190, render: (_: unknown, row: RentalRow) => <div style={{ display: 'grid', gap: 3 }}>{expandedRuleLines(row.weeklyRule).map(line => <span key={line} style={{ whiteSpace: 'nowrap' }}>{line}</span>)}</div> },
    { key: 'period', label: 'Kỳ hiện tại', width: 165, render: (_: unknown, row: RentalRow) => `${row.period.startDate}–${row.period.endDate}` },
    { key: 'sessions', label: 'Số buổi', width: 90, align: 'center' as const, render: (_: unknown, row: RentalRow) => row.period.plannedSessions },
    { key: 'amount', label: 'Tiền thuê', width: 125, align: 'right' as const, render: (_: unknown, row: RentalRow) => <MoneyText value={row.period.due}/> },
    { key: 'status', label: 'Trạng thái', width: 105, render: (_: unknown, row: RentalRow) => statusBadge(row.period.status) },
    { key: 'actions', label: 'Thao tác', width: 220, align: 'right' as const, render: (_: unknown, row: RentalRow) => (
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }} onClick={event => event.stopPropagation()}>
        <Button size="xs" variant="outline" disabled={props.readOnly || row.period.balance <= 0} onClick={() => openCollect(row.period)}>Thu</Button>
        <Button size="xs" variant="ghost" onClick={() => setSelected(row)}>•••</Button>
        {!props.readOnly && row.status !== 'ended' && <Button size="xs" variant="ghost" onClick={() => openEdit(row)}>Sửa</Button>}
        {!props.readOnly && props.onEndSlot && row.status !== 'ended' && <Button size="xs" intent="danger" variant="ghost" onClick={() => openEnd(row)}>Hủy suất</Button>}
      </div>
    ) },
  ];

  const tabs: { id: OperationsSub; label: string }[] = [
    { id: 'schedule', label: 'Lịch dạy' },
    { id: 'lessons', label: 'Buổi học' },
    { id: 'rental', label: 'Thuê phòng' },
  ];

  return (
    <div className="room-rental-monthly" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 12, width: '100%', maxWidth: '100%', minWidth: 0 }}>
      <style>{`
        .room-rental-monthly .ltn-data-table{table-layout:fixed}
        .room-rental-monthly .rental-mobile-list{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;width:100%;min-width:0}
        .rental-detail-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
        .rental-detail-content{display:grid;gap:12px}
        .rental-detail-section{border:1px solid #e2e8f0;border-radius:12px;background:#fff;overflow:hidden}
        .rental-detail-section-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-bottom:1px solid #e2e8f0;background:#f8fafc}
        .rental-detail-section-title{display:flex;align-items:center;gap:7px;margin:0;color:#334155;font-size:12px;font-weight:900}
        .rental-detail-section-count{color:#6366f1;background:#eef2ff;border:1px solid #c7d2fe;border-radius:999px;padding:2px 7px;font-size:10px;font-weight:900;white-space:nowrap}
        .rental-detail-meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));background:#fff}
        .rental-detail-meta-item{min-width:0;padding:11px 12px;border-right:1px solid #e2e8f0}
        .rental-detail-meta-item:last-child{border-right:0}
        .rental-detail-meta-label{margin:0;color:#94a3b8;font-size:10px;font-weight:900;text-transform:uppercase;letter-spacing:.05em}
        .rental-detail-meta-value{margin:4px 0 0;color:#0f172a;font-size:13px;font-weight:900;line-height:1.3}
        .rental-detail-meta-note{margin:3px 0 0;color:#64748b;font-size:11px;font-weight:700;line-height:1.3}
        .rental-detail-schedule-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:10px 12px 12px}
        .rental-detail-schedule-card{min-width:0;padding:10px;border:1px solid #ddd6fe;border-left:3px solid #6366f1;border-radius:10px;background:#fafaff}
        .rental-detail-schedule-day{display:inline-flex;padding:2px 7px;border-radius:999px;background:#eef2ff;color:#4f46e5;font-size:10px;font-weight:900}
        .rental-detail-schedule-time{margin:6px 0 0;color:#1e293b;font-size:13px;font-weight:900;white-space:nowrap}
        .rental-payment-summary{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:13px 14px;border:1px solid #c7d2fe;border-radius:14px;background:#eef2ff}.rental-payment-summary>div{display:flex;align-items:baseline;justify-content:space-between;gap:16px;flex:1}.rental-payment-summary span{color:#64748b;font-size:11px;font-weight:850;text-transform:uppercase;letter-spacing:.04em}.rental-payment-summary strong{color:#3730a3;font-size:22px;font-weight:950;white-space:nowrap}.rental-payment-summary small{color:#64748b;font-size:11px;font-weight:750;white-space:nowrap}
        .rental-detail-payment-empty{display:flex;align-items:center;gap:8px;padding:11px 12px;color:#64748b;background:#fff;font-size:12px;font-weight:750}
        .rental-detail-payment-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border-bottom:1px solid #eef2f7;font-size:12px}
        .rental-detail-payment-row:last-child{border-bottom:0}
        .rental-receipt{padding:12px;border-bottom:1px solid #eef2f7}.rental-receipt:last-child{border-bottom:0}
        .rental-receipt-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.rental-receipt-head strong{color:#0f172a;font-size:13px}
        .rental-receipt-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 14px;margin-top:10px}
        .rental-receipt-field span{display:block;color:#94a3b8;font-size:9px;font-weight:900;text-transform:uppercase}.rental-receipt-field b{display:block;margin-top:2px;color:#334155;font-size:12px}
        .rental-receipt-confirmation{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:7px}.rental-receipt-confirmation>span{color:#94a3b8;font-size:9px;font-weight:900;text-transform:uppercase}.rental-receipt-confirmation>b{color:#475569;font-size:11px}.rental-receipt-stamp{width:112px;height:112px;border:3px double #059669;border-radius:999px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;color:#047857;background:#ecfdf5}.rental-receipt-stamp strong{font-size:16px;letter-spacing:.08em}
        @media(max-width:720px){
          .room-rental-monthly{overflow-x:hidden}
          .room-rental-monthly>*{min-width:0;max-width:100%}
          .room-rental-monthly .ltn-page-toolbar-controls{overflow-x:visible;flex-wrap:wrap!important;width:100%;max-width:100%}
          .room-rental-monthly .ltn-page-toolbar-controls>div:first-child{max-width:100%;overflow-x:auto}
          .room-rental-monthly .ltn-page-toolbar-controls>div:first-child button{padding:7px 8px!important;font-size:12px!important}
          .room-rental-monthly .rental-schedule-input-row,.rental-slot-grid-2{grid-template-columns:1fr!important}
          .rental-detail-summary{grid-template-columns:repeat(2,minmax(0,1fr))}
          .rental-detail-meta{grid-template-columns:repeat(2,minmax(0,1fr))}
          .rental-detail-meta-item{border-right:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0}
          .rental-detail-meta-item:nth-child(2n){border-right:0}
          .rental-detail-meta-item:nth-last-child(-n+2){border-bottom:0}
          .rental-detail-schedule-grid{grid-template-columns:1fr}
          .rental-receipt-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
          .rental-payment-summary{align-items:flex-start;flex-direction:column;gap:5px}.rental-payment-summary>div{width:100%}.rental-payment-summary strong{font-size:20px}.rental-payment-summary small{white-space:normal}
        }
      `}</style>
      <PageToolbar
        title="Vận hành"
        actions={<div style={{ display: 'flex', gap: 6 }}>
          {rows.some(r => r.period.balance > 0) && !props.readOnly && (
            <Button size="sm" intent="success" icon={<Banknote size={15}/>} onClick={() => { const open = rows.find(r => r.period.balance > 0); if (open) openCollect(open.period); }}>
              Lập phiếu thu
            </Button>
          )}
          <Button size="sm" variant="outline" icon={<Plus size={15}/>} disabled={props.readOnly} onClick={openAdd}>Thêm suất</Button>
        </div>}
        controlsStyle={{ flex: '1 1 auto', minWidth: 0, flexWrap: 'nowrap' }}
      >
        <ToolbarTabs tabs={tabs} active={props.sub} onChange={props.setSub}/>
        <Select value={props.month} onChange={props.setMonth} options={monthOptions} size="sm" style={{ width: 116, flexShrink: 0 }}/>
      </PageToolbar>

      {props.loadError && <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', border: '1px solid #fecaca', borderRadius: 10, background: '#fff7f7', color: '#991b1b', fontSize: 13, fontWeight: 700 }}><span>{props.loadError}</span><Button size="xs" variant="outline" onClick={() => void props.onReload()}>Thử lại</Button></div>}
      {props.source === 'firebase' && props.readOnly && <div role="status" style={{ padding: '9px 12px', border: '1px solid #bfdbfe', borderRadius: 10, background: '#eff6ff', color: '#1d4ed8', fontSize: 12, fontWeight: 800 }}>Dữ liệu Firebase · Chế độ chỉ đọc</div>}

      {/* Lịch thuê cố định tham khảo của Cô Nhi & Thầy Bách */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
        {FIXED_RENTAL_SCHEDULES.map(item => {
          const matchedSlots = props.slots.filter(s => normText(s.renterName || s.name).includes(item.matchKey));
          const activeSlot = matchedSlots.find(s => s.status !== 'ended') || matchedSlots[0];
          const phone = activeSlot ? normalizePhoneWithLeadingZero(activeSlot.renterPhone) : '';
          const prices = [...new Set(matchedSlots.map(s => Number(s.unitPrice || 0)).filter(n => n > 0))];
          return (
            <section key={item.teacher} style={{ border: `1px solid ${item.border}`, borderRadius: 12, background: '#fff', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '9px 12px', background: item.bg, borderBottom: `1px solid ${item.border}` }}>
                <strong style={{ fontSize: 13, color: item.tone }}>{item.teacher}</strong>
                <span style={{ fontSize: 11, fontWeight: 800, color: item.tone, background: '#fff', padding: '2px 8px', borderRadius: 999, border: `1px solid ${item.border}` }}>{item.totalLabel}</span>
              </div>
              <div style={{ padding: '10px 12px', display: 'grid', gap: 6, fontSize: 12.5, color: '#334155', flex: 1 }}>
                {item.groups.map(group => (
                  <div key={group.label} style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                    <strong style={{ color: '#0f172a', minWidth: 82 }}>{group.label}:</strong>
                    <span>{group.slots.join(' · ')}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', padding: '8px 12px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', fontSize: 12, color: '#475569' }}>
                <span>
                  Giá: <strong style={{ color: '#0f172a' }}>{prices.length ? prices.map(p => `${fmtVND(p)}/buổi`).join(' · ') : 'Chưa lưu đơn giá'}</strong>
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {phone ? (
                    <>
                      <a href={`tel:${phone}`} style={{ color: '#4f46e5', fontWeight: 800, textDecoration: 'none' }}>{phone}</a>
                      <Button size="xs" variant="outline" icon={<ZaloMark size={14}/>} aria-label="Nhắn Zalo" onClick={() => openZalo(phone)}>Nhắn</Button>
                    </>
                  ) : (
                    <span style={{ color: '#94a3b8' }}>Chưa có SĐT</span>
                  )}
                </span>
              </div>
            </section>
          );
        })}
      </div>

      {/* Tổng hợp thu thuê phòng tháng này + lịch sử phiếu thu */}
      <ActionableKpiGrid>
        <ActionableKpi icon={Banknote} value={<MoneyText value={totalPaid} compact tone="success"/>} label={`Đã thu T${Number(props.month.slice(5, 7))}/${props.month.slice(0, 4)}`} sub={`${props.payments.length} phiếu thu`} tone="success"/>
        <ActionableKpi icon={Wallet} value={<MoneyText value={totalBalance} compact tone={totalBalance ? 'warning' : 'success'}/>} label="Còn thu theo kỳ cũ" sub={`${rows.filter(r => r.period.balance > 0).length} suất chưa thu đủ`} tone={totalBalance ? 'warning' : 'success'}/>
      </ActionableKpiGrid>

      <section style={{ border: '1px solid #e2e8f0', borderRadius: 12, background: '#fff', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
          <strong style={{ fontSize: 13, color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: 6 }}><ReceiptText size={15} color="#059669"/>Phiếu thu thuê phòng tháng {props.month.slice(5, 7)}/{props.month.slice(0, 4)}</strong>
          <span style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>{props.payments.length} phiếu</span>
        </div>
        {props.payments.length === 0 ? (
          <div style={{ padding: '14px', fontSize: 13, color: '#64748b' }}>Chưa có phiếu thu thuê phòng trong tháng này.</div>
        ) : (
          <div>
            {props.payments.map(payment => {
              const matchedRow = rows.find(r => r.period.id === payment.monthlyPeriodId || r.id === payment.slotId);
              return (
                <div key={payment.id} className="rental-detail-payment-row">
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ color: '#0f172a' }}>{matchedRow ? `${matchedRow.renterName} · ${matchedRow.name}` : payment.receiptNumber || payment.id}</strong>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>
                      Ngày thu {dmy(payment.date)} · {payment.method === 'bank' ? 'Chuyển khoản' : 'Tiền mặt'}{payment.note ? ` · ${payment.note}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <MoneyText value={payment.amount} tone="success" />
                    {matchedRow && <Button size="xs" variant="outline" onClick={() => setReceipt({ payment, row: matchedRow })}>Biên lai</Button>}
                    {!props.readOnly && props.onVoidPayment && <Button size="xs" variant="ghost" onClick={() => setVoidingPayment(payment)}>Hủy</Button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <details style={{ border: '1px solid #e2e8f0', borderRadius: 12, background: '#fff', padding: '10px 12px' }}>
        <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 800, color: '#475569' }}>
          Quản lý suất & kỳ chi tiết (lịch sử cũ · {rows.length} suất)
        </summary>
        <div style={{ marginTop: 10 }}>
      <ResponsiveDataViews desktop={<div className="rental-desktop-table">
        <DataTable<RentalRow> columns={columns} data={rows} rowKey="id" loading={props.loading} emptyText={props.loading ? 'Đang tải dữ liệu thuê phòng...' : 'Không có suất thuê trong tháng này'} onRowClick={row => setSelected(row)}/>
      </div>} mobile={<div className="rental-mobile-list">
        {props.loading && rows.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: 13, fontWeight: 700 }}>Đang tải dữ liệu thuê phòng...</div>}
        {rows.map(row => (
          <MobileCard
            key={row.id}
            title={row.name}
            subtitle={<span style={{ display: 'grid', gap: 2 }}>{expandedRuleLines(row.weeklyRule).map(line => <span key={line}>{line}</span>)}</span>}
            badge={statusBadge(row.period.status)}
            rows={[
              { label: 'Kỳ hiện tại', value: `${row.period.startDate}–${row.period.endDate}` },
              { label: 'Số buổi', value: row.period.plannedSessions },
              { label: 'Tiền thuê', value: <MoneyText value={row.period.due}/> },
            ]}
            actions={<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} onClick={event => event.stopPropagation()}>
              <Button size="xs" variant="outline" disabled={props.readOnly || row.period.balance <= 0} onClick={() => openCollect(row.period)}>Thu</Button>
              <Button size="xs" variant="ghost" onClick={() => setSelected(row)}>Chi tiết</Button>
              {!props.readOnly && row.status !== 'ended' && <Button size="xs" variant="ghost" onClick={() => openEdit(row)}>Sửa</Button>}
              {!props.readOnly && props.onEndSlot && row.status !== 'ended' && <Button size="xs" intent="danger" variant="ghost" onClick={() => openEnd(row)}>Hủy suất</Button>}
            </div>}
            onClick={() => setSelected(row)}
          />
        ))}
        {!props.loading && rows.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#94a3b8', fontSize: 13, fontWeight: 700 }}>Không có suất thuê trong tháng này.</div>}
      </div>} />
        </div>
      </details>

      <PaymentModal period={collecting} saving={props.saving} onClose={() => setCollecting(null)} onSave={props.onSaveMonthlyPayment}/>
      {props.onVoidPayment && <VoidPaymentModal payment={voidingPayment} saving={props.saving} onClose={() => setVoidingPayment(null)} onSave={props.onVoidPayment}/>}
      <SlotFormModal open={slotFormOpen} editing={editingSlot} pricePlans={props.pricePlans} saving={props.saving} onClose={() => setSlotFormOpen(false)} onSave={props.onSaveSlot}/>
      {props.onEndSlot && <EndSlotModal slot={endingSlot} saving={props.saving} onClose={() => setEndingSlot(null)} onSave={props.onEndSlot}/>}

      {selected && <DetailModal
        open
        onClose={() => setSelected(null)}
        title={selected.name}
        subtitle={`${selected.renterName} · ${normalizePhoneWithLeadingZero(selected.renterPhone)}`}
        status={statusBadge(selected.period.status)}
        primaryAction={<div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {!props.readOnly && selected.period.balance > 0 && <Button size="sm" intent="success" variant="outline" icon={<Banknote size={14}/>} onClick={() => openCollect(selected.period)}>Thu tiền</Button>}
          {!props.readOnly && selected.status !== 'ended' && <Button size="sm" icon={<Pencil size={14}/>} onClick={() => openEdit(selected)}>Sửa</Button>}
          {!props.readOnly && props.onEndSlot && selected.status !== 'ended' && <Button size="sm" intent="danger" variant="outline" onClick={() => openEnd(selected)}>Hủy suất thuê</Button>}
          <Button size="sm" variant="outline" icon={<ZaloMark size={18}/>} aria-label="Nhắn Zalo" onClick={() => openZalo(selected.renterPhone)}>Nhắn</Button>
        </div>}
        width={720}
        summary={<div className="rental-detail-summary">
          <DetailMetric label="Số buổi" value={selected.period.plannedSessions} tone="sky" valueSize={18}/>
          <DetailMetric label="Tiền thuê" value={fmtVND(selected.period.due)} tone="violet" valueSize={18} truncate/>
          <DetailMetric label="Đã thu" value={fmtVND(selected.period.paid)} tone="emerald" valueSize={18} truncate/>
          <DetailMetric label="Còn thu" value={fmtVND(selected.period.balance)} tone={selected.period.balance > 0 ? 'amber' : 'emerald'} valueSize={18} truncate/>
        </div>}
      >
        <div className="rental-detail-content">
          <section className="rental-detail-section">
            <div className="rental-detail-meta">
              <div className="rental-detail-meta-item">
                <p className="rental-detail-meta-label">Phòng</p>
                <p className="rental-detail-meta-value">{selected.roomName}</p>
                <p className="rental-detail-meta-note">Lịch thuê cố định</p>
              </div>
              <div className="rental-detail-meta-item">
                <p className="rental-detail-meta-label">Thời hạn thuê</p>
                <p className="rental-detail-meta-value">{dmy(selected.startDate)}–{dmy(selected.endDate)}</p>
                <p className="rental-detail-meta-note">Đến hết thời hạn đã đăng ký</p>
              </div>
              <div className="rental-detail-meta-item">
                <p className="rental-detail-meta-label">Kỳ tháng</p>
                <p className="rental-detail-meta-value">{dmy(selected.period.startDate)}–{dmy(selected.period.endDate)}</p>
                <p className="rental-detail-meta-note">Buổi cuối {selected.period.lastSessionDate || '—'}</p>
              </div>
              <div className="rental-detail-meta-item">
                <p className="rental-detail-meta-label">Đơn giá</p>
                <p className="rental-detail-meta-value">{fmtVND(selected.unitPrice)}/buổi</p>
                <p className="rental-detail-meta-note">{selectedPricePlan?.airConditioning ? 'Có điều hòa · +10.000đ' : 'Không điều hòa'}</p>
              </div>
            </div>
          </section>

          <section className="rental-detail-section">
            <div className="rental-detail-section-head">
              <p className="rental-detail-section-title"><CalendarDays size={15} color="#4f46e5"/>Lịch cố định</p>
              <span className="rental-detail-section-count">{expandedRuleLines(selected.weeklyRule).length} buổi/tuần</span>
            </div>
            <div className="rental-detail-schedule-grid">
              {expandedRuleLines(selected.weeklyRule).map(line => {
                const [day, ...timeParts] = line.split('·');
                const dayLabel = day.trim().replace(/^T(\d)$/i, 'Thứ $1');
                return <div key={line} className="rental-detail-schedule-card">
                  <span className="rental-detail-schedule-day">{dayLabel}</span>
                  <p className="rental-detail-schedule-time">{timeParts.join('·').trim()}</p>
                </div>;
              })}
            </div>
          </section>

          <section className="rental-detail-section">
            <div className="rental-detail-section-head">
              <p className="rental-detail-section-title"><ReceiptText size={15} color="#059669"/>Phiếu thu tháng</p>
              {paymentsForSelected.length > 0 && <span className="rental-detail-section-count">{paymentsForSelected.length} phiếu</span>}
            </div>
            {paymentsForSelected.length === 0
              ? <div className="rental-detail-payment-empty"><ReceiptText size={15}/>Chưa có phiếu thu trong kỳ này.</div>
              : paymentsForSelected.map(payment => <article key={payment.id} className="rental-receipt">
                <div className="rental-receipt-head">
                  <strong>{payment.receiptNumber || payment.id}</strong>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><MoneyText value={payment.amount}/><Button size="xs" variant="outline" icon={<ReceiptText size={13}/>} onClick={() => setReceipt({ payment, row: selected })}>Biên lai</Button>{!props.readOnly && props.onVoidPayment && <Button size="xs" variant="ghost" onClick={() => setVoidingPayment(payment)}>Hủy</Button>}</span>
                </div>
                <div className="rental-receipt-grid">
                  <div className="rental-receipt-field"><span>Người thuê</span><b>{selected.renterName}</b></div>
                  <div className="rental-receipt-field"><span>Liên hệ</span><b>{normalizePhoneWithLeadingZero(selected.renterPhone) || 'Chưa cập nhật'}</b></div>
                  <div className="rental-receipt-field"><span>Phòng / suất</span><b>{selected.roomName} · {selected.name}</b></div>
                  <div className="rental-receipt-field"><span>Kỳ thu</span><b>{dmy(selected.period.startDate)}–{dmy(selected.period.endDate)}</b></div>
                  <div className="rental-receipt-field"><span>Ngày thu</span><b>{dmy(payment.date)}</b></div>
                  <div className="rental-receipt-field"><span>Phương thức</span><b>{payment.method === 'bank' ? 'Chuyển khoản' : 'Tiền mặt'}</b></div>
                  <div className="rental-receipt-field"><span>Trạng thái</span><b>Đã xác nhận</b></div>
                  <div className="rental-receipt-field"><span>Ghi chú</span><b>{payment.note || 'Không có ghi chú'}</b></div>
                  <div className="rental-receipt-field"><span>Thời điểm tạo</span><b>{payment.createdAt ? formatDate(payment.createdAt) : 'Chưa cập nhật'}</b></div>
                </div>
              </article>)}
          </section>
        </div>
      </DetailModal>}
      {receipt && <RentalReceiptModal payment={receipt.payment} row={receipt.row} centerName={props.centerName} onClose={() => setReceipt(null)}/>}
    </div>
  );
}
