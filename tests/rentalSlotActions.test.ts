import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const ui = read('../legacy/room-rental/RoomRentalTab.tsx');
const bridge = read('../legacy/room-rental/rentalStagingBridge.ts');
const hook = read('../legacy/room-rental/useRoomRental.ts');
assert.match(ui, /expectedVersion: editing\?\.version/);
assert.match(ui, /expectedVersion: slot\.version/);
assert.match(ui, /setSelected\(null\); setEndingSlot\(slot\)/);
assert.match(ui, /onEndSlot && row\.status !== 'ended'/);
assert.match(ui, /onEndSlot && selected\.status !== 'ended'/);
assert.match(bridge, /input\.expectedVersion \?\? current\?\.version/);
assert.match(bridge, /endWorkflow\.run\(key, input\.expectedVersion/);
assert.match(hook, /invalidateRentalCache\(cacheKey\)/);
assert.match(hook, /saved\.status !== 'ended'/);
assert.match(ui, /row\.status === 'ended' && row\.period\.due === 0 && row\.period\.paid === 0 && row\.period\.balance === 0/);
console.log('Rental slot UI/version/read-back/cache wiring PASS (not browser E2E)');

