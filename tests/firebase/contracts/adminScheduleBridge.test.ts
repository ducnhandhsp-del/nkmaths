import assert from 'node:assert/strict';

import { firebaseClassScheduleLabel } from '../../../src/data/adapters/firebase/adminDataBridge';

assert.equal(firebaseClassScheduleLabel({ weekday: 1, startTime: '17:30' }), 'T2 17h30');
assert.equal(firebaseClassScheduleLabel({ weekday: 6, startTime: '09:00' }), 'T7 9h');
assert.equal(firebaseClassScheduleLabel({ weekday: 7, startTime: '19:30' }), 'CN 19h30');

console.log('Firebase admin schedule bridge: PASS');
