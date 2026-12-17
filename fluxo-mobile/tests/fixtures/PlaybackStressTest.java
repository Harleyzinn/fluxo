package com.fluxo.music.mobile;

import com.fluxo.music.mobile.FocusPolicy.Action;
import java.util.Random;

/** Randomised long runs of the pure playback rules. They check invariants, not scripted cases. */
public final class PlaybackStressTest {
    private static int checks;
    private static void check(boolean condition, String message) { checks++; if (!condition) throw new AssertionError(message); }
    public static void main(String[] args) {
        watchdog();
        focus();
        System.out.println(checks + " playback stress checks passed");
    }

    // A queue where every track may fail: skips in a row never exceed the cap, and a healthy track refills them.
    private static void watchdog() {
        Random random = new Random(42);
        PlaybackWatchdog dog = new PlaybackWatchdog();
        int consecutive = 0, maxConsecutive = 0, refills = 0;
        long position = 0;
        for (int step = 0; step < 200_000; step++) {
            if (random.nextInt(4) == 0) { // the current track fails for good
                if (dog.takeSkip()) { consecutive++; dog.attempt(0); position = 0; }
                else check(consecutive == PlaybackWatchdog.MAX_SKIPS, "cap reached too early");
                maxConsecutive = Math.max(maxConsecutive, consecutive);
            } else { // healthy playback
                position += 750 + random.nextInt(2000);
                if (dog.progressed(true, position)) { consecutive = 0; refills++; }
            }
            check(dog.skips() <= PlaybackWatchdog.MAX_SKIPS, "skips above cap");
            check(consecutive <= PlaybackWatchdog.MAX_SKIPS, "consecutive above cap");
        }
        check(maxConsecutive == PlaybackWatchdog.MAX_SKIPS, "cap never exercised");
        check(refills > 0, "progress never refilled the budget");

        // Playing with a moving position is never reported as stalled, whatever the tick spacing.
        dog = new PlaybackWatchdog(); long now = 0; position = 0;
        for (int step = 0; step < 100_000; step++) { now += 700 + random.nextInt(3400); position += 500 + random.nextInt(4000); check(!dog.stalled(now, true, position), "false stall"); }
    }

    // Random focus events: a resume is only ever emitted for a held, non-cancelled, in-window transient loss.
    private static void focus() {
        Random random = new Random(7);
        int[] events = {FocusPolicy.GAIN, FocusPolicy.LOSS, FocusPolicy.LOSS_TRANSIENT, FocusPolicy.LOSS_TRANSIENT_CAN_DUCK};
        FocusPolicy policy = new FocusPolicy();
        boolean held = false; long heldAt = 0, now = 0; int resumes = 0, releases = 0;
        for (int step = 0; step < 200_000; step++) {
            now += random.nextInt(5) == 0 ? random.nextInt(900_000) : random.nextInt(5000);
            if (random.nextInt(10) == 0) { policy.cancel(); held = false; check(!policy.holding(), "cancel left a hold"); continue; }
            int change = events[random.nextInt(events.length)]; boolean wants = random.nextBoolean();
            Action action = policy.onChange(change, now, wants);
            switch (action) {
                case HOLD: check(!held && wants && change == FocusPolicy.LOSS_TRANSIENT, "bad hold"); held = true; heldAt = now; break;
                case RESUME: check(held && change == FocusPolicy.GAIN && now - heldAt <= FocusPolicy.RESUME_WINDOW_MS, "resume without a valid hold"); held = false; resumes++; break;
                case STOP_RELEASE: check(change == FocusPolicy.LOSS || (held && change == FocusPolicy.GAIN && now - heldAt > FocusPolicy.RESUME_WINDOW_MS), "release without cause"); held = false; releases++; break;
                default: break;
            }
            check(policy.holding() == held, "hold state diverged");
            check(!(held && action == Action.UNDUCK), "unduck while held");
        }
        check(resumes > 100 && releases > 100, "scenarios not exercised");
    }
}
