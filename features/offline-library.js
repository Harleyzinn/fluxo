// Biblioteca offline: plays the audio files already saved in Downloads/Fluxo Music.
// The main process lists them and serves each through a random local token; the page
// never receives a filesystem path it could open by itself.
(function () {
    let library = null;
    let filter = '';

    const formatSize = (bytes) => {
        const mb = (Number(bytes) || 0) / (1024 * 1024);
        return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(mb * 1024))} KB`;
    };

    function visibleTracks() {
        const tracks = library?.tracks || [];
        const needle = filter.trim().toLowerCase();
        if (!needle) return tracks;
        return tracks.filter(track => `${track.title} ${track.artist} ${track.album}`.toLowerCase().includes(needle));
    }

    function playFrom(tracks, index = 0) {
        if (!tracks.length) return;
        queue = tracks.map(track => ({ ...track }));
        originalQueue = [...queue];
        loadAndPlayTrack(index);
    }

    function renderList() {
        const list = resultsList.querySelector('.offline-tracks');
        if (!list) return;
        const tracks = visibleTracks();
        queueCounter.innerText = `${tracks.length} ${tracks.length === 1 ? 'arquivo' : 'arquivos'}`;
        list.innerHTML = tracks.length
            ? tracks.map((track, index) => `
                <li class="offline-track" data-index="${index}" tabindex="0" role="button">
                    <i class="ph ph-file-audio" aria-hidden="true"></i>
                    <span class="offline-track-text">
                        <strong>${escapeHtml(track.title)}</strong>
                        <small>${escapeHtml(track.artist)}${track.album ? ` &middot; ${escapeHtml(track.album)}` : ''}</small>
                    </span>
                    <small class="offline-track-size">${formatSize(track.size)}</small>
                </li>`).join('')
            : `<li class="stats-empty">${library?.tracks?.length ? 'Nada encontrado com esse filtro.' : 'Nenhum arquivo ainda. Baixe musicas pelo Fluxo ou coloque MP3s na pasta Fluxo Music dentro de Downloads.'}</li>`;
        list.querySelectorAll('.offline-track').forEach(row => {
            const play = () => playFrom(visibleTracks(), Number(row.dataset.index));
            row.addEventListener('click', play);
            row.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    play();
                }
            });
        });
    }

    async function render(refresh = false) {
        panelTitle.innerText = 'BIBLIOTECA OFFLINE';
        queueCounter.innerText = 'carregando...';
        if (!window.electronAPI?.listLocalLibrary) {
            resultsList.innerHTML = '<li class="stats-empty">A biblioteca offline precisa do app de desktop.</li>';
            return;
        }
        if (!library || refresh) {
            resultsList.innerHTML = '<li class="stats-empty">Lendo a pasta Fluxo Music...</li>';
            try {
                library = await window.electronAPI.listLocalLibrary();
            } catch (error) {
                library = { tracks: [] };
                console.log('Biblioteca offline falhou:', error?.message || error);
            }
        }
        resultsList.innerHTML = `
            <li class="feature-view offline-view">
                <div class="offline-toolbar">
                    <input type="search" class="offline-filter" placeholder="Filtrar por nome, artista ou pasta" aria-label="Filtrar biblioteca offline" value="${escapeHtml(filter)}">
                    <button class="btn-confirm" data-offline="play"><i class="ph ph-play"></i> Tocar tudo</button>
                    <button class="btn-action" data-offline="shuffle"><i class="ph ph-shuffle"></i> Embaralhar</button>
                    <button class="btn-action" data-offline="save"><i class="ph ph-playlist"></i> Salvar playlist</button>
                    <button class="btn-action" data-offline="refresh" title="Ler a pasta de novo"><i class="ph ph-arrow-clockwise"></i></button>
                    <button class="btn-action" data-offline="folder" title="Abrir a pasta"><i class="ph ph-folder-open"></i></button>
                </div>
                ${library?.truncated ? '<p class="offline-note">Mostrando os 4000 arquivos mais recentes.</p>' : ''}
                <ul class="offline-tracks"></ul>
            </li>`;
        const input = resultsList.querySelector('.offline-filter');
        input.addEventListener('input', () => {
            filter = input.value;
            renderList();
        });
        resultsList.querySelector('[data-offline="play"]').addEventListener('click', () => playFrom(visibleTracks()));
        resultsList.querySelector('[data-offline="shuffle"]').addEventListener('click', () => {
            const tracks = [...visibleTracks()];
            for (let i = tracks.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
            }
            playFrom(tracks);
        });
        resultsList.querySelector('[data-offline="save"]').addEventListener('click', event => {
            const tracks = visibleTracks();
            if (!tracks.length) return;
            const title = filter.trim() ? `Offline: ${filter.trim()}` : 'Biblioteca offline';
            savedPlaylists.push({ title, cover: '', locked: false, tracks: tracks.map(track => ({ ...track })) });
            savePlaylists();
            event.currentTarget.innerHTML = '<i class="ph ph-check"></i> Salva';
        });
        resultsList.querySelector('[data-offline="refresh"]').addEventListener('click', () => render(true));
        resultsList.querySelector('[data-offline="folder"]').addEventListener('click', () => window.electronAPI.openLocalLibraryFolder?.());
        renderList();
    }

    registerFluxoLabExtra({ icon: 'ph-hard-drives', label: 'Biblioteca offline', open: () => render(true) });
    window.FluxoOfflineLibrary = { render };
})();
