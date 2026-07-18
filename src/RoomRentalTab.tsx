import { useEffect, useMemo, useState } from 'react';
import { Banknote, CalendarDays, MessageCircle, Pencil, Plus, ReceiptText, Wallet } from 'lucide-react';

import { Button, Input, Select } from './dsComponents';
import type { OperationsSub, RentalMonthlyPeriod, RentalPayment, RentalPricePlan, RentalSlot } from './types';
import type { RentalMonthlyPaymentInput, RentalSlotInput, RentalVoidPaymentInput } from './useRoomRental';
import { ActionableKpi, ActionableKpiGrid, DataTable, DetailMetric, DetailModal, MobileCard, ModalForm, MoneyText, PageToolbar, StatusBadge, ToolbarTabs } from './uiSystem';

type Props = {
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
};

type RentalRow = RentalSlot & { period: RentalMonthlyPeriod };

const localYmd = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const dmy = (value: string) => value.includes('-') ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : value;
const inputDate = (value: string) => /^\d{2}\/\d{2}\/\d{4}$/.test(value) ? `${value.slice(6, 10)}-${value.slice(3, 5)}-${value.slice(0, 2)}` : value.slice(0, 10);
const phoneDigits = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return digits.length === 9 ? `0${digits}` : digits;
};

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
const pricePlanLabel = (plan: RentalPricePlan) => `${plan.amount.toLocaleString('vi-VN')}đ — ${plan.airConditioning ? 'Có điều hòa' : 'Không điều hòa'}`;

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

  const submit = async () => {
    if (!period || period.balance <= 0) return;
    try {
      await onSave({ periodId: period.id, date: dmy(date), method, note: note.trim() });
      onClose();
    } catch {}
  };

  return (
    <ModalForm open={!!period} onClose={onClose} onSubmit={submit} title="Thu tiền thuê" subtitle={period ? `${period.name} · ${period.startDate}–${period.endDate}` : ''} submitLabel="Xác nhận thu đủ" isSaving={saving}>
      <div style={{ padding: '14px 16px', marginBottom: 14, border: '1px solid #c7d2fe', borderRadius: 12, background: '#eef2ff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: '#475569' }}>Số tiền thu đủ</span>
        <MoneyText value={period?.balance || 0}/>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
        <Input label="Ngày thu" type="date" value={date} onChange={setDate}/>
        <Select label="Hình thức" value={method} onChange={value => setMethod(value as 'cash' | 'bank')} options={[{ value: 'cash', label: 'Tiền mặt' }, { value: 'bank', label: 'Chuyển khoản' }]}/>
        <Input label="Ghi chú" value={note} onChange={setNote}/>
      </div>
    </ModalForm>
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
  return <ModalForm open={!!payment} onClose={onClose} onSubmit={submit} title="Hủy phiếu thu" subtitle={payment ? `${payment.date} · ${payment.amount.toLocaleString('vi-VN')}đ` : ''} submitLabel="Xác nhận hủy" isSaving={saving}>
    <div style={{ padding: '10px 12px', marginBottom: 12, border: '1px solid #fecaca', borderRadius: 10, background: '#fff7f7', color: '#9f1239', fontSize: 12, fontWeight: 750 }}>Hủy phiếu sẽ trả kỳ thuê về chưa thu và được lưu audit.</div>
    {error && <div style={{ color: '#be123c', fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{error}</div>}
    <Input label="Lý do hủy" value={reason} onChange={setReason}/>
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
    const normalizedPhone = phoneDigits(phone);
    if (!name.trim() || !renterName.trim() || normalizedPhone.length < 9 || !selectedPlan) {
      setError('Cần nhập đủ tên suất, giáo viên, số điện thoại và bảng giá.');
      return;
    }
    if (endDate < startDate || selected.some(item => item.endTime <= item.startTime)) {
      setError('Ngày kết thúc hoặc khung giờ chưa hợp lệ.');
      return;
    }
    try {
      await onSave({
        id: editing?.id,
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
            <Select label="Bảng giá" value={priceKey} onChange={setPriceKey} options={availablePlans.map(plan => ({ value: pricePlanValue(plan), label: pricePlanLabel(plan) }))}/>
            <Select label="Số buổi/tuần" value={count} onChange={setCount} options={[{ value: '2', label: '2 buổi/tuần' }, { value: '3', label: '3 buổi/tuần' }]}/>
          </div>
          {selectedPlan && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 10, padding: '9px 11px', borderRadius: 9, background: selectedPlan.airConditioning ? '#fff7ed' : '#ecfdf5', color: '#475569', fontSize: 12, fontWeight: 750 }}>
            <span>{selectedPlan.airConditioning && basePlan ? `${basePlan.amount.toLocaleString('vi-VN')}đ + ${(selectedPlan.amount - basePlan.amount).toLocaleString('vi-VN')}đ điều hòa` : 'Không điều hòa'}</span>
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

  const slotById = useMemo(() => Object.fromEntries(props.slots.map(slot => [slot.id, slot])), [props.slots]);
  const rows = useMemo(() => props.monthlyPeriods.map(period => {
    const slot = slotById[period.slotId];
    return slot ? { ...slot, period } : null;
  }).filter((row): row is RentalRow => !!row), [props.monthlyPeriods, slotById]);

  const totalSessions = rows.reduce((sum, row) => sum + row.period.plannedSessions, 0);
  const totalDue = rows.reduce((sum, row) => sum + row.period.due, 0);
  const totalPaid = rows.reduce((sum, row) => sum + row.period.paid, 0);
  const totalBalance = rows.reduce((sum, row) => sum + row.period.balance, 0);
  const monthOptions = useMemo(() => rentalMonthOptions(props.month), [props.month]);

  const paymentsForSelected = selected ? props.payments.filter(payment => payment.monthlyPeriodId === selected.period.id) : [];
  const selectedPricePlan = selected ? props.pricePlans.find(plan => plan.amount === selected.unitPrice) : null;
  const openZalo = (phone: string) => window.open(`https://zalo.me/${phoneDigits(phone)}`, '_blank', 'noopener,noreferrer');
  const openCollect = (period: RentalMonthlyPeriod) => { if (!props.readOnly && period.balance > 0) setCollecting(period); };
  const openAdd = () => { if (!props.readOnly) { setEditingSlot(null); setSlotFormOpen(true); } };
  const openEdit = (slot: RentalSlot) => { if (!props.readOnly) { setSelected(null); setEditingSlot(slot); setSlotFormOpen(true); } };

  const columns = [
    { key: 'name', label: 'Suất thuê', width: 130, render: (_: unknown, row: RentalRow) => <strong>{row.name}</strong> },
    { key: 'schedule', label: 'Lịch', width: 190, render: (_: unknown, row: RentalRow) => <div style={{ display: 'grid', gap: 3 }}>{expandedRuleLines(row.weeklyRule).map(line => <span key={line} style={{ whiteSpace: 'nowrap' }}>{line}</span>)}</div> },
    { key: 'period', label: 'Kỳ hiện tại', width: 165, render: (_: unknown, row: RentalRow) => `${row.period.startDate}–${row.period.endDate}` },
    { key: 'sessions', label: 'Số buổi', width: 90, align: 'center' as const, render: (_: unknown, row: RentalRow) => row.period.plannedSessions },
    { key: 'amount', label: 'Tiền thuê', width: 125, align: 'right' as const, render: (_: unknown, row: RentalRow) => <MoneyText value={row.period.due}/> },
    { key: 'status', label: 'Trạng thái', width: 105, render: (_: unknown, row: RentalRow) => statusBadge(row.period.status) },
    { key: 'actions', label: 'Thao tác', width: 145, align: 'right' as const, render: (_: unknown, row: RentalRow) => (
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }} onClick={event => event.stopPropagation()}>
        <Button size="xs" variant="outline" disabled={props.readOnly || row.period.balance <= 0} onClick={() => openCollect(row.period)}>Thu</Button>
        <Button size="xs" variant="ghost" onClick={() => setSelected(row)}>•••</Button>
      </div>
    ) },
  ];

  const tabs: { id: OperationsSub; label: string }[] = [
    { id: 'schedule', label: 'Lịch dạy' },
    { id: 'lessons', label: 'Buổi học' },
    { id: 'attendance', label: 'Chuyên cần' },
    { id: 'rental', label: 'Thuê phòng' },
  ];

  return (
    <div className="room-rental-monthly" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 12, width: '100%', maxWidth: '100%', minWidth: 0 }}>
      <style>{`
        .room-rental-monthly .ltn-data-table{table-layout:fixed}
        .room-rental-monthly .rental-mobile-list{display:none}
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
        .rental-detail-payment-empty{display:flex;align-items:center;gap:8px;padding:11px 12px;color:#64748b;background:#fff;font-size:12px;font-weight:750}
        .rental-detail-payment-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border-bottom:1px solid #eef2f7;font-size:12px}
        .rental-detail-payment-row:last-child{border-bottom:0}
        @media(max-width:720px){
          .room-rental-monthly{overflow-x:hidden}
          .room-rental-monthly>*{min-width:0;max-width:100%}
          .room-rental-monthly .ltn-page-toolbar-controls{overflow-x:visible;flex-wrap:wrap!important;width:100%;max-width:100%}
          .room-rental-monthly .ltn-page-toolbar-controls>div:first-child{max-width:100%;overflow-x:auto}
          .room-rental-monthly .ltn-page-toolbar-controls>div:first-child button{padding:7px 8px!important;font-size:12px!important}
          .room-rental-monthly .rental-desktop-table{display:none}
          .room-rental-monthly .rental-mobile-list{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;width:100%;min-width:0}
          .room-rental-monthly .rental-schedule-input-row,.rental-slot-grid-2{grid-template-columns:1fr!important}
          .rental-detail-summary{grid-template-columns:repeat(2,minmax(0,1fr))}
          .rental-detail-meta{grid-template-columns:repeat(2,minmax(0,1fr))}
          .rental-detail-meta-item{border-right:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0}
          .rental-detail-meta-item:nth-child(2n){border-right:0}
          .rental-detail-meta-item:nth-last-child(-n+2){border-bottom:0}
          .rental-detail-schedule-grid{grid-template-columns:1fr}
        }
      `}</style>
      <PageToolbar title="Vận hành" actions={<Button size="sm" icon={<Plus size={15}/>} disabled={props.readOnly} onClick={openAdd}>Thêm suất</Button>} controlsStyle={{ flex: '1 1 auto', minWidth: 0, flexWrap: 'nowrap' }}>
        <ToolbarTabs tabs={tabs} active={props.sub} onChange={props.setSub}/>
        <Select value={props.month} onChange={props.setMonth} options={monthOptions} size="sm" style={{ width: 116, flexShrink: 0 }}/>
      </PageToolbar>

      {props.loadError && <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', border: '1px solid #fecaca', borderRadius: 10, background: '#fff7f7', color: '#991b1b', fontSize: 13, fontWeight: 700 }}><span>{props.loadError}</span><Button size="xs" variant="outline" onClick={() => void props.onReload()}>Thử lại</Button></div>}
      {props.source === 'firebase' && <div role="status" style={{ padding: '9px 12px', border: `1px solid ${props.readOnly ? '#bfdbfe' : '#fdba74'}`, borderRadius: 10, background: props.readOnly ? '#eff6ff' : '#fff7ed', color: props.readOnly ? '#1d4ed8' : '#9a3412', fontSize: 12, fontWeight: 800 }}>{props.readOnly ? 'Firebase staging · Dữ liệu đã đối soát · Chế độ chỉ đọc' : 'Firebase staging · Write pilot có kiểm soát · Tự khóa khi hết hạn'}</div>}

      <ActionableKpiGrid>
        <ActionableKpi icon={CalendarDays} value={totalSessions} label="Tổng buổi" tone="primary"/>
        <ActionableKpi icon={ReceiptText} value={<MoneyText value={totalDue} compact/>} label="Phải thu" tone="info"/>
        <ActionableKpi icon={Banknote} value={<MoneyText value={totalPaid} compact tone="success"/>} label="Đã thu" tone="success"/>
        <ActionableKpi icon={Wallet} value={<MoneyText value={totalBalance} compact tone={totalBalance ? 'warning' : 'success'}/>} label="Còn thu" tone={totalBalance ? 'warning' : 'success'}/>
      </ActionableKpiGrid>

      <div className="rental-desktop-table">
        <DataTable<RentalRow> columns={columns} data={rows} rowKey="id" loading={props.loading} emptyText={props.loading ? 'Đang tải dữ liệu thuê phòng...' : 'Không có suất thuê trong tháng này'} onRowClick={row => setSelected(row)}/>
      </div>

      <div className="rental-mobile-list">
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
            actions={<div style={{ display: 'flex', gap: 6 }} onClick={event => event.stopPropagation()}>
              <Button size="xs" variant="outline" disabled={props.readOnly || row.period.balance <= 0} onClick={() => openCollect(row.period)}>Thu</Button>
              <Button size="xs" variant="ghost" onClick={() => setSelected(row)}>Chi tiết</Button>
            </div>}
            onClick={() => setSelected(row)}
          />
        ))}
        {!props.loading && rows.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#94a3b8', fontSize: 13, fontWeight: 700 }}>Không có suất thuê trong tháng này.</div>}
      </div>

      <PaymentModal period={collecting} saving={props.saving} onClose={() => setCollecting(null)} onSave={props.onSaveMonthlyPayment}/>
      {props.onVoidPayment && <VoidPaymentModal payment={voidingPayment} saving={props.saving} onClose={() => setVoidingPayment(null)} onSave={props.onVoidPayment}/>}
      <SlotFormModal open={slotFormOpen} editing={editingSlot} pricePlans={props.pricePlans} saving={props.saving} onClose={() => setSlotFormOpen(false)} onSave={props.onSaveSlot}/>

      {selected && <DetailModal
        open
        onClose={() => setSelected(null)}
        title={selected.name}
        subtitle={`${selected.renterName} · ${phoneDigits(selected.renterPhone)}`}
        status={statusBadge(selected.period.status)}
        primaryAction={<div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {!props.readOnly && selected.period.balance > 0 && <Button size="sm" intent="success" variant="outline" icon={<Banknote size={14}/>} onClick={() => openCollect(selected.period)}>Thu tiền</Button>}
          {!props.readOnly && <Button size="sm" icon={<Pencil size={14}/>} onClick={() => openEdit(selected)}>Sửa</Button>}
          <Button size="sm" variant="outline" icon={<MessageCircle size={14}/>} onClick={() => openZalo(selected.renterPhone)}>Zalo</Button>
        </div>}
        width={720}
        summary={<div className="rental-detail-summary">
          <DetailMetric label="Số buổi" value={selected.period.plannedSessions} tone="sky" valueSize={18}/>
          <DetailMetric label="Tiền thuê" value={`${selected.period.due.toLocaleString('vi-VN')}đ`} tone="violet" valueSize={18} truncate/>
          <DetailMetric label="Đã thu" value={`${selected.period.paid.toLocaleString('vi-VN')}đ`} tone="emerald" valueSize={18} truncate/>
          <DetailMetric label="Còn thu" value={`${selected.period.balance.toLocaleString('vi-VN')}đ`} tone={selected.period.balance > 0 ? 'amber' : 'emerald'} valueSize={18} truncate/>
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
                <p className="rental-detail-meta-value">{selected.startDate}–{selected.endDate}</p>
                <p className="rental-detail-meta-note">Đến hết thời hạn đã đăng ký</p>
              </div>
              <div className="rental-detail-meta-item">
                <p className="rental-detail-meta-label">Kỳ tháng</p>
                <p className="rental-detail-meta-value">{selected.period.startDate}–{selected.period.endDate}</p>
                <p className="rental-detail-meta-note">Buổi cuối {selected.period.lastSessionDate || '—'}</p>
              </div>
              <div className="rental-detail-meta-item">
                <p className="rental-detail-meta-label">Đơn giá</p>
                <p className="rental-detail-meta-value">{selected.unitPrice.toLocaleString('vi-VN')}đ/buổi</p>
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
              : paymentsForSelected.map(payment => <div key={payment.id} className="rental-detail-payment-row"><span>{payment.date} · {payment.method === 'bank' ? 'Chuyển khoản' : 'Tiền mặt'}</span><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><strong>{payment.amount.toLocaleString('vi-VN')}đ</strong>{!props.readOnly && props.onVoidPayment && <Button size="xs" variant="ghost" onClick={() => setVoidingPayment(payment)}>Hủy</Button>}</span></div>)}
          </section>
        </div>
      </DetailModal>}
    </div>
  );
}
