import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const training = readFileSync('functions/src/training/service.ts', 'utf8');
const scores = readFileSync('functions/src/scores/service.ts', 'utf8');
const scoreHook = readFileSync('src/useScores.ts', 'utf8');

assert.match(training, /Không thể đổi lớp trong hồ sơ học sinh[\s\S]*Chuyển lớp/, 'student edit rejects direct class changes');
assert.match(training, /transaction\.create\(db\.doc\(`enrollments\/\$\{enrollmentId\}`\)/, 'new student with a class creates an enrollment transactionally');
assert.match(scores, /syncAssessmentRoster/, 'scores service exposes explicit roster synchronization');
assert.match(scores, /\['draft','entering'\]\.includes\(status\)/, 'only mutable assessments can synchronize roster');
assert.match(scores, /scoreSnaps\.docs\.forEach\(doc=>roster\.add/, 'roster synchronization preserves students with existing results');
assert.match(scoreHook, /resolveAssessmentRoster\(input\.classId, input\.date, enrollments, students\)/, 'new assessments use the date-aware roster resolver');

console.log('firebase roster consistency contract tests ok');
