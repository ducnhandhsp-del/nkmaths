import assert from 'node:assert/strict';

import { shouldBlockLegacyCycleWrite } from './tuitionCycles';

assert.equal(shouldBlockLegacyCycleWrite({
  hasActiveMonthlyPeriods: true,
  hasArchivedCycles: false,
  cycleExists: false,
  cycleArchived: false,
}), true, 'monthly students cannot enter the legacy cycle write path');

assert.equal(shouldBlockLegacyCycleWrite({
  hasActiveMonthlyPeriods: false,
  hasArchivedCycles: true,
  cycleExists: false,
  cycleArchived: false,
}), true, 'a new cycle cannot be created after legacy cycles are archived');

assert.equal(shouldBlockLegacyCycleWrite({
  hasActiveMonthlyPeriods: false,
  hasArchivedCycles: true,
  cycleExists: true,
  cycleArchived: false,
}), false, 'an existing non-archived legacy cycle remains usable for legacy-only students');

assert.equal(shouldBlockLegacyCycleWrite({
  hasActiveMonthlyPeriods: false,
  hasArchivedCycles: true,
  cycleExists: true,
  cycleArchived: true,
}), true, 'an archived cycle remains history-only');

console.log('tuition cycle write guard tests passed');
