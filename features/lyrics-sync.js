// Synced lyrics (LRC from lrclib): highlighted lines in the lyrics panel and a
// full-screen karaoke view. Loaded after script.js; uses its globals
// (audioPlayer, queue, currentIndex, findLyricsBundle, inferLyricMetadata).
(function () {
    'use strict';

    function parseLrc(text) {
        let offset = 0;
        const lines = [];
        for (const raw of String(text || '').split(/\r?\n/)) {
            const offsetMatch = raw.match(/^\[offset:\s*([+-]?\d+)\s*\]/i);
            if (offsetMatch) {
                offset = Number(offsetMatch[1]) / 1000;
                continue;
            }
            const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
            if (!stamps.length) continue;
            const words = raw.replace(/\[[^\]]*\]/g, '').trim();
            for (const stamp of stamps) {
                const seconds = Number(stamp[1]) * 60 + Number(stamp[2].replace(':', '.'));
                if (Number.isFinite(seconds)) lines.push({ time: Math.max(0, seconds + offset), text: words });
            }
        }
        return lines.sort((a, b) => a.time - b.time);
    }

    function indexAt(lines, time) {
        let low = 0;
        let high = lines.length - 1;
        let found = -1;
        while (low <= high) {
            const mid = (low + high) >> 1;
            if (lines[mid].time <= time + 0.15) {
                found = mid;
                low = mid + 1;
            } else {
                high = mid - 1;
            }
        }
        return found;
    }

    const currentTrackKey = () => {
        const track = typeof queue !== 'undefined' ? queue[currentIndex] : null;
        return track ? String(track.id || track.url || track.title || '') : '';
    };

    // ---- Panel view -------------------------------------------------------
    let panel = null;

    function render(container, synced, plain) {
        const lines = parseLrc(synced);
        if (lines.length < 3) return false;
        container.innerHTML = '';
        container.classList.add('lyrics-synced');

        const bar = document.createElement('div');
        bar.className = 'lyrics-sync-bar';
        bar.innerHTML = `
            <span><i class="ph ph-microphone-stage"></i> Letra sincronizada: clique numa linha para pular ate ela</span>
            <button class="btn-action" type="button" data-lyrics-mode="karaoke"><i class="ph ph-frame-corners"></i> Karaoke</button>
            <button class="btn-action" type="button" data-lyrics-mode="plain"><i class="ph ph-text-align-left"></i> Texto</button>`;
        container.appendChild(bar);

        const list = document.createElement('div');
        list.className = 'lyrics-sync-lines';
        lines.forEach((line, index) => {
            const row = document.createElement('p');
            row.className = 'lyric-line';
            row.dataset.index = String(index);
            row.textContent = line.text || '\u266A';
            row.addEventListener('click', () => {
                if (Number.isFinite(audioPlayer.duration)) audioPlayer.currentTime = line.time;
            });
            list.appendChild(row);
        });
        container.appendChild(list);

        bar.querySelector('[data-lyrics-mode="plain"]').addEventListener('click', () => {
            stopPanel();
            container.classList.remove('lyrics-synced');
            container.innerText = plain || lines.map(line => line.text).join('\n');
        });
        bar.querySelector('[data-lyrics-mode="karaoke"]').addEventListener('click', () => openKaraoke(lines));

        stopPanel();
        panel = { container, list, lines, active: -1, trackKey: currentTrackKey(), userScrollAt: 0 };
        list.addEventListener('wheel', () => { if (panel) panel.userScrollAt = Date.now(); }, { passive: true });
        audioPlayer.addEventListener('timeupdate', tickPanel);
        audioPlayer.addEventListener('seeked', tickPanel);
        tickPanel();
        return true;
    }

    function stopPanel() {
        audioPlayer.removeEventListener('timeupdate', tickPanel);
        audioPlayer.removeEventListener('seeked', tickPanel);
        panel = null;
    }

    function tickPanel() {
        if (!panel) return;
        if (!panel.container.isConnected || panel.trackKey !== currentTrackKey()) {
            stopPanel();
            return;
        }
        const index = indexAt(panel.lines, audioPlayer.currentTime || 0);
        if (index === panel.active) return;
        panel.list.querySelector('.lyric-line.active')?.classList.remove('active');
        panel.active = index;
        const row = index >= 0 ? panel.list.children[index] : null;
        if (!row) return;
        row.classList.add('active');
        // Follow the song unless the user scrolled the lyrics in the last few seconds.
        if (Date.now() - panel.userScrollAt > 4000) row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    // ---- Karaoke overlay --------------------------------------------------
    let karaoke = null;

    function openKaraoke(lines) {
        closeKaraoke();
        const overlay = document.createElement('div');
        overlay.className = 'karaoke-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-label', 'Karaoke');
        overlay.innerHTML = `
            <button class="btn-action karaoke-close" type="button" title="Fechar (Esc)" aria-label="Fechar karaoke"><i class="ph ph-x"></i></button>
            <div class="karaoke-track"></div>
            <div class="karaoke-lines" aria-live="polite">
                <p class="karaoke-prev"></p>
                <p class="karaoke-now"></p>
                <p class="karaoke-next"></p>
            </div>
            <div class="karaoke-progress"><span></span></div>`;
        document.body.appendChild(overlay);
        overlay.querySelector('.karaoke-close').addEventListener('click', closeKaraoke);
        karaoke = { overlay, lines, active: -2, trackKey: currentTrackKey(), loading: false };
        document.addEventListener('keydown', onKaraokeKey, true);
        audioPlayer.addEventListener('timeupdate', tickKaraoke);
        audioPlayer.addEventListener('seeked', tickKaraoke);
        tickKaraoke();
    }

    function closeKaraoke() {
        if (!karaoke) return;
        karaoke.overlay.remove();
        karaoke = null;
        document.removeEventListener('keydown', onKaraokeKey, true);
        audioPlayer.removeEventListener('timeupdate', tickKaraoke);
        audioPlayer.removeEventListener('seeked', tickKaraoke);
    }

    function onKaraokeKey(event) {
        if (event.key === 'Escape') {
            event.stopPropagation();
            closeKaraoke();
        }
    }

    async function reloadKaraokeForTrack() {
        const track = queue[currentIndex];
        if (!karaoke || !track || karaoke.loading) return;
        karaoke.loading = true;
        karaoke.trackKey = currentTrackKey();
        karaoke.lines = [];
        karaoke.active = -2;
        try {
            const meta = inferLyricMetadata(track);
            const bundle = await findLyricsBundle(meta.artist, meta.title);
            if (karaoke && karaoke.trackKey === currentTrackKey()) karaoke.lines = parseLrc(bundle?.synced || '');
        } catch {
            // Keep the overlay open with the "no synced lyrics" message.
        } finally {
            if (karaoke) karaoke.loading = false;
        }
        tickKaraoke();
    }

    function tickKaraoke() {
        if (!karaoke) return;
        if (karaoke.trackKey !== currentTrackKey()) {
            reloadKaraokeForTrack();
            return;
        }
        const { overlay, lines } = karaoke;
        const track = queue[currentIndex];
        overlay.querySelector('.karaoke-track').textContent = track ? `${track.title || ''}${track.artist ? ' - ' + track.artist : ''}` : '';
        const duration = Number.isFinite(audioPlayer.duration) ? audioPlayer.duration : 0;
        overlay.querySelector('.karaoke-progress span').style.width = duration ? `${Math.min(100, (audioPlayer.currentTime / duration) * 100)}%` : '0%';
        if (!lines.length) {
            overlay.querySelector('.karaoke-now').textContent = karaoke.loading ? 'Procurando letra...' : 'Sem letra sincronizada para esta musica.';
            overlay.querySelector('.karaoke-prev').textContent = '';
            overlay.querySelector('.karaoke-next').textContent = '';
            return;
        }
        const index = indexAt(lines, audioPlayer.currentTime || 0);
        if (index === karaoke.active) return;
        karaoke.active = index;
        const text = i => (i >= 0 && i < lines.length ? lines[i].text || '\u266A' : '');
        overlay.querySelector('.karaoke-prev').textContent = text(index - 1);
        const now = overlay.querySelector('.karaoke-now');
        now.textContent = index < 0 ? '\u266A' : text(index);
        now.classList.remove('karaoke-pop');
        void now.offsetWidth;
        now.classList.add('karaoke-pop');
        overlay.querySelector('.karaoke-next').textContent = text(index + 1);
    }

    window.FluxoLyricsSync = { parseLrc, indexAt, render, openKaraoke, closeKaraoke };
})();
