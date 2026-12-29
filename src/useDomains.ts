/**
 * useDomains.ts — Domain Hooks (Skill Layer)
 * Lớp Toán NK · v29.0
 *
 * PHASE 1 FIXES:
 *  [S1] Nhận silentRef trực tiếp từ useAppData — không còn __setSilent hack
 *  [S3] Race condition biến mất — silentRef là cùng 1 Ref instance
 *  [L1] Optimistic delete cho student / payment / expense
 *  [L4] curMo/curYr reactive: check mỗi phút, đúng khi app dùng qua đêm
 *  [D3] Pagination reset sau khi filtS/filtD/filtFin thay đổi độ dài
 *  [D4] lastLoadTimeRef reset về 0 sau manual save → force reload ngay khi tab active
 */

import { useState, useMemo, useCallback, useRef, useEffect, type Dispatch, type SetStateAction, type MutableRefObject } from 'react';
import toast from 'react-hot-toast';

import type { Student, Payment, Expense, Teacher, LeaveRequest, Material, DeleteTarget } from './types';
import {
  fetchWithTimeout, formatDate, sanitizeObject, sanitizeAttendance,
  parseCaDayToHours, parseDMY, isStudentActive, buildSchoolYearMonths, isLessonOffLog, normalizeClassCode,
} from './helpers';
import { buildPaidMap, isPaidFn, getActiveStudents, calcPaidPct, countPaidStudents, isStudentActiveInMonth, isStudentBillableInMonth, tuitionCycleOrdinal } from './measures';
import { RULES } from './rules';
import { requireAuthorityAdapter, type DataAuthority } from './data/standaloneAuthority';
import { createRequestId } from './data/contracts/common';

interface DomainConfig {
  dataAuthority?: DataAuthority;
  writesLocked?: boolean;
  firebaseWrite?: (body: Record<string, unknown>) => Promise<any>;
  scriptUrl:   string;
  adminToken:  string;
  schoolYear:  string;
  students:    Student[];
  payments:    Payment[];
  expenses:    Expense[];
  tlogs:       any[];
  uClasses:    any[];
  teachers:    Teacher[];
  materials:   Material[];
  setStudents:      Dispatch<SetStateAction<Student[]>>;
  setPayments:      Dispatch<SetStateAction<Payment[]>>;
  setExpenses:      Dispatch<SetStateAction<Expense[]>>;
  setTlogs:         Dispatch<SetStateAction<any[]>>;
  setUClasses:      Dispatch<SetStateAction<any[]>>;
  setTeachers:      Dispatch<SetStateAction<Teacher[]>>;
  setMaterials:     Dispatch<SetStateAction<Material[]>>;
  setLeaveRequests: Dispatch<SetStateAction<LeaveRequest[]>>;
  loadData:         (options?: { reason: 'mutation' }) => Promise<void>;
  onSaveStart?: () => boolean;
  /* FIX S1: refs từ useAppData — không còn cần __setSilent */
  silentRef:        MutableRefObject<boolean>;
  lastLoadTimeRef:  MutableRefObject<number>;
  /* FIX D5: useDomains write vào đây trong withSave để chặn auto-reload */
  isSavingRef:      MutableRefObject<boolean>;
}

const makeWriteRequestId = (action = 'write') => {
  return createRequestId();
};

const isRequestTimeout = (err: any) =>
  String(err?.message || err || '').toLowerCase().includes('timeout');

const teacherLookupKey = (value: unknown) => String(value || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();

export type SaveScope =
  | 'student'
  | 'class'
  | 'payment'
  | 'expense'
  | 'adjustment'
  | 'reconciliation'
  | 'lesson'
  | 'teacher'
  | 'material'
  | 'delete';

export function useDomains(cfg: DomainConfig) {
  const {
    scriptUrl, adminToken, schoolYear, students, payments, expenses, tlogs, uClasses,
    teachers, materials,
    setStudents, setPayments, setExpenses, setTlogs, setUClasses, setTeachers, setMaterials, setLeaveRequests,
    loadData,
    silentRef, lastLoadTimeRef, isSavingRef, onSaveStart, writesLocked = false, firebaseWrite, dataAuthority = 'legacy',
  } = cfg;
  const authorityWrite = requireAuthorityAdapter(dataAuthority, firebaseWrite, 'Admin domain writes');
  const pendingStudentCreatesRef = useRef(new Map<string, { signature: string; requestId: string }>());
  const pendingLessonRef = useRef<{ signature: string; requestId: string } | null>(null);

  const [saving,      setSaving]      = useState(false);
  const [savingScopes, setSavingScopes] = useState<ReadonlySet<SaveScope>>(() => new Set());
  const [editStudent, setEditStudent] = useState<Student | null>(null);
  const [editClass,   setEditClass]   = useState<any>(null);
  const [editPayment, setEditPayment] = useState<Payment | null>(null);
  const [editExpense, setEditExpense] = useState<any | null>(null);
  const [editDiary,   setEditDiary]   = useState<any>(null);

  const savingScopesRef = useRef<Set<SaveScope>>(new Set());
  const activeSaveCountRef = useRef(0);
  const reloadAfterSaveRef = useRef(false);

  /* ── api helper — kiểm tra HTTP status lẫn GAS response body ── */
  const api = useCallback(async (body: object): Promise<any> => {
    if (authorityWrite) return authorityWrite(body as Record<string, unknown>);
    const action = String((body as any).action || 'write');
    const requestBody = {
      ...body,
      requestId: (body as any).requestId || makeWriteRequestId(action),
      adminToken,
    };
    const res = await fetchWithTimeout(scriptUrl, {
      method:   'POST',
      redirect: 'follow',
      headers:  { 'Content-Type': 'text/plain' },
      body:     JSON.stringify(requestBody),
      timeout:  RULES.network.writeTimeout,
    });
    if (!res.ok) throw new Error(`Server lỗi HTTP ${res.status}`);
    const data = await res.json().catch(() => null);
    // GAS trả về { ok: false, error: "..." } khi ghi Sheet thất bại
    if (!data || data.ok !== true) {
      throw new Error(data?.error || 'GAS không xác nhận thao tác thành công.');
    }
    return data;
  }, [adminToken, authorityWrite, scriptUrl]);

  /* ── withSave ── */
  const withSave = useCallback(async (scope: SaveScope, fn: () => Promise<any>, successMsg?: string, propagateError = false) => {
    if (writesLocked) {
      const error = new Error('Firebase dev/staging đang chạy chỉ đọc; thao tác ghi đã bị khóa.');
      toast.error(error.message);
      if (propagateError) throw error;
      return;
    }
    if (savingScopesRef.current.has(scope)) {
      if (propagateError) throw new Error('Thao tác đang được lưu');
      return;
    }
    savingScopesRef.current.add(scope);
    activeSaveCountRef.current += 1;
    setSavingScopes(new Set(savingScopesRef.current));
    setSaving(true);
    try {
      if (onSaveStart?.()) reloadAfterSaveRef.current = true;
      isSavingRef.current = true; // chặn auto-reload trong khi save
      const result = await fn();
      if (successMsg) toast.success(successMsg);
      return result;
    } catch (err: any) {
      if (isRequestTimeout(err)) {
        silentRef.current = true;
        toast('Yêu cầu phản hồi chậm. Đang kiểm tra lại dữ liệu...', { icon: 'i' });
        reloadAfterSaveRef.current = true;
        if (propagateError) throw err;
        return;
      }
      toast.error('❌ ' + (err.message || 'Lỗi khi lưu'));
      // FIX: silentRef=true → không hiện LoadingScreen khi lỗi save
      silentRef.current = true;
      reloadAfterSaveRef.current = true;
      if (propagateError) throw err;
    } finally {
      savingScopesRef.current.delete(scope);
      activeSaveCountRef.current = Math.max(0, activeSaveCountRef.current - 1);
      setSavingScopes(new Set(savingScopesRef.current));
      isSavingRef.current = activeSaveCountRef.current > 0;
      setSaving(activeSaveCountRef.current > 0);
      if (activeSaveCountRef.current === 0 && reloadAfterSaveRef.current) {
        reloadAfterSaveRef.current = false;
        void loadData({ reason: 'mutation' });
      }
    }
  }, [isSavingRef, silentRef, loadData, writesLocked, onSaveStart]);

  const isSaving = useCallback((scope: SaveScope) => savingScopes.has(scope), [savingScopes]);

  /* FIX S1: setSilent set trực tiếp vào silentRef — không còn hack qua __setSilent
     FIX D4: reset lastLoadTimeRef về 0 → visibility event sẽ force reload ngay */
  const setSilent = useCallback(() => {
    silentRef.current = true;
    lastLoadTimeRef.current = 0;
  }, [silentRef, lastLoadTimeRef]);

  const requestReloadAfterSave = useCallback(() => {
    setSilent();
    reloadAfterSaveRef.current = true;
  }, [setSilent]);

  const mkTs = (d: string) => {
    const n = new Date();
    return `${n.getHours().toString().padStart(2,'0')}:${n.getMinutes().toString().padStart(2,'0')} - ${formatDate(d)}`;
  };

  /* ════════════════════════════════════════════
     STUDENTS DOMAIN
  ════════════════════════════════════════════ */
  const handleSaveStudent = useCallback(async (form: any) =>
    withSave('student', async () => {
      if (!form.id?.trim() || !form.name?.trim())
        throw new Error('⚠️ Mã HS và Tên là bắt buộc!');
      const normalizedId = form.id.trim().replace(/\s+/g, '').toUpperCase();
      form = {
        ...form,
        id: normalizedId,
        parentPhone: String(form.parentPhone ?? '').trim(),
        studentPhone: String(form.studentPhone ?? '').trim(),
      };
      const signature = JSON.stringify(sanitizeObject(form));
      const pendingCreate = pendingStudentCreatesRef.current.get(normalizedId);
      if (!editStudent && pendingCreate && pendingCreate.signature !== signature)
        throw new Error('Yêu cầu trước chưa được xác minh. Giữ nội dung cũ và tải lại để kiểm tra trước khi thay đổi.');
      if (!editStudent && !pendingCreate && students.some(s => s.id.toUpperCase() === normalizedId))
        throw new Error(`⚠️ Mã HS "${normalizedId}" đã tồn tại!`);

      // Optimistic update CHỈ sau khi validate xong
      const optimistic: Student = {
        id: normalizedId, name: form.name?.trim() || '',
        dob: form.dob || '', branch: form.branch || '',
        grade: form.grade || '', school: form.school || '',
        teacher: form.teacher || '---', parentName: form.parentName || '',
        parentPhone: String(form.parentPhone ?? ''), studentPhone: String(form.studentPhone ?? ''),
        address: form.address || '', academicLevel: form.academicLevel || '',
        goal: form.goal || '', supportNeeded: form.supportNeeded || '',
        classId: form.classId || '',
        // BUG4 FIX: formatDate để startDate nhất quán với dữ liệu từ GAS (DD/MM/YYYY)
        // tránh parseDMY / billable tự viết tính sai tháng bắt đầu
        startDate: form.startDate ? formatDate(form.startDate) : '',
        endDate: form.endDate ? formatDate(form.endDate) : '',
        status: form.status || 'active',
        notes: form.notes || '', facebookUrl: form.facebookUrl || '',
        version: editStudent?.version || 0,
      };
      const createRequest = pendingCreate || { signature, requestId: makeWriteRequestId('saveHS') };
      if (!editStudent) pendingStudentCreatesRef.current.set(normalizedId, createRequest);
      let saved;
      try { saved = await api({
        action: editStudent ? 'updateHS' : 'saveHS',
        ...(!editStudent ? { requestId: createRequest.requestId } : {}),
        expectedVersion: editStudent?.version,
        ...sanitizeObject({ ...form, startDate: form.startDate ? formatDate(form.startDate) : '' }),
      }); } catch (error) {
        const code = String((error as {code?: string})?.code || '').replace(/^functions\//, '');
        if (['invalid-argument','permission-denied','unauthenticated','aborted','failed-precondition','not-found','already-exists'].includes(code)) pendingStudentCreatesRef.current.delete(normalizedId);
        throw error;
      }
      pendingStudentCreatesRef.current.delete(normalizedId);
      const verifiedStudent = { ...optimistic, version: saved?.version ?? optimistic.version };
      setStudents(prev => prev.some(s => s.id === normalizedId)
        ? prev.map(s => s.id === normalizedId ? { ...s, ...verifiedStudent } : s)
        : [verifiedStudent, ...prev]);
      requestReloadAfterSave();
    }, editStudent ? 'Đã cập nhật học sinh!' : 'Đã thêm học sinh mới!', true)
  , [withSave, editStudent, students, api, setStudents, setSilent, loadData]);

  const handleToggleStudentStatus = useCallback(async (s: Student, chosenEndDate?: string) => {
    const isInactive = s.status === 'inactive' || (s.endDate && s.endDate !== '---' && s.endDate !== '');
    return withSave('student', async () => {
      let endDateStr = '';
      if (!isInactive) {
        if (chosenEndDate) {
          const [y, m, d] = chosenEndDate.split('-');
          endDateStr = `${d}/${m}/${y}`;
        } else {
          const today = new Date();
          endDateStr = `${today.getDate().toString().padStart(2,'0')}/${(today.getMonth()+1).toString().padStart(2,'0')}/${today.getFullYear()}`;
        }
      }
      /* Optimistic toggle */
      setStudents(prev => prev.map(st => st.id === s.id
        ? { ...st, status: isInactive ? 'active' : 'inactive', endDate: isInactive ? '' : endDateStr }
        : st
      ));
      const statusChangedAt = new Date();
      const statusChangeDate = isInactive
        ? `${statusChangedAt.getDate().toString().padStart(2,'0')}/${(statusChangedAt.getMonth()+1).toString().padStart(2,'0')}/${statusChangedAt.getFullYear()}`
        : endDateStr;
      await api({
        action: 'updateHS', id: s.id, name: s.name, dob: s.dob, branch: s.branch,
        grade: s.grade, school: s.school, teacher: s.teacher, parentName: s.parentName,
        parentPhone: s.parentPhone, studentPhone: s.studentPhone, address: s.address,
        academicLevel: s.academicLevel, goal: s.goal, supportNeeded: s.supportNeeded,
        notes: s.notes || '', facebookUrl: s.facebookUrl || '',
        classId: s.classId, startDate: s.startDate,
        endDate: isInactive ? '' : endDateStr,
        status:  isInactive ? 'active' : 'inactive',
        statusChangeDate,
        expectedVersion: s.version,
      });
      requestReloadAfterSave();
    }, isInactive ? 'Đã kích hoạt lại!' : 'Đã đánh dấu nghỉ học!');
  }, [withSave, api, setStudents, setSilent, loadData]);

  const handleSaveFacebook = useCallback(async (s: Student, facebookUrl: string) =>
    withSave('student', async () => {
      setStudents(prev => prev.map(st => st.id === s.id ? { ...st, facebookUrl } : st));
      await api({
        action: 'updateHS', id: s.id, name: s.name, dob: s.dob, branch: s.branch,
        grade: s.grade, school: s.school, teacher: s.teacher, parentName: s.parentName,
        parentPhone: s.parentPhone, studentPhone: s.studentPhone, address: s.address,
        academicLevel: s.academicLevel, goal: s.goal, supportNeeded: s.supportNeeded,
        notes: s.notes || '', facebookUrl,
        classId: s.classId, startDate: s.startDate, endDate: s.endDate || '', status: s.status,
        expectedVersion: s.version,
      });
      requestReloadAfterSave();
    }, 'Đã lưu Facebook URL!', true)
  , [withSave, api, setStudents, setSilent, loadData]);

  const handleSaveNote = useCallback(async (s: Student, notes: string) =>
    withSave('student', async () => {
      setStudents(prev => prev.map(st => st.id === s.id ? { ...st, notes } : st));
      await api({
        action: 'updateHS', id: s.id, name: s.name, dob: s.dob, branch: s.branch,
        grade: s.grade, school: s.school, teacher: s.teacher, parentName: s.parentName,
        parentPhone: s.parentPhone, studentPhone: s.studentPhone, address: s.address,
        academicLevel: s.academicLevel, goal: s.goal, supportNeeded: s.supportNeeded,
        notes, classId: s.classId, startDate: s.startDate, endDate: s.endDate || '', status: s.status,
        expectedVersion: s.version,
      });
      requestReloadAfterSave();
    }, 'Đã lưu nhận xét!', true)
  , [withSave, api, setStudents, setSilent, loadData]);

  /* ════════════════════════════════════════════
     CLASSES DOMAIN
  ════════════════════════════════════════════ */
  const handleSaveClass = useCallback(async (form: any) =>
    withSave('class', async () => {
      const classCode = normalizeClassCode(form);
      const originalCode = normalizeClassCode({ ...editClass, ...(form.__editingId ? { MaLop: form.__editingId } : {}) }) || classCode;
      if (!classCode) throw new Error('⚠️ Lớp là bắt buộc!');

      const normalizedForm = {
        ...form,
        'Mã Lớp': classCode,
        'Tên Lớp': String(form['Tên Lớp'] || form.TenLop || classCode).trim() || classCode,
        'Khối': String(form['Khối'] || form.Khoi || '').trim(),
        'Giáo viên': String(form['Giáo viên'] || form.GiaoVien || '').trim(),
        'Cơ sở': String(form['Cơ sở'] || form.CoSo || '').trim(),
        'Buổi 1': String(form['Buổi 1'] || form.Buoi1 || '').trim(),
        'Buổi 2': String(form['Buổi 2'] || form.Buoi2 || '').trim(),
        'Buổi 3': String(form['Buổi 3'] || form.Buoi3 || '').trim(),
        MaLop: classCode,
        TenLop: String(form['Tên Lớp'] || form.TenLop || classCode).trim() || classCode,
        Khoi: String(form['Khối'] || form.Khoi || '').trim(),
        GiaoVien: String(form['Giáo viên'] || form.GiaoVien || '').trim(),
        CoSo: String(form['Cơ sở'] || form.CoSo || '').trim(),
        Buoi1: String(form['Buổi 1'] || form.Buoi1 || '').trim(),
        Buoi2: String(form['Buổi 2'] || form.Buoi2 || '').trim(),
        Buoi3: String(form['Buổi 3'] || form.Buoi3 || '').trim(),
      };

      // Optimistic update
      if (editClass) {
        setUClasses(prev => {
          let found = false;
          const next = prev.map(c => {
            const sameClass = normalizeClassCode(c) === originalCode || normalizeClassCode(c) === classCode;
            if (!sameClass) return c;
            found = true;
            return { ...c, ...normalizedForm };
          });
          return found ? next : [...next, normalizedForm];
        });
      } else {
        setUClasses(prev => [...prev, normalizedForm]);
      }
      // FIX CRITICAL: GAS lopVals reads camelCase (MaLop, TenLop...) NOT Vietnamese keys ('Mã Lớp'...)
      // Phải map sang đúng field name mà GAS expect
      const selectedTeacherName = normalizedForm.GiaoVien;
      const matchedTeacher = teachers.find(item => teacherLookupKey(item.name) === teacherLookupKey(selectedTeacherName));
      await api({
        action: editClass ? 'updateClass' : 'saveClass',
        MaLop:    normalizedForm.MaLop,
        'Ma Lop': normalizedForm.MaLop,  // backup key GAS cũng check
        TenLop:   normalizedForm.TenLop,
        Khoi:     normalizedForm.Khoi,
        MaGV:     matchedTeacher?.id || form.MaGV || form.teacherId || editClass?.MaGV || editClass?.teacherId || '',
        GiaoVien: normalizedForm.GiaoVien,
        CoSo:     normalizedForm.CoSo,
        Buoi1:    normalizedForm.Buoi1,
        Buoi2:    normalizedForm.Buoi2,
        Buoi3:    normalizedForm.Buoi3,
        HocPhiMacDinh: form.HocPhiMacDinh ?? form.defaultTuition ?? editClass?.defaultTuition ?? 0,
        schoolYear: form.schoolYear ?? editClass?.schoolYear ?? schoolYear,
        startDate: form.startDate ?? editClass?.startDate,
        endDate: form.endDate ?? editClass?.endDate,
        note: form.note ?? editClass?.note,
        status: form.status ?? editClass?.status,
        // Keep original rule IDs/end times when the visible schedule is unchanged.
        ...(editClass && Array.isArray(editClass.schedule) &&
          ['Buoi1', 'Buoi2', 'Buoi3'].every((key, index) => normalizedForm[key as 'Buoi1'] === String(editClass[key] || editClass[`Buổi ${index + 1}`] || '').trim())
          ? { schedule: editClass.schedule } : {}),
        expectedVersion: form.version ?? editClass?.version,
      });
      requestReloadAfterSave();
    }, editClass ? 'Đã cập nhật lớp!' : 'Đã thêm lớp mới!', true)
  , [withSave, editClass, api, setUClasses, teachers, schoolYear, requestReloadAfterSave]);

  const [bulkStudents, setBulkStudents] = useState<Student[]>([]);

  const handleConfirmBulkTransfer = useCallback(async (newClassId: string, transferDate: string) =>
    withSave('student', async () => {
      const [ty, tm, td] = transferDate.split('-');
      const dateStr = `${td}/${tm}/${ty}`;
      /* Optimistic bulk update */
      setStudents(prev => prev.map(s =>
        bulkStudents.some(b => b.id === s.id) ? { ...s, classId: newClassId } : s
      ));
      await api({
        action: 'transferStudents',
        students: bulkStudents,
        targetClassId: newClassId,
        transferDate: dateStr,
      });
      setBulkStudents([]);
      requestReloadAfterSave();
    }, `Đã chuyển ${bulkStudents.length} học sinh!`, true)
  , [withSave, bulkStudents, api, setStudents, setSilent, loadData]);

  /* ════════════════════════════════════════════
     FINANCE DOMAIN
  ════════════════════════════════════════════ */
  const [vInvoice, setVInvoiceState] = useState<Payment | null>(null);
  const [vInvoiceView, setVInvoiceView] = useState<'detail' | 'preview'>('detail');
  const setVInvoice = useCallback((payment: Payment | null, view: 'detail' | 'preview' = 'detail') => {
    setVInvoiceView(view);
    setVInvoiceState(payment);
  }, []);

  const handleSaveFee = useCallback(async (form: any) =>
    withSave('payment', async () => {
      const rawId = (form.maHS || '').trim();
      const maHS  = rawId.includes(' - ') ? rawId.split(' - ')[0].trim() : rawId;
      if (!maHS)                              throw new Error('⚠️ Vui lòng nhập mã HS!');
      if (!form.date)                         throw new Error('⚠️ Vui lòng chọn ngày thu!');
      if (!form.soTien || Number(form.soTien) <= 0) throw new Error('⚠️ Số tiền không hợp lệ!');
      const tuitionPeriodId = String(form.tuitionPeriodId || '').trim();
      if (!tuitionPeriodId && !form.thangHP) throw new Error('⚠️ Vui lòng chọn tháng học phí!');
      const thangHP      = Number(form.thangHP);
      const namHP        = Number(form.namHP || new Date().getFullYear());
      const studentForFee = students.find(s => s.id === maHS);
      const maLop        = String(form.maLop || form.MaLop || form.classId || studentForFee?.classId || '').trim();
      // Keep Firebase retry payloads stable across minute boundaries. GAS alone consumes the display timestamp.
      const t            = mkTs(form.date);
      const n            = new Date();
      const yy           = n.getFullYear().toString().slice(2);
      const mm           = (n.getMonth() + 1).toString().padStart(2,'0');
      const dd           = n.getDate().toString().padStart(2,'0');
      // BUG7 FIX: khi edit, soCT phải là docNum cũ để GAS tìm đúng row
      // khi thêm mới, generate soCT mới
      const soCT = editPayment
        ? (editPayment.id || editPayment.docNum || form.docNum)
        : (form.docNum || `PT-${yy}${mm}${dd}-${maHS.toUpperCase()}-${Date.now().toString(36).slice(-4).toUpperCase()}`);
      const dateFormatted = formatDate(form.date);
      const description  = editPayment ? String(form.description ?? editPayment.description ?? '') : tuitionPeriodId
        ? `Học phí kỳ ${String(form.periodLabel || `${String(form.periodStart || '').split('-').reverse().join('/')} – ${String(form.periodEndExclusive || '').split('-').reverse().join('/')}`)}`
        : `Học phí chu kỳ - kỳ đối soát T${thangHP}/${namHP}`;
      const tuitionCycleId = String(form.tuitionCycleId || '').trim();
      if (!tuitionPeriodId && !tuitionCycleId && editPayment?.status !== 'confirmed') throw new Error('⚠️ Chưa xác định chu kỳ học phí!');
      const clean        = sanitizeObject({ ...form, maHS, maLop, MaLop: maLop, classId: maLop, tuitionCycleId, tuitionPeriodId, soTien: Number(form.soTien), date: dateFormatted, description, thangHP, namHP });

      const previewPayment: Payment = {
        ...(editPayment || {}),
        id: soCT, docNum: soCT, date: dateFormatted,
        studentId: maHS,
        studentName: studentForFee?.name || maHS,
        payer: form.nguoiNop || '', method: form.method || 'Chuyển khoản',
        description, amount: Number(form.soTien), note: form.note || '',
        thangHP, namHP, maLop: editPayment?.status === 'confirmed' ? editPayment.maLop : maLop, tuitionCycleId,
        tuitionPeriodId: tuitionPeriodId || undefined,
        tuitionCycleOrdinal: tuitionCycleOrdinal(tuitionCycleId) || undefined,
        // A new receipt is a single Save operation. Keep historical drafts
        // visible, but do not present a new optimistic row as a draft.
        status: editPayment?.status || 'confirmed',
        collector: editPayment?.status === 'confirmed' ? form.nguoiThu || '' : form.nguoiThu || studentForFee?.teacher || '',
        nguoiThu: editPayment?.status === 'confirmed' ? form.nguoiThu || '' : form.nguoiThu || studentForFee?.teacher || '',
        ...(editPayment?.status === 'confirmed' ? { documentSnapshot: {
          ...(editPayment.documentSnapshot || {}),
          documentDate: form.date,
          amount: Number(form.soTien),
          method: form.method || 'Chuyển khoản',
          payerName: form.nguoiNop || '',
          collectorName: form.nguoiThu || '',
          description,
          tuitionPeriodId: tuitionPeriodId || undefined,
          periodStart: form.periodStart || editPayment.documentSnapshot?.periodStart,
          periodEndExclusive: form.periodEndExclusive || editPayment.documentSnapshot?.periodEndExclusive,
          tuitionMonth: thangHP,
          tuitionYear: namHP,
        } } : {}),
      } as any;
      if (!editPayment) {
        setPayments(prev => prev.some(p => p.id === soCT) ? prev : [previewPayment, ...prev]);
      } else {
        setPayments(prev => prev.map(p => p.id === editPayment.id ? previewPayment : p));
      }

      let saved;
      try {
        saved = await api({ action: editPayment?.status === 'confirmed' ? 'updatePayment' : 'savePayment', ...(authorityWrite ? {} : { timeStamp: t }), ...clean, soCT, expectedVersion: editPayment?.version });
      } catch(error) {
        if(editPayment) setPayments(prev => prev.map(p => p.id === soCT ? editPayment : p));
        else setPayments(prev => prev.filter(p => p !== previewPayment));
        throw error;
      }
      const savedStatus: Payment['status'] = saved?.status === 'draft' ? 'draft' : 'confirmed';
      const savedPayment = { ...previewPayment, documentSnapshot: saved?.document?.documentSnapshot ?? previewPayment.documentSnapshot, status: savedStatus, version: Number(saved?.version || previewPayment.version || 0) };
      setPayments(prev => prev.map(p => p.id === soCT ? savedPayment : p));
      setEditPayment(null);
      setVInvoice(savedStatus === 'confirmed' ? savedPayment : null, savedStatus === 'confirmed' ? 'preview' : 'detail');
      toast.success(savedStatus === 'draft' ? 'Đã lưu phiếu thu chưa xác nhận.' : 'Đã lưu phiếu thu.');
      requestReloadAfterSave();
    }, undefined, true)
  , [withSave, editPayment, students, api, authorityWrite, setPayments, setSilent, loadData, setVInvoice]);

  const saveMonthlyTuition = useCallback((action: string, form: any, reason?: string) =>
    withSave('adjustment', async () => {
      const result = await api({ action, ...form, ...(reason ? { reason } : {}) });
      requestReloadAfterSave();
      return result;
    }, undefined, true)
  , [withSave, api, requestReloadAfterSave]);
  const handleSaveTuitionAgreement = useCallback((form: any) => saveMonthlyTuition('saveTuitionAgreement', form), [saveMonthlyTuition]);
  const handleEnsureTuitionPeriod = useCallback((form: any) => saveMonthlyTuition('ensureTuitionPeriod', form), [saveMonthlyTuition]);
  const handleAdjustTuitionPeriod = useCallback((form: any) => saveMonthlyTuition(form.collectionDecision ? 'setTuitionPeriodCollection' : 'adjustTuitionPeriod', form, form.reason), [saveMonthlyTuition]);
  const handleTuitionAccountReview = useCallback(async (student: Student, decision: 'checked' | 'open') => {
    if (!student.tuitionReview) throw new Error('Tải lại hồ sơ để kiểm tra.');
    const saved = await saveMonthlyTuition('setTuitionAccountReview', { studentId: student.id, decision, snapshotKey: student.tuitionReview.snapshotKey, expectedVersion: student.tuitionReview.version });
    const tuitionReview = { ...student.tuitionReview, ...saved.review, valid: decision === 'checked' };
    setStudents(prev => prev.map(item => item.id === student.id ? { ...item, tuitionReview } : item));
    return tuitionReview;
  }, [saveMonthlyTuition, setStudents]);

  const handleTuitionRateChange = useCallback((action: string, form: any) => saveMonthlyTuition(action, form), [saveMonthlyTuition]);

  const handleSaveExpense = useCallback(async (form: any) =>
    withSave('expense', async () => {
      if (!form.description?.trim()) throw new Error('⚠️ Vui lòng nhập lý do!');
      if (!form.amount || Number(form.amount) <= 0) throw new Error('⚠️ Số tiền không hợp lệ!');
      if (!form.date) throw new Error('⚠️ Vui lòng chọn ngày chi!');
      const t  = mkTs(form.date);
      const n  = new Date();
      const yy = n.getFullYear().toString().slice(2);
      const mm = (n.getMonth() + 1).toString().padStart(2,'0');
      const dd = n.getDate().toString().padStart(2,'0');
      // BUG7 FIX: khi edit dùng docNum cũ để GAS tìm đúng row
      const soCT = editExpense
        ? (editExpense.id || editExpense.docNum || form.docNum)
        : (form.docNum || `PC-${yy}${mm}${dd}-${n.getTime().toString(36).slice(-4).toUpperCase()}`);
      const dateFormatted = formatDate(form.date);

      const optimistic = {
        ...(editExpense || {}),
        id: soCT, docNum: soCT, date: dateFormatted,
        description: form.description?.trim() || '',
        category: form.category || '',
        amount: Number(form.amount),
        spender: form.spender || '',
        note: form.note || '',
        method: form.method || '',
        status: editExpense?.status || 'confirmed' as const,
      };
      if (!editExpense) {
        setExpenses(prev => prev.some(e => e.id === soCT) ? prev : [optimistic, ...prev]);
      } else {
        setExpenses(prev => prev.map((e: any) => e.id === editExpense.id ? optimistic : e));
      }

      let saved;
      try { saved = await api({
        action: editExpense?.status === 'confirmed' ? 'updateExpense' : 'saveExpense',
        ...(authorityWrite ? {} : { timeStamp: t }),
        ...sanitizeObject({ ...form, amount: Number(form.amount), date: dateFormatted }), soCT,
        expectedVersion: editExpense?.version,
      }); } catch(error) {
        if(editExpense) setExpenses(prev => prev.map(e => e.id === soCT ? editExpense : e));
        else setExpenses(prev => prev.filter(e => e !== optimistic));
        throw error;
      }
      const savedStatus: Expense['status'] = saved?.status === 'draft' ? 'draft' : 'confirmed';
      setExpenses(prev => prev.map((e: any) => e.id === soCT ? { ...optimistic, documentSnapshot:saved?.document?.documentSnapshot ?? optimistic.documentSnapshot, status: savedStatus, version: Number(saved?.version || 0) } : e));
      setEditExpense(null);
      toast.success(savedStatus === 'draft' ? 'Đã lưu phiếu chi chưa xác nhận.' : 'Đã lưu phiếu chi.');
      requestReloadAfterSave();
    }, undefined, true)
  , [withSave, editExpense, api, authorityWrite, setExpenses, setSilent, loadData]);

  const handleVoidPaymentForReplacement = useCallback(async (payment: Payment, reason: string) =>
    withSave('delete', async () => {
      const paymentId = payment.docNum || payment.id;
      if (!paymentId) throw new Error('Không xác định được mã phiếu thu.');
      if (!reason.trim()) throw new Error('Vui lòng nhập lý do sửa sai.');
      setPayments(prev => prev.filter(item => item.id !== payment.id));
      await api({ action: 'deletePayment', docNum: paymentId, reason: reason.trim() });
      requestReloadAfterSave();
    }, 'Đã hủy phiếu cũ. Hãy kiểm tra và xác nhận phiếu thay thế.', true)
  , [api, requestReloadAfterSave, setPayments, withSave]);

  const handleSaveFinanceAdjustment = useCallback(async (form: any) =>
    withSave('adjustment', async () => {
      const paymentId = String(form.paymentId || '').trim();
      const type = String(form.type || '').trim();
      const reason = String(form.reason || '').trim();
      if (!paymentId || !['cycle_transfer', 'fee_adjustment', 'refund'].includes(type)) throw new Error('Điều chỉnh tài chính không hợp lệ.');
      if (!reason) throw new Error('Vui lòng nhập lý do điều chỉnh.');
      const stamp = Date.now().toString(36).toUpperCase();
      await api({
        action: 'saveFinanceAdjustment',
        id: String(form.id || `DC-${stamp}`).toUpperCase(),
        adjustmentNumber: String(form.adjustmentNumber || `DC-${stamp}`).toUpperCase(),
        paymentId,
        type,
        targetClassId: form.targetClassId,
        direction: form.direction,
        amount: Number(form.amount || 0),
        effectiveDate: formatDate(form.effectiveDate),
        reason,
      });
      toast.success(type === 'cycle_transfer' ? 'Đã chuyển khoản thu sang cycle mới.' : type === 'refund' ? 'Đã ghi nhận hoàn tiền.' : 'Đã ghi nhận điều chỉnh học phí.');
      requestReloadAfterSave();
    }, undefined, true)
  , [api, requestReloadAfterSave, withSave]);

  const handleReverseFinanceAdjustment = useCallback(async (form: any) =>
    withSave('adjustment', async () => {
      const adjustmentId = String(form.adjustmentId || '').trim();
      const reason = String(form.reason || '').trim();
      if (!adjustmentId || !reason) throw new Error('Vui lòng chọn điều chỉnh và nhập lý do đảo.');
      const stamp = Date.now().toString(36).toUpperCase();
      await api({
        action: 'reverseFinanceAdjustment',
        id: String(form.id || `DAO-${stamp}`).toUpperCase(),
        adjustmentId,
        effectiveDate: formatDate(form.effectiveDate),
        reason,
      });
      toast.success('Đã tạo chứng từ đảo điều chỉnh. Phiếu và điều chỉnh gốc được giữ nguyên.');
      requestReloadAfterSave();
    }, undefined, true)
  , [api, requestReloadAfterSave, withSave]);

  const handleReconcileFinance = useCallback(async () => {
    let result: any;
    await withSave('reconciliation', async () => {
      result = await api({ action: 'reconcileFinance', id: `DSTS-${Date.now().toString(36).toUpperCase()}` });
      toast.success(Number(result?.issueCount || 0) > 0 ? 'Đối chiếu hoàn tất. Xem chi tiết tại Cài đặt > Dữ liệu cần kiểm tra.' : 'Đối chiếu tài chính đã hoàn tất, không phát hiện sai lệch.');
      requestReloadAfterSave();
    }, undefined, true);
    return result;
  }, [api, requestReloadAfterSave, withSave]);

  /* ════════════════════════════════════════════
     DIARY DOMAIN
  ════════════════════════════════════════════ */
  const handleSaveDiary = useCallback(async (form: any) => {
    const isEdit = !!form.originalDate;

    // BUG5 FIX: validate trước optimistic update — tránh entry giả xuất hiện rồi bị xóa
    if (!form.content?.trim()) {
      throw new Error('Vui lòng nhập nội dung bài dạy!');
    }

    return withSave('lesson', async () => {
      /* ── Optimistic update: chỉ chạy sau khi withSave đã lấy khóa lưu ── */
      const attList = sanitizeAttendance(form.attendance || []);
      const present = attList.filter((a: any) => (a.trangThai || a['Trạng thái']) === 'Có mặt').length;
      const absent  = attList.filter((a: any) => {
        const st = a.trangThai || a['Trạng thái'];
        return st === 'Vắng';
      }).length;
      const late    = 0;
      const excused = attList.filter((a: any) => {
        const st = a.trangThai || a['Trạng thái'];
        return st === 'Có phép' || st === 'Nghỉ có phép';
      }).length;
      const dateFormatted = formatDate(form.date);
      const originalId = form.originalId || form.maBuoi || form.id || '';
      const optimisticLog = {
        id: originalId || undefined,
        maBuoi: originalId || undefined,
        rawDate: form.date, date: dateFormatted,
        originalDate: form.originalDate || form.date,
        originalClassId: form.originalClassId || form.classId,
        originalCaDay: form.originalCaDay || form.caDay || '',
        classId: form.classId, content: form.content || '',
        homework: form.homework || '', teacherNote: form.teacherNote || '',
        teacherName: form.teacherName || '', caDay: form.caDay || '',
        lessonType: form.lessonType || 'regular',
        present, absent, late, excused, attendanceList: attList,
      };
      const applyLog = (saved: any) => {
        const verifiedLog = { ...optimisticLog, version: saved?.version, id: saved?.id || optimisticLog.id, maBuoi: saved?.id || optimisticLog.maBuoi };
        if (isEdit) {
        setTlogs(prev => prev.map(l =>
          (originalId && ((l as any).maBuoi === originalId || (l as any).id === originalId)) ||
          (!originalId &&
            l.classId === form.originalClassId &&
            formatDate(l.date) === formatDate(form.originalDate) &&
            l.caDay === (form.originalCaDay || form.caDay))
            ? verifiedLog : l
        ));
      } else {
        setTlogs(prev => [verifiedLog, ...prev]);
      }
      };
      const command = {
        action:         isEdit ? 'updateDiary' : 'saveDiary',
        date:           dateFormatted,
        classId:        form.classId,
        teacherId:      form.teacherId || form.maGV || teachers.find(t => t.name === form.teacherName)?.id || '',
        caDay:          form.caDay || '',
        teacherName:    form.teacherName || '',
        attendanceList: attList,
        content:        form.content,
        homework:       form.homework || '',
        teacherNote:    form.teacherNote || '',
        lessonType:      form.lessonType || 'regular',
        expectedVersion: editDiary?.version,
        ...(isEdit && {
          originalId,
          originalDate:     form.originalDate,
          originalClassId:  form.originalClassId,
          originalCaDay:    form.originalCaDay || '',
        }),
      };
      const signature = JSON.stringify(command);
      const pending = pendingLessonRef.current;
      if (pending && pending.signature !== signature) throw new Error('Buổi học trước chưa được xác minh. Giữ nội dung cũ và tải lại để kiểm tra trước khi thay đổi.');
      const request = pending || { signature, requestId: makeWriteRequestId('saveDiary') };
      pendingLessonRef.current = request;
      let saved;
      try { saved = await api({ ...command, requestId: request.requestId }); }
      catch (error) {
        const code = String((error as {code?: string})?.code || '').replace(/^functions\//, '');
        if (['invalid-argument','permission-denied','unauthenticated','aborted','failed-precondition','not-found','already-exists'].includes(code)) pendingLessonRef.current = null;
        throw error;
      }
      pendingLessonRef.current = null;
      applyLog(saved);
      requestReloadAfterSave();
    }, isEdit ? 'Đã cập nhật buổi dạy!' : isLessonOffLog(form) ? 'Đã lưu nghỉ buổi!' : 'Đã ghi buổi dạy!', true);
  }, [withSave, api, setTlogs, setSilent, loadData, teachers, editDiary]);

  /* ════════════════════════════════════════════
     DELETE (chung)
  ════════════════════════════════════════════ */
  const handleDelete = useCallback(async (delTarget: DeleteTarget) => {
    if (!delTarget) return;

    if (delTarget.type === 'teacher') {
      setTeachers(prev => prev.map(t => t.id === delTarget.id ? { ...t, status: 'inactive' } : t));
      await withSave('delete', async () => {
        await api({ action: 'deleteTeacher', id: delTarget.id });
        requestReloadAfterSave();
      }, 'Đã ngừng giảng dạy!');
      return;
    }
    if (delTarget.type === 'class') {
      setUClasses(prev => prev.map(c => normalizeClassCode(c) === normalizeClassCode(delTarget.id) ? { ...c, status: 'inactive' } : c));
      await withSave('delete', async () => {
        await api({ action: 'deleteClass', id: delTarget.id });
        requestReloadAfterSave();
      }, 'Đã bế giảng lớp!');
      return;
    }
    if (delTarget.type === 'material') {
      setMaterials(prev => prev.filter(m => m.id !== delTarget.id));
      await withSave('delete', async () => {
        await api({ action: 'deleteMaterial', id: delTarget.id });
        requestReloadAfterSave();
      }, 'Đã xóa học liệu!');
      return;
    }

    /* FIX L1: Optimistic delete cho student / payment / expense */
    if (delTarget.type === 'student') {
      setStudents(prev => prev.filter(s => s.id !== delTarget.id));
    }

    const actionMap: Record<string, string> = {
      student: 'deleteHS', payment: 'deletePayment', expense: 'deleteExpense',
    };
    await withSave('delete', async () => {
      if ((delTarget.type === 'payment' || delTarget.type === 'expense') && delTarget.expectedVersion === undefined) {
        throw new Error('Chưa xác định phiên bản phiếu. Đóng xác nhận, tải lại và mở phiếu để hủy.');
      }
      await api({
        action: actionMap[delTarget.type],
        [delTarget.type === 'student' ? 'id' : 'docNum']: delTarget.id,
        reason: delTarget.reason || '',
        expectedVersion: delTarget.expectedVersion,
      });
      requestReloadAfterSave();
    }, 'Đã xóa thành công!', true);
  }, [withSave, api, setStudents, setPayments, setExpenses, setTeachers, setMaterials, setSilent, loadData]);

  /* ════════════════════════════════════════════
     TEACHERS DOMAIN
  ════════════════════════════════════════════ */
  const handleSaveTeacher = useCallback(async (form: any) => {
    const normText = (raw: any) => String(raw || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
    const rawId = String(form.id || '').trim();
    const name = String(form.name || '').trim();
    const isSyntheticId = rawId.toUpperCase().startsWith('SYN-');
    const nextTeacherId = () => {
      const used = new Set(teachers.map(t => String(t.id || '').trim().toUpperCase()));
      const maxNo = teachers.reduce((max, t) => {
        const m = String(t.id || '').trim().toUpperCase().match(/^GV0*(\d+)$/);
        return m ? Math.max(max, Number(m[1])) : max;
      }, 0);
      let nextNo = maxNo + 1;
      let nextId = `GV${String(nextNo).padStart(4, '0')}`;
      while (used.has(nextId)) {
        nextNo += 1;
        nextId = `GV${String(nextNo).padStart(4, '0')}`;
      }
      return nextId;
    };
    const existingById = !isSyntheticId && rawId
      ? teachers.find(t => String(t.id || '').trim() === rawId)
      : undefined;
    const existingByName = name
      ? teachers.find(t =>
          !String(t.id || '').trim().toUpperCase().startsWith('SYN-') &&
          normText(t.name) === normText(name)
        )
      : undefined;
    const targetTeacher = existingById || existingByName;
    const isEdit = !!targetTeacher;
    const teacherId = isEdit ? String(targetTeacher?.id || '').trim() : nextTeacherId();
    const payload: Teacher = {
      ...form,
      id:        teacherId,
      name,
      phone:     String(form.phone || '').trim(),
      email:     String(form.email || '').trim(),
      specialization: String(form.specialization || '').trim(),
      qualification:  String(form.qualification || '').trim(),
      baseSalary: Number(form.baseSalary || 0),
      hourlyRate: Number(form.hourlyRate || 0),
      allowance:  Number(form.allowance || 0),
      notes:      String(form.notes || '').trim(),
      classes:   form.classes  || [],
      status:    form.status   || 'active',
      createdAt: targetTeacher?.createdAt || form.createdAt || new Date().toISOString(),
      version: targetTeacher?.version || 0,
    };
    await withSave('teacher', async () => {
      if (isEdit) {
        setTeachers(prev => prev.map(t => String(t.id || '').trim() === teacherId ? { ...t, ...payload } : t));
      } else {
        setTeachers(prev => [payload, ...prev]);
      }
      // FIX CRITICAL: GAS tvVals reads {subject, degree, salary} NOT {specialization, qualification, baseSalary}
      const writeResult = await api({
        action: isEdit ? 'updateTeacher' : 'saveTeacher',
        ...payload,
        MaGV:       payload.id,
        HoTen:      payload.name,
        SDT:        payload.phone,
        Email:      payload.email,
        TrangThai:  payload.status,
        ChuyenMon:  payload.specialization || '',
        DonGiaMoiBuoi: payload.hourlyRate || 0,
        LuongCoBan: payload.baseSalary || 0,
        PhuCap:     payload.allowance || 0,
        GhiChu:     payload.notes || '',
        expectedVersion: targetTeacher?.version,
        subject:    payload.specialization || '',
        degree:     payload.qualification  || '',
        salary:     payload.baseSalary     || 0,
      });
      if (dataAuthority === 'firebase') {
        const persistedId = String(writeResult?.id || writeResult?.data?.id || writeResult?.result?.id || '').trim();
        if (persistedId !== teacherId) throw new Error('Firebase không xác nhận đúng giáo viên vừa lưu.');
      }
      requestReloadAfterSave();
    }, 'Đã lưu giáo viên!', true);
  }, [teachers, withSave, api, dataAuthority, setTeachers, setSilent, loadData]);

  /* ════════════════════════════════════════════
     MATERIALS DOMAIN
  ════════════════════════════════════════════ */
  const handleSaveMaterial = useCallback(async (form: any) => {
    const isEdit = !!(form.id) && materials.some(m => m.id === form.id);
    const optimisticId = isEdit ? form.id : `HL${Date.now()}`;
    const tagsArr: string[] = Array.isArray(form.tags)
      ? form.tags
      : (form.tags ? String(form.tags).split(',').map((t: string) => t.trim()).filter(Boolean) : []);
    const payload = {
      ...form, id: optimisticId,
      // FIX CRITICAL: GAS hlVals reads d.title, frontend uses d.name → send both
      title: form.name || form.title || '',
      name:  form.name || form.title || '',
      tags: tagsArr.join(','),
      uploadDate: form.uploadDate || new Date().toISOString(),
    };
    const optimistic = { ...form, id: optimisticId, tags: tagsArr, uploadedAt: form.uploadedAt || new Date().toISOString(), uploadedBy: form.uploadedBy || '' };
    await withSave('material', async () => {
      if (isEdit) {
        setMaterials(prev => prev.map(m => m.id === optimisticId ? { ...m, ...optimistic } : m));
      } else {
        setMaterials(prev => [optimistic, ...prev]);
      }
      await api({ action: isEdit ? 'updateMaterial' : 'saveMaterial', ...payload });
      requestReloadAfterSave();
    }, 'Đã lưu học liệu!');
  }, [materials, withSave, api, setMaterials, setSilent, loadData]);

  const handleDeleteMaterial = useCallback(async (id: string) => {
    setMaterials(prev => prev.filter(m => m.id !== id));
    await withSave('material', async () => {
      await api({ action: 'deleteMaterial', id });
      requestReloadAfterSave();
    }, 'Đã xóa học liệu!');
  }, [withSave, api, setMaterials, setSilent, loadData]);

  const handleApproveLeave = useCallback((_id: string) => {}, []);
  const handleRejectLeave  = useCallback((_id: string) => {}, []);

  /* ════════════════════════════════════════════
     DERIVED STATE
  ════════════════════════════════════════════ */

  /* FIX L4: curMo/curYr reactive — check mỗi phút, tự cập nhật khi sang tháng mới */
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const iv = setInterval(() => {
      setNow(prev => {
        const n = new Date();
        return n.getMonth() !== prev.getMonth() || n.getFullYear() !== prev.getFullYear() ? n : prev;
      });
    }, 60_000);
    return () => clearInterval(iv);
  }, []);
  const curMo = now.getMonth() + 1;
  const curYr = now.getFullYear();

  const paidMap = useMemo(() => buildPaidMap(payments, curYr), [payments, curYr]);
  const isPaid  = useMemo(() => isPaidFn(paidMap), [paidMap]);

  const activeStudents = useMemo(() => getActiveStudents(students), [students]);
  const paidNow        = useMemo(() => countPaidStudents(activeStudents, isPaid, curMo, curYr), [activeStudents, isPaid, curMo, curYr]);
  const paidPct        = useMemo(() => calcPaidPct(paidNow, activeStudents.length), [paidNow, activeStudents.length]);

  const prevMo      = curMo === 1 ? 12 : curMo - 1;
  const prevYr      = curMo === 1 ? curYr - 1 : curYr;
  const prevPaidNow = useMemo(() => countPaidStudents(activeStudents, isPaid, prevMo, prevYr), [activeStudents, isPaid, prevMo, prevYr]);

  const uniqueBranches = useMemo(() =>
    [...new Set(students.map(s => (s.branch||'').replace(/\s*\(.*?\)/g,'').trim()).filter(Boolean))].sort()
  , [students]);

  /* ── Filters ── */
  const [qS, setQS]           = useState('');
  const [fCls, setFCls]       = useState('');
  const [hideInactive, setHideInactive] = useState(true); // default: chỉ hiện học sinh đang học
  const [pgS, setPgS]         = useState(1);

  const filtS = useMemo(() => students.filter(s =>
    (!hideInactive || isStudentActive(s)) &&
    (s.name.toLowerCase().includes(qS.toLowerCase()) || s.id.toLowerCase().includes(qS.toLowerCase())) &&
    (!fCls || s.classId === fCls)
  ), [students, qS, fCls, hideInactive]);

  /* FIX D3: reset pagination khi kết quả lọc thay đổi số lượng */
  const prevFiltSLen = useRef(filtS.length);
  useEffect(() => {
    if (filtS.length !== prevFiltSLen.current) { setPgS(1); prevFiltSLen.current = filtS.length; }
  }, [filtS.length]);

  const [qD, setQD]   = useState('');
  const [dCls, setDCls] = useState('');
  const [pgD, setPgD]  = useState(1);

  const filtD = useMemo(() =>
    [...tlogs].filter(l =>
      (!dCls || l.classId === dCls) &&
      (!qD   || l.classId.toLowerCase().includes(qD.toLowerCase()) || (l.content || '').toLowerCase().includes(qD.toLowerCase()))
    ).sort((a, b) => {
      const dd = parseDMY(b.date) - parseDMY(a.date);
      return dd !== 0 ? dd : parseCaDayToHours(a.caDay) - parseCaDayToHours(b.caDay);
    })
  , [tlogs, dCls, qD]);

  const prevFiltDLen = useRef(filtD.length);
  useEffect(() => {
    if (filtD.length !== prevFiltDLen.current) { setPgD(1); prevFiltDLen.current = filtD.length; }
  }, [filtD.length]);

  const [qF, setQF]   = useState('');
  const [fMo, setFMo] = useState('');
  const [fTch, setFTch] = useState('');
  const [fFC, setFFC] = useState('');
  const [fSt, setFSt] = useState('all');
  const [pgF, setPgF] = useState(1);

  const [fM, fY] = (fMo || '01/2026').split('/').map(Number);

  const isStudentBillableForPeriod = useCallback((s: Student, fm: { m: number; y: number }): boolean => (
    isStudentActiveInMonth(s, fm) && isStudentBillableInMonth(s, fm)
  ), []);

  const filtFin = useMemo(() => {
    const q = qF.toLowerCase().trim();
    const filtered = students.filter(s => {
      if (hideInactive && !isStudentActive(s)) return false;
      if (q    && !s.name.toLowerCase().includes(q) && !s.id.toLowerCase().includes(q)) return false;
      if (fTch && !s.teacher.includes(fTch)) return false;
      if (fFC  && s.classId !== fFC) return false;
      if (fSt === 'paid') return isPaid(s.id, fM, fY);
      if (fSt === 'unpaid') {
        if (!isStudentBillableForPeriod(s, { m: fM, y: fY })) return false;
        return !isPaid(s.id, fM, fY);
      }
      return true;
    });
    if (fSt === 'unpaid') {
      const debtMonths = buildSchoolYearMonths(schoolYear).filter(fm => {
        if (fm.y > curYr) return false;
        if (fm.y === curYr && fm.m > curMo) return false;
        return true;
      });
      return [...filtered].sort((a, b) => {
        const aDebt = debtMonths.filter(fm => isStudentBillableForPeriod(a, fm) && !isPaid(a.id, fm.m, fm.y)).length;
        const bDebt = debtMonths.filter(fm => isStudentBillableForPeriod(b, fm) && !isPaid(b.id, fm.m, fm.y)).length;
        return bDebt - aDebt;
      });
    }
    return filtered;
  }, [students, qF, fTch, fFC, fSt, fM, fY, isPaid, hideInactive, isStudentBillableForPeriod, curMo, curYr, schoolYear]);

  const prevFiltFinLen = useRef(filtFin.length);
  useEffect(() => {
    if (filtFin.length !== prevFiltFinLen.current) { setPgF(1); prevFiltFinLen.current = filtFin.length; }
  }, [filtFin.length]);

  const [qCls, setQCls]               = useState('');
  const [fClsTeacher, setFClsTeacher] = useState('');

  return {
    saving, isSaving,
    editStudent, setEditStudent,
    editClass,   setEditClass,
    editPayment, setEditPayment,
    editExpense, setEditExpense,
    editDiary,   setEditDiary,
    handleSaveStudent, handleSaveClass, handleSaveFee, handleSaveTuitionAgreement, handleEnsureTuitionPeriod, handleAdjustTuitionPeriod, handleTuitionAccountReview, handleTuitionRateChange, handleSaveExpense, handleVoidPaymentForReplacement, handleSaveFinanceAdjustment, handleReverseFinanceAdjustment, handleReconcileFinance,
    handleSaveDiary, handleDelete, handleToggleStudentStatus,
    handleSaveNote, handleSaveFacebook,
    handleSaveTeacher, handleSaveMaterial, handleDeleteMaterial,
    handleApproveLeave, handleRejectLeave,
    bulkStudents, setBulkStudents, handleConfirmBulkTransfer,
    vInvoice, vInvoiceView, setVInvoice,
    curMo, curYr, prevMo, prevYr,
    isPaid, paidNow, paidPct, prevPaidNow,
    activeStudents, uniqueBranches,
    qS, setQS, fCls, setFCls, hideInactive, setHideInactive, pgS, setPgS, filtS,
    qD, setQD, dCls, setDCls, pgD, setPgD, filtD,
    qF, setQF, fMo, setFMo, fTch, setFTch, fFC, setFFC, fSt, setFSt, pgF, setPgF, filtFin,
    qCls, setQCls, fClsTeacher, setFClsTeacher,
    isStudentBillableForPeriod,
  };
}
