package com.fluxo.music.mobile;

/**
 * Pure decision logic for playback health. It owns no player, handler or clock, so every rule
 * is unit-testable on a plain JVM and the service only applies the verdicts.
 *
 * Three rules, all bounded so recovery can never become an endless loop:
 * - stalled: the player reports "playing" but the position stopped moving.
 * - retry budget: a track that really plays again earns its retries back, so a URL that
 *   expires twenty minutes later is not punished for an earlier recovery.
 * - skip budget: an unplayable track may be skipped a few times in a row, never the whole queue.
 */
final class PlaybackWatchdog {
    static final long STALL_MS = 12_000;
    static final long PROGRESS_MS = 15_000;
    static final int MAX_SKIPS = 3;

    private long lastPosition = -1, lastMovedAt;
    private long attemptPosition = -1;
    private int skips;

    /** Forget stall timing: new item, seek, pause, or a recovery just started. */
    void resetStall() { lastPosition = -1; }

    /** True once a playing player has stayed on the same position for STALL_MS. */
    boolean stalled(long now, boolean playing, long position) {
        if (!playing || position < 0) { lastPosition = -1; return false; }
        if (position != lastPosition) { lastPosition = position; lastMovedAt = now; return false; }
        if (now - lastMovedAt < STALL_MS) return false;
        lastPosition = -1; // report once, then wait for fresh evidence
        return true;
    }

    /** Remember where a recovery or skip began so real progress can be recognised later. */
    void attempt(long position) { attemptPosition = Math.max(0, position); resetStall(); }

    /** True once playback advanced PROGRESS_MS past the last attempt; budgets are then refilled. */
    boolean progressed(boolean playing, long position) {
        if (attemptPosition < 0 || !playing) return false;
        if (position - attemptPosition < PROGRESS_MS) return false;
        attemptPosition = -1; skips = 0;
        return true;
    }

    /** Consume one skip; false when the consecutive limit is reached. */
    boolean takeSkip() {
        if (skips >= MAX_SKIPS) return false;
        skips++; return true;
    }

    int skips() { return skips; }

    /** A user decision (new queue, manual play) starts from a clean slate. */
    void clear() { lastPosition = -1; attemptPosition = -1; skips = 0; }
}
