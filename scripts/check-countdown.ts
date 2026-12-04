// Run: node --experimental-strip-types scripts/check-countdown.ts
import assert from 'node:assert/strict';
import { countdown, deadlineTime } from '../services/countdown.ts';

const now = new Date(2026, 10, 23, 10, 0);
const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m);

assert.deepEqual(countdown(at(25, 14), now), { text: '2d 4h left', urgency: 'calm' });
assert.deepEqual(countdown(at(23, 13, 12), now), { text: '3h 12m left', urgency: 'calm' });
assert.deepEqual(countdown(at(23, 12, 30), now), { text: '2h 30m left', urgency: 'soon' });
assert.deepEqual(countdown(at(23, 10, 12), now), { text: '12m left', urgency: 'soon' });
assert.deepEqual(countdown(at(23, 10, 0), now), { text: 'Due now', urgency: 'late' });
assert.deepEqual(countdown(at(23, 8, 55), now), { text: 'Overdue 1h 5m', urgency: 'late' });
assert.equal(deadlineTime(at(24, 0).toISOString()).getHours(), 23, 'old date-only deadline = end of day');
assert.equal(deadlineTime(at(24, 18).toISOString()).getHours(), 18, 'a real time is kept');
console.log('countdown: all checks passed');
