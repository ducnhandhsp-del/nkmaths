import type { DocumentReference, Firestore, Query, Transaction } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import type { Actor } from '../shared/contracts'
import { requireCapability } from '../shared/permissions'
import { bounds, drafts, type MonthlyInput, type MonthlyResult } from '../shared/monthlyDrafts'
import { scopeRunSummary, type PeriodRunState, type RunSummary } from '../shared/monthlyAutomation'
import { isBusinessDay360, type Lesson360 } from '../shared/student360'
import { isOffSession } from './attentionSources'
import { permissionReader, withPublication } from './monthlyPublication'
import { historyToday } from './studentHistory'

export type RunDocData = {
  month?: string
  lock?: {
    runId: string
    leaseUntil: number
    trigger: string
    scopeClassId: string
    startedAt: number
    actorUid: string
  } | null
  latest?: RunSummary | null
  lastSuccess?: RunSummary | null
}

export function buildPeriodRunState(
  month: string,
  runDoc: RunDocData | undefined,
  readClasses: string[] | null,
  canGenerate: boolean,
  generateClasses: string[] | null,
  now = Date.now(),
): PeriodRunState {
  const lock = runDoc?.lock
  const running = Boolean(
    lock &&
      lock.leaseUntil > now &&
      (readClasses === null || !lock.scopeClassId || readClasses.includes(lock.scopeClassId)),
  )
  return {
    month,
    latest: scopeRunSummary(runDoc?.latest, readClasses),
    lastSuccess: scopeRunSummary(runDoc?.lastSuccess, readClasses),
    running,
    canGenerate,
    generateClasses,
  }
}

export type SourceLoadOptions = {
  month: string
  today: string
  studentId?: string
  classId?: string
  allowedClasses: string[] | null
  tx?: Transaction
}

export async function loadMonthlyDraftSources(
  db: Firestore,
  opts: SourceLoadOptions,
): Promise<{ input: MonthlyInput; sourceVersion: number }> {
  const { month, today, studentId = '', classId = '', allowedClasses, tx } = opts
  const { previous, current } = bounds(month, today)
  const getDoc = (ref: DocumentReference) => (tx ? tx.get(ref) : ref.get())
  const getQuery = (q: Query) => (tx ? tx.get(q) : q.get())
  const canRead = (id: string) =>
    !!id && (!classId || id === classId) && (allowedClasses === null || allowedClasses.includes(id))

  const source = db.collection('enrollments')
  const roster = await getQuery(studentId ? source.where('studentId', '==', studentId) : source)
  const enrollments: MonthlyInput['enrollments'] = roster.docs
    .map(d => ({
      studentId: String(d.get('studentId') || ''),
      classId: String(d.get('classId') || ''),
      status: String(d.get('status') || ''),
      startDate: String(d.get('startDate') || ''),
      endDate: String(d.get('endDate') || ''),
    }))
    .filter(
      e =>
        canRead(e.classId) &&
        e.studentId &&
        !e.studentId.includes('/') &&
        (!isBusinessDay360(e.startDate) || e.startDate <= current.end) &&
        (!e.endDate || !isBusinessDay360(e.endDate) || e.endDate >= previous.start),
    )

  const students = studentId
    ? [await getDoc(db.collection('students').doc(studentId))]
    : (await getQuery(db.collection('students'))).docs
  // A current class can identify a missing registration for review, never a period to count.
  const registered = new Set(roster.docs.map(d => d.get('studentId')))
  for (const s of students) {
    const cls = s.get('currentClassId')
    const start = s.get('startDate')
    const end = s.get('endDate')
    if (
      !s.exists ||
      registered.has(s.id) ||
      !canRead(cls) ||
      !isBusinessDay360(start) ||
      start > current.end ||
      (end && end < current.start) ||
      (!end && s.get('status') !== 'active')
    )
      continue
    enrollments.push({ studentId: s.id, classId: cls, startDate: '', status: 'unknown' })
  }

  const ids = [
    ...new Set(
      enrollments
        .filter(e => !e.endDate || !isBusinessDay360(e.endDate) || e.endDate >= current.start)
        .map(e => e.studentId),
    ),
  ]
  const classes = new Set(enrollments.map(e => e.classId))
  const settings = await getDoc(db.doc('attentionSettings/current'))
  const names = new Map<string, string>()
  const lessons: Lesson360[] = []
  const praise: { id: string; date: string; classId: string; studentId: string; confirmed: boolean; evidence: string }[] = []

  if (ids.length) {
    for (const s of students) if (s.exists && s.get('name')) names.set(s.id, String(s.get('name')))
    const sessions = await getQuery(
      db.collection('lessonSessions').where('businessDate', '>=', previous.start).where('businessDate', '<=', current.end),
    )
    const eligible = sessions.docs.filter(
      d => classes.has(d.get('classId')) && !isOffSession(d) && !['planned', 'voided'].includes(d.get('status')),
    )
    for (let i = 0; i < eligible.length; i += 10) {
      await Promise.all(
        eligible.slice(i, i + 10).map(async d => {
          const ref = d.ref.collection('attendance')
          const marks = studentId ? [await getDoc(ref.doc(studentId))] : (await getQuery(ref)).docs
          lessons.push({
            id: d.id,
            classId: d.get('classId'),
            businessDate: d.get('businessDate'),
            off: false,
            status: d.get('status'),
            confirmed: d.get('status') === 'recorded' && d.get('attendanceState') === 'complete',
            attendanceState: d.get('attendanceState'),
            attendance: marks
              .filter(m => m.exists)
              .map(m => ({
                studentId: m.get('studentId'),
                status: m.get('status'),
                attendanceType: m.get('attendanceType'),
              })),
          })
        }),
      )
    }
    for (let i = 0; i < ids.length; i += 10) {
      await Promise.all(
        ids.slice(i, i + 10).map(async sid => {
          const events = await getQuery(
            db.collection('studentHistory').doc(sid).collection('events').where('kind', '==', 'praise'),
          )
          for (const e of events.docs) {
            const cId = e.get('classId')
            const date = e.get('date')
            if (!canRead(cId) || e.get('internal') || !String(e.get('evidence') || '').trim() || date < previous.start || date > current.end)
              continue
            praise.push({ id: e.id, classId: cId, studentId: sid, date, confirmed: true, evidence: 'verified' })
          }
        }),
      )
    }
  }

  return {
    input: { names, enrollments, lessons, praise, config: settings.get('config') },
    sourceVersion: settings.get('version') || 0,
  }
}

type Params = { month?: unknown; studentId?: unknown }
export async function readMonthlyDrafts(
  db: Firestore,
  actor: Actor,
  params: Params,
  transaction?: Transaction,
): Promise<MonthlyResult> {
  requireCapability(actor, 'reports.view')
  const month = params.month
  const studentId = params.studentId ?? ''
  const today = historyToday()
  if (
    typeof month !== 'string' ||
    month < '1901-01' ||
    month > today.slice(0, 7) ||
    !isBusinessDay360(month + '-01') ||
    typeof studentId !== 'string' ||
    studentId.length > 120 ||
    studentId.includes('/')
  ) {
    throw new HttpsError('invalid-argument', 'Kiểm tra tháng và mã học sinh.')
  }
  const { previous } = bounds(month, today)
  const read = async (tx: Transaction): Promise<MonthlyResult> => {
    const access = await permissionReader(db, tx, actor)
    if (access.readClasses !== null && !access.readClasses.length) {
      throw new HttpsError('permission-denied', 'Chưa được cấp quyền xem lớp.')
    }
    const { input, sourceVersion } = await loadMonthlyDraftSources(db, {
      month,
      today,
      studentId,
      allowedClasses: access.readClasses,
      tx,
    })
    // A manual assessment is not proof of a verified NK exam. Never infer scores or check results from notes.
    const sourceRows = drafts(month, today, input)
    if (transaction) {
      return {
        rows: sourceRows,
        month,
        previous: previous.start.slice(0, 7),
        generated: Date.now(),
        version: sourceVersion,
      }
    }
    const rows = await withPublication(db, tx, actor, sourceRows, sourceVersion)
    let runState: PeriodRunState | undefined
    if (!studentId) {
      const runSnap = await tx.get(db.collection('monthlyReportRuns').doc(month))
      runState = buildPeriodRunState(
        month,
        runSnap.data() as RunDocData | undefined,
        access.readClasses,
        access.canGenerate,
        access.generateClasses,
      )
    }
    return {
      rows,
      month,
      previous: previous.start.slice(0, 7),
      generated: Date.now(),
      version: sourceVersion,
      ...(runState ? { runState } : {}),
    }
  }
  return transaction ? read(transaction) : db.runTransaction(read, { readOnly: true })
}
