// Rodizio de temas: switches to another theme on every new song or on a timer.
// Picks from the favorite themes when there are at least two, otherwise from all.
// Day/night automation, when on, keeps priority and the rotation waits.
(function () {
    'use strict';

    const KEY = 'fluxo_theme_rotation';
    const MODES = [['off', 'Desligado'], ['song', 'A cada musica'], ['15', 'A cada 15 minutos'], ['60', 'A cada hora']];
    let timer = 0;
    let lastTitle = '';

    const mode = () => (MODES.some(([value]) => value === localStorage.getItem(KEY)) ? localStorage.getItem(KEY) : 'off');

    function rotate() {
        try {
            if (readThemeAuto().enabled) return false;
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

    // A new song shows up as a new title in the player.
    const titleEl = document.getElementById('title');
    if (titleEl) {
        lastTitle = titleEl.textContent.trim();
        new MutationObserver(() => {
            const title = titleEl.textContent.trim();
            if (!title || title === lastTitle) return;
            lastTitle = title;
            if (mode() === 'song' && Array.isArray(queue) && queue.length) rotate();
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
