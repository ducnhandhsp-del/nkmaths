import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import type { Firestore } from 'firebase-admin/firestore'
import { executeTrainingWrite } from '../training/service'
import { executeOperationsWrite } from '../operations/service'
import { executeScoresWrite } from '../scores/service'
import { executeReportsWrite } from '../reports/service'
import { executeFinanceWrite } from '../finance/service'
import type { Actor } from './contracts'

type Row = Record<string, unknown>
const actor: Actor = { uid: 'fixture', role: 'owner', capabilities: ['finance.create', 'finance.confirm', 'reports.rebuild'] }
const request = (action: string, payload: Row, expectedVersion?: number) =>
  ({ action, command: { payload, expectedVersion, requestId: randomUUID() } })

// Local transaction double. Discard staged writes on rejection and forbid reads after writes.
function fixture(data: Record<string, Row> = {}) {
  const doc = (path: string) => ({
    path, id: path.split('/').at(-1), collection: (name: string) => collection(path + '/' + name),
  })
  const snapshot = (path: string) => ({
    ...doc(path), ref: doc(path), exists: !!data[path], get: (field: string) => data[path]?.[field], data: () => data[path],
  })
  function collection(path: string) {
    let paths = Object.keys(data).filter(k => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/'))
    return {
      doc: (id = String(randomUUID())) => doc(path + '/' + id),
      where(field: string, op: string, value: unknown) {
        assert.ok(['==','>=','<'].includes(op))
        paths = paths.filter(k => op === '==' ? data[k][field] === value
          : op === '>=' ? String(data[k][field]) >= String(value) : String(data[k][field]) < String(value))
        return this
      },
      limit(n: number) { paths = paths.slice(0, n); return this },
      get docs() { return paths.map(snapshot) },
      get size() { return paths.length },
      get empty() { return !paths.length },
    }
  }
  const db = {
    doc, collection,
    async runTransaction(run: (tx: unknown) => Promise<unknown>) {
      const pending: Record<string, Row> = {}
      const result = await run({
        get(ref: { path?: string }) {
          assert.equal(Object.keys(pending).length, 0)
          return ref.path ? snapshot(ref.path) : ref
        },
        create({path}: {path: string}, value: Row) { assert.ok(!data[path] && !pending[path]); pending[path] = value },
        set({path}: {path: string}, value: Row) { pending[path] = value },
        update({path}: {path: string}, value: Row) { pending[path] = { ...data[path], ...value } },
      })
      Object.assign(data, pending)
      return result
    },
  } as unknown as Firestore
  return { db, data }
}

test('student code, family phone and inclusive enrollment boundaries', async () => {
  const { db } = fixture({
    'students/A': { normalizedName: 'an', parentPhone: '+84 912 345 678', status: 'active', currentClassId: 'X', startDate: '2026-01-01' },
    'classes/Y': { status: 'active' },
    'enrollments/previous': { studentId: 'A', classId: 'Y', status: 'closed', startDate: '2026-01-01', endDate: '2026-03-01' },
  })
  const save = (id: string, name: string) => executeTrainingWrite(db, actor,
    request('saveStudent', { id, name, startDate: '2026-04-01', parentPhone: '0912.345.678' }))
  await assert.rejects(save('a', 'Bình'), { code: 'already-exists' })
  await assert.rejects(save('B', 'An'), { code: 'already-exists' })
  await save('B', 'Bình')
  await assert.rejects(executeTrainingWrite(db, actor, request('transferStudents',
    { studentIds: ['A'], targetClassId: 'Y', transferDate: '2026-03-01' })), /trùng thời gian/)
})

test('lesson retry, alternate occurrence, distinct slot and repeated attendance', async () => {
  const { db, data } = fixture()
  const lesson = { id: 'L', classId: 'X', teacherId: 'T', businessDate: '2026-12-01', startTime: '18:00',
    scheduleOccurrenceId: 'O', attendanceList: [{studentId: 'A', status: 'present'}] }
  const first = request('saveLesson', lesson)
  const save = (payload: Row) => executeOperationsWrite(db, actor, request('saveLesson', payload))
  const result = await executeOperationsWrite(db, actor, first)
  assert.deepEqual(await executeOperationsWrite(db, actor, first), result)
  const other = { ...lesson, id: 'M', scheduleOccurrenceId: 'P' }
  await assert.rejects(save(other), { code: 'already-exists' })
  const second = { ...other, startTime: '19:00' }
  await assert.rejects(save({ ...second, attendanceList: [...lesson.attendanceList, ...lesson.attendanceList] }), /trùng mã/)
  await assert.rejects(save({ ...second, attendanceList: [...lesson.attendanceList, {studentId:'a', status:'absent'}] }), /trùng mã/)
  await save(second)
  assert.equal(Object.keys(data).filter(k => k.includes('/attendance/')).length, 2)
})

test('assessment business key and partial score saves match child documents', async () => {
  const { db, data } = fixture()
  const exam = { id: 'E', title: 'Bài 1', classId: 'X', date: '2026-12-01', scale: 10, rosterStudentIds: ['A','B'] }
  await executeScoresWrite(db, actor, request('saveAssessment', exam))
  await assert.rejects(executeScoresWrite(db, actor, request('saveAssessment',
    { ...exam, id: 'F', title: ' bài   1 ' })), { code: 'already-exists' })
  const save = (entries: Row[], version: number) =>
    executeScoresWrite(db, actor, request('saveScores', {assessmentId: 'E', entries}, version))
  const score = { studentId: 'A', status: 'scored', score: 0 }
  await assert.rejects(save([score, score], 1), /trùng/)
  await save([score], 1)
  await save([{studentId: 'B', status: 'absent'}], 2)
  assert.deepEqual(data['assessments/E'].scoreCount, {scored: 1, absent: 1, exempt: 0, missing: 0})
  await assert.rejects(save([score], 2), {code: 'aborted'})
})

test('monthly rebuild counts taught lessons, confirmed payments and signed refunds only', async () => {
  const businessDate = '2026-12-01'
  const lesson = { businessDate, status:'recorded', 'attendanceCount.total':3 }
  const {db, data} = fixture({
    'lessonSessions/A':lesson, 'lessonSessions/B':{...lesson,content:'Lớp nghỉ'},
    'lessonSessions/C':{...lesson,status:'planned'}, 'lessonSessions/D':{...lesson,status:'voided'},
    'payments/P':{status:'confirmed',paidDate:businessDate,amount:350000},
    'payments/D':{status:'draft',paidDate:businessDate,amount:300000},
    'financeAdjustments/R':{status:'confirmed',type:'refund',amount:80000,effectiveDate:businessDate},
    'financeAdjustments/V':{status:'confirmed',type:'reversal',originalType:'refund',amount:30000,effectiveDate:businessDate},
  })
  await executeReportsWrite(db,actor,request('rebuildMonthlySummaries',{monthKey:'2026-12'}))
  const operations = data['monthlySummaries/2026-12-operations']
  const cash = data['monthlySummaries/2026-12-finance']
  assert.deepEqual([operations.lessonCount,operations.attendanceTotal,cash.paymentTotal,cash.expenseTotal],[1,3,350000,50000])
})

test('distinct paths cannot reuse receipt or voucher numbers', async () => {
  const { db } = fixture({'payments/P': {receiptNumber: 'PT01'}, 'expenses/E': {voucherNumber: 'PC01'}})
  for (const action of ['savePayment','saveExpense']) {
    await assert.rejects(executeFinanceWrite(db, actor, request(action, {
      id: 'OTHER', studentId: 'A', receiptNumber: 'PT01', voucherNumber: 'PC01',
    })), { code: 'already-exists' })
  }
})
