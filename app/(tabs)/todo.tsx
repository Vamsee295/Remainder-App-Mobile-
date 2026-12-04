import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import { FlatList, Keyboard, ScrollView, Share, StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Checkbox, Chip, Empty, Fab, Field, FieldLabel, IconButton, Screen, ScreenHeader, Sheet, Stamp, Txt } from '@/components/kit';
import { MonthGrid } from '@/components/month-grid';
import { C } from '@/constants/theme';
import { countdown, deadlineTime } from '@/services/countdown';
import { shareListText } from '@/services/share-format';
import { StorageService } from '@/services/storage-service';
import { TodoItem } from '@/types';

const newId = () => Date.now().toString() + Math.random().toString(36).slice(2, 11);

const DEADLINE_TIMES = [
  { label: 'End of day', h: 23, m: 59 },
  { label: '9 AM', h: 9, m: 0 },
  { label: '12 PM', h: 12, m: 0 },
  { label: '6 PM', h: 18, m: 0 },
];

const atTime = (day: Date, t: { h: number; m: number }) => {
  const d = new Date(day);
  d.setHours(t.h, t.m, 0, 0);
  return d;
};

/** Live countdown: "⏳ 2d 4h left" (teal), "3h left" (orange, under 3 hours), "Overdue 15m" (red). */
function DeadlineTimer({ deadline, now }: { deadline: string; now: number }) {
  const due = deadlineTime(deadline);
  const { text, urgency } = countdown(due, new Date(now));
  const colors = { calm: [C.teal, C.tealLight], soon: [C.ink, C.accentLight], late: [C.paper, C.accentD] }[urgency];
  const when = due.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return (
    <View style={styles.timer}>
      <Badge label={`⏳ ${text}`} color={colors[0]} bg={colors[1]} />
      <Txt v="label">{`${when} · ${due.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`}</Txt>
    </View>
  );
}

export default function TodoScreen() {
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [text, setText] = useState('');
  const [deadline, setDeadline] = useState<Date | undefined>();
  const [pickDate, setPickDate] = useState(false);
  const [error, setError] = useState('');

  const reload = () => StorageService.loadTodos().then(setTodos);
  /** Change storage, then refresh from it. */
  const run = (action: Promise<void>) => action.catch((e) => console.error('To-do action failed:', e)).then(reload);

  useEffect(() => {
    reload();
  }, []);

  // Ticks the deadline timers every 30 seconds.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const [deadlineAt, setDeadlineAt] = useState(DEADLINE_TIMES[0]);

  const open = () => {
    setText('');
    setDeadline(undefined);
    setDeadlineAt(DEADLINE_TIMES[0]);
    setPickDate(false);
    setError('');
    setSheetOpen(true);
  };

  const save = () => {
    if (!text.trim()) {
      setError('Write what you need to do.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    run(StorageService.addTodo({ id: newId(), text: text.trim(), completed: false, createdAt: new Date().toISOString(), deadline: deadline?.toISOString() }));
    setSheetOpen(false);
  };

  // Open items: soonest deadline first, then the ones without a deadline in the order they were added.
  const due = (t: TodoItem) => (t.deadline ? deadlineTime(t.deadline).getTime() : Infinity);
  const active = todos.filter((t) => !t.completed).sort((a, b) => due(a) - due(b));
  const sorted = [...active, ...todos.filter((t) => t.completed)];

  return (
    <Screen>
      <FlatList
        data={sorted}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <ScreenHeader
            eyebrow="Remainder / To-Do"
            hand="small stuff, no alarms"
            title="Quick"
            mark="List."
            right={
              <View style={styles.headRight}>
                {active.length ? <Stamp label={`${active.length} left`} /> : null}
                {todos.length ? (
                  <IconButton
                    icon="share-social-sharp"
                    label="Share this list"
                    onPress={() => Share.share({ message: shareListText('My to-do list', todos.map((t) => ({ text: t.text, done: t.completed }))) })}
                  />
                ) : null}
              </View>
            }
          />
        }
        ListEmptyComponent={<Empty title="List is clear" hint="tap + to add the first item" />}
        renderItem={({ item, index }) => (
          <View style={styles.row}>
            <Txt v="title" color={item.completed ? C.mute : C.accent} style={styles.num}>
              {String(index + 1).padStart(2, '0')}
            </Txt>
            <Checkbox
              checked={item.completed}
              label={`Mark ${item.text} ${item.completed ? 'not done' : 'done'}`}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                run(StorageService.updateTodo({ ...item, completed: !item.completed }));
              }}
            />
            <View style={styles.body}>
              <Txt v="bodyBold" style={item.completed && styles.struck}>
                {item.text}
              </Txt>
              {item.deadline && !item.completed ? <DeadlineTimer deadline={item.deadline} now={now} /> : null}
            </View>
            <IconButton icon="trash-sharp" label={`Delete ${item.text}`} color={C.accentD} onPress={() => run(StorageService.deleteTodo(item.id))} />
          </View>
        )}
      />

      <Fab label="New to-do" onPress={open} />

      <Sheet
        visible={sheetOpen}
        title="New to-do"
        onClose={() => setSheetOpen(false)}
        footer={
          <>
            <Button label="Cancel" kind="secondary" style={styles.flex} onPress={() => setSheetOpen(false)} />
            <Button label="Add" arrow style={styles.flex} onPress={save} />
          </>
        }>
        <ScrollView style={styles.shrink} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <FieldLabel>What needs doing?</FieldLabel>
        <Field
          value={text}
          onChangeText={(v) => {
            setText(v);
            setError('');
          }}
          onSubmitEditing={save}
          placeholder="Buy printer paper"
          maxLength={200}
          autoFocus
          accessibilityLabel="To-do text"
          style={error ? { borderColor: C.accentD } : null}
        />
        {error ? <Txt v="label" color={C.accentD} style={styles.error}>{error}</Txt> : null}

        <FieldLabel>Deadline</FieldLabel>
        <View style={styles.deadlineRow}>
          <Chip
            label={deadline ? deadline.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : 'No deadline'}
            active={pickDate}
            onPress={() => {
              Keyboard.dismiss(); // room for the calendar
              setPickDate(!pickDate);
            }}
          />
          {deadline ? <IconButton icon="close-sharp" label="Remove deadline" onPress={() => setDeadline(undefined)} /> : null}
        </View>
        {pickDate ? (
          <Card style={styles.picker}>
            <MonthGrid selected={deadline ?? new Date()} minDate={new Date()} onSelect={(d) => setDeadline(atTime(d, deadlineAt))} />
          </Card>
        ) : null}
        {deadline ? (
          <>
            <FieldLabel>Due by</FieldLabel>
            <View style={styles.deadlineRow}>
              {DEADLINE_TIMES.map((t) => (
                <Chip
                  key={t.label}
                  label={t.label}
                  active={deadlineAt.label === t.label}
                  color={C.teal}
                  onPress={() => {
                    setDeadlineAt(t);
                    setDeadline(atTime(deadline, t));
                  }}
                />
              ))}
            </View>
            <Txt v="mono" style={styles.hint}>{`> Shows a live countdown: ${countdown(deadline).text}.`}</Txt>
          </>
        ) : null}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  hint: { fontSize: 12, color: C.mute, marginTop: 8 },
  list: { padding: 20, paddingBottom: 110 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1.5, borderStyle: 'dashed', borderColor: C.line },
  num: { width: 34 },
  body: { flex: 1, gap: 6 },
  struck: { textDecorationLine: 'line-through', color: C.mute },
  error: { marginTop: 6, letterSpacing: 0.5 },
  deadlineRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 4 },
  picker: { marginTop: 14, marginRight: 6, marginBottom: 6 },
});
