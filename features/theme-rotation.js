// Rodizio de temas: switches to another theme on every new song or on a timer.
// Picks from the favorite themes when there are at least two, otherwise from all.
// Day/night automation, when on, keeps priority and the rotation waits.
(function () {
    'use strict';

    const KEY = 'fluxo_theme_rotation';
    const MODES = [['off', 'Desligado'], ['song', 'A cada musica'], ['15', 'A cada 15 minutos'], ['60', 'A cada hora']];
    let timer = 0;
    let lastQueue = null;
    let lastIndex = -1;
    let lastGeneration = -1;

    const mode = () => (MODES.some(([value]) => value === localStorage.getItem(KEY)) ? localStorage.getItem(KEY) : 'off');

    // A playlist with its own theme keeps it while that playlist plays.
    function playlistThemeHolds() {
        const hold = window.fluxoPlaylistThemeHold;
        if (!hold || !Array.isArray(queue)) return false;
        return queue === hold.queue || originalQueue === hold.original || hold.ids.has(queue[currentIndex]?.id);
    }

    function rotate() {
        try {
            if (readThemeAuto().enabled || playlistThemeHolds()) return false;
            const known = new Set(ALL_THEMES.map(theme => theme.id));
            const favorites = JSON.parse(localStorage.getItem('fluxo_theme_favorites') || '[]').filter(id => known.has(id));
            const current = localStorage.getItem('fluxo_theme') || 'default';
            const pool = (favorites.length >= 2 ? favorites : [...known]).filter(id => id !== current);
            if (!pool.length) return false;
            const next = pool[Math.floor(Math.random() * pool.length)];
            applyThemeClass(next);
            localStorage.setItem('fluxo_theme', next);
            updateNowPlayingWidget();
            return true;
        } catch {
            return false;
        }
    }

    function schedule() {
        clearInterval(timer);
        const minutes = Number(mode());
        if (minutes > 0) timer = setInterval(rotate, minutes * 60000);
    }

    // The title changes for every new song, but also for status text such as
    // "CONVERTENDO...", a quality change or a retry of the same song. A new song
    // is a new load (playback generation) at another queue position or queue.
    const titleEl = document.getElementById('title');
    if (titleEl) {
        new MutationObserver(() => {
            if (!Array.isArray(queue) || !queue.length || !queue[currentIndex]) return;
            const generation = typeof playbackLoadGeneration === 'number' ? playbackLoadGeneration : 0;
            if (generation === lastGeneration) return;
            lastGeneration = generation;
            if (queue === lastQueue && currentIndex === lastIndex) return;
            lastQueue = queue;
            lastIndex = currentIndex;
            if (mode() === 'song') rotate();
        }).observe(titleEl, { childList: true, characterData: true, subtree: true });
    }

    window.FluxoPrefs?.addRow({
        id: 'prefThemeRotation',
        title: 'Rodizio de temas',
        hint: 'Troca de tema sozinho a cada musica ou de tempos em tempos. Com duas ou mais favoritas, so entre elas. O dia/noite automatico tem prioridade.',
        control: {
            html: id => `<select id="${id}" class="inline-input">${MODES.map(([value, label]) => `<option value="${value}" ${value === mode() ? 'selected' : ''}>${label}</option>`).join('')}</select>`,
            bind: element => element.addEventListener('change', () => {
                localStorage.setItem(KEY, element.value);
                schedule();
            })
        }
    });

    window.FluxoThemeRotation = { rotate, mode };
    schedule();
})();
