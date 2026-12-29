import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import type { Assessment, ScoreEntry } from './types';
import { fetchWithTimeout, formatDate } from './helpers';
import { isStudentActiveOnDate } from './measures';
import { RULES } from './rules';
import { createRequestId } from './data/contracts/common';
import { readFirebaseClientConfig } from './firebase/config';
import { loadFirebaseAdminScores } from './data/adapters/firebase/adminDataBridge';
import { authorityCacheKey, requireAuthorityAdapter, type DataAuthority } from './data/standaloneAuthority';
import { readScoreCache, SCORE_CACHE_KEY, writeScoreCache } from './data/cache/scoresCache';

export type AssessmentInput = Omit<Assessment, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
  expectedUpdatedAt?: string;
  expectedVersion?: string;
};
export type ScoreDraft = Pick<ScoreEntry, 'studentId' | 'score' | 'status' | 'comment'>;
export type ScoreEnrollment = {
  studentId: string;
  classId: string;
  startDate: string;
  endDate: string;
  status: string;
};
export type ScoreRosterMap = Record<string, string[]>;
export type ScoreVersionMap = Record<string, string>;

export function resolveAssessmentRoster(
  classId: string,
  assessmentDate: string,
  enrollments: ScoreEnrollment[],
  students: Array<{ id: string; classId?: string; status?: string; startDate?: string; endDate?: string }>,
): string[] {
  const registered = new Set(enrollments.filter(item => item.classId === classId).map(item => item.studentId));
  const eligible = new Set(enrollments
    .filter(item => item.classId === classId)
    .filter(item => isStudentActiveOnDate({
      status: item.status === 'closed' ? 'inactive' : item.status,
      startDate: item.startDate,
      endDate: item.endDate,
    }, assessmentDate))
    .map(item => item.studentId)
    .filter(Boolean));
  students
    .filter(item => !registered.has(item.id) && item.classId === classId && isStudentActiveOnDate(item as any, assessmentDate))
    .forEach(item => eligible.add(item.id));
  return [...eligible].sort();
}

type ScoreApiError = Error & { code?: string; details?: unknown };

const SCORE_CONTRACT = 'scores-v2';

function isSafeScoreResponse(data: any, assessments: Assessment[]) {
  if (String(data?.contractVersion || '') !== SCORE_CONTRACT) return false;
  if (!data?.rosters || typeof data.rosters !== 'object' || Array.isArray(data.rosters)) return false;
  if (!data?.versions || typeof data.versions !== 'object' || Array.isArray(data.versions)) return false;
  return assessments.every(assessment =>
    Array.isArray(data.rosters[assessment.id]) && typeof data.versions[assessment.id] === 'string' && Boolean(data.versions[assessment.id])
  );
}

function txAssessment(raw: any): Assessment {
  return {
    id: String(raw.MaBaiKT || raw.id || ''),
    name: String(raw.TenBaiKT || raw.name || ''),
    classId: String(raw.MaLop || raw.classId || ''),
    lessonId: String(raw.MaBuoi || raw.lessonId || ''),
    date: formatDate(String(raw.NgayKiemTra || raw.date || '')),
    type: String(raw.LoaiBaiKT || raw.type || 'quick'),
    topic: String(raw.ChuyenDe || raw.topic || ''),
    maxScore: Number(raw.DiemToiDa ?? raw.maxScore) || 10,
    weight: Number(raw.TrongSo ?? raw.weight) || 1,
    teacherId: String(raw.MaGV || raw.teacherId || ''),
    status: String(raw.TrangThai || raw.status || 'draft') as Assessment['status'],
    note: String(raw.GhiChu || raw.note || ''),
    createdAt: String(raw.CreatedAt || raw.createdAt || ''),
    updatedAt: String(raw.UpdatedAt || raw.updatedAt || ''),
    sourceType: String(raw.Nguon || raw.sourceType || 'manual') as Assessment['sourceType'],
    sourceId: String(raw.MaNguon || raw.sourceId || ''),
    submissionId: String(raw.MaBaiLam || raw.submissionId || ''),
  };
}

function txScore(raw: any): ScoreEntry {
  const scoreRaw = raw.Diem ?? raw.score;
  return {
    id: String(raw.MaKetQua || raw.id || ''),
    assessmentId: String(raw.MaBaiKT || raw.assessmentId || ''),
    studentId: String(raw.MaHS || raw.studentId || ''),
    score: scoreRaw === '' || scoreRaw == null ? null : Number(scoreRaw),
    status: String(raw.TrangThai || raw.status || 'scored') as ScoreEntry['status'],
    comment: String(raw.NhanXet || raw.comment || ''),
    createdAt: String(raw.CreatedAt || raw.createdAt || ''),
    updatedAt: String(raw.UpdatedAt || raw.updatedAt || ''),
  };
}

function txEnrollment(raw: any): ScoreEnrollment {
  return {
    studentId: String(raw.MaHS || raw.studentId || ''),
    classId: String(raw.MaLop || raw.classId || ''),
    startDate: formatDate(String(raw.NgayVao || raw.startDate || '')),
    endDate: formatDate(String(raw.NgayRa || raw.endDate || '')),
    status: String(raw.TrangThai || raw.status || ''),
  };
}

function txRosters(raw: unknown): ScoreRosterMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>).map(([assessmentId, ids]) => [
    assessmentId,
    Array.isArray(ids) ? [...new Set(ids.map(String).filter(Boolean))] : [],
  ]));
}

function txVersions(raw: unknown): ScoreVersionMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>).map(([assessmentId, version]) => [assessmentId, String(version || '')]));
}

function requestId(action: string) {
  return createRequestId();
}

export function useScores({
  scriptUrl,
  adminToken,
  firebaseUid = '',
  enabled = true,
  writesLocked = false,
  firebaseWrite,
  students = [],
}: {
  scriptUrl: string;
  adminToken: string;
  firebaseUid?: string;
  enabled?: boolean;
  writesLocked?: boolean;
  firebaseWrite?: (body: Record<string, unknown>) => Promise<any>;
  students?: Array<{ id: string; classId?: string; status?: string; startDate?: string; endDate?: string }>;
}) {
  const backendConfig = useMemo(() => readFirebaseClientConfig(), []);
  const dataAuthority: DataAuthority = backendConfig.profile === 'legacy' ? 'legacy' : 'firebase';
  const authorityWrite = requireAuthorityAdapter(dataAuthority, firebaseWrite, 'Scores writes');
  const cacheKey = authorityCacheKey(SCORE_CACHE_KEY, dataAuthority, [backendConfig.projectId, backendConfig.environment, firebaseUid].join(':'));
  const [initial] = useState(() => readScoreCache(cacheKey, SCORE_CONTRACT));
  const hasInitialSnapshot = Boolean(initial);
  const snapshotReadyRef = useRef(hasInitialSnapshot);
  const loadingRef = useRef(false);
  const liveContractReadyRef = useRef(false);
  const [assessments, setAssessments] = useState<Assessment[]>(() => initial?.assessments || []);
  const [scores, setScores] = useState<ScoreEntry[]>(() => initial?.scores || []);
  const [enrollments, setEnrollments] = useState<ScoreEnrollment[]>(() => initial?.enrollments || []);
  const [rosters, setRosters] = useState<ScoreRosterMap>(() => initial?.rosters || {});
  const [versions, setVersions] = useState<ScoreVersionMap>(() => initial?.versions || {});
  // Cache is display-only. Mutations unlock only after this browser session verifies live scores-v2.
  const [contractReady, setContractReady] = useState(false);
  const [loading, setLoading] = useState(enabled && !hasInitialSnapshot);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncedAt, setSyncedAt] = useState(() => initial?.cachedAt || '');

  const persist = useCallback((
    nextAssessments: Assessment[],
    nextScores: ScoreEntry[],
    nextEnrollments: ScoreEnrollment[],
    nextRosters: ScoreRosterMap,
    nextVersions: ScoreVersionMap,
    contractVersion: string,
  ) => {
    writeScoreCache(cacheKey, {
      assessments: nextAssessments,
      scores: nextScores,
      enrollments: nextEnrollments,
      rosters: nextRosters,
      versions: nextVersions,
      contractVersion,
    });
  }, [cacheKey]);

  const request = useCallback(async (body: Record<string, unknown>) => {
    const action = String(body.action || 'write');
    if (dataAuthority === 'firebase') {
      if (action === 'getScores') throw new Error('Scores reads phai dung Firebase repository; khong duoc fallback sang GAS.');
      return authorityWrite!(body);
    }
    if (action !== 'getScores' && authorityWrite) return authorityWrite(body);
    const res = await fetchWithTimeout(scriptUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ ...body, adminToken, ...(action === 'getScores' ? {} : { requestId: requestId(action) }) }),
      timeout: RULES.network.writeTimeout,
    });
    if (!res.ok) throw new Error(`Server lỗi HTTP ${res.status}`);
    const data = await res.json();
    if (data?.ok === false) {
      const error = new Error(data.error || 'Không thể xử lý dữ liệu điểm số') as ScoreApiError;
      error.code = String(data.code || '');
      error.details = data.details;
      throw error;
    }
    return data;
  }, [adminToken, authorityWrite, dataAuthority, scriptUrl]);

  const load = useCallback(async () => {
    if (backendConfig.profile === 'legacy' && (!scriptUrl || !adminToken)) return null;
    if (loadingRef.current) return null;
    loadingRef.current = true;
    const foreground = !snapshotReadyRef.current;
    if (foreground) setLoading(true);
    setSyncing(true);
    liveContractReadyRef.current = false;
    setContractReady(false);
    try {
      let data: any;
      if (backendConfig.profile === 'legacy') data = await request({ action: 'getScores' });
      else if (backendConfig.profile === 'hybrid') {
        const [firebase, sheets] = await Promise.all([loadFirebaseAdminScores(backendConfig), request({ action: 'getScores' })]);
        data = firebase;
        const checks = {
          assessmentCount: { firebase: firebase.assessments.length, sheets: Array.isArray(sheets.assessments) ? sheets.assessments.length : 0 },
          scoreCount: { firebase: firebase.scores.length, sheets: Array.isArray(sheets.scores) ? sheets.scores.length : 0 },
          enrollmentCount: { firebase: firebase.enrollments.length, sheets: Array.isArray(sheets.enrollments) ? sheets.enrollments.length : 0 },
        };
        const report = { contractVersion: 'scores-shadow-v1', comparedAt: new Date().toISOString(), matched: Object.values(checks).every(item => item.firebase === item.sheets), checks };
        try { localStorage.setItem('ltn-scores-shadow-v1', JSON.stringify(report)); } catch {}
      } else data = await loadFirebaseAdminScores(backendConfig);
      const nextAssessments = (data.assessments || []).map(txAssessment);
      const nextScores = (data.scores || []).map(txScore);
      const nextEnrollments = (data.enrollments || []).map(txEnrollment);
      const nextRosters = txRosters(data.rosters);
      const nextVersions = txVersions(data.versions);
      const nextContract = String(data.contractVersion || '');
      setAssessments(nextAssessments);
      setScores(nextScores);
      setEnrollments(nextEnrollments);
      setRosters(nextRosters);
      setVersions(nextVersions);
      snapshotReadyRef.current = true;
      const safeContract = (backendConfig.profile === 'legacy' && isSafeScoreResponse(data, nextAssessments)) || (backendConfig.profile !== 'legacy' && nextContract === 'scores-v2');
      liveContractReadyRef.current = safeContract;
      setContractReady(safeContract);
      setSyncedAt(new Date().toISOString());
      persist(nextAssessments, nextScores, nextEnrollments, nextRosters, nextVersions, nextContract);
      return { assessments: nextAssessments, scores: nextScores, rosters: nextRosters, versions: nextVersions };
    } catch (err: any) {
      if (!snapshotReadyRef.current) toast.error(err.message || 'Chưa tải được dữ liệu điểm số');
      return null;
    } finally {
      setLoading(false);
      setSyncing(false);
      loadingRef.current = false;
    }
  }, [adminToken, backendConfig, persist, request, scriptUrl]);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  const handleMutationFailure = useCallback(async (err: ScoreApiError) => {
    if (err.code === 'SCORE_CONFLICT' || err.code === 'ROSTER_CHANGED') await load();
    toast.error(err.message || 'Không thể cập nhật dữ liệu điểm số');
  }, [load]);

  const requireLiveContract = useCallback(() => {
    if (writesLocked) {
      const error = new Error('Ghi điểm đang bị khóa cho đến khi capabilities hợp lệ và dữ liệu Firebase tải trực tiếp thành công.') as ScoreApiError;
      error.code = 'SCORE_WRITE_LOCKED';
      toast.error(error.message);
      throw error;
    }
    if (liveContractReadyRef.current) return;
    const error = new Error('Đang xác minh roster an toàn. Chưa thể ghi hoặc chốt điểm.') as ScoreApiError;
    error.code = 'SCORE_CONTRACT_REQUIRED';
    toast.error(error.message);
    throw error;
  }, [writesLocked]);

  const saveAssessment = useCallback(async (input: AssessmentInput) => {
    requireLiveContract();
    setSaving(true);
    try {
      const rosterStudentIds = input.id
        ? (rosters[input.id] || [])
        : resolveAssessmentRoster(input.classId, input.date, enrollments, students);
      const data = await request({ action: input.id ? 'updateAssessment' : 'saveAssessment', ...input, rosterStudentIds });
      const saved = data.assessment
        ? txAssessment(data.assessment)
        : ({ ...input, id: String(data.id || input.id || ''), createdAt: '', updatedAt: '' } as Assessment);
      const verified = await load();
      if (verified) toast.success(input.id ? 'Đã cập nhật khảo sát' : 'Đã tạo khảo sát');
      else { liveContractReadyRef.current = false; setContractReady(false); toast('Máy chủ đã nhận khảo sát, nhưng chưa tải lại được. Tải lại trước khi sửa tiếp; không tạo lại.', { icon: 'i' }); }
      return saved;
    } catch (err: any) {
      await handleMutationFailure(err);
      throw err;
    } finally {
      setSaving(false);
    }
  }, [enrollments, handleMutationFailure, load, request, requireLiveContract, rosters, students]);

  const syncAssessmentRoster = useCallback(async (
    id: string,
    expectedVersion: string,
    reason = 'Đồng bộ roster từ màn Điểm số',
  ) => {
    requireLiveContract();
    setSaving(true);
    try {
      const data = await request({ action: 'syncAssessmentRoster', id, expectedVersion, reason });
      const verified = await load();
      if (verified) toast.success(`Đã đồng bộ danh sách lớp${Number.isFinite(Number(data?.rosterCount)) ? `: ${Number(data.rosterCount)} học sinh` : ''}`);
      else { liveContractReadyRef.current = false; setContractReady(false); toast('Máy chủ đã nhận danh sách, nhưng chưa tải lại được. Tải lại trước khi sửa tiếp.', { icon: 'i' }); }
      return data;
    } catch (err: any) {
      await handleMutationFailure(err);
      throw err;
    } finally {
      setSaving(false);
    }
  }, [handleMutationFailure, load, request, requireLiveContract]);

  const saveScoreDraft = useCallback(async (
    assessmentId: string,
    entries: ScoreDraft[],
    expectedStudentIds: string[],
    expectedUpdatedAt: string,
    expectedVersion: string,
    finalize = false,
  ) => {
    requireLiveContract();
    setSaving(true);
    try {
      const data = await request({ action: 'saveScores', assessmentId, entries, expectedStudentIds, expectedUpdatedAt, expectedVersion, finalize });
      const updated = data.assessment ? txAssessment(data.assessment) : null;
      const verified = await load();
      if (verified) toast.success(finalize ? 'Đã chốt điểm' : 'Đã lưu nháp điểm');
      else { liveContractReadyRef.current = false; setContractReady(false); toast('Máy chủ đã nhận điểm, nhưng chưa tải lại được. Tải lại trước khi sửa tiếp; không gửi lại.', { icon: 'i' }); }
      return updated;
    } catch (err: any) {
      await handleMutationFailure(err);
      throw err;
    } finally {
      setSaving(false);
    }
  }, [handleMutationFailure, load, request, requireLiveContract]);

  const reopenAssessment = useCallback(async (id: string, expectedUpdatedAt: string, expectedVersion: string, reason = 'Mở lại từ giao diện quản trị') => {
    requireLiveContract();
    setSaving(true);
    try {
      const data = await request({ action: 'reopenAssessment', id, expectedUpdatedAt, expectedVersion, reason });
      const updated = data.assessment ? txAssessment(data.assessment) : null;
      const verified = await load();
      if (verified) toast.success('Đã mở lại khảo sát');
      else { liveContractReadyRef.current = false; setContractReady(false); toast('Máy chủ đã nhận yêu cầu mở lại. Chưa tải lại được; hãy tải lại trước khi sửa tiếp.', { icon: 'i' }); }
      return updated;
    } catch (err: any) {
      await handleMutationFailure(err);
      throw err;
    } finally {
      setSaving(false);
    }
  }, [handleMutationFailure, load, request, requireLiveContract]);

  const voidAssessment = useCallback(async (id: string, expectedUpdatedAt: string, expectedVersion: string, reason = 'Hủy khảo sát từ giao diện quản trị') => {
    requireLiveContract();
    setSaving(true);
    try {
      await request({ action: 'deleteAssessment', id, expectedUpdatedAt, expectedVersion, reason });
      const verified = await load();
      if (verified) toast.success('Đã hủy khảo sát');
      else { liveContractReadyRef.current = false; setContractReady(false); toast('Máy chủ đã nhận yêu cầu hủy. Chưa tải lại được; hãy tải lại để kiểm tra.', { icon: 'i' }); }
    } catch (err: any) {
      await handleMutationFailure(err);
      throw err;
    } finally {
      setSaving(false);
    }
  }, [handleMutationFailure, load, request, requireLiveContract]);

  return useMemo(() => ({
    assessments,
    scores,
    enrollments,
    rosters,
    versions,
    contractReady,
    loading,
    syncing,
    saving,
    saveAssessment,
    saveScoreDraft,
    reopenAssessment,
    syncAssessmentRoster,
    voidAssessment,
    syncedAt,
    reload: load,
  }), [assessments, contractReady, enrollments, load, loading, reopenAssessment, rosters, saveAssessment, saveScoreDraft, saving, scores, syncAssessmentRoster, syncedAt, syncing, versions, voidAssessment]);
}
