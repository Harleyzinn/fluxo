package com.fluxo.music.mobile;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayDeque;
import java.util.Set;

final class AudioDiagnostics {
    private static final ArrayDeque<JSONObject> events = new ArrayDeque<>();
    private static final Handler handler = new Handler(Looper.getMainLooper());
    private static final Set<String> fields = Set.of("reason", "result", "token", "state", "playing", "playWhenReady", "count", "milliseconds", "change", "requests", "releases", "index", "importance");
    private static Context context;
    private static boolean enabled, scheduled;
    static synchronized void init(Context value) {
        if (context != null) return;
        context = value.getApplicationContext(); enabled = context.getSharedPreferences("audio_diagnostics", 0).getBoolean("enabled", false);
        try { JSONArray saved = new JSONArray(context.getSharedPreferences("audio_diagnostics", 0).getString("events", "[]"));
            for (int i = Math.max(0, saved.length() - 250); i < saved.length(); i++) events.add(saved.getJSONObject(i));
        } catch (Exception ignored) {}
        if (enabled) recordPreviousExits();
    }
    /** Why Android ended earlier processes of this app (API 30+); each exit is logged once. */
    private static void recordPreviousExits() {
        if (android.os.Build.VERSION.SDK_INT < 30) return;
        try {
            var prefs = context.getSharedPreferences("audio_diagnostics", 0); long seen = prefs.getLong("exitSeen", 0), newest = seen;
            var manager = (android.app.ActivityManager)context.getSystemService(Context.ACTIVITY_SERVICE);
            for (var info : manager.getHistoricalProcessExitReasons(null, 0, 5)) {
                if (info.getTimestamp() <= seen) continue;
                newest = Math.max(newest, info.getTimestamp());
                record("process", "previous_exit", "reason", info.getReason(), "importance", info.getImportance());
            }
            if (newest > seen) prefs.edit().putLong("exitSeen", newest).apply();
        } catch (RuntimeException ignored) {}
    }
    static synchronized void enable(Context value, boolean active) {
        init(value); enabled = active; context.getSharedPreferences("audio_diagnostics", 0).edit().putBoolean("enabled", active).apply();
        if (active) record("diagnostics", "enabled"); else flush();
    }
    static synchronized boolean enabled() { return enabled; }
    static synchronized void record(String component, String event, Object... values) {
        if (!enabled || context == null) return;
        try { JSONObject row = new JSONObject().put("time", System.currentTimeMillis()).put("elapsed", android.os.SystemClock.elapsedRealtime()).put("component", component).put("event", event);
            for (int i = 0; i + 1 < values.length; i += 2) {
                String key = String.valueOf(values[i]); Object value = values[i + 1];
                // Only numbers, booleans and enum-style names (error codes) are ever stored: no titles, URLs or accounts.
                boolean name = "name".equals(key) && value instanceof String text && text.matches("[A-Z0-9_]{1,64}");
                if (name || fields.contains(key) && (value instanceof Number || value instanceof Boolean)) row.put(key, value);
            }
            events.add(row); while (events.size() > 250) events.removeFirst();
            if (!scheduled) { scheduled = true; handler.postDelayed(AudioDiagnostics::flush, 2000); }
        } catch (Exception ignored) {}
    }
    private static synchronized void flush() {
        scheduled = false; if (context == null) return;
        context.getSharedPreferences("audio_diagnostics", 0).edit().putString("events", new JSONArray(events).toString()).apply();
    }
    static synchronized JSONObject export() throws Exception {
        return new JSONObject().put("format", "fluxo-audio-diagnostics").put("version", 1).put("appVersion", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName)
            .put("androidApi", android.os.Build.VERSION.SDK_INT).put("enabled", enabled).put("events", new JSONArray(events));
    }
    static synchronized void clear() { events.clear(); flush(); }
}
