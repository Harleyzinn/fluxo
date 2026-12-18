// Preferencias: one place for playback and app options. Other feature modules
// add rows with FluxoPrefs.addRow({ id, title, hint, control }).
(function () {
    'use strict';

    const rows = [];

    function addRow(row) {
        if (row && row.id && !rows.some(item => item.id === row.id)) rows.push(row);
    }

    function toggle(storageKey, { defaultOn = true, onChange } = {}) {
        return {
            html: id => `<input type="checkbox" id="${id}" ${(localStorage.getItem(storageKey) ?? (defaultOn ? 'on' : 'off')) !== 'off' ? 'checked' : ''}>`,
            bind: element => element.addEventListener('change', () => {
                localStorage.setItem(storageKey, element.checked ? 'on' : 'off');
                onChange?.(element.checked);
            })
        };
    }

    addRow({
        id: 'prefLoudness',
        title: 'Normalizar volume',
        hint: 'Deixa musicas baixas e altas com volume parecido, sem precisar mexer no volume a cada faixa.',
        control: {
            html: id => `<input type="checkbox" id="${id}" ${window.FluxoLoudness?.isEnabled() !== false ? 'checked' : ''}>`,
            bind: element => element.addEventListener('change', () => window.FluxoLoudness?.setEnabled(element.checked))
        }
    });
    addRow({
        id: 'prefContinueSimilar',
        title: 'Continuar com musicas parecidas',
        hint: 'Quando a fila acaba, o Fluxo toca uma musica parecida em vez de parar, evitando repetir o mesmo artista em seguida.',
        control: toggle('fluxo_continue_similar')
    });
    addRow({
        id: 'prefLearnSkips',
        title: 'Aprender com as musicas puladas',
        hint: 'Pular uma musica nos primeiros 30 segundos faz o Auto-Mix sugerir menos esse artista; ouvir ate o fim faz sugerir mais. Desligar para de aprender e ignora o que ja foi aprendido.',
        control: toggle('fluxo_learn_skips')
    });
    addRow({
        id: 'prefCrossfade',
        title: 'Duracao do crossfade',
        hint: 'Vale quando o crossfade esta ligado. Cada playlist pode ter a sua propria duracao na tela da playlist.',
        control: {
            html: id => {
                const current = String(Number(localStorage.getItem('fluxo_crossfade_seconds')) || 0);
                return `<select id="${id}" class="inline-input">${[['0', 'Automatico (pelo ritmo)'], ['3', '3 s'], ['5', '5 s'], ['8', '8 s'], ['12', '12 s']]
                    .map(([value, label]) => `<option value="${value}" ${value === current ? 'selected' : ''}>${label}</option>`).join('')}</select>`;
            },
            bind: element => element.addEventListener('change', () => {
                localStorage.setItem('fluxo_crossfade_seconds', element.value);
                crossfadeSecondsOverride = Number(element.value) || 0;
            })
        }
    });

    addRow({
        id: 'prefThemeSurprise',
        title: 'Tema surpresa ao abrir',
        hint: 'Cada vez que o Fluxo abre, entra com um tema diferente. Com duas ou mais favoritas, sorteia so entre elas.',
        control: toggle('fluxo_theme_surprise', { defaultOn: false })
    });

    addRow({
        id: 'prefCloseToTray',
        title: 'Fechar para a bandeja',
        hint: 'O X esconde o Fluxo perto do relogio e a musica continua. Clique no icone para voltar; Sair fica no menu do icone.',
        control: toggle('fluxo_close_to_tray', {
            defaultOn: false,
            onChange: on => window.electronAPI?.setDesktopSettings?.({ closeToTray: on })
        })
    });

    function render() {
        panelTitle.innerText = 'PREFERENCIAS';
        queueCounter.innerText = 'reproducao e app';
        resultsList.innerHTML = `<li class="prefs-view">${rows.map(row => `
            <label class="prefs-row" for="${row.id}">
                <div><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.hint || '')}</small></div>
                ${row.control.html(row.id)}
            </label>`).join('')}</li>`;
        rows.forEach(row => {
            const element = document.getElementById(row.id);
            if (element) row.control.bind(element);
        });
    }

    registerFluxoLabExtra({ icon: 'ph-gear-six', label: 'Preferencias', open: render });
    window.FluxoPrefs = { addRow, toggle, render };
})();
