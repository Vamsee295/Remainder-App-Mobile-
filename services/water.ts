import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

import { clock, dayKey, Profile, reminderTimes, waterDayKey, waterDayStart } from './water-plan';

/**
 * Water tracker: the plan, each day's drinks, and the daily reminders.
 * Android reminders go through the native scheduler (ids "water-0", "water-1", …) as daily repeats with a
 * "Drank it ✓" button; that tap is applied by applyNativeEvents in use-tasks, which calls addDrink.
 */
export type Drink = { t: number; ml: number };
export type WaterState = {
  profile: Profile;
  goalMl: number;
  remindersOn: boolean;
  scheduled: number; // how many reminder ids are set, so they can all be cancelled
  log: Record<string, Drink[]>; // dayKey -> drinks
};

const KEY = '@remainder_water';
const CHANGED = 'remainder-water-changed';
const { AlarmModule } = NativeModules;
const native = Platform.OS === 'android' && Boolean(AlarmModule?.setAlarm);

export async function loadWater(): Promise<WaterState | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const state: WaterState | null = raw ? JSON.parse(raw) : null;
    if (state) syncNativeStatus(state); // keeps the phone's copy right, e.g. after a new day starts
    return state;
  } catch {
    return null;
  }
}

async function save(state: WaterState) {
  await AsyncStorage.setItem(KEY, JSON.stringify(state));
  syncNativeStatus(state);
  DeviceEventEmitter.emit(CHANGED); // the Water page listens and refreshes
}

/** Today's total for the phone side: shown in reminders, and once the goal is met the rest of today stays quiet. */
function syncNativeStatus(state: WaterState) {
  if (!native || !AlarmModule.setWaterStatus) return;
  const start = waterDayStart(new Date(), state.profile);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const total = totalOf(state.log[dayKey(start)]);
  AlarmModule.setWaterStatus(start.getTime(), end.getTime(), total, state.goalMl, glassPerReminder(state));
}

/** Today's drinks (the water day, which may run past midnight for night owls). */
export const todayOf = (state: WaterState, now = new Date()) => state.log[waterDayKey(now, state.profile)] ?? [];

/** Put back a water plan and history from a backup, and set its reminders again. */
export async function restoreWater(restored: WaterState): Promise<void> {
  const old = await loadWater();
  const state: WaterState = { ...restored, scheduled: old?.scheduled ?? 0 };
  state.scheduled = await schedule(state, state.scheduled);
  await save(state);
}

/** Run `fn` whenever the water data changes (including a "Drank it" tap applied in the background). */
export function onWaterChange(fn: () => void) {
  const sub = DeviceEventEmitter.addListener(CHANGED, fn);
  return () => sub.remove();
}

/** Save a (new or edited) plan and set its reminders. Keeps the drink history. */
export async function savePlan(profile: Profile, goalMl: number, remindersOn = true): Promise<WaterState> {
  const old = await loadWater();
  const state: WaterState = { profile, goalMl, remindersOn, scheduled: old?.scheduled ?? 0, log: old?.log ?? {} };
  state.scheduled = await schedule(state, old?.scheduled ?? 0);
  await save(state);
  return state;
}

export async function setReminders(on: boolean): Promise<void> {
  const state = await loadWater();
  if (!state) return;
  state.remindersOn = on;
  state.scheduled = await schedule(state, state.scheduled);
  await save(state);
}

/** Cancels the previous reminders, then sets one daily reminder per glass. Returns how many were set. */
async function schedule(state: WaterState, previous: number): Promise<number> {
  for (let i = 0; i < Math.max(previous, 40); i++) {
    const id = `water-${i}`;
    if (native) await AlarmModule.cancelAlarm(id).catch(() => {});
    else await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }
  if (!state.remindersOn) return 0;

  const times = reminderTimes(state.goalMl, state.profile);
  const glass = glassPerReminder(state);
  for (const [i, min] of times.entries()) {
    const title = '💧 Time for water';
    const body = `Glass ${i + 1} of ${times.length} · about ${glass} ml (${clock(min)})`;
    if (native) {
      const next = new Date();
      next.setHours(Math.floor(min / 60), min % 60, 0, 0);
      if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
      await AlarmModule.setAlarm(`water-${i}`, next.getTime(), 'default', title, body, 'daily', 0, 'notify', 0).catch(() => {});
    } else if (Platform.OS !== 'web') {
      await Notifications.scheduleNotificationAsync({
        identifier: `water-${i}`,
        content: { title, body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: Math.floor(min / 60), minute: min % 60 },
      }).catch(() => {});
    }
  }
  return times.length;
}

/** ml per reminder, so the reminders add up to the goal (more than one glass if they had to be spaced out). */
export function glassPerReminder(state: WaterState): number {
  return Math.round(state.goalMl / reminderTimes(state.goalMl, state.profile).length / 10) * 10;
}

/** "Drank it ✓" on a reminder: log the amount that reminder asked for. */
export async function drankFromReminder(): Promise<void> {
  const state = await loadWater();
  if (state) await addDrink(glassPerReminder(state));
}

/** Log a drink (defaults to your usual glass). */
export async function addDrink(ml?: number, at = Date.now()): Promise<void> {
  const state = await loadWater();
  if (!state) return;
  const key = waterDayKey(new Date(at), state.profile);
  state.log[key] = [...(state.log[key] ?? []), { t: at, ml: ml ?? state.profile.cupMl }];
  // Keep the last 60 days only.
  const keys = Object.keys(state.log).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - 60))) delete state.log[old];
  await save(state);
}

/** Remove today's latest drink (a mistaken tap). */
export async function undoDrink(): Promise<void> {
  const state = await loadWater();
  if (!state) return;
  const key = waterDayKey(new Date(), state.profile);
  if (!state.log[key]?.length) return;
  state.log[key] = state.log[key].slice(0, -1);
  await save(state);
}

export const totalOf = (drinks: Drink[] = []) => drinks.reduce((sum, d) => sum + d.ml, 0);
