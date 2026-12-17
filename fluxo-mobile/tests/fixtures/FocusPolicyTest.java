package com.fluxo.music.mobile;

import com.fluxo.music.mobile.FocusPolicy.Action;

public final class FocusPolicyTest {
    private static int checks;
    private static void check(boolean condition) { checks++; if (!condition) throw new AssertionError("Focus policy check " + checks); }
    public static void main(String[] args) {
        FocusPolicy policy = new FocusPolicy();
        // Ducking and returning from ducking are unchanged.
        check(policy.onChange(FocusPolicy.LOSS_TRANSIENT_CAN_DUCK, 0, true) == Action.DUCK);
        check(policy.onChange(FocusPolicy.GAIN, 1, true) == Action.UNDUCK);

        // A call: hold, then resume only when the system reports GAIN.
        check(policy.onChange(FocusPolicy.LOSS_TRANSIENT, 1000, true) == Action.HOLD && policy.holding());
        check(policy.onChange(FocusPolicy.LOSS_TRANSIENT, 2000, true) == Action.NONE);
        check(policy.onChange(FocusPolicy.GAIN, 60_000, false) == Action.RESUME && !policy.holding());
        check(policy.onChange(FocusPolicy.GAIN, 61_000, true) == Action.UNDUCK);

        // Nothing to hold when the user is not asking for audio.
        check(policy.onChange(FocusPolicy.LOSS_TRANSIENT, 0, false) == Action.NONE && !policy.holding());

        // Too long a wait: do not surprise the user with music, release instead.
        policy = new FocusPolicy();
        check(policy.onChange(FocusPolicy.LOSS_TRANSIENT, 0, true) == Action.HOLD);
        check(policy.onChange(FocusPolicy.GAIN, FocusPolicy.RESUME_WINDOW_MS, true) == Action.RESUME);
        check(policy.onChange(FocusPolicy.LOSS_TRANSIENT, 0, true) == Action.HOLD);
        check(policy.onChange(FocusPolicy.GAIN, FocusPolicy.RESUME_WINDOW_MS + 1, true) == Action.STOP_RELEASE);

        // Another app takes over for good while held: stop, and never resume later.
        policy = new FocusPolicy();
        check(policy.onChange(FocusPolicy.LOSS_TRANSIENT, 0, true) == Action.HOLD);
        check(policy.onChange(FocusPolicy.LOSS, 10, false) == Action.STOP_RELEASE && !policy.holding());
        check(policy.onChange(FocusPolicy.GAIN, 20, false) == Action.UNDUCK);

        // Permanent loss while playing keeps the old behaviour.
        check(policy.onChange(FocusPolicy.LOSS, 30, true) == Action.STOP_RELEASE);

        // User intervention cancels a pending resume.
        policy = new FocusPolicy();
        check(policy.onChange(FocusPolicy.LOSS_TRANSIENT, 0, true) == Action.HOLD);
        policy.cancel();
        check(!policy.holding() && policy.onChange(FocusPolicy.GAIN, 5, false) == Action.UNDUCK);

        System.out.println(checks + " focus policy checks passed");
    }
}
