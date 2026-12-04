import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, Field, FieldLabel, IconButton, Screen, ScreenHeader, SectionHeader, Stamp, Txt } from '@/components/kit';
import { BW, C, R } from '@/constants/theme';
import { addDrink, glassPerReminder, loadWater, onWaterChange, savePlan, setReminders, todayOf, totalOf, undoDrink, WaterState } from '@/services/water';
import { Activity, Climate, clock, dailyGoal, dayKey, expectedBy, Profile, reminderTimes, streak, waterDayStart } from '@/services/water-plan';

const STEPS = 6;
const DEFAULT_PROFILE: Profile = { weightKg: 65, activity: 'moderate', climate: 'mild', wake: 7 * 60, sleep: 23 * 60, cupMl: 250 };

export default function WaterScreen() {
  const [water, setWater] = useState<WaterState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [setup, setSetup] = useState(false); // showing the questions (first time, or "Edit plan")

  const refresh = useCallback(() => {
    loadWater().then((w) => {
      setWater(w);
      setLoaded(true);
    });
  }, []);
  useFocusEffect(refresh);
  useEffect(() => onWaterChange(refresh), [refresh]);

  if (!loaded) return <Screen />;
  if (!water || setup) {
    return (
      <Setup
        initial={water?.profile}
        initialGoal={water?.goalMl}
        onCancel={water ? () => setSetup(false) : undefined}
        onDone={(w) => {
          setWater(w);
          setSetup(false);
        }}
      />
    );
  }
  return <Today water={water} onEdit={() => setSetup(true)} />;
}

/* ---------------- Setup: one question at a time, then the plan ---------------- */

function Setup({ initial, initialGoal, onDone, onCancel }: { initial?: Profile; initialGoal?: number; onDone: (w: WaterState) => void; onCancel?: () => void }) {
  const [p, setP] = useState<Profile>(initial ?? DEFAULT_PROFILE);
  const [step, setStep] = useState(1);
  const [unit, setUnit] = useState<'kg' | 'lb'>('kg');
  const [weightText, setWeightText] = useState(String(initial?.weightKg ?? DEFAULT_PROFILE.weightKg));
  const [goal, setGoal] = useState<number | null>(initialGoal ?? null); // null = use the suggested goal
  const [saving, setSaving] = useState(false);

  const set = (change: Partial<Profile>) => setP({ ...p, ...change });
  const typedKg = Number(weightText) * (unit === 'lb' ? 0.4536 : 1);
  const weightOk = typedKg >= 25 && typedKg <= 250;
  const suggested = dailyGoal(p);
  const finalGoal = goal ?? suggested;
  const times = reminderTimes(finalGoal, p);
  const perGlass = Math.round(finalGoal / times.length / 10) * 10;

  const next = () => {
    if (step === 1) set({ weightKg: Math.round(typedKg) });
    setStep(step + 1);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ScreenHeader
          eyebrow={step <= STEPS ? `Water plan / Step ${step} of ${STEPS}` : 'Water plan / Ready'}
          hand={step <= STEPS ? 'a few quick questions' : 'made for you'}
          title="Your"
          mark={step <= STEPS ? 'Habits.' : 'Plan.'}
          right={onCancel ? <IconButton icon="close-sharp" label="Cancel" onPress={onCancel} /> : null}
        />
        {step <= STEPS ? (
          <View style={styles.progress}>
            <View style={[styles.progressFill, { width: `${(step / STEPS) * 100}%` }]} />
          </View>
        ) : null}

        {step === 1 ? (
          <Question title="How much do you weigh?" why="Your body weight sets most of your daily need.">
            <View style={styles.row}>
              <Field
                value={weightText}
                onChangeText={(v) => setWeightText(v.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                maxLength={5}
                accessibilityLabel={`Weight in ${unit}`}
                style={styles.weight}
              />
              <Chip label="kg" active={unit === 'kg'} color={C.ink} onPress={() => setUnit('kg')} />
              <Chip label="lb" active={unit === 'lb'} color={C.ink} onPress={() => setUnit('lb')} />
            </View>
            {!weightOk && weightText ? <Txt v="label" color={C.accentD}>Enter a weight between 25 and 250 kg.</Txt> : null}
          </Question>
        ) : null}

        {step === 2 ? (
          <Question title="How active are you?" why="Moving and sweating uses up water.">
            <Choice<Activity> value={p.activity} onPick={(activity) => set({ activity })} options={[
              { value: 'low', label: 'Mostly sitting', note: 'Desk work, little exercise' },
              { value: 'moderate', label: 'Some exercise', note: 'Walks, gym a few times a week' },
              { value: 'high', label: 'Very active', note: 'Sport, physical work, sweat daily' },
            ]} />
          </Question>
        ) : null}

        {step === 3 ? (
          <Question title="What's the weather like?" why="Heat and humidity mean you lose more water.">
            <Choice<Climate> value={p.climate} onPick={(climate) => set({ climate })} options={[
              { value: 'mild', label: 'Mild or cool', note: 'Comfortable most days' },
              { value: 'hot', label: 'Hot or humid', note: 'Summer, or a warm place' },
            ]} />
          </Question>
        ) : null}

        {step === 4 ? (
          <Question title="When do you wake up?" why="Reminders start 30 minutes after you wake.">
            <TimePick value={p.wake} presets={[6 * 60, 7 * 60, 8 * 60, 9 * 60]} onChange={(wake) => set({ wake })} />
          </Question>
        ) : null}

        {step === 5 ? (
          <Question title="When do you go to bed?" why="Reminders stop an hour before bed, so you're not up at night.">
            <TimePick value={p.sleep} presets={[22 * 60, 23 * 60, 0, 60]} onChange={(sleep) => set({ sleep })} />
          </Question>
        ) : null}

        {step === 6 ? (
          <Question title="What do you usually drink from?" why="Each reminder is about one of these.">
            <View style={styles.wrap}>
              {[
                { ml: 150, label: 'Small cup · 150 ml' },
                { ml: 250, label: 'Glass · 250 ml' },
                { ml: 350, label: 'Mug · 350 ml' },
                { ml: 500, label: 'Bottle · 500 ml' },
              ].map((c) => (
                <Chip key={c.ml} label={c.label} active={p.cupMl === c.ml} color={C.teal} onPress={() => set({ cupMl: c.ml })} />
              ))}
            </View>
          </Question>
        ) : null}

        {step > STEPS ? (
          <>
            <Card style={styles.planCard}>
              <Txt v="label" color={C.mint}>Your daily goal</Txt>
              <View style={styles.goalRow}>
                <IconButton icon="remove-sharp" label="100 ml less" onPress={() => setGoal(Math.max(1000, finalGoal - 100))} />
                <Txt v="display" color={C.paper} style={styles.goalText}>{`${(finalGoal / 1000).toFixed(1)} L`}</Txt>
                <IconButton icon="add-sharp" label="100 ml more" onPress={() => setGoal(Math.min(6000, finalGoal + 100))} />
              </View>
              <Txt v="mono" color={C.paper}>
                {goal !== null && goal !== suggested ? `> Your own goal (suggested ${(suggested / 1000).toFixed(1)} L)` : `> ${p.weightKg} kg × 33 ml, plus activity and weather`}
              </Txt>
            </Card>
            <SectionHeader eyebrow="Reminders" title={`${times.length} a day`} />
            <Txt style={styles.why}>{`About ${perGlass} ml each, from ${clock(times[0])} to ${clock(times[times.length - 1])}. Tap "Drank it" on a reminder to log it.`}</Txt>
            <View style={styles.wrap}>
              {times.map((t) => (
                <View key={t} style={styles.timeTag}>
                  <Txt v="mono">{clock(t)}</Txt>
                </View>
              ))}
            </View>
            <Txt v="mono" style={styles.hint}>{'> A guide, not medical advice. Ask a doctor if you have a heart or kidney condition.'}</Txt>
          </>
        ) : null}

        <View style={styles.nav}>
          {step > 1 ? <Button label="Back" kind="secondary" style={styles.flex} onPress={() => setStep(step - 1)} /> : null}
          {step <= STEPS ? (
            <Button label="Next" arrow style={styles.flex} disabled={step === 1 && !weightOk} onPress={next} />
          ) : (
            <Button
              label={saving ? 'Setting reminders…' : initial ? 'Save plan' : 'Start my plan'}
              arrow
              style={styles.flex}
              disabled={saving}
              onPress={async () => {
                setSaving(true);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                onDone(await savePlan(p, finalGoal, true));
              }}
            />
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

function Question({ title, why, children }: { title: string; why: string; children: React.ReactNode }) {
  return (
    <View style={styles.question}>
      <Txt v="title">{title}</Txt>
      <Txt style={styles.why}>{why}</Txt>
      <View style={styles.answer}>{children}</View>
    </View>
  );
}

function Choice<T extends string>({ value, options, onPick }: { value: T; options: { value: T; label: string; note: string }[]; onPick: (v: T) => void }) {
  return (
    <View style={styles.choices}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onPick(o.value)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
            <Card style={[styles.choice, on && styles.choiceOn]}>
              <Txt v="cond" color={on ? C.paper : C.ink}>{o.label}</Txt>
              <Txt v="mono" color={on ? C.paper : C.mute} style={styles.choiceNote}>{o.note}</Txt>
            </Card>
          </Pressable>
        );
      })}
    </View>
  );
}

function TimePick({ value, presets, onChange }: { value: number; presets: number[]; onChange: (min: number) => void }) {
  const shift = (d: number) => onChange((value + d + 1440) % 1440);
  return (
    <>
      <View style={styles.timeBig}>
        <IconButton icon="remove-sharp" label="30 minutes earlier" onPress={() => shift(-30)} />
        <Txt v="hero" accessibilityLiveRegion="polite">{clock(value)}</Txt>
        <IconButton icon="add-sharp" label="30 minutes later" onPress={() => shift(30)} />
      </View>
      <View style={styles.wrap}>
        {presets.map((m) => (
          <Chip key={m} label={clock(m)} active={value === m} color={C.teal} onPress={() => onChange(m)} />
        ))}
      </View>
    </>
  );
}

/* ---------------- Today: progress, quick add, schedule, history ---------------- */

function Today({ water, onEdit }: { water: WaterState; onEdit: () => void }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  const { profile, goalMl } = water;
  const today = todayOf(water, now);
  const dayStart = waterDayStart(now, profile); // a night owl's day may still be "yesterday" at 12:30 AM
  const total = totalOf(today);
  const pct = Math.min(100, Math.round((total / goalMl) * 100));
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const pace = expectedBy(nowMin, goalMl, profile);
  const times = reminderTimes(goalMl, profile);
  const glass = glassPerReminder(water);
  const laterToday = times.find((t) => t > nowMin);
  const next = water.remindersOn ? (laterToday ?? times[0]) : null;
  const nextLabel = next === null ? '' : `Next reminder ${laterToday === undefined ? 'tomorrow ' : ''}${clock(next)}`;
  const totals = Object.fromEntries(Object.entries(water.log).map(([k, d]) => [k, totalOf(d)]));
  const days = streak(totals, goalMl, dayStart);

  const status =
    total >= goalMl ? 'Goal reached. Nice work.' : total >= pace ? 'On track. Keep sipping.' : `Behind by ${Math.round((pace - total) / 10) * 10} ml. Have a glass.`;

  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(dayStart);
    d.setDate(d.getDate() - (6 - i));
    return { label: d.toLocaleDateString('en-US', { weekday: 'narrow' }), ml: totals[dayKey(d)] ?? 0, today: i === 6 };
  });
  const weekMax = Math.max(goalMl, ...week.map((w) => w.ml));

  const drink = (ml: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    addDrink(ml);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          eyebrow="Remainder / Water"
          hand={total >= goalMl ? 'goal done for today' : `${pct}% of today's goal`}
          title="Drink"
          mark="Water."
          right={
            <View style={styles.headRight}>
              {days ? <Stamp label={`${days} day streak`} bg={C.mint} /> : null}
              <IconButton icon="settings-sharp" label="Edit water plan" onPress={onEdit} />
            </View>
          }
        />

        {/* The glass: fills with today's water. */}
        <Card style={styles.gaugeCard}>
          <View style={styles.glass} accessibilityLabel={`${total} of ${goalMl} millilitres, ${pct} percent`}>
            <View style={[styles.water, { height: `${pct}%` }]} />
            <View style={[styles.paceMark, { bottom: `${Math.min(100, (pace / goalMl) * 100)}%` }]} />
          </View>
          <View style={styles.flex}>
            <Txt v="display" style={styles.total}>{total.toLocaleString()}</Txt>
            <Txt v="mono" color={C.mute}>{`of ${goalMl.toLocaleString()} ml`}</Txt>
            <Txt v="cond" color={total >= goalMl ? C.teal : total >= pace ? C.teal : C.accentD} style={styles.status}>{status}</Txt>
            {next !== null && total < goalMl ? <Txt v="label">{nextLabel}</Txt> : null}
            {total >= goalMl && water.remindersOn ? <Txt v="label">No more reminders today</Txt> : null}
          </View>
        </Card>

        <FieldLabel>I just drank</FieldLabel>
        <View style={styles.wrap}>
          {[...new Set([glass, 150, 250, 350, 500])].sort((a, b) => a - b).map((ml) => (
            <Chip key={ml} label={`+${ml} ml`} active={ml === glass} color={C.teal} onPress={() => drink(ml)} />
          ))}
        </View>
        {today.length ? <Chip label="Undo last" color={C.ink} style={styles.undo} onPress={undoDrink} /> : null}

        <SectionHeader eyebrow="Today" title="Reminders" count={times.length} />
        <View style={styles.wrap}>
          {times.map((t, i) => {
            const done = total >= glass * (i + 1); // glasses drunk cover this reminder
            const isNext = t === next && !done;
            return (
              <View key={t} style={[styles.timeTag, done && styles.timeDone, isNext && styles.timeNext]}>
                <Txt v="mono" color={done || isNext ? C.paper : C.ink}>{`${done ? '✓ ' : ''}${clock(t)}`}</Txt>
              </View>
            );
          })}
        </View>
        <View style={[styles.wrap, styles.toggle]}>
          <Chip label="Reminders on" active={water.remindersOn} color={C.teal} onPress={() => setReminders(true)} />
          <Chip label="Off" active={!water.remindersOn} color={C.ink} onPress={() => setReminders(false)} />
        </View>

        {today.length ? (
          <>
            <SectionHeader eyebrow="Log" title="Today's sips" count={today.length} />
            {[...today].reverse().map((d) => (
              <View key={d.t} style={styles.logRow}>
                <Txt v="mono">{new Date(d.t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</Txt>
                <View style={styles.leader} />
                <Txt v="cond">{`${d.ml} ml`}</Txt>
              </View>
            ))}
          </>
        ) : null}

        <SectionHeader eyebrow="Last 7 days" title="This week" />
        <Card style={styles.weekCard}>
          <View style={styles.bars}>
            {week.map((w, i) => (
              <View key={i} style={styles.barCol}>
                <View style={styles.barTrack}>
                  <View style={[styles.goalLine, { bottom: `${(goalMl / weekMax) * 100}%` }]} />
                  <View style={[styles.bar, { height: `${(w.ml / weekMax) * 100}%`, backgroundColor: w.ml >= goalMl ? C.teal : C.mint }]} />
                </View>
                <Txt v="label" color={w.today ? C.accent : C.mute}>{w.label}</Txt>
              </View>
            ))}
          </View>
          <Txt v="mono" style={styles.hint}>{`> Dashed line = your ${(goalMl / 1000).toFixed(1)} L goal`}</Txt>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingRight: 26, paddingBottom: 48 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingRight: 4, paddingBottom: 4 },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progress: { height: 8, borderRadius: 4, backgroundColor: C.paper2, overflow: 'hidden', marginBottom: 22 },
  progressFill: { height: '100%', backgroundColor: C.accent },
  question: { gap: 6 },
  answer: { marginTop: 18, gap: 12 },
  why: { fontSize: 14, lineHeight: 20 },
  hint: { fontSize: 12, color: C.mute, marginTop: 10 },
  weight: { width: 120, fontSize: 22 },
  choices: { gap: 12 },
  choice: { padding: 16, gap: 4 },
  choiceOn: { backgroundColor: C.teal },
  choiceNote: { fontSize: 12 },
  timeBig: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, marginBottom: 6 },
  planCard: { backgroundColor: C.night, gap: 8, marginTop: 4 },
  goalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  goalText: { flex: 1, textAlign: 'center' },
  timeTag: { borderWidth: BW, borderColor: C.ink, borderRadius: R.chip, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: C.card },
  timeDone: { backgroundColor: C.teal },
  timeNext: { backgroundColor: C.accent },
  nav: { flexDirection: 'row', gap: 14, marginTop: 30 },
  gaugeCard: { flexDirection: 'row', alignItems: 'center', gap: 20, padding: 18 },
  glass: {
    width: 74,
    height: 150,
    borderWidth: BW,
    borderColor: C.ink,
    borderTopWidth: 0,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    backgroundColor: C.paper,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  water: { backgroundColor: C.mint, borderTopWidth: BW, borderColor: C.teal },
  paceMark: { position: 'absolute', left: 0, right: 0, height: 0, borderTopWidth: 2, borderStyle: 'dashed', borderColor: C.accent },
  total: { fontSize: 46, lineHeight: 52 },
  status: { marginTop: 8, marginBottom: 4 },
  undo: { alignSelf: 'flex-start', marginTop: 6, minHeight: 38 },
  toggle: { marginTop: 12 },
  logRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, paddingVertical: 6 },
  leader: { flex: 1, borderBottomWidth: 1.5, borderStyle: 'dotted', borderColor: C.mute },
  weekCard: { padding: 16 },
  bars: { flexDirection: 'row', justifyContent: 'space-between', height: 130, gap: 8 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 4, borderWidth: 1.5, borderColor: C.ink, minHeight: 2 },
  goalLine: { position: 'absolute', left: -4, right: -4, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: C.ink },
});
