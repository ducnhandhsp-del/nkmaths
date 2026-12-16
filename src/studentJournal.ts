import type { FirebaseClientConfig } from './firebase/config'
import { invokeAdminCallable } from './firebase/callable'
import type { HistoryItem } from './studentProfileHistory'

export const labels = {
  comment: 'Nhận xét giáo viên', praise: 'Tuyên dương', goal: 'Thay đổi mục tiêu',
  contact: 'Trao đổi phụ huynh', wish: 'Mong muốn của phụ huynh',
  support: 'Hỗ trợ học sinh', private: 'Ghi chú riêng',
}
export type JournalKind = keyof typeof labels
export type Draft = {
  classId: string; date: string; kind: JournalKind; content: string; evidence: string; channel: string; followUp: string
}
export type JournalEntry = Draft & { id: string; created: number; author: string; previous: string; internal?: boolean }
export type JournalSnapshot = {
  reports?:import('../functions/src/shared/monthlyPublication').ReportSummary[]
  entries: JournalEntry[]; writable: string[]; privateClasses: string[]; version?: number; currentClassId?: string
}
export type JournalApi = {
  read: (studentId: string) => Promise<JournalSnapshot>
  add: (studentId: string, command: { requestId: string; payload: Draft; expectedVersion?: number }) => Promise<{ id: string }>
}

export function createJournalApi(config: FirebaseClientConfig): JournalApi {
  return {
    read: studentId => invokeAdminCallable(config, 'studentHistory', { action: 'read', studentId }),
    add: (studentId, command) => invokeAdminCallable(config, 'studentHistory', { action: 'add', studentId, command }),
  }
}

export function journalItem(entry: JournalEntry): HistoryItem {
  const { id, date, kind, classId, content, previous, channel, evidence, followUp, author, created } = entry
  const detail = [
    entry.internal && 'Cần quan tâm · Nội bộ',
    kind === 'goal' ? 'Trước đây · ' + (previous || 'Chưa đặt mục tiêu') : '',
    kind === 'goal' ? 'Mục tiêu mới · ' + (content || 'Đã bỏ mục tiêu') : content,
    kind === 'contact' && channel && 'Kênh liên hệ · ' + channel,
    kind === 'praise' && evidence && 'Minh chứng · ' + evidence,
    (kind === 'contact' || kind === 'support') && followUp && 'Việc tiếp theo · ' + followUp,
    'Người ghi · ' + author,
  ].filter(Boolean).join('\n')
  return { id, date, classId, kind, title: labels[kind], detail, created }
}
