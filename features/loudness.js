// Volume normalization: measures how loud the current song is and nudges a gain
// node so quiet and loud uploads end up at a similar level. Off by default
// for nobody: the setting lives in Preferencias (fluxo_loudness, default on).
// script.js calls FluxoLoudness.attach(ctx, source) while building the EQ chain.
(function () {
    'use strict';

    const STORAGE_KEY = 'fluxo_loudness';
    const TARGET_RMS = 0.11;      // about -19 dBFS RMS, close to streaming services' level
    const MIN_GAIN = 0.45;
    const MAX_GAIN = 2.4;
    const SILENCE_RMS = 0.006;

    let ctx = null;
    let gainNode = null;
    let analyser = null;
    let buffer = null;
    let timer = 0;
    let energy = 0;              // running mean of squared samples
    let samples = 0;
    let trackKey = '';
    let enabled = localStorage.getItem(STORAGE_KEY) !== 'off';

    function attach(audioContext, source) {
        ctx = audioContext;
        gainNode = ctx.createGain();
        analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        buffer = new Float32Array(analyser.fftSize);
        // Measure before the gain so the correction does not feed back into the reading.
        source.connect(analyser);
        source.connect(gainNode);
        clearInterval(timer);
        timer = setInterval(measure, 250);
        return gainNode;
    }

    function currentKey() {
        const track = typeof queue !== 'undefined' ? queue[currentIndex] : null;
        return track ? String(track.id || track.url || track.title || '') : '';
    }

    function measure() {
        if (!gainNode || !analyser) return;
        if (!enabled) {
            gainNode.gain.setTargetAtTime(1, ctx.currentTime, 0.3);
            return;
        }
        const key = currentKey();
        if (key !== trackKey) {
            // New song: forget the old level but keep the current gain until we hear the new one.
            trackKey = key;
            energy = 0;
            samples = 0;
        }
        if (audioPlayer.paused || audioPlayer.seeking) return;
        analyser.getFloatTimeDomainData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
        const rms = Math.sqrt(sum / buffer.length);
        if (rms < SILENCE_RMS) return;
        samples++;
        // Fast at the start of a song, then a long average (about 30 s) so the
        // gain does not pump with the music's own dynamics.
        const weight = Math.max(1 / samples, 1 / 120);
        energy += (rms * rms - energy) * weight;
        const level = Math.sqrt(energy);
        const target = Math.min(MAX_GAIN, Math.max(MIN_GAIN, TARGET_RMS / level));
        gainNode.gain.setTargetAtTime(target, ctx.currentTime, samples < 12 ? 0.4 : 2.5);
    }

    function setEnabled(value) {
        enabled = Boolean(value);
        localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
        if (!enabled && gainNode) gainNode.gain.setTargetAtTime(1, ctx.currentTime, 0.3);
    }

    window.FluxoLoudness = {
        attach,
        setEnabled,
        isEnabled: () => enabled,
        currentGain: () => (gainNode ? gainNode.gain.value : 1)
    };
})();
