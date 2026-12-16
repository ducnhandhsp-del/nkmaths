import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from './dsComponents'
import { createRequestId } from './data/contracts/common'
import { businessDay360 } from './student360'
import { labels, type Draft, type JournalApi, type JournalKind, type JournalSnapshot } from './studentJournal'
import type { Student } from './types'

export function useStudentJournal(student: Student, api: JournalApi | undefined, enabled: boolean,
  writable: boolean, refresh?: () => void) {
  const id = student.id
  const [snapshot, setSnapshot] = useState<JournalSnapshot | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [saveError, setSaveError] = useState('')
  const [message, setMessage] = useState('')
  const [conflict, setConflict] = useState(false)
  const [expected, setExpected] = useState<number>()
  const sequence = useRef(0)
  const lock = useRef(false)
  const request = useRef('')
  const today = businessDay360(new Date().toISOString())
  const load = useCallback(async () => {
    const token = ++sequence.current
    setFailure('')
    if (!api || !enabled) { setSnapshot(null); return }
    try {
      const value = await api.read(id)
      if (token === sequence.current) setSnapshot(value)
    } catch {
      if (token !== sequence.current) return
      setSnapshot(null)
      setFailure('Chưa tải được ghi nhận của giáo viên.')
    }
  }, [id, api, enabled])
  useEffect(() => {
    setSnapshot(null)
    void load()
    return () => { sequence.current++ }
  }, [load, student.version])
  useEffect(() => {
    setDraft(null); setMessage(''); setSaveError(''); setConflict(false)
  }, [id])
  useEffect(() => {
    if (!enabled || !api) return
    const check = () => { void load() }
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [enabled, api, load])
  function start() {
    if (!snapshot?.writable.length) return
    const classId = snapshot.writable.includes(student.classId) ? student.classId : snapshot.writable[0]
    setDraft({ classId, date: today, kind: 'comment', content: '', evidence: '', channel: '', followUp: '' })
    setExpected(student.version || snapshot.version)
    request.current = ''
    setSaveError(''); setMessage(''); setConflict(false)
  }
  function update(patch: Partial<Draft>) {
    if (!draft || lock.current) return
    request.current = ''
    setSaveError('')
    setDraft({ ...draft, ...patch })
  }
  const dirty = !!(draft?.content || draft?.evidence || draft?.followUp)
  function cancel() {
    if (!lock.current && (!dirty || window.confirm('Bỏ ghi nhận chưa lưu?'))) {
      setDraft(null); setSaveError(''); setConflict(false)
    }
  }
  const canWrite = !!(writable && snapshot?.writable.length)
  const versionMismatch = !!student.version && !!snapshot?.version && student.version !== snapshot.version
  async function save(onSuccess: () => void) {
    if (!api || !draft || !canWrite || !snapshot || lock.current || conflict) return
    lock.current = true
    setBusy(true); setSaveError('')
    try {
      request.current ||= createRequestId()
      await api.add(id, { requestId: request.current, payload: draft,
        ...(draft.kind === 'goal' ? { expectedVersion: expected } : {}) })
      setDraft(null); setMessage('Đã lưu ghi nhận.')
      onSuccess()
      await load()
      if (draft.kind === 'goal') refresh?.()
    } catch (err) {
      const code = String((err as { code?: string })?.code || '').replace('functions/', '')
      if (code === 'aborted') {
        setConflict(true)
        setSaveError('Mục tiêu đã thay đổi. Hãy kiểm tra bản mới trước khi lưu lại.')
        await load()
        refresh?.()
      } else if (code === 'permission-denied' || code === 'unauthenticated') {
        setSnapshot(null)
        setSaveError('Kiểm tra quyền lớp, ngày đăng ký và quyền ghi chú riêng.')
        await load()
      } else {
        setSaveError(['invalid-argument', 'failed-precondition', 'already-exists'].includes(code) && err instanceof Error
          ? err.message : 'Chưa xác nhận đã lưu. Nội dung vẫn còn, hãy thử lại.')
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function acceptLatest() {
    if (!snapshot || versionMismatch) return
    setExpected(snapshot.version); setConflict(false); setSaveError(''); request.current = ''
  }
  return { snapshot, draft, dirty, busy, failure, saveError, conflict, message, today, canWrite, start, cancel,
    load, update, save, acceptLatest, versionMismatch, goal: student.goal, active: !!api && enabled }
}
export type JournalModel = ReturnType<typeof useStudentJournal>

export function StudentJournalForm({ journal: j, saved }: { journal: JournalModel; saved: () => void }) {
  const d = j.draft
  if (!j.active) return null
  if (j.failure) return <div className="s360-notice" role="alert">{j.failure}
    <Button size="sm" variant="ghost" onClick={() => void j.load()}>Tải lại</Button></div>
  if (!j.snapshot) return <p role="status">Đang tải ghi nhận…</p>
  if (!d) return j.message ? <p role="status">{j.message}</p> : null
  const { writable, privateClasses, currentClassId } = j.snapshot
  const allowed = j.canWrite && writable.includes(d.classId) && (d.kind !== 'private' || privateClasses.includes(d.classId))
  const goal = d.kind === 'goal'
  const follow = d.kind === 'contact' || d.kind === 'support'
  return <form className="s360-journal" onSubmit={e => {e.preventDefault(); void j.save(saved)}}>
    <fieldset disabled={j.busy}>
      <label>Loại ghi nhận<select value={d.kind} onChange={e => {
        const kind = e.target.value as JournalKind
        if (j.dirty && !window.confirm('Đổi loại sẽ xóa nội dung đang nhập. Tiếp tục?')) return
        j.update({ kind, content: '', evidence: '', followUp: '', channel: kind === 'contact' ? 'Zalo' : '',
          ...(kind === 'goal' ? { date: j.today, classId: currentClassId! } : {}) })
      }}>
        {Object.entries(labels).map(([kind, label]) => <option key={kind} value={kind}
          disabled={(kind === 'private' && !privateClasses.includes(d.classId)) ||
            (kind === 'goal' && (!currentClassId || !writable.includes(currentClassId) || !j.snapshot?.version))}>{label}</option>)}
      </select></label>
      <div className="s360-pair">
        <label>Lớp ghi nhận<select disabled={goal} value={d.classId} onChange={e => j.update({classId:e.target.value})}>
          {writable.map(c => <option key={c} value={c} disabled={d.kind === 'private' && !privateClasses.includes(c)}>{c}</option>)}
        </select></label>
        <label>Ngày ghi nhận<input type="date" required disabled={goal} max={j.today} value={d.date} onChange={e=>j.update({date:e.target.value})}/></label>
      </div>
      {goal && <p>Mục tiêu hiện tại · {j.goal || 'Chưa đặt'}</p>}
      {d.kind === 'private' && <p>Chỉ chủ lớp và người có quyền ghi chú riêng của lớp này được xem.</p>}
      {d.kind === 'contact' && <label>Kênh liên hệ<select value={d.channel} onChange={e=>j.update({channel:e.target.value})}>
        {['Zalo','Điện thoại','Trực tiếp','Khác'].map(c=><option key={c}>{c}</option>)}</select></label>}
      <label>{goal ? 'Mục tiêu mới' : 'Nội dung'}<textarea required rows={3} maxLength={goal?500:2000}
        value={d.content} onChange={e=>j.update({content:e.target.value})}/></label>
      {d.kind === 'praise' && <label>Minh chứng<input required maxLength={500} value={d.evidence} onChange={e=>j.update({evidence:e.target.value})}/></label>}
      {follow && <label>Việc tiếp theo (tùy chọn)<input maxLength={500} value={d.followUp} onChange={e=>j.update({followUp:e.target.value})}/></label>}
      {j.saveError && <p className="student-profile-error" role="alert">{j.saveError}</p>}
      {!allowed && <p role="alert">Chưa có quyền lưu ghi nhận này.</p>}
      {j.conflict && <Button type="button" variant="outline" size="sm" disabled={j.versionMismatch} onClick={j.acceptLatest}>Đã kiểm tra bản mới</Button>}
      <div className="s360-toolbar">
        <Button type="button" variant="ghost" size="sm" onClick={j.cancel}>Hủy</Button>
        <Button type="submit" size="sm" loading={j.busy} disabled={!allowed || j.conflict || !d.content.trim() ||
          (d.kind === 'praise' && !d.evidence.trim())}>Lưu ghi nhận</Button>
      </div>
    </fieldset>
  </form>
}
