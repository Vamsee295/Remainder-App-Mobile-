// Run: node --experimental-strip-types scripts/check-backup-format.ts
import assert from 'node:assert/strict';
import { backupFileName, makeBackup, parseBackup } from '../services/backup-format.ts';

const task = { id: 't1', title: 'Gym', dateTime: '2026-11-23T09:00:00.000Z', notificationIds: ['old'] };
const round = parseBackup(JSON.stringify(makeBackup([task, { id: 'bad' }], [{ id: 'd1', text: 'Milk' }], [])));
assert.equal(round.tasks.length, 1, 'malformed task dropped');
assert.equal(round.tasks[0].notificationIds, undefined, 'old notification ids removed');
assert.equal(round.todos.length, 1);

assert.throws(() => parseBackup('not json'), /not valid JSON/);
assert.throws(() => parseBackup('{"app":"other"}'), /isn't a Remainder backup/);
assert.throws(() => parseBackup('{"app":"remainder","version":99}'), /newer version/);
assert.equal(parseBackup('{"app":"remainder","version":1}').tasks.length, 0, 'missing lists become empty');

// water plan round-trips; a broken one is dropped instead of breaking the restore
const water = { profile: { weightKg: 70, activity: 'moderate', climate: 'mild', wake: 420, sleep: 1380, cupMl: 250 }, goalMl: 2650, remindersOn: true, scheduled: 11, log: { '2026-12-04': [{ t: 1, ml: 250 }, { t: 2, ml: -5 }], bad: [] } };
const w = parseBackup(JSON.stringify(makeBackup([], [], [], water))).water as { log: Record<string, unknown[]>; scheduled: number };
assert.equal(w.log['2026-12-04'].length, 1, 'bad drink dropped');
assert.equal(w.log.bad, undefined, 'bad day key dropped');
assert.equal(w.scheduled, 0, 'reminders are re-set on restore');
assert.equal(parseBackup(JSON.stringify(makeBackup([], [], [], { ...water, goalMl: 'lots' }))).water, null, 'broken plan ignored');
assert.equal(parseBackup('{"app":"remainder","version":1}').water, null, 'old backups have no water');

assert.equal(backupFileName(new Date(2026, 10, 2)), 'remainder-backup-2026-11-02.json');
console.log('backup-format: all checks passed');
