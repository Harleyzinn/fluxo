package com.fluxo.music.mobile;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;

final class AudioFocusController {
    private final AudioManager manager;
    private final Handler handler;
    private final Runnable lost;
    private final java.util.function.Consumer<Boolean> duck;
    private final java.util.function.BooleanSupplier wantsAudio;
    private final Runnable hold, resume;
    private final FocusPolicy policy = new FocusPolicy();
    private final PlaybackAuthorization authorization = new PlaybackAuthorization();
    private AudioFocusRequest request;
    private AudioManager.OnAudioFocusChangeListener listener;
    private boolean requested;
    static int requests, releases;
    AudioFocusController(Context context, Handler handler, Runnable lost, java.util.function.Consumer<Boolean> duck,
                         java.util.function.BooleanSupplier wantsAudio, Runnable hold, Runnable resume) {
        manager = (AudioManager)context.getSystemService(Context.AUDIO_SERVICE); this.handler = handler; this.lost = lost; this.duck = duck;
        this.wantsAudio = wantsAudio; this.hold = hold; this.resume = resume;
    }
    boolean acquire(String source) {
        if (authorization.allowed()) return true;
        policy.cancel();
        long token = authorization.authorize();
        listener = change -> handler.post(() -> {
            if (!authorization.allows(token)) return;
            AudioDiagnostics.record("audio_focus", "change", "change", change, "token", token);
            switch (policy.onChange(change, android.os.SystemClock.elapsedRealtime(), wantsAudio.getAsBoolean())) {
                case DUCK: duck.accept(true); break;
                case UNDUCK: duck.accept(false); break;
                // Transient loss keeps the request: only the system's own GAIN can resume playback.
                case HOLD: AudioDiagnostics.record("audio_focus", "hold", "change", change); hold.run(); break;
                case RESUME: AudioDiagnostics.record("audio_focus", "resume"); duck.accept(false); resume.run(); break;
                case STOP_RELEASE: release("focus_loss"); lost.run(); break;
                default: break;
            }
        });
        int result;
        if (Build.VERSION.SDK_INT >= 26) {
            request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setAcceptsDelayedFocusGain(false).setWillPauseWhenDucked(false).setOnAudioFocusChangeListener(listener, handler).build();
            result = manager.requestAudioFocus(request);
        } else result = manager.requestAudioFocus(listener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        requests++; requested = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        AudioDiagnostics.record(source, "focus_request", "result", result, "token", token, "requests", requests);
        if (!requested) authorization.revoke();
        return requested;
    }
    void release(String source) {
        policy.cancel();
        authorization.revoke();
        if (!requested) return;
        requested = false; int result = Build.VERSION.SDK_INT >= 26 ? manager.abandonAudioFocusRequest(request) : manager.abandonAudioFocus(listener);
        releases++; AudioDiagnostics.record(source, "focus_release", "result", result, "releases", releases);
        duck.accept(false);
        request = null; listener = null;
    }
    boolean allowed() { return authorization.allowed(); }
    /** The user took control: a pending automatic resume must not happen. */
    void cancelHold() { policy.cancel(); }
}
