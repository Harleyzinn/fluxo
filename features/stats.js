// Retrospectiva: listening statistics kept as small per-day totals in
// localStorage (fluxo_listening_log), so a year fits in a few hundred KB.
// A song counts as played after 30 s of listening, like streaming services do.
(function () {
    'use strict';

    const KEY = 'fluxo_listening_log';
    const MAX_DAYS = 400;
    const MAX_TRACKS_PER_DAY = 80;
    const PLAY_THRESHOLD = 30;

    const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

    function readLog() {
        try {
            const log = JSON.parse(localStorage.getItem(KEY) || '{}');
            return log && typeof log === 'object' && !Array.isArray(log) ? log : {};
        } catch {
            return {};
        }
    }

    let log = readLog();
    let dirty = false;

    function save() {
        if (!dirty) return;
        const days = Object.keys(log).sort();
        for (const day of days.slice(0, Math.max(0, days.length - MAX_DAYS))) delete log[day];
        try {
            localStorage.setItem(KEY, JSON.stringify(log));
            dirty = false;
        } catch {
            // Storage full: keep the totals in memory for this session.
        }
    }

    function dayEntry(day = dayKey()) {
        if (!log[day] || typeof log[day] !== 'object') log[day] = { seconds: 0, plays: 0, hours: Array(24).fill(0), artists: {}, tracks: {} };
        const entry = log[day];
        if (!Array.isArray(entry.hours) || entry.hours.length !== 24) entry.hours = Array(24).fill(0);
        entry.artists ||= {};
        entry.tracks ||= {};
        return entry;
    }

    const trackKeyOf = track => String(track?.videoId || track?.id || track?.url || `${track?.artist}|${track?.title}`);

    // ---- Recording ----------------------------------------------------------
    let lastTime = null;
    let current = { key: '', listened: 0, counted: false };

    function onTimeUpdate() {
        const track = queue[currentIndex];
        if (!track || audioPlayer.paused || audioPlayer.seeking) {
            lastTime = null;
            return;
        }
        const key = trackKeyOf(track);
        if (key !== current.key) current = { key, listened: 0, counted: false };
        const now = audioPlayer.currentTime;
        if (lastTime !== null) {
            const delta = now - lastTime;
            // Ignore seeks and stalls; count only real playback steps.
            if (delta > 0 && delta < 2) {
                const listened = delta / Math.max(0.5, audioPlayer.playbackRate || 1);
                const entry = dayEntry();
                entry.seconds += listened;
                entry.hours[new Date().getHours()] += listened;
                current.listened += listened;
                dirty = true;
                if (!current.counted && current.listened >= PLAY_THRESHOLD) {
                    current.counted = true;
                    countPlay(entry, track, key);
                }
            }
        }
        lastTime = now;
    }

    function countPlay(entry, track, key) {
        entry.plays += 1;
        const artist = String(track.artist || 'Desconhecido').slice(0, 80);
        entry.artists[artist] = (entry.artists[artist] || 0) + 1;
        const saved = entry.tracks[key] || { title: String(track.title || '').slice(0, 140), artist, count: 0 };
        saved.count += 1;
        entry.tracks[key] = saved;
        const keys = Object.keys(entry.tracks);
        if (keys.length > MAX_TRACKS_PER_DAY) {
            keys.sort((a, b) => entry.tracks[a].count - entry.tracks[b].count);
            delete entry.tracks[keys[0]];
        }
        dirty = true;
        save();
    }

    audioPlayer.addEventListener('timeupdate', onTimeUpdate);
    audioPlayer.addEventListener('pause', () => { lastTime = null; save(); });
    setInterval(save, 30000);
    window.addEventListener('beforeunload', save);

    // ---- Summaries ----------------------------------------------------------
    function summarize(days) {
        const cutoff = days ? dayKey(new Date(Date.now() - (days - 1) * 86400000)) : '';
        const result = { seconds: 0, plays: 0, hours: Array(24).fill(0), artists: {}, tracks: {}, activeDays: 0, bestDay: null, weekdays: Array(7).fill(0) };
        for (const [day, entry] of Object.entries(log)) {
            if (cutoff && day < cutoff) continue;
            if (!entry || !(entry.seconds > 0 || entry.plays > 0)) continue;
            result.activeDays++;
            result.seconds += entry.seconds || 0;
            result.plays += entry.plays || 0;
            (entry.hours || []).forEach((value, hour) => { result.hours[hour] += value || 0; });
            const [y, m, d] = day.split('-').map(Number);
            result.weekdays[new Date(y, m - 1, d).getDay()] += entry.seconds || 0;
            for (const [artist, count] of Object.entries(entry.artists || {})) result.artists[artist] = (result.artists[artist] || 0) + count;
            for (const [key, track] of Object.entries(entry.tracks || {})) {
                const total = result.tracks[key] || { title: track.title, artist: track.artist, count: 0 };
                total.count += track.count || 0;
                result.tracks[key] = total;
            }
            if (!result.bestDay || (entry.seconds || 0) > result.bestDay.seconds) result.bestDay = { day, seconds: entry.seconds || 0 };
        }
        result.topArtists = Object.entries(result.artists).sort((a, b) => b[1] - a[1]).slice(0, 10);
        result.topTracks = Object.values(result.tracks).sort((a, b) => b.count - a.count).slice(0, 10);
        result.streak = currentStreak();
        return result;
    }

    function currentStreak() {
        let streak = 0;
        const date = new Date();
        for (;;) {
            const entry = log[dayKey(date)];
            if (!entry || !(entry.plays > 0)) {
                if (streak === 0 && dayKey(date) === dayKey()) {
                    date.setDate(date.getDate() - 1);
                    continue;
                }
                return streak;
            }
            streak++;
            date.setDate(date.getDate() - 1);
        }
    }

    const formatHours = seconds => {
        const minutes = Math.round(seconds / 60);
        if (minutes < 60) return `${minutes} min`;
        const hours = Math.floor(minutes / 60);
        return `${hours} h ${String(minutes % 60).padStart(2, '0')} min`;
    };
    const WEEKDAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];

    function render(period = 30) {
        panelTitle.innerText = 'RETROSPECTIVA';
        queueCounter.innerText = 'suas estatisticas';
        const stats = summarize(period);
        const peakHour = stats.hours.indexOf(Math.max(...stats.hours));
        const peakDay = stats.weekdays.indexOf(Math.max(...stats.weekdays));
        const maxHour = Math.max(1, ...stats.hours);
        const periods = [[7, '7 dias'], [30, '30 dias'], [365, '12 meses'], [0, 'Tudo']];
        const empty = stats.plays === 0 && stats.seconds < 60;
        resultsList.innerHTML = `
            <li class="stats-view">
                <div class="stats-periods" role="tablist">
                    ${periods.map(([days, label]) => `<button class="btn-action ${days === period ? 'active' : ''}" data-period="${days}" role="tab" aria-selected="${days === period}">${label}</button>`).join('')}
                </div>
                ${empty ? '<p class="stats-empty">Ainda nao ha escuta registrada neste periodo. Uma musica conta depois de 30 segundos tocando.</p>' : `
                <div class="stats-cards">
                    <div><strong>${formatHours(stats.seconds)}</strong><span>ouvindo</span></div>
                    <div><strong>${stats.plays}</strong><span>musicas tocadas</span></div>
                    <div><strong>${Object.keys(stats.artists).length}</strong><span>artistas</span></div>
                    <div><strong>${stats.streak}</strong><span>${stats.streak === 1 ? 'dia seguido' : 'dias seguidos'}</span></div>
                </div>
                <div class="stats-columns">
                    <section><h4>Mais ouvidas</h4><ol>${stats.topTracks.map(track => `<li><span>${escapeHtml(track.title)}</span><small>${escapeHtml(track.artist)} &middot; ${track.count}x</small></li>`).join('')}</ol></section>
                    <section><h4>Artistas</h4><ol>${stats.topArtists.map(([artist, count]) => `<li><span>${escapeHtml(artist)}</span><small>${count}x</small></li>`).join('')}</ol></section>
                </div>
                <section class="stats-hours">
                    <h4>Quando voce ouve</h4>
                    <div class="stats-hour-bars" aria-hidden="true">${stats.hours.map((value, hour) => `<span style="height:${Math.round((value / maxHour) * 100)}%" title="${hour}h: ${formatHours(value)}"></span>`).join('')}</div>
                    <p>Seu horario mais forte e por volta das <strong>${peakHour}h</strong>, e o dia da semana com mais musica e <strong>${WEEKDAYS[peakDay]}</strong>${stats.bestDay ? `. Recorde: ${formatHours(stats.bestDay.seconds)} em ${stats.bestDay.day.split('-').reverse().join('/')}` : ''}.</p>
                </section>`}
            </li>`;
        resultsList.querySelectorAll('[data-period]').forEach(button => {
            button.addEventListener('click', () => render(Number(button.dataset.period)));
        });
    }

    registerFluxoLabExtra({ icon: 'ph-chart-bar', label: 'Retrospectiva', open: () => render(30) });
    window.FluxoStats = { summarize, render, dayKey, reload: () => { log = readLog(); dirty = false; } };
})();
