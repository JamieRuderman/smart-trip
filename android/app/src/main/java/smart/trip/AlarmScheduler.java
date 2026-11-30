package smart.trip;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** Schedules and cancels the wake-up alarm behind a Leave Alarm. */
final class AlarmScheduler {
    static final String ACTION_FIRE = "smart.trip.action.LEAVE_ALARM_FIRE";
    static final String EXTRA_ID = "leave_alarm_id";

    private AlarmScheduler() {}

    static void schedule(Context ctx, String id, long triggerAt, String title, String stop, String open) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) throw new IllegalStateException("AlarmManager unavailable");
        PendingIntent fire = firePendingIntent(ctx, id);
        if (canScheduleExact(ctx)) {
            Intent launch = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            PendingIntent show = PendingIntent.getActivity(
                ctx, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAt, show), fire);
        } else {
            // Without Alarms & reminders access the OS may deliver this late, by up
            // to about three quarters of the time left when it was set.
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, fire);
        }
        // Persist only once the alarm is actually set, so a failed schedule
        // leaves no orphan entry for boot-restore to resurrect.
        AlarmStore.put(ctx, id, triggerAt, title, stop, open);
    }

    /** Whether the alarm can ring at its exact time: Android 12+ gates that
     *  behind the rider's Alarms & reminders access. */
    static boolean canScheduleExact(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    /** Re-arms every stored alarm still ahead and prunes the rest. Android drops
     *  alarms on reboot and exact ones when Alarms & reminders is revoked. */
    static void restoreAll(Context ctx) {
        long now = System.currentTimeMillis();
        for (AlarmStore.Entry e : AlarmStore.all(ctx)) {
            if (e.triggerAt > now) {
                schedule(ctx, e.id, e.triggerAt, e.title, e.stop, e.open);
            } else {
                AlarmStore.remove(ctx, e.id);
            }
        }
    }

    static void cancel(Context ctx, String id) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(firePendingIntent(ctx, id));
        AlarmStore.remove(ctx, id);
    }

    /** Rebuildable broadcast intent — matching by component + action + request
     *  code (extras are ignored for equality) so cancel() finds the same one. */
    private static PendingIntent firePendingIntent(Context ctx, String id) {
        Intent i = new Intent(ctx, AlarmReceiver.class)
            .setAction(ACTION_FIRE)
            .putExtra(EXTRA_ID, id);
        return PendingIntent.getBroadcast(
            ctx, AlarmStore.requestCode(id), i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
