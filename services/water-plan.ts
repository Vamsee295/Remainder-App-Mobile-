/**
 * Water plan maths, modelled on how hydration apps (WaterMinder, Hydro Coach, Plant Nanny) work.
 * No imports, so scripts/check-water-plan.ts runs it with plain node.
 */
export type Activity = 'low' | 'moderate' | 'high';
export type Climate = 'mild' | 'hot';
export type Profile = {
  weightKg: number;
  activity: Activity;
  climate: Climate;
  wake: number; // minutes after midnight, e.g. 7:00 = 420
  sleep: number; // minutes after midnight; may be past midnight (e.g. 00:30 = 30)
  cupMl: number;
};

const ACTIVITY_ML: Record<Activity, number> = { low: 0, moderate: 350, high: 700 };
const CLIMATE_ML: Record<Climate, number> = { mild: 0, hot: 500 };

/**
 * Daily goal: 33 ml per kg of body weight, plus activity and climate, rounded to 50 ml, kept within 1.5–5 L.
 * ponytail: a common rule of thumb, not medical advice; the user can always set their own number.
 */
export function dailyGoal(p: Pick<Profile, 'weightKg' | 'activity' | 'climate'>): number {
  const ml = p.weightKg * 33 + ACTIVITY_ML[p.activity] + CLIMATE_ML[p.climate];
  return Math.min(5000, Math.max(1500, Math.round(ml / 50) * 50));
}

const MIN_GAP = 30; // minutes between reminders, at least

/** Awake window used for reminders: 30 min after waking to 60 min before bed (handles bedtimes after midnight). */
function window(wake: number, sleep: number): [number, number] {
  const end = (sleep <= wake ? sleep + 1440 : sleep) - 60;
  return [wake + 30, Math.max(wake + 30, end)];
}

/**
 * Reminder times (minutes after midnight, 0–1439), one per glass, spread evenly over the awake window.
 * If the glasses don't fit 30 minutes apart, fewer reminders are used.
 */
export function reminderTimes(goalMl: number, p: Pick<Profile, 'wake' | 'sleep' | 'cupMl'>): number[] {
  const [start, end] = window(p.wake, p.sleep);
  const span = end - start;
  const wanted = Math.max(1, Math.ceil(goalMl / p.cupMl));
  const fits = Math.floor(span / MIN_GAP) + 1;
  const n = Math.min(wanted, fits);
  const tidy = (min: number) => (Math.round(min / 5) * 5) % 1440; // 8:35, not 8:37
  if (n === 1) return [tidy(start + span / 2)];
  return Array.from({ length: n }, (_, i) => tidy(start + (span * i) / (n - 1)));
}

/** How much you'd have drunk by `nowMin` if you kept pace with the plan (for "on track" / "behind"). */
export function expectedBy(nowMin: number, goalMl: number, p: Pick<Profile, 'wake' | 'sleep'>): number {
  const [start, end] = window(p.wake, p.sleep);
  let t = nowMin;
  if (t < p.wake && p.sleep <= p.wake) t += 1440; // after midnight, before a late bedtime
  if (t <= start) return 0;
  if (t >= end) return goalMl;
  return Math.round((goalMl * (t - start)) / (end - start));
}

/** "7:30 AM" */
export function clock(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "2026-12-04": the key a day's log is stored under (local date). */
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * When the "water day" starts, in minutes after midnight. Normally midnight; with a bedtime after midnight,
 * one hour after bedtime (but no later than waking), so a 12:30 AM glass still counts for the day you're awake in.
 */
export function dayReset(p: Pick<Profile, 'wake' | 'sleep'>): number {
  return p.sleep <= p.wake ? Math.min(p.sleep + 60, p.wake) : 0;
}

/** Start of the water day that `date` falls in. */
export function waterDayStart(date: Date, p: Pick<Profile, 'wake' | 'sleep'>): Date {
  const reset = dayReset(p);
  const start = new Date(date);
  start.setHours(Math.floor(reset / 60), reset % 60, 0, 0);
  if (start > date) start.setDate(start.getDate() - 1);
  return start;
}

/** The log key for the water day `date` falls in. */
export const waterDayKey = (date: Date, p: Pick<Profile, 'wake' | 'sleep'>) => dayKey(waterDayStart(date, p));

/** Days in a row, ending today (or yesterday if today isn't done yet), where the goal was met. */
export function streak(totals: Record<string, number>, goalMl: number, today = new Date()): number {
  const d = new Date(today);
  if ((totals[dayKey(d)] ?? 0) < goalMl) d.setDate(d.getDate() - 1); // today still in progress
  let n = 0;
  while ((totals[dayKey(d)] ?? 0) >= goalMl) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
