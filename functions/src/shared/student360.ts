// Pure calculation contract. Both clients supply authorized, current snapshots, never a write log.
// Dates are Vietnam business days (YYYY-MM-DD), inclusive at both ends, including enrollment end.
export type Scope360 = { studentId: string; classId: string; from: string; through: string }
type Source<T> = readonly T[] | 'loading' | 'error'
type Enrollment = { studentId: string; classId: string; startDate: string; endDate?: string; status: string }
type Mark = { studentId: string; status: string; attendanceType: string }
export type Lesson360 = {
  id: string; classId: string; businessDate: string; status: string
  off: boolean; confirmed: boolean; attendanceDeferred?: boolean
  attendanceState?: string; attendance?: readonly Mark[]
}
type Check = {
  lessonId: string; studentId: string; late?: boolean; homework?: string
  formula?: string; topic?: string; done?: number; assigned?: number
}
export type Exam360 = {
  id: string; classId: string; studentId: string; date: string; name: string; status: string
  result: string; score: number | null; maxScore: number; weight: number
  // Explicitly verified category and attempt, never derived from the title or manual input mode.
  source?: 'nk' | 'school' | 'mock' | 'entrance' | 'graduation' | 'term' | 'survey' | 'practice'
  attempt?: 'official' | 'superseded'
  seriesId?: string
}
type Event360 = { id: string; studentId: string; classId: string; date: string }
type Assignment = Event360 & { status: 'completed' | 'pending' | 'exempt' | 'cancelled' }
type Praise = Event360 & { confirmed: boolean; evidence: string }
export type Inputs360 = {
  enrollments: Source<Enrollment>
  lessons?: Source<Lesson360>
  checks?: Source<Check>
  exams?: Source<Exam360>
  assignments?: Source<Assignment> // date is the due day, not the submission day
  praise?: Source<Praise>
}
type Domain = keyof Inputs360
type Issue = { domain: Domain; id: string; reason: string }
type State = 'unavailable' | 'loading' | 'error' | 'empty' | 'partial' | 'ready'

export function isBusinessDay360(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(day + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day)
}

function rows<T>(source?: Source<T>): readonly T[] {
  return typeof source === 'string' || !source ? [] : source
}

// Firestore maps may arrive in a different key order. Preserve array order.
function snapshot(value: unknown): string {
  return JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item
    return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
  })
}

// Identical replays count once. Never choose an arbitrary winner between conflicting snapshots.
function unique<T>(items: readonly T[], key: (item: T) => string, reject: (id: string) => void) {
  const seen = new Map<string, T>()
  const conflicts = new Set<string>()
  for (const item of items) {
    const id = key(item)
    if (!id.trim()) { reject(id); continue }
    if (!seen.has(id)) seen.set(id, item)
    else if (snapshot(seen.get(id)) !== snapshot(item)) conflicts.add(id)
  }
  for (const id of conflicts) { seen.delete(id); reject(id) }
  return seen
}

function ratio(numerator: number, denominator: number) {
  return { numerator, denominator, fraction: denominator ? numerator / denominator : null }
}

export function weightedAverage(values: readonly { value: number; weight: number }[]) {
  const weight = values.reduce((sum, row) => sum + row.weight, 0)
  return weight ? values.reduce((sum, row) => sum + row.value * row.weight, 0) / weight : null
}

export function calculateStudent360(scope: Scope360, input: Inputs360) {
  const { studentId, classId, from, through } = scope
  if (!studentId.trim() || !classId.trim() || !isBusinessDay360(from) || !isBusinessDay360(through) || from > through) {
    throw new RangeError('Invalid student, class or date range')
  }
  const issues: Issue[] = []
  const issue = (domain: Domain, id: string, reason: string) => { issues.push({ domain, id, reason }) }
  const conflict = (domain: Domain) => (id: string) => issue(domain, id, id ? 'conflict' : 'missingId')
  const inScope = (r: { studentId: string; classId: string }) => r.studentId === studentId && r.classId === classId
  const inPeriod = (domain: Domain, id: string, date: string) => {
    if (!isBusinessDay360(date)) { issue(domain, id, 'invalidDate'); return false }
    return date >= from && date <= through
  }
  const intervals = rows(input.enrollments).filter(inScope).map(r => ({
    startDate: r.startDate, endDate: r.endDate || '', status: r.status,
  }))
  const periods = [...unique(intervals, interval => snapshot(interval), conflict('enrollments')).values()].filter(r => {
    if (!isBusinessDay360(r.startDate) || (r.endDate && (!isBusinessDay360(r.endDate) || r.endDate < r.startDate))
        || !['active', 'closed'].includes(r.status) || (r.status === 'closed' && !r.endDate)) {
      issue('enrollments', r.startDate, 'invalidEnrollment')
      return false
    }
    return r.startDate <= through && (!r.endDate || r.endDate >= from)
  })
  if (Array.isArray(input.enrollments) && !periods.length) issue('enrollments', classId, 'noEnrollment')
  function enrolled(domain: Domain, id: string, date: string, expected: boolean) {
    const matches = periods.filter(p => p.startDate <= date && (!p.endDate || p.endDate >= date))
    if (matches.length === 1) return true
    if (matches.length || expected) issue(domain, id, matches.length ? 'overlap' : 'outsideEnrollment')
    // Same-class registrations form a union. Keep the overlap warning, count a verified lesson once.
    return matches.length > 1 && domain === 'lessons'
  }
  function state(domain: Domain, count: number, dependencies: Domain[] = []): State {
    const domains: Domain[] = [domain, ...dependencies, 'enrollments']
    if (domains.some(d => input[d] === 'error')) return 'error'
    if (domains.some(d => input[d] === 'loading')) return 'loading'
    if (domains.some(d => input[d] === undefined)) return 'unavailable'
    if (issues.some(i => domains.includes(i.domain))) return 'partial'
    return count ? 'ready' : 'empty'
  }

  const sessions = unique(rows(input.lessons).filter(l => l.classId === classId && inPeriod('lessons', l.id, l.businessDate)),
    l => l.id, conflict('lessons'))
  const attendance: { id: string; date: string; status: string }[] = []
  const extras: string[] = []
  for (const l of sessions.values()) {
    const { id, businessDate: date } = l
    if (l.status === 'voided' || l.off || l.status === 'planned') continue
    const marks = l.attendance?.filter(a => a.studentId === studentId) ?? []
    const extra = marks.length === 1 && marks[0].attendanceType === 'extra'
    if (!extra && !enrolled('lessons', id, date, marks.length > 0)) continue
    if (l.attendanceDeferred) { issue('lessons', id, 'deferred'); continue }
    if (l.status !== 'recorded' || !l.confirmed) { issue('lessons', id, 'unconfirmed'); continue }
    if (l.attendanceState !== 'complete') { issue('lessons', id, 'incomplete'); continue }
    if (marks.length !== 1) { issue('lessons', id, marks.length ? 'duplicateMark' : 'missingMark'); continue }
    const mark = marks[0]
    if (!['present', 'absent', 'excused'].includes(mark.status) || !['regular', 'extra'].includes(mark.attendanceType)) {
      issue('lessons', id, 'invalidMark')
      continue
    }
    if (extra) extras.push(id)
    else attendance.push({ id, date, status: mark.status })
  }
  attendance.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
  const present = attendance.filter(a => a.status === 'present')
  const absent = attendance.filter(a => a.status === 'absent').length
  const presentIds = new Set(present.map(a => a.id))
  const checks = unique(rows(input.checks).filter(c => c.studentId === studentId && presentIds.has(c.lessonId)),
    c => c.lessonId, conflict('checks'))
  const checked = [...checks.values()]
  const late = checked.filter(c => typeof c.late === 'boolean')
  const homework = checked.filter(c => ['full', 'partial', 'none'].includes(c.homework ?? ''))
  const formula = checked.filter(c => {
    if (!['known', 'weak', 'unknown'].includes(c.formula ?? '')) return false
    if (!c.topic?.trim()) { issue('checks', c.lessonId, 'missingTopic'); return false }
    return true
  })
  for (const c of homework) {
    if (c.done === undefined && c.assigned === undefined) continue
    if (c.done === undefined || c.assigned === undefined || !Number.isInteger(c.done) || !Number.isInteger(c.assigned)
      || c.assigned <= 0 || c.done < 0 || c.done > c.assigned
      || (c.homework === 'full') !== (c.done === c.assigned) || (c.homework === 'none') !== (c.done === 0)) {
      issue('checks', c.lessonId, 'checkQuantities')
    }
  }
  const checkState = (field: 'late' | 'homework' | 'formula', count: number): State => {
    const s = state('checks', count, ['lessons'])
    if (s !== 'ready' && s !== 'empty') return s
    const covered = checked.filter(c => c[field] !== undefined).length
    return covered < present.length ? 'partial' : s
  }

  const graded = unique(rows(input.exams).filter(e => inScope(e) && inPeriod('exams', e.id, e.date)), e => e.id, conflict('exams'))
  const scores: Exam360[] = []
  for (const e of graded.values()) {
    if (e.status !== 'finalized' || e.result !== 'scored' || !enrolled('exams', e.id, e.date, true)) continue
    if (!e.source || !e.attempt) { issue('exams', e.id, 'unverified'); continue }
    if (e.attempt !== 'official') continue
    if (e.score == null || !Number.isFinite(e.score) || !Number.isFinite(e.maxScore) || e.maxScore <= 0
        || e.score < 0 || e.score > e.maxScore || (e.source === 'nk' && (!Number.isFinite(e.weight) || e.weight <= 0))) {
      issue('exams', e.id, 'invalidScore')
      continue
    }
    scores.push(e)
  }
  const results = [...unique(scores, e => e.seriesId ? 'series:' + e.seriesId : 'exam:' + e.id, conflict('exams')).values()]
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
  const nk = results.filter(e => e.source === 'nk')
  const nkAverage = weightedAverage(nk.map(e => ({ value: e.score! / e.maxScore * 10, weight: e.weight })))
  // Same-day results are co-latest until a trusted order is available.
  const latest = results.filter(e => e.date === results[0].date)

  function events<T extends Event360>(domain: 'assignments' | 'praise', source?: Source<T>) {
    return [...unique(rows(source).filter(r => inScope(r) && inPeriod(domain, r.id, r.date)), r => r.id, conflict(domain)).values()]
      .filter(r => enrolled(domain, r.id, r.date, true))
  }
  const assignments = events('assignments', input.assignments)
    .filter(a => a.status === 'pending' || a.status === 'completed')
  const praise = events('praise', input.praise).filter(p => p.confirmed && p.evidence.trim())
  const assignmentState = state('assignments', assignments.length)
  const praiseState = state('praise', praise.length)
  return {
    scope, issues,
    attendance: {
      state: state('lessons', attendance.length), ...ratio(present.length, attendance.length),
      absent, excused: attendance.length - present.length - absent, records: attendance, extraIds: extras,
    },
    late: { state: checkState('late', late.length), count: late.length ? late.filter(c => c.late).length : null,
      checked: late.length, ids: late.filter(c => c.late).map(c => c.lessonId) },
    homework: { state: checkState('homework', homework.length),
      ...ratio(homework.filter(c => c.homework === 'full').length, homework.length), records: homework },
    formula: { state: checkState('formula', formula.length),
      ...ratio(formula.filter(c => c.formula === 'known').length, formula.length), records: formula },
    scores: { state: state('exams', results.length), records: results, latest,
      nkAverage, nkIds: nk.map(e => e.id) },
    practice: { state: assignmentState, ...ratio(assignments.filter(a => a.status === 'completed').length, assignments.length),
      ids: assignments.map(a => a.id) },
    praise: { state: praiseState, count: ['ready', 'empty'].includes(praiseState) ? praise.length : null,
      ids: praise.map(p => p.id) },
  }
}

export { unique as uniqueSnapshots }
export default { calculateStudent360, isBusinessDay360, weightedAverage, uniqueSnapshots: unique }
