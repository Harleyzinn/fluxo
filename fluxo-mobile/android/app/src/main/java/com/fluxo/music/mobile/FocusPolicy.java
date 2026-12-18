package com.fluxo.music.mobile;

/**
 * Pure audio-focus decisions, free of Android types so they run in a plain JVM test.
 *
 * Permanent loss (another app took over) still stops and releases, exactly as before.
 * A transient loss (call, assistant) pauses and keeps the request: only when the system itself
 * reports GAIN, inside the window, does playback resume. Nothing here ever asks for focus.
 */
final class FocusPolicy {
    enum Action { NONE, DUCK, UNDUCK, HOLD, RESUME, STOP_RELEASE }
    static final int GAIN = 1, LOSS = -1, LOSS_TRANSIENT = -2, LOSS_TRANSIENT_CAN_DUCK = -3;
    static final long RESUME_WINDOW_MS = 10 * 60_000L;
    private long heldAt = -1;

    /** @param wantsAudio the user's intent to play is active (including while buffering). */
    Action onChange(int change, long now, boolean wantsAudio) {
        switch (change) {
            case LOSS_TRANSIENT_CAN_DUCK: return Action.DUCK;
            case LOSS_TRANSIENT:
                if (heldAt >= 0) return Action.NONE;
                if (!wantsAudio) return Action.NONE;
                heldAt = now; return Action.HOLD;
            case GAIN: {
                if (heldAt < 0) return Action.UNDUCK;
                long waited = now - heldAt; heldAt = -1;
                return waited <= RESUME_WINDOW_MS ? Action.RESUME : Action.STOP_RELEASE;
            }
            default:
                if (change < 0) { heldAt = -1; return Action.STOP_RELEASE; }
                return Action.NONE;
        }
    }

    boolean holding() { return heldAt >= 0; }
    /** The user paused, started something else or cleared the queue: never resume by itself. */
    void cancel() { heldAt = -1; }
}
