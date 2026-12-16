import type { Draft } from './monthlyDrafts'
import type { Message } from './monthlyPublication'

export type RunTrigger = 'scheduled' | 'manual' | 'backfill' | 'retry'
export type RunStatus = 'running' | 'completed' | 'partial' | 'failed'
export type ItemOutcome =
  | 'created'
  | 'updated'
  | 'preserved'
  | 'insufficient'
  | 'needsVerification'
  | 'failed'

export type RunCounts = {
  total: number
  processed: number
  created: number
  updated: number
  preserved: number
  insufficient: number
  needsVerification: number
  failed: number
}

export type RunItemError = {
  key: string
  studentId: string
  classId: string
  name: string
  code: string
  message: string
  retryable: boolean
}

export type RunSummary = {
  runId: string
  month: string
  scopeClassId: string
  trigger: RunTrigger
  status: RunStatus
  startedAt: number
  completedAt: number | null
  updatedAt: number
  scheduleTime: string | null
  actorUid: string
  actorRole: 'system' | 'owner' | 'admin'
  actorName: string
  sourceVersion: number
  counts: RunCounts
  errors: RunItemError[]
  resumedFromRunId: string | null
}

export type PeriodRunState = {
  month: string
  latest: RunSummary | null
  lastSuccess: RunSummary | null
  running: boolean
  canGenerate: boolean
  generateClasses: string[] | null
}

export type MonthlyRunRequest =
  | { action: 'status'; month: string; classId?: string }
  | { action: 'generate'; month: string; classId?: string; trigger?: 'manual' | 'backfill'; requestId: string }
  | { action: 'retry'; month: string; runId: string; keys?: string[]; classId?: string; requestId: string }

const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh'

export function vnDateFromTime(time: string | Date): string {
  const d = typeof time === 'string' ? new Date(time) : time
  if (Number.isNaN(d.getTime())) throw Error('Thời điểm không hợp lệ')
  return new Intl.DateTimeFormat('sv-SE', { timeZone: VN_TIME_ZONE }).format(d)
}

export function previousMonthOf(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error('Ngày nghiệp vụ không hợp lệ')
  const year = Number(day.slice(0, 4))
  const month = Number(day.slice(5, 7))
  const d = new Date(Date.UTC(year, month - 2, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function scheduledReportTarget(scheduleTime: string | Date): { month: string; today: string } {
  const today = vnDateFromTime(scheduleTime)
  return { month: previousMonthOf(today), today }
}

export function emptyCounts(total = 0): RunCounts {
  return {
    total,
    processed: 0,
    created: 0,
    updated: 0,
    preserved: 0,
    insufficient: 0,
    needsVerification: 0,
    failed: 0,
  }
}

export function applyOutcome(counts: RunCounts, outcome: ItemOutcome): void {
  counts.processed += 1
  counts[outcome] += 1
}

export function finalizeRunStatus(counts: RunCounts, fatalError = false): RunStatus {
  if (fatalError) return 'failed'
  if (counts.failed > 0 && counts.created + counts.updated + counts.preserved === 0) return 'failed'
  if (counts.failed > 0) return 'partial'
  return 'completed'
}

export function isTeacherEdited(saved: {
  message: Message
  source: Draft
  messageEdited?: boolean
}): boolean {
  if (saved.messageEdited === true) return true
  if (saved.message.comment !== saved.source.comment) return true
  if (saved.message.topics.length > 0) return true
  if (saved.message.nextMonthPlan !== '') return true
  return false
}

export function scopeRunSummary(
  summary: RunSummary | null | undefined,
  allowedClasses: string[] | null,
): RunSummary | null {
  if (!summary) return null
  if (allowedClasses === null) return summary
  if (summary.scopeClassId && !allowedClasses.includes(summary.scopeClassId)) return null
  return {
    ...summary,
    errors: summary.errors.filter(e => allowedClasses.includes(e.classId)),
  }
}

export default {
  vnDateFromTime,
  previousMonthOf,
  scheduledReportTarget,
  emptyCounts,
  applyOutcome,
  finalizeRunStatus,
  isTeacherEdited,
  scopeRunSummary,
}

