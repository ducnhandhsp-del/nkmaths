import assert from 'node:assert/strict';

import { tuitionPeriodBusinessMonth } from './monthlyTuition';

assert.deepEqual(tuitionPeriodBusinessMonth('2026-07-15'), { tuitionMonth: 7, tuitionYear: 2026 });
assert.deepEqual(tuitionPeriodBusinessMonth('2026-09-10'), { tuitionMonth: 9, tuitionYear: 2026 });
assert.deepEqual(tuitionPeriodBusinessMonth('2027-01-01'), { tuitionMonth: 12, tuitionYear: 2026 });

console.log('monthly tuition business month tests passed');
