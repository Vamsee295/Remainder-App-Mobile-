// Run: node --experimental-strip-types scripts/check-water-plan.ts
import assert from 'node:assert/strict';
import { clock, dailyGoal, expectedBy, reminderTimes, streak, waterDayKey } from '../services/water-plan.ts';

// goal
assert.equal(dailyGoal({ weightKg: 70, activity: 'low', climate: 'mild' }), 2300); // 2310 -> 2300
assert.equal(dailyGoal({ weightKg: 70, activity: 'high', climate: 'hot' }), 3500);
assert.equal(dailyGoal({ weightKg: 30, activity: 'low', climate: 'mild' }), 1500, 'floor 1.5 L');
assert.equal(dailyGoal({ weightKg: 160, activity: 'high', climate: 'hot' }), 5000, 'cap 5 L');

// schedule: wake 7:00, sleep 23:00 -> window 7:30 .. 22:00, 2300 ml / 250 = 10 glasses
const day = { wake: 420, sleep: 1380, cupMl: 250 };
const times = reminderTimes(2300, day);
assert.equal(times.length, 10);
assert.equal(clock(times[0]), '7:30 AM');
assert.equal(clock(times[times.length - 1]), '10:00 PM');

// bedtime after midnight: wake 9:00, sleep 1:00 -> window 9:30 .. 0:00
const late = reminderTimes(2000, { wake: 540, sleep: 60, cupMl: 500 });
assert.deepEqual(late.map(clock), ['9:30 AM', '2:20 PM', '7:10 PM', '12:00 AM']);

// times land on 5-minute marks
assert.ok(reminderTimes(3500, day).every((t) => t % 5 === 0), 'tidy times');

// too many glasses for the window -> limited to one every 30 min
const tight = reminderTimes(5000, { wake: 420, sleep: 600, cupMl: 100 }); // window 7:30 .. 9:00
assert.equal(tight.length, 4);

// pace
assert.equal(expectedBy(450, 2400, day), 0, 'nothing expected at 7:30');
assert.equal(expectedBy(1320, 2400, day), 2400, 'everything by 22:00');
assert.equal(expectedBy(885, 2400, day), 1200, 'half way at 14:45');

// streak: met yesterday and the day before, today in progress
const totals = { '2026-12-02': 2500, '2026-12-03': 2400, '2026-12-04': 300 };
assert.equal(streak(totals, 2300, new Date(2026, 11, 4, 12)), 2);
assert.equal(streak({ ...totals, '2026-12-04': 2300 }, 2300, new Date(2026, 11, 4, 20)), 3);
// night owl: wake 9:00, bed 1:00 -> the water day resets at 2:00
const owl = { wake: 540, sleep: 60 };
assert.equal(waterDayKey(new Date(2026, 11, 5, 0, 30), owl), '2026-12-04', '12:30 AM counts for the day before');
assert.equal(waterDayKey(new Date(2026, 11, 5, 2, 30), owl), '2026-12-05', 'after 2:00 it is the new day');
assert.equal(waterDayKey(new Date(2026, 11, 5, 0, 30), day), '2026-12-05', 'normal sleeper: midnight as usual');
console.log('water-plan: all checks passed');
