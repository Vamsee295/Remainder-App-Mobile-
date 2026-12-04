package com.vamsee05.remainderapp;

import android.content.Context;
import android.content.SharedPreferences;

import java.text.NumberFormat;

/**
 * Today's water progress, kept on the native side so reminders can show it, "Drank it ✓" can add to it,
 * and reminders can go quiet once the goal is met — all with the app closed.
 * The app is the source of truth: it sends its numbers after every change (AlarmModule.setWaterStatus).
 */
final class WaterStatus {
    private static final String PREFS = "WaterStatus";
    private static final long DAY_MS = 24L * 60 * 60 * 1000;

    final int total;
    final int goal;
    final int glass;

    private WaterStatus(int total, int goal, int glass) {
        this.total = total;
        this.goal = goal;
        this.glass = glass;
    }

    boolean goalMet() {
        return goal > 0 && total >= goal;
    }

    int percent() {
        return goal <= 0 ? 0 : Math.min(100, Math.round(total * 100f / goal));
    }

    /** "1,250 of 2,650 ml (47%)" */
    String line() {
        NumberFormat n = NumberFormat.getIntegerInstance();
        return n.format(total) + " of " + n.format(goal) + " ml (" + percent() + "%)";
    }

    static void save(Context context, long dayStart, long dayEnd, int total, int goal, int glass) {
        prefs(context).edit().putLong("start", dayStart).putLong("end", dayEnd)
            .putInt("total", total).putInt("goal", goal).putInt("glass", glass).commit();
        TodayWidget.refresh(context); // the widget shows today's water
    }

    /** Current status; a new water day starts at zero. */
    static WaterStatus now(Context context) {
        rollOver(context);
        SharedPreferences p = prefs(context);
        return new WaterStatus(p.getInt("total", 0), p.getInt("goal", 0), p.getInt("glass", 250));
    }

    /** "Drank it ✓": add one reminder's glass and return the new status. */
    static WaterStatus addGlass(Context context) {
        WaterStatus s = now(context);
        prefs(context).edit().putInt("total", s.total + s.glass).commit(); // commit: the process may end right after
        TodayWidget.refresh(context);
        return now(context);
    }

    /** Past the end of the stored day: move to the current day with nothing drunk yet. */
    private static void rollOver(Context context) {
        SharedPreferences p = prefs(context);
        long end = p.getLong("end", 0);
        long now = System.currentTimeMillis();
        if (end == 0 || now < end) return;
        long start = end;
        while (now >= start + DAY_MS) start += DAY_MS;
        p.edit().putLong("start", start).putLong("end", start + DAY_MS).putInt("total", 0).commit();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
