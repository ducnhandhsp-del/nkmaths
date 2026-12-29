import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import type { Actor } from '../shared/contracts'
import { payloadHash } from '../shared/idempotency'
import { parseWriteCommand, requireDomainWritesEnabled } from '../shared/mutations'
import { isBusinessDay360 } from '../shared/student360'
import { TRAINING_CONTRACT_VERSION } from './contracts'
import { hasCapability } from '../shared/permissions'

type Row = Record<string, unknown>
const kinds = ['comment', 'private', 'contact', 'wish', 'support', 'praise', 'goal'] as const
type Kind = typeof kinds[number]
const denied = () => new HttpsError('permission-denied', 'Không có quyền với lớp hoặc loại ghi nhận này.')
function text(value: unknown, max: number, required = true): string {
  const s = typeof value === 'string' ? value.trim() : ''
  if ((required && !s) || s.length > max) throw new HttpsError('invalid-argument', 'Thiếu nội dung hoặc vượt giới hạn ký tự.')
  return s
}
function key(value: unknown) {
  const id = text(value, 120)
  if (/[/\u0000-\u001f]/.test(id) || id === '.' || id === '..') throw new HttpsError('invalid-argument', 'Mã không hợp lệ.')
  return id
}
export const historyToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const events = (db: Firestore, studentId: string) => db.collection('studentHistory').doc(studentId).collection('events')

// Grants are service-managed. Never use class IDs or role flags supplied by the client as grants.
async function access(db: Firestore, tx: Transaction, actor: Actor, studentId: string) {
  const account = await tx.get(db.collection('users').doc(actor.uid))
  if (account.get('status') !== 'active' || account.get('role') !== actor.role) throw denied()
  const owner = actor.role === 'owner'
  const grant = owner ? null : await tx.get(db.collection('studentHistoryGrants').doc(actor.uid))
  const allowed = (field: string, id: string) => owner ||
    (Array.isArray(grant?.get(field)) && grant?.get(field).includes(id))
  const roster = await tx.get(db.collection('enrollments').where('studentId', '==', studentId))
  const periods = roster.docs.map(d => d.data()).filter(r =>
    typeof r.classId === 'string' && allowed('readClasses', r.classId) && isBusinessDay360(r.startDate) &&
    (r.status === 'active' || (r.status === 'closed' && r.endDate)) &&
    (!r.endDate || (isBusinessDay360(r.endDate) && r.startDate <= r.endDate)))
  const classes = [...new Set(periods.map(r => String(r.classId)))]
  const canDate = (id: string, date: string) => periods.filter(r =>
    r.classId === id && r.startDate <= date && (!r.endDate || r.endDate >= date)).length === 1
  return {
    classes, canDate, author: String(account.get('displayName') || (owner ? 'Chủ lớp' : 'Quản trị viên')),
    writable: classes.filter(id => allowed('writeClasses', id)),
    privateClasses: classes.filter(id => allowed('privateClasses', id)),
  }
}

export async function studentHistoryRequest(db: Firestore, actor: Actor, input: Row) {
  const studentId = key(input.studentId)
  const student = db.collection('students').doc(studentId)
  if (input.action === 'read') {
    return db.runTransaction(async tx => {
      const scope = await access(db, tx, actor, studentId)
      if (!scope.classes.length) return { writable: [], privateClasses: [], entries: [] }
      const snapshot = await tx.get(student)
      if (!snapshot.exists) throw denied()
      const [docs, reportDocs] = await Promise.all([
        tx.get(events(db, studentId).select('financeOnly', 'kind', 'classId', 'date', 'content', 'author', 'internal',
          'evidence', 'channel', 'followUp', 'previous', 'createdAt')),
        hasCapability(actor,'reports.view')
          ? tx.get(db.collection('monthlyReports').where('studentId','==',studentId)
            .select('number', 'classId', 'month', 'lastApproval', 'lastSent'))
          : null,
      ])
      const entries = docs.docs.flatMap(doc => {
        const r = doc.data()
        if (r.financeOnly && !hasCapability(actor,'finance.view')) return []
        if (!kinds.includes(r.kind) || !scope.canDate(r.classId, r.date) ||
          (r.kind === 'private' && !scope.privateClasses.includes(r.classId))) return []
        return [{ id: doc.id, kind: r.kind, classId: r.classId, date: r.date, content: r.content,
          author: r.author || 'Chưa ghi nhận', internal: r.internal===true, evidence: r.evidence || '', channel: r.channel || '', followUp: r.followUp || '',
          previous: r.kind === 'goal' ? r.previous || '' : '', created: r.createdAt?.toMillis?.() ?? 0 }]
      })
      const reports=reportDocs ? reportDocs.docs
          .filter(d=>d.get('number')>0&&scope.classes.includes(d.get('classId')))
          .map(d=>({studentId,classId:d.get('classId'),month:d.get('month'),number:d.get('number'),
            date:d.get('lastApproval'),sent:!!d.get('lastSent')})):[]
      return { writable: scope.writable, privateClasses: scope.privateClasses, entries,reports,
        version: snapshot.get('version'), currentClassId: snapshot.get('currentClassId') || '' }
    }, { readOnly: true })
  }
  if (input.action !== 'add') throw new HttpsError('invalid-argument', 'Thao tác không hợp lệ.')
  await requireDomainWritesEnabled(db, 'training', TRAINING_CONTRACT_VERSION)
  const command = parseWriteCommand<Row>(input.command)
  const p = command.payload
  const classId = key(p.classId)
  const kind = text(p.kind, 20) as Kind
  const date = text(p.date, 10)
  const today = historyToday()
  if (!kinds.includes(kind) || !isBusinessDay360(date) || date > today) {
    throw new HttpsError('invalid-argument', 'Kiểm tra loại và ngày ghi nhận.')
  }
  const content = text(p.content, kind === 'goal' ? 500 : 2000)
  const evidence = kind === 'praise' ? text(p.evidence, 500) : ''
  const channel = kind === 'contact' ? text(p.channel, 60) : ''
  const followUp = kind === 'contact' || kind === 'support' ? text(p.followUp, 500, false) : ''
  const fields = { classId, date, kind, content, evidence, channel, followUp }
  const hash = payloadHash({ fields, version: command.expectedVersion })
  const id = payloadHash([actor.uid, command.requestId])
  const event = events(db, studentId).doc(id)
  return db.runTransaction(async tx => {
    const scope = await access(db, tx, actor, studentId)
    if (!scope.writable.includes(classId) || !scope.canDate(classId, date) ||
      (kind === 'private' && !scope.privateClasses.includes(classId))) throw denied()
    const current = await tx.get(student)
    if (!current.exists) throw denied()
    const existing = await tx.get(event)
    if (existing.exists) {
      if (existing.get('hash') !== hash) throw new HttpsError('already-exists', 'Mã lưu đã dùng cho nội dung khác.')
      return { id }
    }
    const now = Timestamp.now()
    const previous = kind === 'goal' ? String(current.get('goal') || '') : ''
    if (kind === 'goal') {
      if (classId !== current.get('currentClassId') || date !== today || previous.trim() === content) {
        throw new HttpsError('failed-precondition', 'Mục tiêu phải mới và có hiệu lực hôm nay ở lớp hiện tại.')
      }
      if (!command.expectedVersion || current.get('version') !== command.expectedVersion) {
        throw new HttpsError('aborted', 'Hồ sơ đã thay đổi. Tải lại trước khi lưu mục tiêu.')
      }
      tx.update(student, { goal: content, version: command.expectedVersion + 1, updatedBy: actor.uid, updatedAt: now })
    }
    tx.create(event, { schemaVersion: 1, ...fields, previous, author: scope.author,
      createdBy: actor.uid, createdAt: now, hash })
    tx.create(db.collection('auditLogs').doc(), {
      schemaVersion: 2, actorUid: actor.uid, actorRole: actor.role, action: 'studentHistory.add',
      entityType: 'studentHistory', entityId: id, requestId: command.requestId, occurredAt: now,
      resultCode: 'SUCCESS', source: 'admin-web',
    })
    return { id }
  })
}

// Existing student edits also leave an immutable goal version. No rewrite of legacy notes.
export async function recordStudentGoal(db: Firestore, tx: Transaction, actor: Actor, studentId: string,
  classId: string, previous: string, content: string, requestId: string, now: Timestamp) {
  if (!classId || previous === content) return
  const scope = await access(db, tx, actor, studentId)
  const date = historyToday()
  if (!scope.writable.includes(classId) || !scope.canDate(classId, date)) throw denied()
  tx.create(events(db, studentId).doc('profile-' + requestId), {
    schemaVersion: 1, classId, previous, content, date, kind: 'goal',
    author: scope.author, createdBy: actor.uid, createdAt: now,
  })
}
