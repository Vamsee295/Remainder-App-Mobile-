import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { Button, Chip, Sheet, Txt } from '@/components/kit';
import { formatDay, formatTime } from '@/components/task-row';
import { C, R, SH } from '@/constants/theme';
import { useTasks } from '@/hooks/use-tasks';
import { shareTaskText } from '@/services/share-format';
import { Task } from '@/types';

const UNDO_MS = 6000;

/**
 * Long-press menu for a task (Edit, Done, Tomorrow, Share, Delete) plus the "Deleted — Undo" bar.
 * Used by the Tasks and Calendar screens: put `elements` at the end of the screen.
 */
export function useTaskMenu(onEdit: (task: Task) => void) {
  const { toggleTask, deleteTask, moveToTomorrow, restoreTask } = useTasks();
  const [menuTask, setMenuTask] = useState<Task | null>(null);
  const [deleted, setDeleted] = useState<Task | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  /** Delete now, offer Undo for a few seconds. */
  const remove = (task: Task) => {
    deleteTask(task.id);
    setDeleted(task);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDeleted(null), UNDO_MS);
  };

  const openMenu = (task: Task) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMenuTask(task);
  };

  /** Close the menu, then run the action. */
  const act = (fn: (t: Task) => void) => () => {
    const t = menuTask;
    setMenuTask(null);
    if (t) fn(t);
  };

  const t = menuTask;
  const elements = (
    <>
      <Sheet visible={!!t} title={t ? (t.title.length > 26 ? `${t.title.slice(0, 25)}…` : t.title) : ''} onClose={() => setMenuTask(null)}>
        {t ? (
          <View style={styles.menu}>
            <Txt v="label">{`${formatTime(new Date(t.dateTime))} · ${formatDay(new Date(t.dateTime))}`}</Txt>
            <Button label="Edit name, date, time…" kind="secondary" onPress={act(onEdit)} />
            <Button label={t.completed ? 'Mark not done' : 'Mark done'} kind="secondary" onPress={act((x) => toggleTask(x.id))} />
            {!t.completed ? <Button label="Move to tomorrow" kind="secondary" onPress={act((x) => moveToTomorrow(x.id))} /> : null}
            <Button label="Share" kind="secondary" onPress={act((x) => Share.share({ message: shareTaskText(x) }))} />
            <Button label="Delete task" style={styles.delete} onPress={act(remove)} />
          </View>
        ) : null}
      </Sheet>

      {deleted ? (
        <View style={styles.undo} accessibilityLiveRegion="polite">
          <Txt v="mono" color={C.paper} numberOfLines={1} style={styles.flex}>{`Deleted "${deleted.title}"`}</Txt>
          <Chip
            label="Undo"
            active
            onPress={() => {
              restoreTask(deleted);
              setDeleted(null);
            }}
          />
        </View>
      ) : null}
    </>
  );

  return { openMenu, remove, elements };
}

const styles = StyleSheet.create({
  menu: { gap: 12, paddingBottom: 8, paddingRight: 4 },
  delete: { backgroundColor: C.accentD },
  flex: { flex: 1 },
  // Sits above the tab bar, left of the + button.
  undo: {
    position: 'absolute',
    left: 20,
    right: 96,
    bottom: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.ink,
    borderRadius: R.btn,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 8,
    boxShadow: SH.btn,
  },
});
