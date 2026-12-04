/** Deadline countdown text. No imports, so scripts/check-countdown.ts runs it with node. */

/**
 * Deadlines saved before times existed are midnight of the chosen day; treat those as the end of that day.
 */
export function deadlineTime(iso: string): Date {
  const d = new Date(iso);
  if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0) d.setHours(23, 59, 0, 0);
  return d;
}

/** "2d 4h left", "3h 12m left", "12m left", "Due now", "Overdue 1h 5m". `urgency` drives the colour. */
export function countdown(deadline: Date, now = new Date()): { text: string; urgency: 'calm' | 'soon' | 'late' } {
  const ms = deadline.getTime() - now.getTime();
  const span = (abs: number) => {
    const m = Math.floor(abs / 60000);
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    const min = m % 60;
    return d ? `${d}d ${h}h` : h ? `${h}h ${min}m` : `${min}m`;
  };
  if (ms < -60000) return { text: `Overdue ${span(-ms)}`, urgency: 'late' };
  if (ms < 60000) return { text: 'Due now', urgency: 'late' };
  return { text: `${span(ms)} left`, urgency: ms < 3 * 3600000 ? 'soon' : 'calm' };
}
