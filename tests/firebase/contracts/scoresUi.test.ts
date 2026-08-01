import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Assessment, ScoreEntry } from '../../../src/types';
import { buildStudentScoreHistoryRows, focusNextScoreInput, metricFor, nextScoreStudentId, nonScoreStatusPatch, scoreDistribution, scopeStudentHistory } from '../../../src/ScoresTab';
import { resolveAssessmentRoster } from '../../../src/useScores';

const assessment = (id: string, date: string, weight = 1): Assessment => ({ id, name: id, classId: '12A', date, type: 'periodic', topic: '', maxScore: 10, weight, status: 'finalized', note: '' });
const assessments = [assessment('A1', '01/07/2026'), assessment('A2', '08/07/2026', 2), assessment('A3', '15/07/2026')];
const entries: ScoreEntry[] = [
  { id: '1', assessmentId: 'A1', studentId: 'HS1', score: 8, status: 'scored', comment: '' },
  { id: '2', assessmentId: 'A2', studentId: 'HS1', score: 6, status: 'scored', comment: '' },
  { id: '3', assessmentId: 'A3', studentId: 'HS1', score: null, status: 'absent', comment: '' },
  { id: '4', assessmentId: 'A1', studentId: 'HS2', score: 4, status: 'scored', comment: '' },
];
const byKey = new Map(entries.map(item => [`${item.assessmentId}:${item.studentId}`, item]));
const first = metricFor('HS1', assessments, byKey);
const second = metricFor('HS2', assessments, byKey);
assert.equal(first.average, 20 / 3);
assert.equal(first.absent, 1);
assert.equal(first.missing, 0);
assert.equal(second.average, 4);
assert.equal(second.missing, 2);
assert.deepEqual(scoreDistribution([first, second]), { below5: 1, from5To65: 0, from65To8: 1, from8: 0, total: 2 });
const student = { id: 'HS1', name: 'HS1', classId: '12A', status: 'active' } as any;
const wrongClass = { ...assessment('A4', '20/07/2026'), classId: '10A' };
assert.deepEqual(
  scopeStudentHistory(student, [...assessments, wrongClass], { A1: ['HS1'], A2: ['HS1'], A3: ['HS1'], A4: ['HS1'] }, byKey).map(item => item.id),
  ['A1', 'A2', 'A3'],
  'student history never leaks assessments from another class even when a stale roster contains the student',
);

const editableRows = [
  { studentId: 'HS1', status: 'scored' as const },
  { studentId: 'HS2', status: 'absent' as const },
  { studentId: 'HS3', status: 'exempt' as const },
  { studentId: 'HS4', status: '' as const },
  { studentId: 'HS5', status: 'scored' as const },
];
assert.equal(nextScoreStudentId(editableRows, 'HS1'), 'HS4', 'Enter skips absent/exempt rows and advances to the next editable score');
assert.equal(nextScoreStudentId(editableRows, 'HS5'), null, 'Enter at the last editable score does not wrap');
assert.equal(nextScoreStudentId(editableRows, 'UNKNOWN'), null, 'unknown current row cannot move focus');
let focusedStudentId = '';
const fakeInputs = new Map<string, Pick<HTMLInputElement, 'focus'>>([
  ['HS4', { focus: () => { focusedStudentId = 'HS4'; } }],
]);
assert.equal(focusNextScoreInput(editableRows, 'HS1', fakeInputs), 'HS4');
assert.equal(focusedStudentId, 'HS4', 'keyboard behavior focuses the resolved next score input');
assert.deepEqual(nonScoreStatusPatch({ status: 'scored' }, 'absent'), { status: 'absent', score: '' }, 'marking absent clears an existing score');
assert.deepEqual(nonScoreStatusPatch({ status: 'absent' }, 'absent'), { status: '', score: '' }, 'clicking the active absent status toggles it off');
assert.deepEqual(nonScoreStatusPatch({ status: 'absent' }, 'exempt'), { status: 'exempt', score: '' }, 'switching absent to exempt preserves the single-status contract');

const historyRows = buildStudentScoreHistoryRows('HS1', assessments, byKey);
assert.deepEqual(
  historyRows.map(row => row.id),
  ['A3', 'A2', 'A1'],
  'score history view-model keeps newest assessments first',
);
assert.deepEqual(historyRows[0], {
  id: 'A3',
  date: '15/07/2026',
  name: 'A3',
  metadata: 'Định kỳ',
  classId: '12A',
  result: 'Vắng',
  weight: 1,
  comment: '-',
}, 'desktop and mobile receive one complete canonical history row');
assert.equal(historyRows[1].result, '6/10', 'scored history rows include the assessment scale');

const scoresUiSource = readFileSync(new URL('../../../src/ScoresTab.tsx', import.meta.url), 'utf8');
assert.match(scoresUiSource, /<ResponsiveDataViews desktop=/, 'score editor keeps the canonical responsive view switch');
assert.match(scoresUiSource, /mobile=\{\(/, 'score editor keeps an explicit mobile card view');
assert.match(scoresUiSource, /event\.key === 'Enter'.*focusNextScore/s, 'Enter advances to the next score input');
assert.match(scoresUiSource, /setNonScoreStatus\(row, 'absent'\)/, 'mobile score cards preserve absent status entry');
assert.match(scoresUiSource, /setNonScoreStatus\(row, 'exempt'\)/, 'mobile score cards preserve exempt status entry');
assert.match(scoresUiSource, /disabled=\{locked \|\| \(row\.status !== '' && row\.status !== 'scored'\)\}/, 'finalized assessments lock score inputs');
assert.match(scoresUiSource, /<select disabled=\{locked\}/, 'finalized assessments lock desktop status controls');
assert.match(scoresUiSource, /<button type="button" disabled=\{locked\}/, 'finalized assessments lock mobile status controls');
assert.match(scoresUiSource, /buildStudentScoreHistoryRows\(student\.id, assessments, scoreByKey\)/, 'score history desktop and mobile share one canonical view-model');
assert.match(scoresUiSource, /function AssessmentModal[\s\S]*?<ModalForm/, 'assessment editing uses the canonical form modal contract');
assert.doesNotMatch(scoresUiSource, /bài kiểm tra/i, 'score UI uses the canonical Khảo sát terminology');
assert.deepEqual(
  resolveAssessmentRoster(
    '10A',
    '30/07/2026',
    [
      { studentId: 'HS027', classId: '10A', startDate: '01/07/2026', endDate: '', status: 'active' },
      { studentId: 'HS099', classId: '10A', startDate: '01/08/2026', endDate: '', status: 'active' },
    ],
    [
      { id: 'HS027', classId: '10A', startDate: '01/07/2026', status: 'active' },
      { id: 'HS075', classId: '10A', startDate: '20/07/2026', status: 'active' },
      { id: 'HS088', classId: '10A', startDate: '30/07/2026', status: 'active' },
    ],
  ),
  ['HS027', 'HS075', 'HS088'],
  'assessment roster combines date-valid enrollment with current-class compatibility fallback',
);
assert.doesNotMatch(scoresUiSource, /onClick=\{openRecordFlow\}/, 'score toolbar does not duplicate the per-assessment score action');
assert.match(scoresUiSource, /assessments\.length > 10[\s\S]*?placeholder="Tìm khảo sát"/, 'assessment search appears only when the list is large enough');
console.log('firebase scores UI contract tests ok');
