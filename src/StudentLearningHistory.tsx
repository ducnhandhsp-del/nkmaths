import React, { useMemo, useState } from 'react'
import { ChevronRight, History, SlidersHorizontal } from 'lucide-react'
import { Button } from './dsComponents'
import { DetailMetric } from './uiSystem'
import { fmtVND, formatDate } from './helpers'
import { receiptHistoryTitle } from './receiptHistory'
import { isConfirmedPayment } from './measures'
import { businessDay360 } from './student360'
import { newest, profileHistory, schoolRange, type HistoryItem, type ProfileSource } from './studentProfileHistory'
import { StudentJournalForm, type JournalModel } from './StudentJournalForm'
import { journalItem, labels } from './studentJournal'
import {ReportArchive,type Run} from './ReportActions'
import type { Payment, Student, TuitionPeriodRecord } from './types'

type Props = {
  journal: JournalModel
  student: Student; logs?: any[]; payments?: Payment[]; tuitionPeriods?: TuitionPeriodRecord[]; scoreDomain?: ProfileSource; schoolYear?: string
  pending?: boolean; error?: string; retry?: () => void
}
type Focus = 'attendance' | 'scores' | 'homework'
const emptyFilters = { classId: '', year: '', from: '', through: '', kind: '' }
const monthly = (day: string) => day.slice(0, 7)
const periodLabel = (month: string) => month.slice(5) + '/' + month.slice(0, 4)
const pageSize = 20

export function useStudentHistory(p: Props) {
  const today = businessDay360(new Date().toISOString())
  const { student, scoreDomain, logs, schoolYear } = p
  const [month, setMonth] = useState(monthly(today))
  const [period, setPeriod] = useState(schoolYear || 'all')
  const [classId, setClassId] = useState('')
  const [focus, setFocus] = useState<Focus>('attendance')
  const [filters, setFilters] = useState(emptyFilters)
  const [limit, setLimit] = useState(5)
  const [rows, setRows] = useState(pageSize)
  const history = useMemo(() => scoreDomain?.contractReady && !p.pending && !p.error && logs
    ? profileHistory(student.id, student.classId, logs, scoreDomain, today, schoolYear) : null,
  [student.id, student.classId, logs, scoreDomain, today, schoolYear, p.pending, p.error])
  function show(next: Focus) {
    setClassId('')
    setPeriod(month)
    setFocus(next)
    setRows(pageSize)
  }
  function reset() {
    setMonth(monthly(today)); setPeriod(schoolYear || 'all'); setClassId(''); setFocus('attendance')
    setFilters(emptyFilters); setLimit(5); setRows(pageSize)
  }
  return { ...p, today, history, month, setMonth, period, setPeriod, classId, setClassId, focus, setFocus,
    filters, setFilters, limit, setLimit, rows, setRows, show, reset }
}

type Model = ReturnType<typeof useStudentHistory>
function RecordList({ items, timeline = false, run }: { items: HistoryItem[]; timeline?: boolean; run?:Run }) {
  if (!items.length) return <p className="s360-muted">Chưa ghi nhận trong khoảng đã chọn.</p>
  return <div className={'s360-records' + (timeline ? ' s360-timeline' : '')}>
    {items.map(item => <details key={item.kind + ':' + item.id} className="s360-row" data-kind={item.kind}>
      <summary><time dateTime={item.date}>{formatDate(item.date)}</time>
        <span>{item.title}<small>Lớp {item.classId}{item.kind === 'score' && ' · Sổ điểm'}</small></span>
        {item.result && <strong>{item.result}</strong>}<ChevronRight size={15} aria-hidden /></summary>
      <div>{item.detail}</div>
      {run&&item.report&&<ReportArchive run={run} record={item.report}/>}
    </details>)}
  </div>
}

function classOptions(classes: string[]) {
  return <><option value="">Tất cả lớp</option>{classes.map(id => <option key={id} value={id}>Lớp {id}</option>)}</>
}

export function StudentLearningHistory({ model: m, overview, open, run }: {
  run?:Run
  model: Model; overview: boolean; open: (focus: Focus) => void
}) {
  const h = m.history
  if (!h) {
    const loading = !m.error && (m.pending || m.scoreDomain?.loading || m.scoreDomain?.syncing)
    return <section className="ltn-detail-section student-profile-block" role={loading ? 'status' : 'alert'}>
      {loading ? 'Đang tải lịch sử học tập…' : <>Chưa tải được lịch sử học tập.
        <Button size="sm" variant="outline" onClick={() => { m.retry?.(); void m.scoreDomain?.reload() }}>Thử lại</Button></>}
    </section>
  }
  if (!h.classes.length) return <section className="ltn-detail-section student-profile-block">
    <p>Chưa có lịch sử đăng ký lớp để đối chiếu chuyên cần và điểm.</p>
  </section>
  const { filters: f } = m
  const entries = (m.journal.snapshot?.entries || []).map(journalItem)
  const reports:HistoryItem[]=(m.journal.snapshot?.reports||[]).map(r=>({
    id:r.month+'-'+r.classId,date:r.date,classId:r.classId,kind:'report',title:'Phiếu tháng '+r.month.split('-').reverse().join('/'),
    result:r.sent?'Đã gửi':'Đã duyệt',detail:'Phiên bản '+r.number,report:r,
  }))
  const periodById = new Map((m.tuitionPeriods || []).filter(p => p.studentId === m.student.id).map(p => [p.id, p]))
  const paymentItems: HistoryItem[] = (m.payments || [])
    .filter(p => p.studentId === m.student.id && isConfirmedPayment(p) && Number(p.amount) > 0)
    .flatMap(p => {
      const date = businessDay360(p.date)
      if (!date) return []
      const period = periodById.get(String(p.tuitionPeriodId || ''))
      const title = receiptHistoryTitle(p, period) || 'Nộp học phí'
      const detail = [
        p.method ? 'Hình thức: ' + p.method : '',
        p.docNum ? 'Mã phiếu: ' + p.docNum : '',
        p.note ? p.note : '',
      ].filter(Boolean).join(' · ')
      return [{
        id: p.id || p.docNum || `${date}-${p.amount}`,
        date,
        classId: (p as Payment & { classId?: string; maLop?: string }).classId || (p as Payment & { maLop?: string }).maLop || period?.classId || m.student.classId || '',
        kind: 'payment' as const,
        title,
        result: fmtVND(Number(p.amount) || 0),
        detail: detail || 'Đã thu học phí',
      }]
    })
  const timeline = [...h.timeline, ...entries, ...reports, ...paymentItems].sort(newest)
  const periods = [...new Set([monthly(m.today), ...timeline.map(i => monthly(i.date)), ...h.sessions.map(i => monthly(i.date)),
    ...h.issues.filter(i => i.date).map(i => monthly(i.date)), m.month])].sort().reverse()
  const period = overview ? m.month : h.years.includes(m.period) || periods.includes(m.period) ? m.period : 'all'
  const range = h.years.includes(period) ? schoolRange(period) : null
  const match = (i: { classId: string; date: string }) =>
    (overview || !m.classId || i.classId === m.classId) && (!i.date || period === 'all' ||
      (range ? i.date >= range.from && i.date <= range.through : monthly(i.date) === period))
  const sessions = h.sessions.filter(match)
  const scores = h.results.filter(match)
  const present = sessions.filter(s => s.status === 'present').length
  const absent = sessions.filter(s => s.status === 'absent').length
  const missing = h.issues.filter(match)
  const latest = scores[0]
  const timelineYear = f.year ? schoolRange(f.year) : null
  const events = timeline.filter(i => (!f.classId || i.classId === f.classId) && (!f.kind || i.kind === f.kind)
    && (!f.from || i.date >= f.from) && (!f.through || i.date <= f.through)
    && (!timelineYear || (i.date >= timelineYear.from && i.date <= timelineYear.through)))
  const filter = (key: keyof typeof f, value: string) => { m.setFilters({ ...f, [key]: value }); m.setLimit(5) }
  const select = (target: Focus) => {
    if (overview) open(target)
    else { m.setFocus(target); m.setRows(pageSize) }
  }
  const months = periods.map(p => <option key={p} value={p}>Tháng {periodLabel(p)}</option>)
  const items = m.focus === 'scores' ? scores : sessions
  return <div className="s360">
    <section className="ltn-detail-section student-profile-block">
      <div className="s360-toolbar">
        {overview ? <h4>Tình hình học tập</h4> :
          <select aria-label="Lớp học" value={m.classId} onChange={e => {m.setClassId(e.target.value); m.setRows(pageSize)}}>
            {classOptions(h.classes)}</select>}
        <select aria-label={overview ? 'Tháng tổng quan' : 'Kỳ học tập'} value={period} onChange={e => {
          if (overview) m.setMonth(e.target.value)
          else {m.setPeriod(e.target.value); m.setRows(pageSize)}
        }}>
          {!overview && <><option value="all">Toàn hành trình</option>
            {h.years.map(y => <option key={y} value={y}>Năm {y}</option>)}</>}
          {months}
        </select>
      </div>
      <div className="s360-metrics">
        <button type="button" data-tone={sessions.length ? (present / sessions.length >= 0.8 ? 'good' : 'warn') : 'neutral'} aria-pressed={!overview && m.focus === 'attendance'} onClick={() => select('attendance')}>
          <span>Chuyên cần</span>
          {sessions.length ? <strong>{present}/{sessions.length} <small>buổi · {(present * 100 / sessions.length).toLocaleString('vi-VN',{maximumFractionDigits:1})}%</small></strong> :
            <b>{missing.length ? 'Cần xác minh' : 'Chưa ghi nhận'}</b>}
        </button>
        <button type="button" data-tone="neutral" aria-pressed={!overview && m.focus === 'homework'} onClick={() => select('homework')}>
          <span>BTVN</span><b>Chưa có nguồn dữ liệu</b>
        </button>
        <button type="button" className="s360-latest" data-tone={latest ? 'info' : 'neutral'} aria-pressed={!overview && m.focus === 'scores'} onClick={() => select('scores')}>
          <span>Điểm gần nhất{latest && <small>Sổ điểm · {formatDate(latest.date)}</small>}</span>
          {latest ? <strong>{scores[1]?.date === latest.date ? scores.filter(s => s.date === latest.date).length + ' bài' : latest.result}</strong> : <b>Chưa ghi nhận</b>}
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>
      <div className="s360-toolbar">
        <p className="s360-muted">Theo buổi đã ghi điểm danh{missing.length ? ' · Cần xác minh thêm' : ''}</p>
        {!overview && m.journal.canWrite && !m.journal.draft && <Button size="sm" intent="primary" variant="outline" onClick={m.journal.start}>+ Ghi nhận học tập</Button>}
      </div>
      {!overview && <StudentJournalForm journal={m.journal} saved={()=>{m.setFilters(emptyFilters);m.setLimit(5)}}/>}
      {overview && <div className="s360-goal-inline"><strong>Mục tiêu</strong><span>{m.student.goal || 'Chưa cập nhật'}</span></div>}
    </section>
    {overview ? <section className="ltn-detail-section student-profile-block">
      <div className="s360-toolbar"><h4><History size={16} aria-hidden />Dòng thời gian</h4>
        {m.journal.canWrite && !m.journal.draft && <Button size="sm" variant="outline" onClick={m.journal.start}>Thêm ghi nhận</Button>}
      </div>
      <StudentJournalForm journal={m.journal} saved={()=>{m.setFilters(emptyFilters);m.setLimit(5)}}/>
      <details className="s360-filter"><summary><SlidersHorizontal size={14} aria-hidden />Lọc sự kiện{Object.values(f).some(Boolean) && ' · ' + events.length + ' kết quả'}</summary>
        <div><select aria-label="Nhóm sự kiện" value={f.kind} onChange={e => filter('kind', e.target.value)}>
          <option value="">Tất cả nhóm</option><option value="registration">Đăng ký lớp</option>
          <option value="lesson">Nghỉ học</option><option value="score">Kiểm tra</option>
          <option value="payment">Học phí</option>
          <option value="report">Báo cáo tháng</option>
          {Object.entries(labels).filter(([kind])=>kind!=='private'||m.journal.snapshot?.privateClasses.length)
            .map(([kind,label])=><option key={kind} value={kind}>{label}</option>)}</select>
          <select aria-label="Lớp trong lịch sử" value={f.classId} onChange={e => filter('classId', e.target.value)}>{classOptions(h.classes)}</select>
          <select aria-label="Năm học trong lịch sử" value={f.year} onChange={e => filter('year', e.target.value)}>
            <option value="">Tất cả năm</option>{h.years.map(y => <option key={y}>{y}</option>)}</select>
          <Button size="sm" variant="ghost" onClick={() => {m.setFilters(emptyFilters);m.setLimit(5)}}>Xóa lọc</Button>
          <label>Từ ngày<input type="date" value={f.from} max={f.through || m.today} onChange={e => filter('from', e.target.value)} /></label>
          <label>Đến ngày<input type="date" value={f.through} min={f.from} max={m.today} onChange={e => filter('through', e.target.value)} /></label>
        </div>
      </details>
      {f.through && f.from > f.through ? <p role="alert">Ngày kết thúc phải từ ngày bắt đầu.</p> :
        <RecordList items={events.slice(0, m.limit)} timeline run={run}/>}
      {events.length > m.limit && <Button size="sm" variant="ghost" onClick={() => m.setLimit(m.limit + pageSize)}>Xem thêm sự kiện</Button>}
    </section> : <section className="ltn-detail-section student-profile-block">
      {m.focus === 'homework' ? <><h4>Bài tập về nhà</h4>
        <p>Chưa có kết quả kiểm tra riêng của học sinh. Xem bài giao chung trong chi tiết từng buổi.</p>
        <Button variant="outline" size="sm" onClick={() => select('attendance')}>Xem buổi học</Button></> :
        <><h4>{m.focus === 'scores' ? 'Điểm đã chốt' : 'Chi tiết chuyên cần'}</h4>
          {m.focus === 'attendance' && <>
            {sessions.length > 0 && <div className="student-profile-metrics">
              <DetailMetric label="Có mặt" value={present} tone="emerald" />
              <DetailMetric label="Vắng" value={absent} tone="rose" />
              <DetailMetric label="Có phép" value={sessions.length - present - absent} tone="amber" />
            </div>}
            {missing.length > 0 && <details><summary>Cần xác minh ({missing.length})</summary>
              <p>Các mục sau chưa tính vào tỷ lệ.</p>
              {missing.map((i, n) => <p key={n}>Lớp {i.classId} · {i.date ? formatDate(i.date) : 'Đăng ký lớp'} · {i.observed ? 'Nhật ký ghi ' + i.observed : i.reason === 'deferred' ? 'Chưa tải' : 'Thiếu dữ liệu'}</p>)}
              <Button variant="ghost" size="sm" onClick={m.retry}>Tải lại</Button></details>}
          </>}
          <RecordList items={items.slice(0, m.rows)} />
          {items.length > m.rows && <Button size="sm" variant="ghost" onClick={() => m.setRows(m.rows + pageSize)}>Xem thêm</Button>}
        </>}
    </section>}
    {!overview && entries.some(i=>i.kind==='praise'&&match(i)) && <section className="ltn-detail-section student-profile-block">
      <h4>Tuyên dương · {entries.filter(i=>i.kind==='praise'&&match(i)).length} lần</h4>
      <RecordList items={entries.filter(i=>i.kind==='praise'&&match(i)).sort(newest)} />
    </section>}
  </div>
}
