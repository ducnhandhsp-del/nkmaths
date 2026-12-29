import { formatDate, isLessonOffLog, isValidDateDMY, parseDMY, toInputDate } from './helpers'
import type { Assessment, ScoreEntry } from './types'
import type { ScoreEnrollment } from './useScores'
import student360, { type Lesson360, type Exam360 } from '../functions/src/shared/student360'

const { isBusinessDay360 } = student360
export const { calculateStudent360, weightedAverage, uniqueSnapshots } = student360
export type { Inputs360, Scope360, Lesson360, Exam360 } from '../functions/src/shared/student360'

const vietnam = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
})

// Never use the browser's time zone for absolute timestamps, or today for a missing date.
export function businessDay360(raw: string): string {
  const value = raw?.trim()
  if (!value) return ''
  if (isBusinessDay360(value)) return value
  if (isValidDateDMY(value)) return toInputDate(formatDate(value))
  if (/^\d{10}(?:\d{3})?$/.test(value)) return vietnam.format(Number(value) * (value.length === 10 ? 1000 : 1))
  if (!isBusinessDay360(value.slice(0, 10)) || !/^.{10}T.*(?:Z|[+-]\d\d:\d\d)$/.test(value)) return ''
  const instant = parseDMY(value)
  return instant ? vietnam.format(instant) : ''
}

export function enrollment360(row: ScoreEnrollment): ScoreEnrollment {
  // useScores formats a missing open-ended date as "---".
  const end = row.endDate?.trim()
  return { studentId: row.studentId, classId: row.classId, status: row.status,
    startDate: businessDay360(row.startDate), endDate: !end || end === '---' ? '' : businessDay360(end) || 'invalid' }
}

// Only accept raw attendance with source flags preserved. The flattened UI logs can lose those flags.
export function lesson360(row: Omit<Lesson360, 'off' | 'confirmed'> & { content?: string; teacherNote?: string },
  confirmed: boolean): Lesson360 {
  return {
    id: row.id, classId: row.classId, businessDate: businessDay360(row.businessDate), status: row.status,
    off: isLessonOffLog(row), confirmed, attendanceDeferred: row.attendanceDeferred,
    attendanceState: row.attendanceState,
    attendance: row.attendance?.map(({ studentId, status, attendanceType }) => ({ studentId, status, attendanceType })),
  }
}

export function exam360(assessment: Assessment, entry: ScoreEntry,
  verification?: Pick<Exam360, 'source' | 'attempt' | 'seriesId'>): Exam360 {
  if (entry.assessmentId !== assessment.id) throw new Error('Mismatched score and assessment')
  return {
    id: assessment.id, classId: assessment.classId, studentId: entry.studentId,
    date: businessDay360(assessment.date), name: assessment.name, status: assessment.status,
    result: entry.status, score: entry.score, maxScore: assessment.maxScore, weight: assessment.weight,
    source: verification?.source, attempt: verification?.attempt, seriesId: verification?.seriesId,
  }
}
