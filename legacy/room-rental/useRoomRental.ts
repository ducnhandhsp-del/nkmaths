import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';

import { fetchWithTimeout, formatDate, normalizePaymentMethod, normalizeScriptUrl } from '../../src/helpers';
import { RULES } from '../../src/rules';
import { createRequestId } from '../../src/data/contracts/common';
import type { RentalMonthlyPeriod, RentalPayment, RentalPricePlan, RentalSlot } from './types';
import { authorityCacheKey, requireAuthorityAdapter, type DataAuthority } from '../../src/data/standaloneAuthority';
import {
  currentRentalMonthKey,
  readRentalCache,
  RENTAL_CACHE_KEY,
  RENTAL_CACHE_TTL,
  type RentalSnapshot,
  writeRentalCache,
  invalidateRentalCache,
} from './rentalCache';

export type RentalMonthlyPaymentInput = {
  periodId: string;
  date: string;
  method: 'cash' | 'bank';
  note: string;
};

export type RentalSlotInput = {
  id?: string;
  expectedVersion?: number;
  effectiveFrom?: string;
  name: string;
  renterName: string;
  renterPhone: string;
  roomName: string;
  startDate: string;
  endDate: string;
  unitPrice: number;
  pricePlanId: string;
  scheduleSlots: Array<{ weekday: number; startTime: string; endTime: string }>;
  note: string;
};

export type { RentalSnapshot } from './rentalCache';

export type RentalVoidPaymentInput = {
  paymentId: string;
  reason: string;
};

export type RentalEndSlotInput = { slotId: string; expectedVersion: number; endDate: string; reason: string };

export type RentalFirebaseBridge = {
  loadMonth: (monthKey: string) => Promise<{ snapshot: RentalSnapshot; readOnly: boolean }>;
  saveSlot: (input: RentalSlotInput, current: RentalSlot | undefined, monthKey: string) => Promise<void>;
  completeSlot?: (input: RentalSlotInput, monthKey: string) => void;
  endSlot: (input: RentalEndSlotInput, monthKey: string) => Promise<void>;
  completeEndSlot?: (input: RentalEndSlotInput, monthKey: string) => void;
  collectPeriod: (input: RentalMonthlyPaymentInput, period: RentalMonthlyPeriod) => Promise<void>;
  voidPayment: (input: RentalVoidPaymentInput, payment: RentalPayment) => Promise<void>;
};

const CONTRACT_VERSION = '5.0-calendar-month';

const requestId = createRequestId;

function txPayment(raw: Record<string, unknown>): RentalPayment {
  const method = normalizePaymentMethod(raw.HinhThuc || raw.method || 'Tiền mặt');
  return {
    id: String(raw.MaThuThue || raw.id || ''),
    bookingId: '',
    monthlyPeriodId: String(raw.MaKyThueThang || raw.monthlyPeriodId || ''),
    date: formatDate(String(raw.NgayThu || raw.date || '')),
    amount: Number(raw.SoTien ?? raw.amount) || 0,
    transactionType: 'collection',
    method: method === 'Chuyển khoản' ? 'bank' : 'cash',
    note: String(raw.GhiChu || raw.note || ''),
    createdAt: String(raw.CreatedAt || raw.createdAt || ''),
  };
}

function txPeriod(raw: Record<string, unknown>): RentalMonthlyPeriod {
  const id = String(raw.MaKyThueThang || raw.id || '');
  const monthKey = String(raw.Thang || raw.monthKey || id.match(/(\d{6})$/)?.[1]?.replace(/^(\d{4})(\d{2})$/, '$1-$2') || '');
  const due = Number(raw.PhaiThu ?? raw.due) || 0;
  return {
    id,
    slotId: String(raw.MaSuatThue || raw.slotId || ''),
    name: String(raw.TenSuat || raw.name || ''),
    startDate: formatDate(String(raw.TuNgay || raw.startDate || '')),
    endDate: formatDate(String(raw.DenNgay || raw.endDate || '')),
    plannedSessions: Number(raw.SoBuoiKeHoach ?? raw.plannedSessions) || 0,
    completedSessions: 0,
    absentSessions: 0,
    makeupSessions: 0,
    unitPrice: Number(raw.DonGiaBuoi ?? raw.unitPrice) || 0,
    estimate: due,
    due,
    paid: Number(raw.DaThu ?? raw.paid) || 0,
    balance: Number(raw.ConNo ?? raw.balance) || 0,
    status: String(raw.TrangThai || raw.status || 'unpaid'),
    monthKey,
    lastSessionDate: formatDate(String(raw.NgayDenHan || raw.lastSessionDate || '')),
  };
}

function txSlot(raw: Record<string, unknown>): RentalSlot {
  return {
    id: String(raw.MaSuatThue || raw.id || ''),
    name: String(raw.TenSuat || raw.name || ''),
    customerId: String(raw.MaKhachThue || raw.customerId || ''),
    renterName: String(raw.NguoiThue || raw.renterName || ''),
    renterPhone: String(raw.SDTNguoiThue || raw.renterPhone || ''),
    roomName: String(raw.Phong || raw.roomName || 'Phòng học'),
    startDate: formatDate(String(raw.NgayBatDau || raw.startDate || '')),
    endDate: formatDate(String(raw.NgayKetThuc || raw.endDate || '')),
    weeklyRule: String(raw.QuyTacTuan || raw.weeklyRule || ''),
    weeklySessions: Number(raw.SoBuoiTuan ?? raw.weeklySessions) || 0,
    unitPrice: Number(raw.DonGiaBuoi ?? raw.unitPrice) || 0,
    status: String(raw.TrangThai || raw.status || 'active') as RentalSlot['status'],
    note: String(raw.GhiChu || raw.note || ''),
  };
}

function txPricePlan(raw: Record<string, unknown>): RentalPricePlan {
  const airConditioning = ['true', '1', 'co', 'có'].includes(String(raw.DieuHoa ?? raw.airConditioning ?? '').trim().toLowerCase());
  return {
    id: String(raw.MaBangGia || raw.id || ''),
    name: String(raw.TenBangGia || raw.name || ''),
    amount: Number(raw.DonGia ?? raw.amount) || 0,
    durationMinutes: Number(raw.ThoiLuongPhut ?? raw.durationMinutes) || 90,
    airConditioning,
    status: String(raw.TrangThai || raw.status || 'active') === 'inactive' ? 'inactive' : 'active',
    order: Number(raw.ThuTu ?? raw.order) || 0,
    note: String(raw.GhiChu || raw.note || ''),
  };
}

const FALLBACK_PRICE_PLANS: RentalPricePlan[] = [
  { id: '', name: '90 phút - không điều hòa', amount: 60_000, durationMinutes: 90, airConditioning: false, status: 'active', order: 1, note: '' },
  { id: '', name: '90 phút - có điều hòa', amount: 70_000, durationMinutes: 90, airConditioning: true, status: 'active', order: 2, note: '' },
];

export function useRoomRental({ scriptUrl, adminToken, enabled = true, firebaseBridge, dataAuthority = 'legacy', firebaseProjectId = '' }: { scriptUrl: string; adminToken: string; enabled?: boolean; firebaseBridge?: RentalFirebaseBridge; dataAuthority?: DataAuthority; firebaseProjectId?: string }) {
  const authorityBridge = requireAuthorityAdapter(dataAuthority, firebaseBridge, 'Rental');
  const dataSource: 'firebase' | 'gas' = authorityBridge ? 'firebase' : 'gas';
  const cacheKey = authorityCacheKey(RENTAL_CACHE_KEY, dataAuthority, firebaseProjectId);
  const initialMonth = currentRentalMonthKey();
  const [initialSnapshot] = useState(() => readRentalCache(cacheKey).months[initialMonth]);
  const [month, setMonthState] = useState(initialMonth);
  const [slots, setSlots] = useState<RentalSlot[]>(initialSnapshot?.slots || []);
  const [monthlyPeriods, setMonthlyPeriods] = useState<RentalMonthlyPeriod[]>(initialSnapshot?.monthlyPeriods || []);
  const [payments, setPayments] = useState<RentalPayment[]>(initialSnapshot?.payments || []);
  const [pricePlans, setPricePlans] = useState<RentalPricePlan[]>(initialSnapshot?.pricePlans?.length ? initialSnapshot.pricePlans : FALLBACK_PRICE_PLANS);
  const [loading, setLoading] = useState(!initialSnapshot);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const loadedSnapshotRef = useRef<RentalSnapshot | null>(initialSnapshot || null);
  const [loadError, setLoadError] = useState('');
  const [readOnly, setReadOnly] = useState(dataSource === 'firebase');
  const monthRef = useRef(month);
  const inFlightRef = useRef<Record<string, Promise<boolean | void>>>({});

  useEffect(() => { monthRef.current = month; }, [month]);

  const request = useCallback(async (body: object) => {
    const url = normalizeScriptUrl(scriptUrl);
    const response = await fetchWithTimeout(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ ...body, adminToken }),
      timeout: RULES.network.writeTimeout,
    });
    if (!response.ok) throw new Error(`Server lỗi HTTP ${response.status}`);
    const data = await response.json();
    if (data?.ok === false) throw new Error(data.error || 'Không thể xử lý dữ liệu thuê phòng.');
    return data;
  }, [adminToken, scriptUrl]);

  const applySnapshot = useCallback((snapshot: RentalSnapshot) => {
    loadedSnapshotRef.current = snapshot;
    setSlots(snapshot.slots);
    setMonthlyPeriods(snapshot.monthlyPeriods);
    setPayments(snapshot.payments);
    setPricePlans(snapshot.pricePlans?.length ? snapshot.pricePlans : FALLBACK_PRICE_PLANS);
  }, []);

  const loadMonth = useCallback((targetMonth: string, force = false): Promise<boolean | void> => {
    if (dataSource === 'gas' && (!scriptUrl || !adminToken)) {
      setLoading(false);
      setLoadError('Thiếu cấu hình kết nối Google Sheets.');
      return Promise.resolve();
    }
    const cached = readRentalCache(cacheKey).months[targetMonth];
    if (dataSource === 'gas' && !force && cached && Date.now() - cached.cachedAt < RENTAL_CACHE_TTL) {
      if (monthRef.current === targetMonth) applySnapshot(cached);
      setLoading(false);
      return Promise.resolve();
    }
    if (inFlightRef.current[targetMonth]) return force
      ? inFlightRef.current[targetMonth].then(() => loadMonth(targetMonth, true))
      : inFlightRef.current[targetMonth];

    const task = (async () => {
      if (!cached && monthRef.current === targetMonth) setLoading(true);
      if (monthRef.current === targetMonth) setLoadError('');
      try {
        let snapshot: RentalSnapshot;
        if (dataSource === 'firebase') {
          if (!authorityBridge) throw new Error('Firebase Rental Bridge chưa sẵn sàng.');
          const loaded = await authorityBridge.loadMonth(targetMonth);
          setReadOnly(loaded.readOnly);
          snapshot = loaded.snapshot;
        } else {
          setReadOnly(false);
          const data = await request({ action: 'getRoomRental', month: targetMonth });
        if (data?.contractVersion !== CONTRACT_VERSION) throw new Error('Nguồn dữ liệu Thuê phòng chưa dùng phiên bản tính theo tháng.');
        if (!Array.isArray(data.slots) || !Array.isArray(data.monthlyPeriods) || !Array.isArray(data.payments)) throw new Error('Dữ liệu thuê phòng trả về chưa đầy đủ.');
          snapshot = {
          month: targetMonth,
          slots: data.slots.map(txSlot),
          monthlyPeriods: data.monthlyPeriods.map(txPeriod),
          payments: data.payments.map(txPayment),
          pricePlans: Array.isArray(data.pricePlans) && data.pricePlans.length ? data.pricePlans.map(txPricePlan) : FALLBACK_PRICE_PLANS,
          cachedAt: Date.now(),
          };
        }
        writeRentalCache(cacheKey, snapshot);
        if (monthRef.current === targetMonth) applySnapshot(snapshot);
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Chưa tải được dữ liệu thuê phòng.';
        if (monthRef.current === targetMonth) {
          setLoadError(message);
          if (!cached) toast.error(message);
        }
        return false;
      } finally {
        delete inFlightRef.current[targetMonth];
        if (monthRef.current === targetMonth) setLoading(false);
      }
    })();
    inFlightRef.current[targetMonth] = task;
    return task;
  }, [adminToken, applySnapshot, authorityBridge, cacheKey, dataSource, request, scriptUrl]);

  const setMonth = useCallback((nextMonth: string) => {
    if (!/^\d{4}-\d{2}$/.test(nextMonth)) return;
    monthRef.current = nextMonth;
    setMonthState(nextMonth);
    const cached = readRentalCache(cacheKey).months[nextMonth];
    if (cached) {
      applySnapshot(cached);
      setLoading(false);
    } else {
      setSlots([]);
      setMonthlyPeriods([]);
      setPayments([]);
      setPricePlans(FALLBACK_PRICE_PLANS);
      setLoading(true);
    }
  }, [applySnapshot, cacheKey]);

  useEffect(() => {
    if (enabled) void loadMonth(month);
  }, [enabled, loadMonth, month]);

  const saveMonthlyPayment = useCallback(async (input: RentalMonthlyPaymentInput) => {
    if (savingRef.current) throw new Error('Đang lưu thao tác thuê phòng.');
    savingRef.current = true;
    setSaving(true);
    try {
      if (dataSource === 'firebase') {
        if (readOnly || !authorityBridge) throw new Error('Thuê phòng Firebase staging đang ở chế độ chỉ đọc.');
        const period = monthlyPeriods.find(item => item.id === input.periodId);
        if (!period?.version) throw new Error('Kỳ thuê thiếu version để ghi an toàn.');
        await authorityBridge.collectPeriod(input, period);
        if (!await loadMonth(month, true)) {
          setReadOnly(true);
          toast('Máy chủ đã nhận phiếu thu, nhưng chưa tải lại được. Tải lại để kiểm tra; không thu lại.', { icon: 'i' });
          return;
        }
      } else {
        const data = await request({ action: 'saveRentalMonthlyPayment', requestId: requestId(), month, ...input });
        if (!data.period || !data.payment) throw new Error('Phiếu thu đã ghi nhưng dữ liệu trả về chưa đầy đủ.');
        const nextPeriod = txPeriod(data.period);
        const nextPayment = txPayment(data.payment);
        const nextPeriods = monthlyPeriods.map(item => item.id === nextPeriod.id ? nextPeriod : item);
        const nextPayments = [...payments.filter(item => item.id !== nextPayment.id), nextPayment];
        const snapshot: RentalSnapshot = { month, slots, monthlyPeriods: nextPeriods, payments: nextPayments, pricePlans, cachedAt: Date.now() };
        applySnapshot(snapshot);
        writeRentalCache(cacheKey, snapshot);
      }
      toast.success('Đã thu đủ tiền thuê tháng.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu phiếu thu tiền thuê.');
      throw error;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [applySnapshot, authorityBridge, cacheKey, dataSource, loadMonth, month, monthlyPeriods, payments, pricePlans, readOnly, request, slots]);

  const saveSlot = useCallback(async (input: RentalSlotInput) => {
    if (savingRef.current) throw new Error('Đang lưu thao tác thuê phòng.');
    savingRef.current = true;
    setSaving(true);
    try {
      if (dataSource === 'firebase') {
        if (readOnly || !authorityBridge) throw new Error('Thuê phòng Firebase staging đang ở chế độ chỉ đọc.');
        await authorityBridge.saveSlot(input, slots.find(slot => slot.id === input.id), month);
      } else {
        await request({ action: input.id ? 'updateRentalSlot' : 'saveRentalSlot', requestId: requestId(), ...input });
      }
      if (!await loadMonth(month, true)) throw new Error('Suất thuê đã được gửi nhưng chưa tải lại được. Giữ nội dung để kiểm tra; bấm Lưu lại cùng nội dung sẽ tiếp tục yêu cầu cũ.');
      authorityBridge?.completeSlot?.(input, month);
      toast.success(input.id ? 'Đã cập nhật suất thuê.' : 'Đã tạo suất thuê.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : input.id ? 'Không thể cập nhật suất thuê.' : 'Không thể tạo suất thuê.');
      throw error;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [authorityBridge, dataSource, loadMonth, month, readOnly, request, slots]);

  const voidPayment = useCallback(async (input: RentalVoidPaymentInput) => {
    if (savingRef.current) throw new Error('Đang lưu thao tác thuê phòng.');
    savingRef.current = true;
    setSaving(true);
    try {
      if (dataSource !== 'firebase' || readOnly || !authorityBridge) throw new Error('Hủy phiếu chỉ mở trong Firebase staging write pilot.');
      const payment = payments.find(item => item.id === input.paymentId);
      if (!payment?.version) throw new Error('Phiếu thu thiếu version để hủy an toàn.');
      await authorityBridge.voidPayment(input, payment);
      if (!await loadMonth(month, true)) {
        setReadOnly(true);
        toast('Máy chủ đã nhận yêu cầu hủy, nhưng chưa tải lại được. Tải lại để kiểm tra; không hủy lại.', { icon: 'i' });
        return;
      }
      toast.success('Đã hủy phiếu thu và đối soát lại kỳ thuê.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể hủy phiếu thu.');
      throw error;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [authorityBridge, dataSource, loadMonth, month, payments, readOnly]);

  const endSlot = useCallback(async (input: RentalEndSlotInput) => {
    if (savingRef.current) throw new Error('Đang lưu thao tác thuê phòng.');
    savingRef.current = true; setSaving(true);
    try {
      if (dataSource !== 'firebase' || readOnly || !authorityBridge) throw new Error('Không được phép hủy suất thuê.');
      await authorityBridge.endSlot(input, month);
      invalidateRentalCache(cacheKey);
      if (!await loadMonth(month, true)) throw new Error('Đã gửi yêu cầu nhưng chưa tải lại được. Giữ nội dung và thử lại để xác minh yêu cầu cũ.');
      const saved = loadedSnapshotRef.current?.slots.find(slot => slot.id === input.slotId);
      if (!saved || saved.status !== 'ended' || formatDate(saved.endDate) !== formatDate(input.endDate)) throw new Error('Chưa xác minh được suất thuê đã hủy. Giữ nội dung và thử lại.');
      authorityBridge.completeEndSlot?.(input, month);
      toast.success('Đã kết thúc suất thuê. Phiếu đã thu được giữ nguyên.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể hủy suất thuê.'); throw error;
    } finally { savingRef.current = false; setSaving(false); }
  }, [authorityBridge, cacheKey, dataSource, loadMonth, month, readOnly]);

  return useMemo(() => ({
    month,
    setMonth,
    slots,
    monthlyPeriods,
    payments,
    pricePlans,
    loading,
    loadError,
    saving,
    readOnly,
    source: dataSource,
    reload: async () => { await loadMonth(month, true); },
    saveSlot,
    saveMonthlyPayment,
    voidPayment,
    endSlot,
  }), [dataSource, loadError, loadMonth, loading, month, monthlyPeriods, payments, pricePlans, readOnly, saveMonthlyPayment, saveSlot, saving, setMonth, slots, voidPayment, endSlot]);
}
