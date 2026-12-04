/**
 * One shared task store for every tab. Storage is the source of truth:
 * each action re-reads it, changes it, writes it, then refreshes state.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppState, NativeModules, Platform } from 'react-native';

import { AlarmService } from '@/services/alarm-service';
import { syncGeofences } from '@/services/geofence';
import { drankFromReminder } from '@/services/water';
import { NotificationService } from '@/services/notification-service';
import { RecurrenceService } from '@/services/recurrence-service';
import { ruleFor, snap } from '@/services/repeat-rules';
import { StorageService } from '@/services/storage-service';
import { Task, TaskFormData } from '@/types';

type TasksCtx = {
  tasks: Task[];
  reload: () => Promise<void>;
  saveTask: (data: TaskFormData, editing?: Task | null) => Promise<void>;
  toggleTask: (id: string) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  snoozeTask: (id: string, minutes?: number) => Promise<void>;
  restoreTasks: (tasks: Task[]) => Promise<void>;
  moveToTomorrow: (id: string) => Promise<void>;
  moveOverdueToToday: () => Promise<void>;
  restoreTask: (task: Task) => Promise<void>;
};

const Ctx = createContext<TasksCtx | null>(null);

const newId = () => Date.now().toString() + Math.random().toString(36).slice(2, 11);

async function schedule(task: Task) {
  const ids = await NotificationService.scheduleNotification(task);
  if (ids) task.notificationIds = ids;
}

async function cancel(task: Task) {
  if (task.notificationIds?.length) await NotificationService.cancelMultipleNotifications(task.notificationIds);
}

export function TasksProvider({ children }: { children: React.ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);

  const reload = async () => setTasks(await StorageService.loadTasks());

  /** Run an action, then always refresh from storage so the UI never drifts from what was saved. */
  const run = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      console.error('Task action failed:', error);
    }
    await reload();
  };

  const saveTask = (data: TaskFormData, editing?: Task | null) =>
    run(async () => {
      let when = new Date(data.date);
      when.setHours(data.time.getHours(), data.time.getMinutes(), 0, 0);
      // Picked days / monthly: remember the days, and start on the first day the rule fires.
      const repeatDays = data.recurrence === 'days' ? data.repeatDays : data.recurrence === 'monthDay' ? [when.getDate()] : undefined;      when = snap(when, ruleFor(data.recurrence, repeatDays, when));

      const createdAt = editing?.createdAt ?? new Date().toISOString();
      const task: Task = {
        ...(editing ?? { id: newId(), completed: false, createdAt }),
        title: data.title,
        description: data.description,
        dateTime: when.toISOString(),
        category: data.category,
        priority: data.priority,
        recurrence: data.recurrence,
        recurrenceInterval: data.recurrenceInterval,
        repeatDays,
        earlyMinutes: data.earlyMinutes || undefined,
        subTasks: data.subTasks?.length ? data.subTasks : undefined,
        place: data.place,
        alarmEnabled: data.enableAlarm !== false,
        deadlineDate: AlarmService.calculateDeadlineDate(createdAt, data.recurrence),
        isExpired: false,
        alarmSnoozedCount: 0,
      };

      if (editing) await cancel(editing);
      await schedule(task);

      if (editing) {
        await StorageService.updateTask(task);
      } else {
        await StorageService.addTask(task);
        await StorageService.addTaskSuggestion(task);
      }
    });

  const toggleTask = (id: string) =>
    run(async () => {
      const task = (await StorageService.loadTasks()).find((t) => t.id === id);
      if (!task) return;
      const updated: Task = { ...task, completed: !task.completed };

      if (updated.completed) {
        await cancel(task);
        // A finished recurring task spawns its next occurrence.
        if (RecurrenceService.isRecurringTask(task)) {
          const next = RecurrenceService.createNextOccurrence(task);
          if (next) {
            await schedule(next);
            await StorageService.addTask(next);
          }
        }
      } else {
        // Un-ticking a repeat: drop the next occurrence that ticking created, or there would be two.
        if (RecurrenceService.isRecurringTask(task)) {
          const series = task.recurrenceParentId || task.id;
          const spawned = (await StorageService.loadTasks()).filter(
            (t) => t.id !== task.id && !t.completed && (t.recurrenceParentId || t.id) === series && t.dateTime > task.dateTime,
          );
          for (const t of spawned) {
            await cancel(t);
            await StorageService.deleteTask(t.id);
          }
        }
        await schedule(updated);
      }
      await StorageService.updateTask(updated);
    });

  const deleteTask = (id: string) =>
    run(async () => {
      const task = (await StorageService.loadTasks()).find((t) => t.id === id);
      if (!task) return;
      await cancel(task);
      await StorageService.deleteTask(id);
    });

  const snoozeTask = (id: string, minutes = 5) =>
    run(async () => {
      const task = (await StorageService.loadTasks()).find((t) => t.id === id);
      if (!task || task.completed) return;
      const updated: Task = {
        ...task,
        dateTime: new Date(Date.now() + minutes * 60000).toISOString(),
        alarmSnoozedCount: (task.alarmSnoozedCount || 0) + 1,
      };
      await cancel(task);
      await schedule(updated);
      await StorageService.updateTask(updated);
    });

  /** Undo a delete: put the task back and set its reminder again. */
  const restoreTask = (task: Task) =>
    run(async () => {
      const back: Task = { ...task, notificationIds: undefined };
      if (!back.completed && new Date(back.dateTime).getTime() > Date.now()) await schedule(back);
      await StorageService.addTask(back);
    });

  /** Move tasks to new times and set their reminders again. */
  const moveTasks = (moves: { id: string; when: Date }[]) =>
    run(async () => {
      const all = await StorageService.loadTasks();
      for (const { id, when } of moves) {
        const task = all.find((t) => t.id === id);
        if (!task || task.completed) continue;
        await cancel(task);
        const moved: Task = { ...task, dateTime: when.toISOString(), isExpired: false };
        await schedule(moved);
        await StorageService.updateTask(moved);
      }
    });

  /** Swipe left: same time tomorrow (a late task goes to tomorrow at its time, not the day after its old date). */
  const moveToTomorrow = (id: string) => {
    const task = tasks.find((t) => t.id === id);
    if (!task) return Promise.resolve();
    const old = new Date(task.dateTime);
    const when = old.getTime() > Date.now() ? new Date(old) : new Date();
    when.setDate(when.getDate() + 1);
    when.setHours(old.getHours(), old.getMinutes(), 0, 0);
    return moveTasks([{ id, when }]);
  };

  /** "Move all to today": each late task keeps its clock time if that's still ahead today, otherwise the next full hour. */
  const moveOverdueToToday = () => {
    const now = new Date();
    const nextHour = new Date(now);
    nextHour.setHours(now.getHours() + 1, 0, 0, 0);
    const late = tasks.filter((t) => !t.completed && new Date(t.dateTime) < now);
    return moveTasks(
      late.map((t) => {
        const old = new Date(t.dateTime);
        const today = new Date(now);
        today.setHours(old.getHours(), old.getMinutes(), 0, 0);
        return { id: t.id, when: today > now ? today : nextHour };
      }),
    );
  };

  /** Replace every task with a restored backup: stop the old reminders, then set reminders for the restored ones. */
  const restoreTasks = (restored: Task[]) =>
    run(async () => {
      for (const task of await StorageService.loadTasks()) await cancel(task);
      for (const task of restored) {
        if (!task.completed && !task.isExpired && new Date(task.dateTime).getTime() > Date.now()) await schedule(task);
      }
      await StorageService.saveTasks(restored); // missed repeats roll forward on the next check
    });

  /** Apply Done / Snooze taps made on notifications or the alarm screen while the app was closed. */
  const applyNativeEvents = async () => {
    const events = await NotificationService.consumeNativeEvents();
    for (const event of events) {
      // "Drank it ✓" on a water reminder: log a glass.
      if (event.id.startsWith('water-')) {
        if (event.type === 'done') await drankFromReminder();
        continue;
      }
      const task = (await StorageService.loadTasks()).find((t) => t.id === event.id);
      if (!task || task.completed) continue;
      if (event.type === 'done') {
        await toggleTask(task.id); // completes it, stops its alarm, creates the next repeat
      } else if (event.type === 'snooze' && event.time) {
        // The phone already rescheduled it; just show the new time.
        await StorageService.updateTask({ ...task, dateTime: new Date(event.time).toISOString(), alarmSnoozedCount: (task.alarmSnoozedCount || 0) + 1 });
      }
    }
    if (events.length) await reload();
  };

  // Home-screen widget: send open tasks for the next two days (it picks "today" itself, so it rolls over at midnight).
  useEffect(() => {
    if (Platform.OS !== 'android' || !NativeModules.AlarmModule?.updateWidget) return;
    const horizon = Date.now() + 2 * 86400000;
    const items = tasks
      .filter((t) => !t.completed && !t.isExpired && new Date(t.dateTime).getTime() < horizon)
      .map((t) => ({ id: t.id, t: new Date(t.dateTime).getTime(), title: t.title }))
      .sort((a, b) => a.t - b.t);
    NativeModules.AlarmModule.updateWidget(JSON.stringify(items));
  }, [tasks]);

  // Place reminders: keep the phone watching exactly the open tasks that have a place.
  useEffect(() => {
    syncGeofences(tasks);
  }, [tasks]);

  useEffect(() => {
    reload();

    // Weekly / monthly alarms stop after their deadline: mark them expired.
    const checkExpired = async () => {
      try {
        await applyNativeEvents(); // first, so a snoozed repeat isn't treated as overdue below
        const expired = AlarmService.getExpiredTasks(await StorageService.loadTasks());
        if (expired.length) await StorageService.updateExpiredTasks(expired.map((t) => t.id));

        // A repeating task whose time (and its 10-min follow-ups) has passed moves to its next day,
        // so the list shows the next reminder instead of "Late", and its reminders get topped up.
        const stale = (await StorageService.loadTasks()).filter(
          (t) => RecurrenceService.isRecurringTask(t) && !t.completed && !t.isExpired && new Date(t.dateTime).getTime() < Date.now() - 15 * 60000,
        );
        for (const task of stale) {
          const next = RecurrenceService.getNextOccurrence(task);
          await cancel(task);
          if (!next || (task.deadlineDate && next > new Date(task.deadlineDate))) {
            await StorageService.updateTask({ ...task, isExpired: true });
            continue;
          }
          const moved: Task = { ...task, dateTime: next.toISOString(), alarmSnoozedCount: 0 };
          await schedule(moved);
          await StorageService.updateTask(moved);
        }
        if (expired.length || stale.length) await reload();
      } catch (error) {
        console.error('Error checking expired alarms:', error);
      }
    };
    checkExpired();
    const interval = setInterval(checkExpired, 5 * 60 * 1000);
    // Coming back to the app (e.g. after tapping Done on a notification) applies those taps at once.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkExpired();
    });

    return () => {
      clearInterval(interval);
      appState.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <Ctx.Provider value={{ tasks, reload, saveTask, toggleTask, deleteTask, snoozeTask, restoreTasks, moveToTomorrow, moveOverdueToToday, restoreTask }}>{children}</Ctx.Provider>;
}

export function useTasks() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTasks must be used inside TasksProvider');
  return ctx;
}
