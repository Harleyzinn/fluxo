// Welcome screen for 4.0: shown once in the main panel (never as a blocking
// window) the first time this major version opens. Central Fluxo > Novidades
// da 4.0 opens it again.
(function () {
    'use strict';

    const KEY = 'fluxo_welcome_seen';
    const VERSION = '4.0';
    const HIGHLIGHTS = [
        ['ph-palette', '120 temas novos', '60 de jogos e 60 de animes, cada um mudando o layout do app. Agora sao 252.'],
        ['ph-command', 'Paleta de comandos', 'Ctrl+K busca musicas, playlists, temas e qualquer acao do app.'],
        ['ph-playlist', 'Tema por playlist', 'Cada playlist pode entrar com o proprio tema quando comeca a tocar.'],
        ['ph-dice-five', 'Tema surpresa', 'O Fluxo pode abrir com um tema diferente a cada vez (Preferencias).'],
        ['ph-download-simple', 'Instalador novo', 'Em portugues, com escolha de pasta e atalhos na area de trabalho e no menu Iniciar.']
    ];

    function sampleThemes(count) {
        const pool = [...(typeof VOLUME_NINE_THEMES !== 'undefined' ? VOLUME_NINE_THEMES : []), ...(typeof VOLUME_EIGHT_THEMES !== 'undefined' ? VOLUME_EIGHT_THEMES : [])];
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        return pool.slice(0, count);
    }

    function render() {
        localStorage.setItem(KEY, VERSION);
        panelTitle.innerText = 'FLUXO 4.0';
        queueCounter.innerText = 'novidades';
        const themes = sampleThemes(6);
        resultsList.innerHTML = `
            <li class="welcome-view">
                <section class="welcome-hero">
                    <span class="changelog-kicker">Bem-vindo ao</span>
                    <h2>Fluxo Music 4.0</h2>
                    <p>A maior atualizacao do Fluxo. Veja o que mudou e escolha um tema para comecar.</p>
                </section>
                <ul class="welcome-highlights">
                    ${HIGHLIGHTS.map(([icon, title, text]) => `<li><i class="ph ${icon}"></i><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(text)}</small></div></li>`).join('')}
                </ul>
                <h3 class="welcome-subtitle">Experimente um tema novo</h3>
                <div class="welcome-themes">
                    ${themes.map(theme => `<button class="welcome-theme" data-theme-id="${escapeHtml(theme.id)}" title="${escapeHtml(theme.desc)}">
                        <span class="welcome-swatch">${(theme.colors || []).map(color => `<span style="background:${color}"></span>`).join('')}</span>
                        <span>${escapeHtml(theme.name)}</span>
                    </button>`).join('')}
                </div>
                <div class="welcome-actions">
                    <button class="btn-confirm" id="btnWelcomeStart"><i class="ph ph-play"></i> Comecar</button>
                    <button class="btn-action" id="btnWelcomeThemes"><i class="ph ph-palette"></i> Ver todos os temas</button>
                    <button class="btn-action" id="btnWelcomePalette"><i class="ph ph-command"></i> Abrir a paleta (Ctrl+K)</button>
                </div>
            </li>`;
        resultsList.querySelectorAll('.welcome-theme').forEach(button => {
            button.addEventListener('click', () => {
                const auto = readThemeAuto();
                if (auto.enabled) writeThemeAuto({ ...auto, enabled: false });
                applyThemeClass(button.dataset.themeId);
                localStorage.setItem('fluxo_theme', button.dataset.themeId);
                updateNowPlayingWidget();
                resultsList.querySelectorAll('.welcome-theme').forEach(item => item.classList.toggle('active', item === button));
            });
        });
        document.getElementById('btnWelcomeStart').onclick = () => document.getElementById('btnQueueView')?.click();
        document.getElementById('btnWelcomeThemes').onclick = () => document.getElementById('btnThemes')?.click();
        document.getElementById('btnWelcomePalette').onclick = () => openGlobalSearchOverlay('');
    }

    registerFluxoLabExtra({ icon: 'ph-rocket-launch', label: 'Novidades da 4.0', open: render });
    window.FluxoWelcome = { render };

    // Show once per major version, after the first screen has been drawn, unless
    // the person already clicked or typed something: never replace a screen they opened.
    if (localStorage.getItem(KEY) !== VERSION) {
        let touched = false;
        const mark = () => { touched = true; };
        document.addEventListener('pointerdown', mark, { capture: true, once: true });
        document.addEventListener('keydown', mark, { capture: true, once: true });
        setTimeout(() => {
            document.removeEventListener('pointerdown', mark, { capture: true });
            document.removeEventListener('keydown', mark, { capture: true });
            if (touched || document.body.classList.contains('party-mode') || document.body.classList.contains('mini-mode')) return;
            render();
        }, 400);
    }
})();
