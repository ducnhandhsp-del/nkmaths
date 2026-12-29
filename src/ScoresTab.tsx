import { weightedAverage } from './student360';
import { uniqueScoreEntries } from './studentProfileHistory';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Copy,
  Download,
  Edit3,
  Eye,
  LockKeyhole,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  TrendingDown,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { Assessment, ScoreEntry, ScoresSub, Student } from './types';
import type { AssessmentInput, ScoreDraft, ScoreRosterMap, ScoreVersionMap } from './useScores';
import { compareClassCode, exportCSV, formatDate, localDateStr, normalizeClassCode, parseDMY, toInputDate } from './helpers';
import { Button, Input, SearchBar, Select } from './dsComponents';
import {
  ActionableKpi,
  ActionableKpiGrid,
  DataTable,
  DetailModal,
  EmptyState,
  ModalForm,
  PageToolbar,
  ResponsiveDataViews,
  StatusBadge,
  ToolbarTabs,
  useConfirm,
} from './uiSystem';

type Props = {
  assessments: Assessment[];
  scores: ScoreEntry[];
  rosters: ScoreRosterMap;
  versions: ScoreVersionMap;
  contractReady: boolean;
  students: Student[];
  uClasses: any[];
  loading: boolean;
  syncing: boolean;
  saving: boolean;
  onSaveAssessment: (input: AssessmentInput) => Promise<Assessment>;
  onSaveScores: (
    assessmentId: string,
    entries: ScoreDraft[],
    expectedStudentIds: string[],
    expectedUpdatedAt: string,
    expectedVersion: string,
    finalize?: boolean,
  ) => Promise<Assessment | null>;
  onReopen: (id: string, expectedUpdatedAt: string, expectedVersion: string, reason?: string) => Promise<Assessment | null>;
  onSyncRoster: (id: string, expectedVersion: string, reason?: string) => Promise<unknown>;
  onVoid: (id: string, expectedUpdatedAt: string, expectedVersion: string, reason?: string) => Promise<void>;
  initialClassId?: string;
  initialStudentId?: string;
  onInitialTargetConsumed?: () => void;
};

type ScoreFormRow = {
  studentId: string;
  student?: Student;
  status: '' | ScoreEntry['status'];
  score: string;
  comment: string;
};

type ScoreMetric = {
  average: number | null;
  last: number | null;
  count: number;
  declining: boolean;
  absent: number;
  missing: number;
  values: { assessment: Assessment; value: number }[];
  absentAssessments: Assessment[];
};

const ASSESSMENT_TYPES = [
  { value: 'quick', label: 'Kiểm tra nhanh' },
  { value: 'topic', label: 'Chuyên đề / chương' },
  { value: 'periodic', label: 'Định kỳ' },
  { value: 'mock', label: 'Thi thử' },
  { value: 'other', label: 'Khác' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'Chưa nhập' },
  { value: 'scored', label: 'Có điểm' },
  { value: 'absent', label: 'Vắng' },
  { value: 'exempt', label: 'Miễn' },
];

const typeLabel = (value: string) => ASSESSMENT_TYPES.find(item => item.value === value)?.label || value || 'Khác';
const sourceLabel = (assessment: Assessment) => assessment.sourceType === 'homework'
  ? `BTVN${assessment.sourceId ? ` ${assessment.sourceId}` : ''}`
  : '';
const statusMeta = (status: Assessment['status']) => status === 'voided'
  ? { label: 'Đã hủy', tone: 'neutral' as const }
  : status === 'finalized'
  ? { label: 'Đã chốt', tone: 'success' as const }
  : status === 'entering'
    ? { label: 'Đang nhập', tone: 'warning' as const }
    : { label: 'Nháp', tone: 'neutral' as const };
const assessmentMonth = (assessment: Assessment) => toInputDate(assessment.date).slice(0, 7);
const fmtScore = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
export const normalizedScore = (entry: ScoreEntry, assessment: Assessment) => entry.status === 'scored'
  && entry.score != null && Number.isFinite(entry.score) && entry.score >= 0 && entry.score <= assessment.maxScore
  && Number.isFinite(assessment.maxScore) && assessment.maxScore > 0 && Number.isFinite(assessment.weight) && assessment.weight > 0
  ? entry.score / assessment.maxScore * 10
  : null;
const scoreStatusLabel = (entry?: ScoreEntry) => !entry
  ? 'Chưa nhập'
  : entry.status === 'absent'
    ? 'Vắng'
    : entry.status === 'exempt'
      ? 'Miễn'
      : entry.score == null ? 'Chưa nhập' : fmtScore(entry.score);
const serializeRows = (rows: ScoreFormRow[]) => JSON.stringify(rows.map(row => [row.studentId, row.status, row.score, row.comment]));

export function nextScoreStudentId(
  rows: Pick<ScoreFormRow, 'studentId' | 'status'>[],
  currentStudentId: string,
) {
  const currentIndex = rows.findIndex(row => row.studentId === currentStudentId);
  if (currentIndex < 0) return null;
  return rows.slice(currentIndex + 1).find(row => !row.status || row.status === 'scored')?.studentId || null;
}

export function nonScoreStatusPatch(
  row: Pick<ScoreFormRow, 'status'>,
  status: 'absent' | 'exempt',
): Pick<ScoreFormRow, 'status' | 'score'> {
  return {
    status: row.status === status ? '' : status,
    score: '',
  };
}

export function focusNextScoreInput(
  rows: Pick<ScoreFormRow, 'studentId' | 'status'>[],
  currentStudentId: string,
  inputs: Map<string, Pick<HTMLInputElement, 'focus'>>,
) {
  const nextStudentId = nextScoreStudentId(rows, currentStudentId);
  if (nextStudentId) inputs.get(nextStudentId)?.focus();
  return nextStudentId;
}

export function metricFor(studentId: string, source: Assessment[], scoreByKey: Map<string, ScoreEntry>, rosters?: ScoreRosterMap): ScoreMetric {
  const ordered = source.filter(a => a.status === 'finalized' &&
    (!rosters || rosters[a.id]?.includes(studentId) || scoreByKey.has(`${a.id}:${studentId}`))).sort((a, b) => parseDMY(a.date) - parseDMY(b.date));
  const values = ordered.flatMap(assessment => {
    const entry = scoreByKey.get(`${assessment.id}:${studentId}`);
    const value = entry ? normalizedScore(entry, assessment) : null;
    return value == null ? [] : [{ assessment, value }];
  });
  const average = weightedAverage(values.map(item => ({ value: item.value, weight: item.assessment.weight })));
  const last3 = values.slice(-3).map(item => item.value);
  const declining = last3.length === 3
    && last3[0] > last3[1]
    && last3[1] > last3[2]
    && last3[0] - last3[2] >= 1;
  const absentAssessments = ordered.filter(assessment => scoreByKey.get(`${assessment.id}:${studentId}`)?.status === 'absent');
  return {
    average,
    last: values.at(-1)?.value ?? null,
    count: values.length,
    declining,
    absent: absentAssessments.length,
    missing: ordered.filter(assessment => !scoreByKey.get(`${assessment.id}:${studentId}`)).length,
    values,
    absentAssessments,
  };
}

export function scoreDistribution(metrics: ScoreMetric[]) {
  const values = metrics.map(item => item.average).filter((value): value is number => value != null);
  return {
    below5: values.filter(value => value < 5).length,
    from5To65: values.filter(value => value >= 5 && value < 6.5).length,
    from65To8: values.filter(value => value >= 6.5 && value < 8).length,
    from8: values.filter(value => value >= 8).length,
    total: values.length,
  };
}

export function scopeStudentHistory(
  student: Student,
  source: Assessment[],
  rosters: ScoreRosterMap,
  scoreByKey: Map<string, ScoreEntry>,
) {
  const studentClassId = String(student.classId || '').trim();
  return source.filter(assessment => {
    if (studentClassId && String(assessment.classId || '').trim() !== studentClassId) return false;
    return (rosters[assessment.id] || []).includes(student.id)
      || scoreByKey.has(`${assessment.id}:${student.id}`);
  });
}

export type StudentScoreHistoryRow = {
  id: string;
  date: string;
  name: string;
  metadata: string;
  classId: string;
  result: string;
  weight: number;
  comment: string;
};

export function buildStudentScoreHistoryRows(
  studentId: string,
  assessments: Assessment[],
  scoreByKey: Map<string, ScoreEntry>,
): StudentScoreHistoryRow[] {
  return [...assessments]
    .sort((a, b) => parseDMY(b.date) - parseDMY(a.date))
    .map(assessment => {
      const entry = scoreByKey.get(`${assessment.id}:${studentId}`);
      const source = sourceLabel(assessment);
      return {
        id: assessment.id,
        date: formatDate(assessment.date),
        name: assessment.name,
        metadata: `${typeLabel(assessment.type)}${source ? ` · ${source}` : ''}`,
        classId: assessment.classId,
        result: `${scoreStatusLabel(entry)}${entry?.status === 'scored' ? `/${assessment.maxScore}` : ''}`,
        weight: assessment.weight,
        comment: entry?.comment || '-',
      };
    });
}

function AssessmentModal({
  editing,
  classes,
  initialClass,
  version,
  saving,
  continueToScores,
  onClose,
  onSave,
}: {
  editing: Assessment | null;
  classes: string[];
  initialClass: string;
  version: string;
  saving: boolean;
  continueToScores: boolean;
  onClose: () => void;
  onSave: (input: AssessmentInput) => Promise<void>;
}) {
  const [name, setName] = useState(editing?.name || '');
  const [classId, setClassId] = useState(editing?.classId || initialClass || '');
  const [date, setDate] = useState(formatDate(editing?.date || localDateStr()));
  const [type, setType] = useState(editing?.type || 'quick');
  const [topic, setTopic] = useState(editing?.topic || '');
  const [maxScore, setMaxScore] = useState(String(editing?.maxScore || 10));
  const [weight, setWeight] = useState(String(editing?.weight || 1));
  const [note, setNote] = useState(editing?.note || '');
  const { confirm, ConfirmDialog } = useConfirm();
  const initialSignature = useRef(JSON.stringify({ name, classId, date, type, topic, maxScore, weight, note }));
  const currentSignature = JSON.stringify({ name, classId, date, type, topic, maxScore, weight, note });

  const requestClose = async () => {
    if (currentSignature !== initialSignature.current) {
      const accepted = await confirm('Bỏ thay đổi?', 'Thông tin khảo sát chưa được lưu.', 'warning');
      if (!accepted) return;
    }
    onClose();
  };

  const submit = async (): Promise<void> => {
    const max = Number(maxScore);
    const coefficient = Number(weight);
    if (!name.trim() || !classId || !date) { toast.error('Vui lòng nhập tên, lớp và ngày khảo sát'); return; }
    if (!parseDMY(date)) { toast.error('Ngày khảo sát phải theo định dạng DD/MM/YYYY'); return; }
    if (!Number.isFinite(max) || max <= 0) { toast.error('Thang điểm phải lớn hơn 0'); return; }
    if (!Number.isFinite(coefficient) || coefficient <= 0) { toast.error('Hệ số phải lớn hơn 0'); return; }
    try {
      await onSave({
        id: editing?.id,
        name: name.trim(),
        classId,
        date: formatDate(date),
        type,
        topic: topic.trim(),
        maxScore: max,
        weight: coefficient,
        status: editing?.status || 'entering',
        note: note.trim(),
        lessonId: editing?.lessonId || '',
        teacherId: editing?.teacherId || '',
        expectedUpdatedAt: editing?.updatedAt || '',
        expectedVersion: version,
      });
      initialSignature.current = currentSignature;
    } catch (err: any) {
      if (err?.code === 'SCORE_CONFLICT') onClose();
    }
  };

  return <>
    <ModalForm
      open
      title={editing ? 'Cập nhật khảo sát' : 'Tạo khảo sát'}
      subtitle="Điểm được quy đổi về thang 10 và tính theo hệ số khi tổng hợp."
      onClose={() => void requestClose()}
      onSubmit={submit}
      isSaving={saving}
      width={720}
      submitLabel={editing ? 'Lưu thay đổi' : continueToScores ? 'Tạo và ghi điểm' : 'Tạo khảo sát'}
    >
      <div className="score-form-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 14 }}>
        <Input label="Tên khảo sát" value={name} onChange={setName} required style={{ gridColumn: '1/-1' }} />
        <Select label="Lớp" value={classId} onChange={setClassId} options={[{ value: '', label: 'Chọn lớp' }, ...classes.map(value => ({ value, label: `Lớp ${value}` }))]} disabled={!!editing} />
        <Input label="Ngày khảo sát" value={date} onChange={setDate} placeholder="DD/MM/YYYY" />
        <Select label="Loại khảo sát" value={type} onChange={setType} options={ASSESSMENT_TYPES} />
        <Input label="Chuyên đề" value={topic} onChange={setTopic} placeholder="Ví dụ: Hàm số bậc hai" />
        <Input label="Thang điểm" type="number" value={maxScore} onChange={setMaxScore} />
        <Input label="Hệ số" type="number" value={weight} onChange={setWeight} />
        <Input label="Ghi chú" value={note} onChange={setNote} style={{ gridColumn: '1/-1' }} />
      </div>
    </ModalForm>
    <ConfirmDialog />
  </>;
}

function ScoreEditor({
  assessment,
  rosterIds,
  version,
  contractReady,
  students,
  existing,
  saving,
  onClose,
  onAssessmentChange,
  onSave,
  onReopen,
}: {
  assessment: Assessment;
  rosterIds: string[];
  version: string;
  contractReady: boolean;
  students: Student[];
  existing: ScoreEntry[];
  saving: boolean;
  onClose: () => void;
  onAssessmentChange: (assessment: Assessment) => void;
  onSave: (entries: ScoreDraft[], expectedIds: string[], expectedUpdatedAt: string, expectedVersion: string, finalize: boolean) => Promise<Assessment | null>;
  onReopen: (expectedUpdatedAt: string, expectedVersion: string) => Promise<Assessment | null>;
}) {
  const existingMap = useMemo(() => new Map(existing.map(entry => [entry.studentId, entry])), [existing]);
  const studentMap = useMemo(() => new Map(students.map(student => [student.id, student])), [students]);
  const initialRows = useMemo(() => rosterIds.map(studentId => {
    const entry = existingMap.get(studentId);
    return {
      studentId,
      student: studentMap.get(studentId),
      status: (entry?.status || '') as ScoreFormRow['status'],
      score: entry?.score == null ? '' : String(entry.score),
      comment: entry?.comment || '',
    };
  }).sort((a, b) => (a.student?.name || a.studentId).localeCompare(b.student?.name || b.studentId, 'vi')), [existingMap, rosterIds, studentMap]);
  const [rows, setRows] = useState<ScoreFormRow[]>(initialRows);
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState<'all' | 'missing' | 'scored' | 'other'>('all');
  const [openComments, setOpenComments] = useState<string[]>(() => initialRows.filter(row => row.comment).map(row => row.studentId));
  const baselineRef = useRef(serializeRows(initialRows));
  const scoreInputs = useRef(new Map<string, HTMLInputElement>());
  const { confirm, ConfirmDialog } = useConfirm();
  const locked = assessment.status === 'finalized';
  const scoredCount = rows.filter(row => row.status === 'scored').length;
  const absentCount = rows.filter(row => row.status === 'absent').length;
  const exemptCount = rows.filter(row => row.status === 'exempt').length;
  const completed = scoredCount + absentCount + exemptCount;
  const missing = rows.length - completed;
  const dirty = serializeRows(rows) !== baselineRef.current;
  const filteredRows = useMemo(() => rows.filter(row => {
    const name = row.student?.name || row.studentId;
    const matchQuery = !query || `${name} ${row.studentId}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi'));
    const matchFocus = focus === 'all'
      || (focus === 'missing' && !row.status)
      || (focus === 'scored' && row.status === 'scored')
      || (focus === 'other' && (row.status === 'absent' || row.status === 'exempt'));
    return matchQuery && matchFocus;
  }), [focus, query, rows]);

  const updateRow = (id: string, patch: Partial<ScoreFormRow>) => setRows(current => current.map(row => row.studentId === id ? { ...row, ...patch } : row));
  const setNonScoreStatus = (row: ScoreFormRow, status: 'absent' | 'exempt') => updateRow(row.studentId, nonScoreStatusPatch(row, status));
  const focusOffsetScore = (studentId: string, delta: number) => {
    const idx = filteredRows.findIndex(r => r.studentId === studentId);
    if (idx < 0) return;
    for (let i = idx + delta; i >= 0 && i < filteredRows.length; i += delta) {
      const target = scoreInputs.current.get(filteredRows[i].studentId);
      if (target && !target.disabled) {
        target.focus();
        target.select();
        return;
      }
    }
  };
  const copyScoresZalo = async () => {
    const lines = [
      `[LỚP TOÁN NK] KẾT QUẢ ${assessment.name.toUpperCase()} — LỚP ${assessment.classId} (${formatDate(assessment.date)})`,
      ...rows.map((r, i) => {
        const name = r.student?.name || r.studentId;
        const val = r.status === 'absent' ? 'Vắng' : r.status === 'exempt' ? 'Miễn' : r.score !== '' ? `${r.score}/${assessment.maxScore}` : 'Chưa nhập';
        return `${i + 1}. ${name}: ${val}${r.comment.trim() ? ` (${r.comment.trim()})` : ''}`;
      }),
    ];
    const text = lines.join('\n');
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    }
    toast.success('Đã sao chép bảng điểm gửi Zalo.');
  };
  const buildEntries = (): ScoreDraft[] | null => {
    const next: ScoreDraft[] = [];
    for (const row of rows) {
      if (!row.status) continue;
      if (row.status === 'scored') {
        const score = Number(row.score);
        if (row.score === '' || !Number.isFinite(score) || score < 0 || score > assessment.maxScore) {
          toast.error(`Điểm của ${row.student?.name || row.studentId} phải từ 0 đến ${assessment.maxScore}`);
          return null;
        }
        next.push({ studentId: row.studentId, status: 'scored', score, comment: row.comment.trim() });
      } else {
        next.push({ studentId: row.studentId, status: row.status, score: null, comment: row.comment.trim() });
      }
    }
    return next;
  };
  const requestClose = async () => {
    if (dirty) {
      const accepted = await confirm('Bỏ điểm chưa lưu?', 'Các thay đổi trong lần nhập này sẽ bị mất.', 'warning');
      if (!accepted) return;
    }
    onClose();
  };
  const submit = async (finalize: boolean) => {
    if (!contractReady) return toast.error('Cần tải lại contract Điểm số trước khi lưu');
    if (finalize && missing) {
      setFocus('missing');
      return toast.error(`Còn ${missing} học sinh chưa có kết quả`);
    }
    const entries = buildEntries();
    if (!entries) return;
    if (finalize && entries.length === 0) return toast.error('Không có kết quả để chốt');
    if (finalize) {
      const accepted = await confirm(
        'Chốt điểm khảo sát?',
        <span>Có điểm <strong>{scoredCount}</strong> · Vắng <strong>{absentCount}</strong> · Miễn <strong>{exemptCount}</strong>. Sau khi chốt, bài sẽ bị khóa.</span>,
        'warning',
      );
      if (!accepted) return;
    }
    try {
      const updated = await onSave(entries, rosterIds, assessment.updatedAt || '', version, finalize);
      baselineRef.current = serializeRows(rows);
      if (updated) onAssessmentChange(updated);
      if (finalize) onClose();
    } catch (err: any) {
      if (err?.code === 'SCORE_CONFLICT' || err?.code === 'ROSTER_CHANGED') onClose();
    }
  };
  const reopen = async () => {
    const accepted = await confirm('Mở lại khảo sát đã chốt?', 'Khảo sát sẽ được mở khóa và có thể sửa toàn bộ kết quả. Thao tác được ghi vào nhật ký hệ thống.', 'warning');
    if (!accepted) return;
    try {
      const updated = await onReopen(assessment.updatedAt || '', version);
      if (updated) onAssessmentChange(updated);
    } catch (err: any) {
      if (err?.code === 'SCORE_CONFLICT') onClose();
    }
  };

  return <>
    <DetailModal
      title={assessment.name}
      subtitle={<span className="score-modal-subtitle"><span>Lớp {assessment.classId} · {formatDate(assessment.date)}</span><span>Thang {assessment.maxScore} · Hệ số {assessment.weight}</span>{sourceLabel(assessment) && <span>{sourceLabel(assessment)}</span>}</span>}
      status={<StatusBadge status={assessment.status} label={statusMeta(assessment.status).label} tone={statusMeta(assessment.status).tone} />}
      onClose={() => void requestClose()}
      closeOnBackdrop={false}
      busy={saving}
      width={1040}
      panelClassName="score-editor-modal"
      footer={<div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <Button intent="primary" variant="outline" size="sm" icon={<Copy size={14} />} onClick={() => void copyScoresZalo()}>Copy bảng điểm Zalo</Button>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button intent="neutral" variant="outline" onClick={() => void requestClose()} disabled={saving}>Đóng</Button>
        {locked ? <Button intent="warning" icon={<RotateCcw size={14} />} loading={saving} disabled={!contractReady} onClick={() => void reopen()}>Mở lại để sửa</Button> : <>
          <Button intent="neutral" variant="outline" icon={<Save size={14} />} loading={saving} disabled={!contractReady} onClick={() => void submit(false)}>Lưu nháp</Button>
          <Button intent="success" icon={<LockKeyhole size={14} />} loading={saving} disabled={!contractReady} onClick={() => void submit(true)}>Lưu và chốt</Button>
        </>}
        </div>
      </div>}
    >
      {!contractReady && <div style={{ marginBottom: 10, padding: '9px 11px', border: '1px solid #fecaca', borderRadius: 10, background: '#fff1f2', color: '#be123c', fontSize: 12, fontWeight: 800 }}>Contract roster chưa sẵn sàng. Chỉ được xem, chưa thể lưu điểm.</div>}
      <div className="score-entry-toolbar" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <div className="score-entry-search"><SearchBar value={query} onChange={setQuery} placeholder="Học sinh" size="sm" width={190} /></div>
        <div className="score-entry-filter-tabs"><ToolbarTabs tabs={[{ id: 'all', label: `Tất cả (${rows.length})` }, { id: 'missing', label: `Chưa nhập (${missing})` }, { id: 'scored', label: `Có điểm (${scoredCount})` }, { id: 'other', label: `Vắng/Miễn (${absentCount + exemptCount})` }]} active={focus} onChange={id => setFocus(id as typeof focus)} /></div>
      </div>
      <div className="score-entry-scroll">
        <ResponsiveDataViews desktop={(
        <table className="score-entry-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, minWidth: 720 }}>
          <thead><tr>{['Học sinh', 'Điểm', 'Trạng thái', 'Nhận xét'].map(label => <th key={label} style={{ position: 'sticky', top: 0, zIndex: 1, padding: '9px 10px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', fontSize: 11, color: '#64748b', textTransform: 'uppercase' }}>{label}</th>)}</tr></thead>
          <tbody>{filteredRows.map(row => <tr key={row.studentId}>
            <td style={{ padding: '9px 10px', borderBottom: '1px solid #eef2f7', fontSize: 13, fontWeight: 800 }}>{row.student?.name || `Học sinh ${row.studentId}`}<div style={{ fontSize: 10, color: '#94a3b8' }}>{row.studentId}</div></td>
            <td style={{ padding: '9px 10px', borderBottom: '1px solid #eef2f7', width: 120 }}><input ref={node => { if (node) scoreInputs.current.set(row.studentId, node); else scoreInputs.current.delete(row.studentId); }} disabled={locked || (row.status !== '' && row.status !== 'scored')} type="number" min={0} max={assessment.maxScore} step="0.25" value={row.score} onChange={event => updateRow(row.studentId, { score: event.target.value, status: event.target.value === '' ? '' : 'scored' })} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); focusNextScoreInput(filteredRows, row.studentId, scoreInputs.current); } else if (event.key === 'ArrowDown') { event.preventDefault(); focusOffsetScore(row.studentId, 1); } else if (event.key === 'ArrowUp') { event.preventDefault(); focusOffsetScore(row.studentId, -1); } }} aria-label={`Điểm của ${row.student?.name || row.studentId}`} className="score-compact-input" /></td>
            <td style={{ padding: '9px 10px', borderBottom: '1px solid #eef2f7', width: 150 }}><select disabled={locked} value={row.status} onChange={event => updateRow(row.studentId, { status: event.target.value as ScoreFormRow['status'], score: event.target.value === 'scored' ? row.score : '' })} className="score-status-select">{STATUS_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></td>
            <td style={{ padding: '9px 10px', borderBottom: '1px solid #eef2f7' }}><input disabled={locked} value={row.comment} onChange={event => updateRow(row.studentId, { comment: event.target.value })} placeholder="Nhận xét ngắn" className="score-comment-input" /></td>
          </tr>)}</tbody>
        </table>
        )} mobile={(
        <div style={{ display: 'grid', gap: 7 }}>{filteredRows.map(row => {
          const commentOpen = openComments.includes(row.studentId);
          return <article key={row.studentId} className="score-entry-card">
            <div className="score-entry-card-head"><div style={{ minWidth: 0 }}><strong>{row.student?.name || `Học sinh ${row.studentId}`}</strong><span>{row.studentId}</span></div><button type="button" className={`score-comment-toggle ${commentOpen || row.comment ? 'active' : ''}`} onClick={() => setOpenComments(current => current.includes(row.studentId) ? current.filter(id => id !== row.studentId) : [...current, row.studentId])} aria-label={`Nhận xét cho ${row.student?.name || row.studentId}`}><MessageSquare size={14} /></button></div>
            <div className="score-entry-card-controls">
              <input disabled={locked || (row.status !== '' && row.status !== 'scored')} type="number" min={0} max={assessment.maxScore} step="0.25" value={row.score} onChange={event => updateRow(row.studentId, { score: event.target.value, status: event.target.value === '' ? '' : 'scored' })} placeholder={`0-${assessment.maxScore}`} aria-label={`Điểm của ${row.student?.name || row.studentId}`} />
              <button type="button" disabled={locked} className={row.status === 'absent' ? 'active absent' : ''} onClick={() => setNonScoreStatus(row, 'absent')}>Vắng</button>
              <button type="button" disabled={locked} className={row.status === 'exempt' ? 'active exempt' : ''} onClick={() => setNonScoreStatus(row, 'exempt')}>Miễn</button>
            </div>
            {commentOpen && <input disabled={locked} value={row.comment} onChange={event => updateRow(row.studentId, { comment: event.target.value })} placeholder="Nhận xét ngắn" className="score-entry-card-comment" />}
          </article>;
        })}</div>
        )} />
        {filteredRows.length === 0 && <EmptyState compact text={rows.length ? 'Không có học sinh phù hợp bộ lọc' : 'Không có học sinh trong danh sách khảo sát'} />}
      </div>
    </DetailModal>
    <ConfirmDialog />
  </>;
}

function ScorePickerModal({ assessments, progressOf, onClose, onPick, onCreate }: {
  assessments: Assessment[];
  progressOf: (assessment: Assessment) => { entered: number; total: number };
  onClose: () => void;
  onPick: (assessment: Assessment) => void;
  onCreate: () => void;
}) {
  return <DetailModal
    title="Chọn bài để ghi điểm"
    subtitle="Ưu tiên bài cũ nhất chưa hoàn thành."
    onClose={onClose}
    width={660}
    footer={<div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8 }}><Button intent="neutral" variant="outline" onClick={onClose}>Đóng</Button><Button variant="outline" icon={<Plus size={14} />} onClick={onCreate}>Tạo bài mới</Button></div>}
  >
    <div style={{ display: 'grid', gap: 7 }}>
      {assessments.map(assessment => {
        const progress = progressOf(assessment);
        return <button key={assessment.id} type="button" onClick={() => onPick(assessment)} className="score-picker-row">
          <div style={{ flex: 1, minWidth: 0 }}><strong>{assessment.name}</strong><span>Lớp {assessment.classId} · {formatDate(assessment.date)} · {typeLabel(assessment.type)}{sourceLabel(assessment) ? ` · ${sourceLabel(assessment)}` : ''}</span></div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}><strong style={{ color: progress.entered === progress.total && progress.total ? '#047857' : '#b45309' }}>{progress.entered}/{progress.total}</strong><span>đã xử lý</span></div>
          <BookOpenCheck size={17} color="#4f46e5" />
        </button>;
      })}
    </div>
  </DetailModal>;
}

function StudentScoreHistory({ student, assessments, scoreByKey, onClose }: {
  student: Student;
  assessments: Assessment[];
  scoreByKey: Map<string, ScoreEntry>;
  onClose: () => void;
}) {
  const historyRows = buildStudentScoreHistoryRows(student.id, assessments, scoreByKey);
  const metric = metricFor(student.id, assessments, scoreByKey);
  return <DetailModal
    title={student.name}
    subtitle={`${student.id} · Lớp ${student.classId || '-'}`}
    status={<StatusBadge status="history" label={`${metric.count} bài có điểm`} tone="info" />}
    onClose={onClose}
    width={860}
  >
    <div className="score-history-summary">
      <div><span>Trung bình</span><strong>{metric.average == null ? '-' : `${metric.average.toFixed(1)}/10`}</strong></div>
      <div><span>Gần nhất</span><strong>{metric.last == null ? '-' : metric.last.toFixed(1)}</strong></div>
      <div><span>Số lần vắng</span><strong>{metric.absent}</strong></div>
    </div>
    <ResponsiveDataViews desktop={<div style={{ marginTop: 12 }}><table className="score-history-table"><thead><tr><th>Ngày</th><th>Khảo sát</th><th>Lớp</th><th>Kết quả</th><th>Hệ số</th><th>Nhận xét</th></tr></thead><tbody>{historyRows.map(row => (
      <tr key={row.id}><td>{row.date}</td><td><strong>{row.name}</strong><span>{row.metadata}</span></td><td>{row.classId}</td><td>{row.result}</td><td>{row.weight}</td><td>{row.comment}</td></tr>
    ))}</tbody></table></div>} mobile={<div className="score-history-cards" style={{ display: 'grid' }}>{historyRows.map(row => (
      <article key={row.id}><div><strong>{row.name}</strong><span>{row.date} · Lớp {row.classId} · hệ số {row.weight} · {row.metadata}</span></div><b>{row.result}</b>{row.comment !== '-' && <p>{row.comment}</p>}</article>
    ))}</div>} />
    {!historyRows.length && <EmptyState compact text="Chưa có lịch sử điểm trong phạm vi này" />}
  </DetailModal>;
}

export default function ScoresTab({
  assessments,
  scores,
  rosters,
  versions,
  contractReady,
  students,
  uClasses,
  loading,
  syncing,
  saving,
  onSaveAssessment,
  onSaveScores,
  onReopen,
  onSyncRoster,
  onVoid,
  initialClassId = '',
  initialStudentId = '',
  onInitialTargetConsumed,
}: Props) {
  const [sub, setSub] = useState<ScoresSub>('assessments');
  const [classFilter, setClassFilter] = useState('');
  const [periodFilter, setPeriodFilter] = useState('');
  const [query, setQuery] = useState('');
  const [showAssessment, setShowAssessment] = useState(false);
  const [continueToScores, setContinueToScores] = useState(false);
  const [showScorePicker, setShowScorePicker] = useState(false);
  const [editingAssessment, setEditingAssessment] = useState<Assessment | null>(null);
  const [scoreAssessment, setScoreAssessment] = useState<Assessment | null>(null);
  const [detailAssessment, setDetailAssessment] = useState<Assessment | null>(null);
  const [historyStudent, setHistoryStudent] = useState<Student | null>(null);
  const [historyAssessments, setHistoryAssessments] = useState<Assessment[]>([]);
  const [focusedStudentId, setFocusedStudentId] = useState('');
  const [insightFilter, setInsightFilter] = useState<'all' | 'low' | 'declining' | 'absentOrMissing'>('all');
  const initializedPeriodRef = useRef(false);
  const { confirm, ConfirmDialog } = useConfirm();

  const classes = useMemo(
    () => [...new Set([...uClasses.map(normalizeClassCode), ...assessments.map(item => normalizeClassCode(item.classId))].filter(Boolean))].sort(compareClassCode),
    [assessments, uClasses],
  );
  const classOptions = [{ value: '', label: 'Lớp' }, ...classes.map(value => ({ value, label: `Lớp ${value}` }))];
  const finalizedAll = useMemo(() => assessments.filter(item => item.status === 'finalized').sort((a, b) => parseDMY(a.date) - parseDMY(b.date)), [assessments]);
  const monthValues = useMemo(() => [...new Set(assessments.map(assessmentMonth).filter(Boolean))].sort((a, b) => b.localeCompare(a)), [assessments]);
  const finalizedMonthValues = useMemo(() => [...new Set(finalizedAll.map(assessmentMonth).filter(Boolean))].sort((a, b) => b.localeCompare(a)), [finalizedAll]);
  const monthOptions = [{ value: '', label: 'Tất cả tháng' }, ...monthValues.map(value => ({ value, label: `T${Number(value.slice(5, 7))}/${value.slice(0, 4)}` }))];
  const requiredPeriodOptions = [{ value: '', label: 'Tất cả tháng' }, ...finalizedMonthValues.map(value => ({ value, label: `T${Number(value.slice(5, 7))}/${value.slice(0, 4)}` }))];
  const scoreByKey = useMemo(() => new Map(uniqueScoreEntries(scores).map(entry => [`${entry.assessmentId}:${entry.studentId}`, entry])), [scores]);
  const studentById = useMemo(() => new Map(students.map(student => [student.id, student])), [students]);

  useEffect(() => {
    if (initializedPeriodRef.current) return;
    const preferred = sub === 'assessments' ? monthValues[0] : finalizedMonthValues[0];
    if (preferred) {
      setPeriodFilter(preferred);
      initializedPeriodRef.current = true;
    }
  }, [finalizedMonthValues, monthValues, sub]);
  useEffect(() => {
    if (!initialClassId && !initialStudentId) return;
    if (initialClassId) setClassFilter(initialClassId);
    setFocusedStudentId(initialStudentId);
    setSub('gradebook');
    if (!initialStudentId) onInitialTargetConsumed?.();
  }, [initialClassId, initialStudentId, onInitialTargetConsumed]);

  const filteredAssessments = useMemo(() => assessments
    .filter(item => !classFilter || item.classId === classFilter)
    .filter(item => !periodFilter || assessmentMonth(item) === periodFilter)
    .filter(item => !query || `${item.name} ${item.topic} ${item.classId}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')))
    .sort((a, b) => parseDMY(b.date) - parseDMY(a.date)),
  [assessments, classFilter, periodFilter, query]);

  const progressOf = (assessment: Assessment) => {
    const roster = rosters[assessment.id] || [];
    const rosterSet = new Set(roster);
    const entered = [...rosterSet].filter(id => scoreByKey.get(`${assessment.id}:${id}`)?.status).length;
    return { entered, total: roster.length };
  };
  const pendingAssessments = useMemo(() => filteredAssessments
    .filter(item => item.status !== 'finalized' && item.status !== 'voided')
    .sort((a, b) => parseDMY(a.date) - parseDMY(b.date)), [filteredAssessments]);

  const finalizedForGradebook = useMemo(
    () => finalizedAll.filter(item => (!classFilter || item.classId === classFilter) && (!periodFilter || assessmentMonth(item) === periodFilter)),
    [classFilter, finalizedAll, periodFilter],
  );
  const gradebookStudents = useMemo(() => {
    const ids = new Set<string>();
    finalizedForGradebook.forEach(assessment => {
      (rosters[assessment.id] || []).forEach(id => ids.add(id));
      scores.filter(entry => entry.assessmentId === assessment.id).forEach(entry => ids.add(entry.studentId));
    });
    const list = [...ids].map(id => studentById.get(id)).filter((student): student is Student => !!student);
    return list
      .filter(student => !focusedStudentId || student.id === focusedStudentId)
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [finalizedForGradebook, focusedStudentId, rosters, scores, studentById]);

  const insightAssessments = useMemo(() => finalizedAll
    .filter(item => !classFilter || item.classId === classFilter)
    .filter(item => !periodFilter || assessmentMonth(item) === periodFilter), [classFilter, finalizedAll, periodFilter]);
  const insightStudents = useMemo(() => {
    const ids = new Set<string>();
    insightAssessments.forEach(assessment => {
      (rosters[assessment.id] || []).forEach(id => ids.add(id));
      scores.filter(entry => entry.assessmentId === assessment.id).forEach(entry => ids.add(entry.studentId));
    });
    return [...ids].map(id => studentById.get(id)).filter((student): student is Student => !!student);
  }, [insightAssessments, rosters, scores, studentById]);
  const insights = useMemo(() => insightStudents.map(student => ({ student, ...metricFor(student.id, insightAssessments, scoreByKey, rosters) }))
    .filter(row => (row.count >= 2 && row.average != null && row.average < 5) || row.declining || row.absent >= 1 || row.missing >= 1)
    .sort((a, b) => b.missing - a.missing || Number(b.declining) - Number(a.declining) || b.absent - a.absent || (a.average ?? 99) - (b.average ?? 99)),
  [insightAssessments, insightStudents, scoreByKey, rosters]);
  const filteredInsights = useMemo(() => insights.filter(row => {
    if (insightFilter === 'low') return row.count >= 2 && row.average != null && row.average < 5;
    if (insightFilter === 'declining') return row.declining;
    if (insightFilter === 'absentOrMissing') return row.absent >= 1 || row.missing >= 1;
    return true;
  }), [insightFilter, insights]);
  const distribution = useMemo(() => scoreDistribution(gradebookStudents.map(student => metricFor(student.id, finalizedForGradebook, scoreByKey, rosters))), [finalizedForGradebook, gradebookStudents, scoreByKey, rosters]);
  useEffect(() => {
    if (!initialStudentId) return;
    const student = studentById.get(initialStudentId);
    if (student) {
      const scoped = scopeStudentHistory(
        student,
        finalizedAll.filter(assessment => !periodFilter || assessmentMonth(assessment) === periodFilter),
        rosters,
        scoreByKey,
      );
      setHistoryStudent(student);
      setHistoryAssessments(scoped);
      onInitialTargetConsumed?.();
    }
  }, [finalizedAll, initialStudentId, onInitialTargetConsumed, periodFilter, rosters, scoreByKey, studentById]);

  const openScores = (assessment: Assessment) => {
    if (!contractReady) return toast.error('Nguồn dữ liệu Điểm số chưa dùng contract roster an toàn. Hãy tải lại dữ liệu.');
    setScoreAssessment(assessment);
  };
  const saveAssessment = async (input: AssessmentInput) => {
    try {
      const saved = await onSaveAssessment(input);
      const savedMonth = assessmentMonth(saved);
      if (savedMonth && periodFilter && periodFilter !== savedMonth) setPeriodFilter(savedMonth);
      setShowAssessment(false);
      setEditingAssessment(null);
      if (continueToScores && !input.id) setScoreAssessment(saved);
      setContinueToScores(false);
    } catch {}
  };
  const createAssessment = (andRecord = false) => {
    setEditingAssessment(null);
    setContinueToScores(andRecord);
    setShowScorePicker(false);
    setShowAssessment(true);
  };
  const openRecordFlow = () => {
    if (!contractReady) return toast.error('Cần đồng bộ dữ liệu Điểm số trước khi ghi điểm');
    if (pendingAssessments.length === 0) return createAssessment(true);
    if (pendingAssessments.length === 1) return openScores(pendingAssessments[0]);
    setShowScorePicker(true);
  };
  const remove = async (assessment: Assessment) => {
    if (assessment.status === 'finalized') return toast.error('Cần mở lại khảo sát trước khi hủy');
    const accepted = await confirm('Hủy khảo sát?', <>Khảo sát <strong>{assessment.name}</strong> sẽ ngừng sử dụng nhưng lịch sử và điểm đã nhập vẫn được bảo toàn.</>, 'warning');
    if (!accepted) return;
    try { await onVoid(assessment.id, assessment.updatedAt || '', versions[assessment.id] || '', 'Hủy khảo sát từ màn Điểm số'); } catch {}
  };
  const syncRoster = async (assessment: Assessment) => {
    if (assessment.status === 'finalized' || assessment.status === 'voided') return;
    const accepted = await confirm(
      'Đồng bộ danh sách học sinh?',
      'Danh sách sẽ được tính lại theo lớp và ngày khảo sát. Học sinh đã có kết quả luôn được giữ lại.',
      'warning',
    );
    if (!accepted) return;
    try {
      await onSyncRoster(assessment.id, versions[assessment.id] || '', 'Đồng bộ roster từ chi tiết khảo sát');
      setDetailAssessment(null);
    } catch {}
  };
  const openHistory = (student: Student, source: Assessment[]) => {
    setHistoryStudent(student);
    setHistoryAssessments(scopeStudentHistory(student, source, rosters, scoreByKey));
  };

  const assessmentColumns: any[] = [
    { key: 'date', label: 'Ngày', width: 125, render: (_: unknown, row: Assessment) => <strong>{formatDate(row.date)}</strong> },
    { key: 'name', label: 'Khảo sát', render: (_: unknown, row: Assessment) => <div><strong>{row.name}</strong><div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{typeLabel(row.type)}{row.topic ? ` · ${row.topic}` : ''}{sourceLabel(row) ? ` · ${sourceLabel(row)}` : ''}</div></div> },
    { key: 'classId', label: 'Lớp', align: 'center', width: 80, render: (_: unknown, row: Assessment) => <StatusBadge status="class" label={row.classId} tone="violet" dot={false} /> },
    { key: 'scale', label: 'Thang / Hệ số', align: 'center', width: 112, render: (_: unknown, row: Assessment) => <strong>{row.maxScore} / {row.weight}</strong> },
    { key: 'progress', label: 'Tiến độ', align: 'center', width: 85, render: (_: unknown, row: Assessment) => { const progress = progressOf(row); return <strong style={{ color: progress.total && progress.entered === progress.total ? '#047857' : '#334155' }}>{progress.entered}/{progress.total}</strong>; } },
    { key: 'status', label: 'Trạng thái', align: 'center', width: 105, render: (_: unknown, row: Assessment) => <StatusBadge status={row.status} label={statusMeta(row.status).label} tone={statusMeta(row.status).tone} /> },
    {
      key: 'actions',
      label: 'Thao tác',
      align: 'center',
      width: 112,
      render: (_: unknown, row: Assessment) => {
        const progress = progressOf(row);
        return (
          <div onClick={event => event.stopPropagation()} style={{ display: 'inline-flex', justifyContent: 'center' }}>
            <Button
              size="xs"
              intent={row.status === 'finalized' ? 'neutral' : 'primary'}
              variant={row.status === 'finalized' ? 'outline' : 'solid'}
              disabled={!contractReady || row.status === 'voided'}
              onClick={() => openScores(row)}
            >
              {row.status === 'finalized' ? 'Xem điểm' : progress.entered ? 'Tiếp tục' : 'Ghi điểm'}
            </Button>
          </div>
        );
      },
    },
  ];

  const gradebookColumns: any[] = [
    { key: 'student', label: 'Học sinh', width: 190, render: (_: unknown, row: { student: Student }) => <div><strong>{row.student.name}</strong><div style={{ color: '#94a3b8', fontSize: 10 }}>{row.student.id}</div></div> },
    ...finalizedForGradebook.slice(-5).map(assessment => ({ key: assessment.id, label: <span title={assessment.name}>{assessment.name}<small style={{ display: 'block', color: '#94a3b8', fontWeight: 700 }}>{formatDate(assessment.date)} · Hệ số {assessment.weight}</small></span>, align: 'center', width: 125, render: (_: unknown, row: { student: Student }) => {
      const entry = scoreByKey.get(`${assessment.id}:${row.student.id}`);
      if (!entry) return <span style={{ color: '#cbd5e1' }}>-</span>;
      if (entry.status === 'absent') return <span style={{ color: '#e11d48', fontWeight: 800 }}>Vắng</span>;
      if (entry.status === 'exempt') return <span style={{ color: '#64748b', fontWeight: 800 }}>Miễn</span>;
      return <strong>{entry.score}/{assessment.maxScore}</strong>;
    } })),
    { key: 'average', label: 'TB / 10', align: 'center', width: 90, render: (_: unknown, row: { student: Student }) => { const metric = metricFor(row.student.id, finalizedForGradebook, scoreByKey); return <strong style={{ color: metric.average != null && metric.average < 5 ? '#dc2626' : '#047857' }}>{metric.average == null ? '-' : metric.average.toFixed(1)}</strong>; } },
    { key: 'history', label: 'Chi tiết', align: 'center', width: 80, render: (_: unknown, row: { student: Student }) => <Button size="xs" variant="ghost" icon={<Eye size={13} />} onClick={() => openHistory(row.student, finalizedForGradebook)}>Xem</Button> },
  ];

  const insightColumns: any[] = [
    { key: 'student', label: 'Học sinh', render: (_: unknown, row: typeof insights[number]) => <div><strong>{row.student.name}</strong><div style={{ color: '#94a3b8', fontSize: 10 }}>{row.student.id}</div></div> },
    { key: 'classId', label: 'Lớp', align: 'center', width: 90, render: (_: unknown, row: typeof insights[number]) => <StatusBadge status="class" label={row.student.classId || '-'} tone="violet" dot={false} /> },
    { key: 'average', label: 'Trung bình', align: 'center', width: 105, render: (_: unknown, row: typeof insights[number]) => <strong style={{ color: row.average != null && row.average < 5 ? '#dc2626' : '#334155' }}>{row.average == null ? '-' : row.average.toFixed(1)}</strong> },
    { key: 'issue', label: 'Vấn đề', width: 240, render: (_: unknown, row: typeof insights[number]) => <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{row.missing >= 1 && <StatusBadge status="missing" label={`Thiếu ${row.missing} kết quả`} tone="warning" />}{row.count >= 2 && row.average != null && row.average < 5 && <StatusBadge status="low" label="Điểm thấp" tone="danger" />}{row.declining && <StatusBadge status="declining" label="Giảm rõ 3 khảo sát" tone="warning" />}{row.absent >= 1 && <StatusBadge status="absent" label={`Vắng ${row.absent} khảo sát`} tone="danger" />}</div> },
    { key: 'evidence', label: 'Bằng chứng', render: (_: unknown, row: typeof insights[number]) => <span style={{ color: '#475569', fontSize: 12 }}>{row.missing ? `${row.missing}/${insightAssessments.length} khảo sát chưa có kết quả` : row.declining ? row.values.slice(-3).map(item => item.value.toFixed(1)).join(' → ') : row.absent ? row.absentAssessments.map(item => formatDate(item.date)).join(', ') : `${row.count} khảo sát có điểm`}</span> },
    { key: 'view', label: 'Thao tác', align: 'right', width: 80, render: (_: unknown, row: typeof insights[number]) => <Button size="xs" variant="ghost" onClick={() => openHistory(row.student, insightAssessments)}>Lịch sử</Button> },
  ];

  const toolbarFilters = <>
    <div className="scores-filter-control scores-filter-class"><Select value={classFilter} onChange={value => { setClassFilter(value); setFocusedStudentId(''); setInsightFilter('all'); }} options={classOptions} size="sm" style={{ width: '100%' }} /></div>
    <div className="scores-filter-control scores-filter-period"><Select value={periodFilter} onChange={value => { setPeriodFilter(value); setInsightFilter('all'); }} options={sub === 'assessments' ? monthOptions : requiredPeriodOptions} size="sm" style={{ width: '100%' }} /></div>
    {sub === 'assessments' && assessments.length > 10 && <div className="scores-filter-search"><SearchBar value={query} onChange={setQuery} placeholder="Tìm khảo sát" size="sm" width="100%" /></div>}
  </>;
  const exportGradebookCsv = () => {
    if (!finalizedForGradebook.length || !gradebookStudents.length) return;
    const headers = [
      'Mã HS',
      'Học sinh',
      ...finalizedForGradebook.map(item => `${item.name} (${formatDate(item.date)})`),
      'TB / 10',
    ];
    const csvRows = gradebookStudents.map(student => {
      const metric = metricFor(student.id, finalizedForGradebook, scoreByKey, rosters);
      return [
        student.id,
        student.name,
        ...finalizedForGradebook.map(item => {
          const entry = scoreByKey.get(`${item.id}:${student.id}`);
          if (!entry) return '-';
          if (entry.status === 'absent') return 'Vắng';
          if (entry.status === 'exempt') return 'Miễn';
          return entry.score == null ? '-' : `${entry.score}/${item.maxScore}`;
        }),
        metric.average == null ? '-' : metric.average.toFixed(1),
      ];
    });
    exportCSV(`so-diem-${classFilter || 'tat-ca'}${periodFilter ? `-${periodFilter}` : ''}`, headers, csvRows);
  };
  const changeSub = (next: ScoresSub) => {
    setSub(next);
    setQuery('');
    setFocusedStudentId('');
    setInsightFilter('all');
    const nextPeriod = next === 'assessments' ? monthValues[0] || '' : finalizedMonthValues[0] || '';
    setPeriodFilter(nextPeriod);
    if (next === 'gradebook' || next === 'insights') {
      const firstClass = finalizedAll.find(item => !nextPeriod || assessmentMonth(item) === nextPeriod)?.classId || '';
      setClassFilter(firstClass);
    } else {
      setClassFilter('');
    }
  };

  return <div className="scores-screen" style={{ display: 'grid', gap: 12 }}>
    <style>{`
      .scores-screen{width:100%;max-width:100%;min-width:0}.scores-screen>.ltn-page-toolbar{position:relative;width:100%;max-width:100%;min-width:0;box-sizing:border-box}.scores-top-filters{margin-left:auto;display:flex;align-items:center;gap:6px;min-width:0}.scores-filter-search{width:152px;flex:0 0 152px}.scores-filter-control{width:110px;flex:0 0 auto}.scores-filter-period{width:126px}
      .score-modal-subtitle{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap}.score-modal-subtitle>span{white-space:nowrap}.score-compact-input,.score-comment-input,.score-status-select{height:34px;border:1px solid #d8ddea;border-radius:8px;background:#fff;padding:0 9px}.score-compact-input{width:88px;font-weight:800}.score-status-select{width:132px;font-weight:700}.score-comment-input{width:100%;min-width:180px}
      .score-editor-modal{height:min(720px,calc(100dvh - 32px))}.score-editor-modal .ltn-detail-modal-body{display:flex;flex-direction:column}.score-editor-modal .score-entry-scroll{min-height:0;flex:1;overflow:auto}
      .score-picker-row{width:100%;border:1px solid #e2e8f0;border-radius:12px;background:#fff;padding:11px 12px;display:flex;align-items:center;gap:12px;text-align:left;cursor:pointer}.score-picker-row strong,.score-picker-row span{display:block}.score-picker-row>div:first-child>strong{font-size:13px;color:#0f172a}.score-picker-row span{margin-top:3px;color:#64748b;font-size:11px}
      .score-history-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.score-history-summary>div{border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;background:#f8fafc}.score-history-summary span{display:block;font-size:10px;font-weight:800;text-transform:uppercase;color:#64748b}.score-history-summary strong{display:block;margin-top:4px;font-size:17px;color:#0f172a}
      .score-history-table{width:100%;border-collapse:collapse}.score-history-table th{padding:9px 10px;text-align:left;font-size:10px;text-transform:uppercase;color:#64748b;background:#f8fafc;border-bottom:1px solid #e2e8f0}.score-history-table td{padding:10px;border-bottom:1px solid #eef2f7;font-size:12px;color:#334155}.score-history-table td span{display:block;margin-top:2px;font-size:10px;color:#94a3b8}
      @media(max-width:767px){
        .score-modal-subtitle{display:grid;gap:2px}
        .score-form-grid{grid-template-columns:1fr!important}.score-form-grid>*{grid-column:auto!important}.scores-screen>.ltn-page-toolbar .ltn-page-toolbar-title{padding-right:156px}.scores-screen>.ltn-page-toolbar .ltn-page-toolbar-actions{display:flex!important;position:absolute;top:8px;right:10px;margin:0!important}.scores-screen>.ltn-page-toolbar .ltn-page-toolbar-controls{overflow:visible;display:grid!important;grid-template-columns:1fr;gap:8px}.scores-top-filters{margin-left:0;display:grid;grid-template-columns:1fr 1fr;width:100%;gap:7px}.scores-filter-search{width:auto;grid-column:1/-1}.scores-filter-control,.scores-filter-period{width:auto;min-width:0}
        .score-entry-toolbar{display:grid!important;grid-template-columns:1fr}.score-entry-search>div{width:100%!important}.score-entry-filter-tabs{overflow:visible;padding-bottom:0}.score-entry-filter-tabs>div{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));width:100%;overflow:visible!important}.score-entry-filter-tabs button{width:100%;min-width:0;padding-left:7px!important;padding-right:7px!important}.score-entry-card{border:1px solid #e2e8f0;border-radius:12px;padding:9px 10px;background:#fff}.score-entry-card-head{display:flex;justify-content:space-between;gap:8px;align-items:center}.score-entry-card-head strong{display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.score-entry-card-head span{display:block;margin-top:1px;font-size:9px;color:#94a3b8}.score-comment-toggle{width:30px;height:30px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;color:#64748b;display:grid;place-items:center}.score-comment-toggle.active{background:#eef2ff;color:#4f46e5;border-color:#c7d2fe}.score-entry-card-controls{display:grid;grid-template-columns:minmax(82px,1fr) 64px 58px;gap:6px;margin-top:7px}.score-entry-card-controls input,.score-entry-card-controls button,.score-entry-card-comment{height:34px;border:1px solid #d8ddea;border-radius:8px;background:#fff;padding:0 8px;font-weight:800;min-width:0}.score-entry-card-controls button{font-size:11px;color:#475569}.score-entry-card-controls button.active.absent{background:#fff1f2;border-color:#fda4af;color:#be123c}.score-entry-card-controls button.active.exempt{background:#f1f5f9;border-color:#cbd5e1;color:#334155}.score-entry-card-comment{width:100%;margin-top:7px;font-weight:500}.score-editor-summary{white-space:normal;overflow:visible;flex-wrap:wrap!important}.score-history-summary{grid-template-columns:repeat(3,minmax(0,1fr))}.score-history-summary>div{padding:8px}.score-history-summary strong{font-size:15px}.score-history-cards{gap:7px;margin-top:10px}.score-history-cards article{border:1px solid #e2e8f0;border-radius:11px;padding:10px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}.score-history-cards strong,.score-history-cards span{display:block}.score-history-cards strong{font-size:12px}.score-history-cards span{margin-top:2px;font-size:10px;color:#64748b}.score-history-cards b{font-size:12px;color:#0f172a}.score-history-cards p{grid-column:1/-1;margin:0;font-size:11px;color:#475569}
      }
    `}</style>
    <PageToolbar title="Điểm số" controlsStyle={{ flex: '1 1 auto', flexWrap: 'nowrap' }} actions={<div className="scores-main-actions" style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'nowrap' }}><Button size="sm" variant="outline" icon={<Plus size={14} />} disabled={!contractReady} onClick={() => createAssessment(false)}>Tạo khảo sát</Button></div>}>
      <ToolbarTabs tabs={[{ id: 'assessments', label: 'Khảo sát' }, { id: 'gradebook', label: 'Sổ điểm' }]} active={sub === 'insights' ? 'gradebook' : sub} onChange={id => changeSub(id as ScoresSub)} />
      <div className="scores-top-filters">{toolbarFilters}</div>
    </PageToolbar>

    {!contractReady && !loading && !syncing && <section style={{ border: '1px solid #fecaca', borderRadius: 12, background: '#fff1f2', padding: '10px 12px', color: '#be123c', fontSize: 12, fontWeight: 800 }}>Nguồn dữ liệu Điểm số chưa dùng contract roster an toàn. Có thể xem dữ liệu nhưng thao tác ghi/chốt đang bị khóa.</section>}

    {sub === 'assessments' && <>
      {pendingAssessments.length > 0 && (() => { const next = pendingAssessments[0]; const progress = progressOf(next); return <section style={{ border: '1px solid #fde68a', borderRadius: 12, background: '#fffbeb', padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ width: 32, height: 32, borderRadius: 9, display: 'grid', placeItems: 'center', background: '#fef3c7', color: '#b45309', flexShrink: 0 }}><BookOpenCheck size={16} /></div>
        <div style={{ flex: 1, minWidth: 190 }}><strong style={{ display: 'block', color: '#92400e', fontSize: 13 }}>{pendingAssessments.length} bài đang chờ xử lý</strong><span style={{ display: 'block', marginTop: 2, color: '#78716c', fontSize: 11 }}>Cũ nhất: {next.name} · Lớp {next.classId} · {progress.entered}/{progress.total}</span></div>
        <Button size="xs" intent="warning" disabled={!contractReady} onClick={() => openScores(next)}>Ghi điểm</Button>
      </section>; })()}
      <ResponsiveDataViews desktop={<div><DataTable columns={assessmentColumns} data={filteredAssessments} rowKey="id" loading={loading} emptyText="Chưa có khảo sát phù hợp" onRowClick={row => setDetailAssessment(row)} /></div>} mobile={<div style={{ display: 'grid', gap: 8 }}>{filteredAssessments.length === 0 ? <EmptyState compact text="Chưa có khảo sát phù hợp" /> : filteredAssessments.map(item => {
        const progress = progressOf(item);
        return <article key={item.id} onClick={() => setDetailAssessment(item)} style={{ cursor: 'pointer', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 11 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><div style={{ minWidth: 0 }}><strong style={{ display: 'block', fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name}</strong><div style={{ fontSize: 10, color: '#64748b', marginTop: 3 }}>Lớp {item.classId} · {formatDate(item.date)} · Hệ số {item.weight}{sourceLabel(item) ? ` · ${sourceLabel(item)}` : ''}</div></div><StatusBadge status={item.status} label={statusMeta(item.status).label} tone={statusMeta(item.status).tone} /></div>
          <div style={{ marginTop: 9, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 11, color: '#64748b' }}>Thang {item.maxScore} · đã xử lý {progress.entered}/{progress.total}</span><Button size="xs" variant="outline" disabled={!contractReady || item.status === 'voided'} onClick={() => openScores(item)}>{item.status === 'finalized' ? 'Xem' : progress.entered ? 'Tiếp tục' : 'Ghi điểm'}</Button></div>
        </article>;
      })}</div>} />
    </>}

    {sub === 'gradebook' && <>
      {classFilter && finalizedForGradebook.length ? <>
        <ActionableKpiGrid cols={4}>
          <ActionableKpi icon={AlertTriangle} value={insights.length} label="Cần hỗ trợ" tone="warning" actionLabel={insightFilter === 'all' ? 'Đang xem' : 'Xem tất cả'} onClick={() => setInsightFilter('all')} />
          <ActionableKpi icon={BookOpenCheck} value={insights.filter(row => row.count >= 2 && row.average != null && row.average < 5).length} label="TB dưới 5" tone="danger" actionLabel={insightFilter === 'low' ? 'Đang lọc' : 'Lọc'} onClick={() => setInsightFilter(v => v === 'low' ? 'all' : 'low')} />
          <ActionableKpi icon={TrendingDown} value={insights.filter(row => row.declining).length} label="Đang giảm" tone="warning" actionLabel={insightFilter === 'declining' ? 'Đang lọc' : 'Lọc'} onClick={() => setInsightFilter(v => v === 'declining' ? 'all' : 'declining')} />
          <ActionableKpi icon={Users} value={insights.filter(row => row.absent >= 1 || row.missing >= 1).length} label="Thiếu / vắng" tone="info" actionLabel={insightFilter === 'absentOrMissing' ? 'Đang lọc' : 'Lọc'} onClick={() => setInsightFilter(v => v === 'absentOrMissing' ? 'all' : 'absentOrMissing')} />
        </ActionableKpiGrid>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 750, color: '#64748b' }}>
            {finalizedForGradebook.length > 5
              ? `Đang hiển thị 5 khảo sát gần nhất / ${finalizedForGradebook.length} khảo sát đã chốt · Xuất CSV để xem đủ`
              : `${finalizedForGradebook.length} khảo sát đã chốt · ${gradebookStudents.length} học sinh`}
          </span>
          <Button size="xs" intent="success" variant="outline" icon={<Download size={13} />} onClick={exportGradebookCsv}>
            Xuất CSV sổ điểm
          </Button>
        </div>
        <ResponsiveDataViews desktop={<div><DataTable columns={gradebookColumns} data={gradebookStudents.map(student => ({ id: student.id, student }))} rowKey="id" emptyText="Chưa có học sinh trong sổ điểm" onRowClick={row => openHistory(row.student, finalizedForGradebook)} /></div>} mobile={<div style={{ display: 'grid', gap: 8 }}>{gradebookStudents.map(student => {
          const metric = metricFor(student.id, finalizedForGradebook, scoreByKey, rosters);
          const recent = finalizedForGradebook.slice(-3).map(assessment => ({ assessment, entry: scoreByKey.get(`${assessment.id}:${student.id}`) }));
          return <button key={student.id} type="button" onClick={() => openHistory(student, finalizedForGradebook)} style={{ width: '100%', textAlign: 'left', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 11 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><strong>{student.name}</strong><strong style={{ color: metric.average != null && metric.average < 5 ? '#dc2626' : '#047857' }}>{metric.average == null ? '-' : `${metric.average.toFixed(1)}/10`}</strong></div><div style={{ marginTop: 7, display: 'flex', gap: 5, flexWrap: 'wrap' }}>{recent.map(({ assessment, entry }) => <span key={assessment.id} style={{ padding: '3px 6px', borderRadius: 7, background: '#f1f5f9', color: '#475569', fontSize: 10, fontWeight: 700 }}>{formatDate(assessment.date)}: {scoreStatusLabel(entry)}</span>)}</div>{metric.missing > 0 && <div style={{ marginTop: 6, color: '#b45309', fontSize: 10, fontWeight: 800 }}>Thiếu {metric.missing} kết quả khảo sát</div>}</button>;
        })}</div>} />
        {insights.length > 0 && <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
            <h3 style={{ margin: 0, fontSize: 13 }}>
              Học sinh cần chú ý ({filteredInsights.length})
            </h3>
            {insightFilter !== 'all' && (
              <Button size="xs" variant="outline" intent="neutral" onClick={() => setInsightFilter('all')}>
                Xem tất cả ({insights.length})
              </Button>
            )}
          </div>
          <ResponsiveDataViews desktop={<div><DataTable columns={insightColumns} data={filteredInsights.map(row => ({ ...row, id: row.student.id }))} rowKey="id" emptyText="Không có học sinh thuộc nhóm lọc này" onRowClick={row => openHistory(row.student, insightAssessments)} /></div>} mobile={<div style={{ display: 'grid', gap: 8 }}>{filteredInsights.length === 0 ? <EmptyState compact text="Không có học sinh thuộc nhóm lọc này" /> : filteredInsights.map(row => <button key={row.student.id} type="button" onClick={() => openHistory(row.student, insightAssessments)} style={{ width: '100%', textAlign: 'left', background: '#fff', border: '1px solid #fecaca', borderRadius: 12, padding: 10 }}><strong>{row.student.name}</strong><div style={{ marginTop: 5, fontSize: 11, color: '#475569' }}>TB {row.average == null ? '-' : row.average.toFixed(1)}{row.declining ? ` · giảm ${row.values.slice(-3).map(item => item.value.toFixed(1)).join(' → ')}` : ''}{row.absent ? ` · vắng ${row.absent} khảo sát` : ''}</div></button>)}</div>} />
        </>}
      </> : <EmptyState compact text={classFilter ? 'Chưa có khảo sát đã chốt' : 'Chọn lớp để xem sổ điểm'} sub={classFilter ? 'Chốt ít nhất một khảo sát để tạo sổ điểm.' : 'Cảnh báo và kết quả được hiển thị chung theo lớp và thời gian.'} />}
    </>}

    {showScorePicker && <ScorePickerModal assessments={pendingAssessments} progressOf={progressOf} onClose={() => setShowScorePicker(false)} onPick={assessment => { setShowScorePicker(false); openScores(assessment); }} onCreate={() => createAssessment(true)} />}
    {detailAssessment && <DetailModal
      open
      onClose={() => setDetailAssessment(null)}
      title={detailAssessment.name}
      subtitle={`Lớp ${detailAssessment.classId} · ${formatDate(detailAssessment.date)}`}
      summary={<StatusBadge status={detailAssessment.status} label={statusMeta(detailAssessment.status).label} tone={statusMeta(detailAssessment.status).tone} />}
      width={680}
      footer={<div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', width: '100%' }}>
        <Button variant="outline" intent="neutral" onClick={() => setDetailAssessment(null)}>Đóng</Button>
        <Button variant="outline" intent="primary" icon={<Edit3 size={13} />} disabled={!contractReady || detailAssessment.status === 'finalized' || detailAssessment.status === 'voided'} onClick={() => { setEditingAssessment(detailAssessment); setContinueToScores(false); setDetailAssessment(null); setShowAssessment(true); }}>Sửa</Button>
        <Button variant="outline" intent="warning" icon={<Users size={13} />} disabled={!contractReady || detailAssessment.status === 'finalized' || detailAssessment.status === 'voided' || saving} onClick={() => void syncRoster(detailAssessment)}>Đồng bộ danh sách</Button>
        <Button variant="outline" intent="danger" icon={<Trash2 size={13} />} disabled={!contractReady || detailAssessment.status === 'finalized' || detailAssessment.status === 'voided'} onClick={() => { const item=detailAssessment; setDetailAssessment(null); void remove(item); }}>Hủy khảo sát</Button>
        <Button intent="primary" icon={<BookOpenCheck size={13} />} disabled={!contractReady || detailAssessment.status === 'voided'} onClick={() => { const item=detailAssessment; setDetailAssessment(null); openScores(item); }}>{detailAssessment.status === 'finalized' ? 'Xem điểm' : 'Ghi điểm'}</Button>
      </div>}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10 }}>
        <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 10 }}><span style={{ color: '#64748b', fontSize: 11 }}>Chuyên đề</span><strong style={{ display: 'block', marginTop: 4 }}>{detailAssessment.topic || 'Chưa ghi'}</strong></div>
        <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 10 }}><span style={{ color: '#64748b', fontSize: 11 }}>Tiến độ</span><strong style={{ display: 'block', marginTop: 4 }}>{progressOf(detailAssessment).entered}/{progressOf(detailAssessment).total} học sinh</strong></div>
        <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 10 }}><span style={{ color: '#64748b', fontSize: 11 }}>Thang điểm</span><strong style={{ display: 'block', marginTop: 4 }}>{detailAssessment.maxScore}</strong></div>
        <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 10 }}><span style={{ color: '#64748b', fontSize: 11 }}>Hệ số</span><strong style={{ display: 'block', marginTop: 4 }}>{detailAssessment.weight}</strong></div>
      </div>
    </DetailModal>}
    {showAssessment && <AssessmentModal editing={editingAssessment} classes={classes} initialClass={classFilter} version={editingAssessment ? versions[editingAssessment.id] || '' : ''} saving={saving} continueToScores={continueToScores} onClose={() => { setShowAssessment(false); setEditingAssessment(null); setContinueToScores(false); }} onSave={saveAssessment} />}
    {scoreAssessment && <ScoreEditor assessment={scoreAssessment} rosterIds={rosters[scoreAssessment.id] || []} version={versions[scoreAssessment.id] || ''} contractReady={contractReady} students={students} existing={scores.filter(entry => entry.assessmentId === scoreAssessment.id)} saving={saving} onClose={() => setScoreAssessment(null)} onAssessmentChange={setScoreAssessment} onSave={(entries, expected, updatedAt, version, finalize) => onSaveScores(scoreAssessment.id, entries, expected, updatedAt, version, finalize)} onReopen={(updatedAt, version) => onReopen(scoreAssessment.id, updatedAt, version)} />}
    {historyStudent && <StudentScoreHistory student={historyStudent} assessments={historyAssessments} scoreByKey={scoreByKey} onClose={() => { setHistoryStudent(null); setHistoryAssessments([]); }} />}
    <ConfirmDialog />
  </div>;
}
