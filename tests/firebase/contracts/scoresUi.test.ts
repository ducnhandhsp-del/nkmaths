import assert from 'node:assert/strict';
import type { Assessment, ScoreEntry } from '../../../src/types';
import { metricFor, scoreDistribution } from '../../../src/ScoresTab';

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
console.log('firebase scores UI contract tests ok');
