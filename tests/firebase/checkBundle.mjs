import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Check lazy chunks and smoke pages too. The shared capabilities contract still has a rental key.
const retired = /RoomRentalTab|useRoomRental|ltn-room-rental-cache|rental(?:Slots|Periods|Payments|GetMonth|CreateSlot|CollectPeriod)|thuê phòng/i;
const assets = readdirSync('dist', { recursive: true }).filter(file => /\.(js|html)$/.test(file));
assert.ok(assets.some(file => file.endsWith('.js')), 'Build the app before checking its bundle');
for (const file of assets) {
  const source = readFileSync(join('dist', file), 'utf8');
  assert.ok(!retired.test(file) && !retired.test(source), 'Unexpected rental code in ' + file);
}
console.log('Verified ' + assets.length + ' build files without rental UI, cache or queries.');
