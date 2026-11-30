package smart.trip;

import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Re-arms persisted Leave Alarms after a reboot — AlarmManager drops all alarms
 * across a restart, so without this a reminder set the night before would never
 * fire — and when the rider grants Alarms & reminders, so alarms set without
 * it switch to exact timing. Past-due entries are pruned rather than fired late.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(action)
                && !AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(action)) {
            return;
        }
        AlarmScheduler.restoreAll(ctx);
    }
}
