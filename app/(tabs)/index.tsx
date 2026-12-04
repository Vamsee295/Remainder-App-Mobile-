import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, View } from 'react-native';

import { Card, Chip, Empty, Fab, Field, IconButton, PromptInput, Screen, ScreenHeader, SectionHeader, Segmented, Stamp, Txt } from '@/components/kit';
import { useTaskMenu } from '@/components/task-menu';
import { TaskRow } from '@/components/task-row';
import { TaskSheet } from '@/components/task-sheet';
import { CATEGORIES } from '@/constants/categories';
import { BW, C, R, SH } from '@/constants/theme';
import { useHealth } from '@/hooks/use-health';
import { useTasks } from '@/hooks/use-tasks';
import { loadSettings } from '@/services/app-settings';
import { parseQuickAdd } from '@/services/quick-add';
import { canListen, listen } from '@/services/voice';
import { Task, TaskCategory, TaskFilter } from '@/types';

const FILTERS: { value: TaskFilter; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Done' },
  { value: 'all', label: 'All' },
];

const EMPTY: Record<TaskFilter, { title: string; hint: string }> = {
  active: { title: 'Nothing queued', hint: 'type a task above, or tap +' },
  completed: { title: 'Nothing done yet', hint: 'finished tasks land here' },
  all: { title: 'No tasks yet', hint: 'type a task above, or tap +' },
};

/** Split tasks into Late / Today / Tomorrow / This week / Later, each sorted by time. */
function groupByDay(tasks: Task[]) {
  const day0 = new Date();
  day0.setHours(0, 0, 0, 0);
  const dayAt = (n: number) => new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + n).getTime();
  const now = Date.now();

  const groups: Record<string, Task[]> = { Late: [], Today: [], Tomorrow: [], 'This week': [], Later: [] };
  for (const task of [...tasks].sort((a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime())) {
    const t = new Date(task.dateTime).getTime();
    if (t < now && !task.completed) groups.Late.push(task);
    else if (t < dayAt(1)) groups.Today.push(task);
    else if (t < dayAt(2)) groups.Tomorrow.push(task);
    else if (t < dayAt(7)) groups['This week'].push(task);
    else groups.Later.push(task);
  }
  return Object.entries(groups)
    .filter(([, data]) => data.length)
    .map(([title, data]) => ({ title, data }));
}

export default function TasksScreen() {
  const { tasks, reload, saveTask, toggleTask, snoozeTask, moveToTomorrow, moveOverdueToToday } = useTasks();
  const [filter, setFilter] = useState<TaskFilter>('active');
  const [category, setCategory] = useState<TaskCategory | 'all'>('all');
  const [quick, setQuick] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const { problems } = useHealth();

  const edit = (task: Task) => {
    setEditing(task);
    setSheetOpen(true);
  };
  // Long-press menu (edit, done, tomorrow, share, delete) and the Undo bar after a delete.
  const { openMenu, remove, elements: menu } = useTaskMenu(edit);

  // The widget's + opens remainderapp:///?new=1: go straight to a new task.
  const params = useLocalSearchParams<{ new?: string }>();
  useEffect(() => {
    if (params.new) {
      setEditing(null);
      setSheetOpen(true);
      router.setParams({ new: undefined });
    }
  }, [params.new]);

  const active = tasks.filter((t) => !t.completed);
  const dueToday = active.filter((t) => new Date(t.dateTime).toDateString() === new Date().toDateString()).length;

  // Searching looks through every task, done or not, by title, notes and checklist steps.
  const q = query.trim().toLowerCase();
  const shown = q
    ? tasks.filter((t) => [t.title, t.description, ...(t.subTasks ?? []).map((s) => s.text)].some((s) => s?.toLowerCase().includes(q)))
    : tasks
        .filter((t) => (filter === 'all' ? true : filter === 'active' ? !t.completed : t.completed))
        .filter((t) => category === 'all' || (t.category ?? 'other') === category);
  const sections = groupByDay(shown);

  const submitQuick = async () => {
    // A pasted shared reminder: keep its first line, drop the 🔔.
    const line = quick.split('\n')[0].replace(/^🔔\s*/u, '');
    const { title, when, recurrence, repeatDays } = parseQuickAdd(line);
    if (!title) return;
    const { defaultRing } = await loadSettings();
    saveTask({ title, date: when, time: when, category: 'other', priority: 'low', recurrence, repeatDays, enableAlarm: defaultRing });
    setQuick('');
  };

  const header = (
    <View>
      <ScreenHeader
        eyebrow="Remainder / Tasks"
        hand={dueToday ? `hi — ${dueToday} ${dueToday === 1 ? 'thing' : 'things'} due today` : 'hi — nothing due today'}
        title="Get it"
        mark="Done."
        right={
          <View style={styles.headRight}>
            {active.length ? <Stamp label={`${active.length} open`} /> : null}
            <IconButton
              icon={searching ? 'close-sharp' : 'search-sharp'}
              label={searching ? 'Close search' : 'Search tasks'}
              onPress={() => {
                setSearching(!searching);
                setQuery('');
              }}
            />
            <IconButton icon="settings-sharp" label="Settings, phone setup and backup" onPress={() => router.push('/settings')} />
          </View>
        }
      />

      {problems.length ? (
        <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Reminders may not ring. Open phone setup.">
          <Card style={styles.warn}>
            <Txt v="cond" color={C.paper}>! Reminders may not ring</Txt>
            <Txt v="mono" color={C.paper} style={styles.warnText}>
              {`> ${problems.length} phone setting${problems.length > 1 ? 's' : ''} to fix. Tap to open setup.`}
            </Txt>
          </Card>
        </Pressable>
      ) : null}

      {searching ? (
        <Field
          value={query}
          onChangeText={setQuery}
          placeholder="Search titles, notes, steps"
          autoFocus
          returnKeyType="search"
          accessibilityLabel="Search tasks"
        />
      ) : (
        <>
          <PromptInput
            value={quick}
            onChangeText={setQuick}
            onSubmitEditing={submitQuick}
            placeholder="call mom friday 6pm"
            returnKeyType="done"
            accessibilityLabel="Quick add a task. Type a title and a time, then press enter."
            right={
              <View style={styles.quickActions}>
                {canListen ? (
                  <IconButton
                    icon="mic-sharp"
                    label="Say a task"
                    color={C.accent}
                    onPress={() =>
                      listen('Say a task, like "call mom friday at 6 pm"')
                        .then((said) => said && setQuick(said)) // fills the box so you can check it, then send
                        .catch((e) => Alert.alert('Voice typing', e instanceof Error ? e.message : 'Not available.'))
                    }
                  />
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add task"
                  accessibilityState={{ disabled: !quick.trim() }}
                  disabled={!quick.trim()}
                  onPress={submitQuick}
                  hitSlop={6}
                  style={({ pressed }) => [styles.send, !quick.trim() && styles.sendOff, pressed && styles.sendPressed]}>
                  <Ionicons name="arrow-forward-sharp" size={20} color={C.paper} />
                </Pressable>
              </View>
            }
          />

          <Segmented options={FILTERS} value={filter} onChange={setFilter} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.categories}>
            <Chip label="All types" active={category === 'all'} color={C.ink} onPress={() => setCategory('all')} />
            {CATEGORIES.map((c) => (
              <Chip key={c.value} label={c.label} active={category === c.value} color={C.ink} onPress={() => setCategory(c.value)} />
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );

  return (
    <Screen>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        ListEmptyComponent={
          q ? (
            <Empty title="No match" hint={`nothing has "${query.trim()}" in it`} />
          ) : searching ? (
            <Empty title="Search" hint="type a word from a title, note or step" />
          ) : category !== 'all' && tasks.length ? (
            <Empty title={`Nothing in ${CATEGORIES.find((c) => c.value === category)?.label}`} hint="pick another type, or All types" />
          ) : (
            <Empty {...EMPTY[filter]} />
          )
        }
        renderSectionHeader={({ section }) => (
          <View>
            <SectionHeader title={section.title} count={section.data.length} />
            {section.title === 'Late' && section.data.length > 1 ? (
              <Chip label="Move all to today" color={C.accentD} style={styles.moveAll} onPress={moveOverdueToToday} />
            ) : null}
          </View>
        )}
        renderItem={({ item }) => (
          <TaskRow
            task={item}
            onToggle={toggleTask}
            onSnooze={snoozeTask}
            onTomorrow={moveToTomorrow}
            onLongPress={openMenu}
            onEdit={edit}
          />
        )}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={C.accent}
            colors={[C.accent]}
            onRefresh={async () => {
              setRefreshing(true);
              await reload();
              setRefreshing(false);
            }}
          />
        }
      />

      <Fab
        label="New task"
        onPress={() => {
          setEditing(null);
          setSheetOpen(true);
        }}
      />

      <TaskSheet
        visible={sheetOpen}
        task={editing}
        onCancel={() => setSheetOpen(false)}
        onDelete={() => {
          if (editing) remove(editing);
          setSheetOpen(false);
        }}
        onSave={(data) => {
          saveTask(data, editing);
          setSheetOpen(false);
        }}
      />
      {menu}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 20, paddingRight: 26, paddingBottom: 120 },
  bleed: { marginLeft: -20, marginRight: -26 },
  quickActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  send: { width: 40, height: 40, borderRadius: R.chip, backgroundColor: C.accent, borderWidth: BW, borderColor: C.ink, alignItems: 'center', justifyContent: 'center', boxShadow: SH.sm },
  sendOff: { backgroundColor: C.mute, boxShadow: 'none' },
  sendPressed: { boxShadow: SH.pressed, transform: [{ translateX: 2 }, { translateY: 2 }] },
  moveAll: { alignSelf: 'flex-start', marginBottom: 14, minHeight: 40 },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  warn: { backgroundColor: C.accentD, padding: 14, marginBottom: 16, gap: 4 },
  warnText: { fontSize: 12 },
  categories: { gap: 8, paddingTop: 12, paddingBottom: 6, paddingHorizontal: 20 },
});
