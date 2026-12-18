package com.fluxo.music.mobile;

public final class PlaybackWatchdogTest {
    private static int checks;
    private static void check(boolean condition) { checks++; if (!condition) throw new AssertionError("Watchdog check " + checks); }
    public static void main(String[] args) {
        // A moving position never stalls, however long it plays.
        PlaybackWatchdog dog = new PlaybackWatchdog();
        for (long t = 0; t < 120_000; t += 750) check(!dog.stalled(t, true, t));

        // A frozen position stalls once, after the threshold, then needs fresh evidence.
        dog = new PlaybackWatchdog();
        check(!dog.stalled(0, true, 5000));
        check(!dog.stalled(PlaybackWatchdog.STALL_MS - 1, true, 5000));
        check(dog.stalled(PlaybackWatchdog.STALL_MS, true, 5000));
        check(!dog.stalled(PlaybackWatchdog.STALL_MS + 750, true, 5000));

        // Not playing (paused, buffering, suppressed) is never a stall and clears the timer.
        dog = new PlaybackWatchdog();
        check(!dog.stalled(0, true, 100));
        check(!dog.stalled(20_000, false, 100));
        check(!dog.stalled(21_000, true, 100));
        check(!dog.stalled(30_000, true, 100));
        check(dog.stalled(21_000 + PlaybackWatchdog.STALL_MS, true, 100));

        // Seeking moves the position, so it restarts the clock.
        dog = new PlaybackWatchdog();
        check(!dog.stalled(0, true, 100));
        check(!dog.stalled(10_000, true, 100));
        check(!dog.stalled(11_000, true, 90_000));
        check(!dog.stalled(20_000, true, 90_000));

        // Retry and skip budgets return only after real progress.
        dog = new PlaybackWatchdog();
        check(!dog.progressed(true, 1_000_000));          // no attempt pending
        dog.attempt(40_000);
        check(!dog.progressed(true, 40_000 + PlaybackWatchdog.PROGRESS_MS - 1));
        check(!dog.progressed(false, 40_000 + PlaybackWatchdog.PROGRESS_MS));   // paused does not count
        check(dog.progressed(true, 40_000 + PlaybackWatchdog.PROGRESS_MS));
        check(!dog.progressed(true, 200_000));            // reported once

        // Skips are capped and refilled only by progress, so a dead queue cannot loop forever.
        dog = new PlaybackWatchdog();
        for (int i = 0; i < PlaybackWatchdog.MAX_SKIPS; i++) { check(dog.takeSkip()); dog.attempt(0); }
        check(!dog.takeSkip());
        check(dog.skips() == PlaybackWatchdog.MAX_SKIPS);
        check(dog.progressed(true, PlaybackWatchdog.PROGRESS_MS));
        check(dog.skips() == 0 && dog.takeSkip());

        // A user decision clears everything.
        dog.attempt(0); dog.clear();
        check(dog.skips() == 0 && !dog.progressed(true, 10_000_000));

        System.out.println(checks + " playback watchdog checks passed");
    }
}
