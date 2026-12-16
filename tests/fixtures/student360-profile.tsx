import React from 'react'
import { createRoot } from 'react-dom/client'
import { StudentProfileDetail } from '../../src/StudentProfileDetail'
import { enrollments, exams, lessons } from './student360'
import type { JournalApi, JournalEntry } from '../../src/studentJournal'
import '../../src/index.css'

const sample = new URLSearchParams(location.search)
const student = {
  id: sample.get('id') || 'FA', classId: sample.get('id') === 'FC' ? 'Y' : 'X',
  name: 'Nguyễn Hoàng Minh Anh Phương Thảo', parentName: 'Phụ huynh mẫu', parentPhone: '0000000000',
  dob: '', branch: '', grade: '12', school: '', teacher: '', studentPhone: '', address: '',
  academicLevel: 'Khá', goal: 'Đạt 8 điểm môn Toán', supportNeeded: '', status: 'active',
  startDate: '01/11/2026', endDate: '',
}
const logs = lessons.map(l => ({ id: l.id, classId: l.classId, rawDate: l.businessDate, content: l.content,
  homework: 'Ôn tập đạo hàm', caDay: '18:00', profileLessonStatus: l.status, profileAttendanceState: l.attendanceState,
  attendanceList: l.attendance.map(a => ({ maHS: a.studentId, profileType: a.attendanceType, profileStatus: a.status })) }))
const entries = new Map<string, JournalEntry>()
let failedId = ''
const journalApi: JournalApi = {
  async read() {
    return { writable: sample.has('readonly') ? [] : ['X'], privateClasses: ['X'],
      currentClassId: 'X', version: 1, entries: [...entries.values()] }
  },
  async add(_, command) {
    const id = command.requestId
    if (sample.has('retry') && !failedId) { failedId = id; throw new Error('offline') }
    if (failedId && failedId !== id) throw new Error('Request changed on retry')
    failedId = ''
    entries.set(id, { ...command.payload, author: 'Giáo viên mẫu', id, previous: student.goal, created: Date.now() })
    if (command.payload.kind === 'goal') student.goal = command.payload.content
    return { id }
  },
}
createRoot(document.getElementById('root')!).render(
  <StudentProfileDetail student={student} schoolYear="2026-2027" tlogs={logs}
    journalApi={sample.has('journal') ? journalApi : undefined} journalWritable
    scoreDomain={{ enrollments, assessments: exams.map(e => ({ ...e.assessment, name: e.assessment.id === 'unclassified'
      ? 'Khảo sát đầu chuyên đề xác suất' : 'Kiểm tra chuyên đề hàm số ' + e.assessment.id })),
      scores: exams.map(e => e.entry), contractReady: !sample.has('error'), loading: false, syncing: false, reload: async () => null }}
    onClose={() => history.back()} onViewScores={() => {location.hash = 'scores'}} onEdit={() => {}}
    onTransfer={() => {}} onSaveNote={async () => {}} onSaveFacebook={async () => {}} />)
