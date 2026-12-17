// Temas personalizados: a theme of your own is the layout of an existing theme plus
// six colors. It can be shared as a short code, previewed as a thumbnail, and its
// colors can come from the album cover. Loaded before script.js so the saved theme
// applies at startup; the editor UI only touches page globals when it opens.
(function () {
    'use strict';

    const KEY = 'fluxo_custom_themes';
    const COVER_KEY = 'fluxo_cover_colors';
    const CODE_PREFIX = 'FLUXO-TEMA:';
    const MAX_THEMES = 60;
    const HEX = /^#[0-9a-f]{6}$/i;
    const FIELDS = [
        ['bg', '--bg-base', 'Fundo'],
        ['panel', '--bg-panel', 'Paineis'],
        ['text', '--text-main', 'Texto'],
        ['muted', '--text-muted', 'Texto fraco'],
        ['accent', '--neon-cyan', 'Destaque'],
        ['second', '--neon-pink', 'Segundo destaque']
    ];
    const NAV_TAGS = { left: 'menu a esquerda', right: 'menu a direita', top: 'menu no topo', bottom: 'menu no rodape', 'rail-left': 'menu de icones', 'rail-right': 'menu de icones a direita', hidden: 'menu oculto' };
    const DECK_TAGS = { bottom: 'player embaixo', top: 'player no topo', 'side-right': 'player lateral', 'side-left': 'player lateral', float: 'player flutuante' };

    const meta = id => (typeof FLUXO_THEME_META !== 'undefined' && FLUXO_THEME_META[id]) || null;
    const baseThemes = () => (typeof ALL_THEMES !== 'undefined' ? ALL_THEMES : []);
    const isBaseId = id => baseThemes().some(theme => theme.id === id);

    function sanitize(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const id = String(raw.id || '');
        const base = isBaseId(raw.base) ? raw.base : 'default';
        const fallback = meta(base) || meta('default') || {};
        const colors = {};
        FIELDS.forEach(([key]) => {
            const value = String(raw.colors?.[key] || '');
            colors[key] = HEX.test(value) ? value.toLowerCase() : (fallback[key] || '#000000');
        });
        return {
            id: /^custom[a-z0-9]{6,12}$/.test(id) ? id : `custom${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`,
            name: String(raw.name || 'Meu tema').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Meu tema',
            base,
            colors
        };
    }

    function list() {
        try {
            const stored = JSON.parse(localStorage.getItem(KEY) || '[]');
            return Array.isArray(stored) ? stored.map(sanitize).filter(Boolean).slice(0, MAX_THEMES) : [];
        } catch {
            return [];
        }
    }

    const find = id => (/^custom/.test(String(id || '')) ? list().find(theme => theme.id === id) || null : null);

    function save(theme) {
        const clean = sanitize(theme);
        const themes = list().filter(item => item.id !== clean.id);
        themes.unshift(clean);
        localStorage.setItem(KEY, JSON.stringify(themes.slice(0, MAX_THEMES)));
        return clean;
    }

    function remove(id) {
        localStorage.setItem(KEY, JSON.stringify(list().filter(theme => theme.id !== id)));
    }

    function encode(theme) {
        const clean = sanitize(theme);
        const json = JSON.stringify({ n: clean.name, b: clean.base, c: FIELDS.map(([key]) => clean.colors[key].slice(1)) });
        const bytes = new TextEncoder().encode(json);
        let binary = '';
        bytes.forEach(byte => { binary += String.fromCharCode(byte); });
        return CODE_PREFIX + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function decode(code) {
        const body = String(code || '').trim().replace(/^FLUXO-TEMA:/i, '').replace(/\s+/g, '');
        if (!body || body.length > 800 || !/^[A-Za-z0-9_-]+$/.test(body)) throw new Error('Codigo de tema invalido.');
        let data;
        try {
            const binary = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
            data = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0))));
        } catch {
            throw new Error('Codigo de tema invalido.');
        }
        if (!data || !Array.isArray(data.c) || data.c.length !== FIELDS.length || !data.c.every(value => /^[0-9a-f]{6}$/i.test(value))) {
            throw new Error('Codigo de tema invalido.');
        }
        if (!isBaseId(data.b)) throw new Error('Esse tema usa um layout que esta versao do Fluxo nao tem.');
        const colors = {};
        FIELDS.forEach(([key], index) => { colors[key] = `#${data.c[index]}`; });
        return sanitize({ id: '', name: data.n, base: data.b, colors });
    }

    // ---- Applying ---------------------------------------------------------------
    let activeCustom = null;
    let coverColors = null;

    function writeVars() {
        const style = document.body.style;
        FIELDS.forEach(([, cssVar]) => style.removeProperty(cssVar));
        const colors = { ...(activeCustom?.colors || {}), ...(coverColors || {}) };
        FIELDS.forEach(([key, cssVar]) => { if (colors[key]) style.setProperty(cssVar, colors[key]); });
        document.body.classList.toggle('fx-custom-colors', Boolean(activeCustom || coverColors));
    }

    function applyVars(theme) {
        activeCustom = theme ? sanitize(theme) : null;
        writeVars();
    }

    // ---- Contrast helpers (WCAG) -------------------------------------------------------
    function luminance(hex) {
        const value = parseInt(hex.slice(1), 16);
        return [value >> 16, (value >> 8) & 255, value & 255]
            .map(channel => channel / 255)
            .map(channel => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
            .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
    }
    function contrast(a, b) {
        const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
    }

    // ---- Picker integration ----------------------------------------------------------
    function layoutTagsFor(id) {
        const info = meta(id);
        return info ? [NAV_TAGS[info.nav], DECK_TAGS[info.deck]].filter(Boolean) : [];
    }

    function pickerEntries() {
        return list().map(theme => {
            const baseName = baseThemes().find(item => item.id === theme.base)?.name || theme.base;
            return {
                id: theme.id,
                name: theme.name,
                desc: `Seu tema, com o layout de ${baseName}.`,
                icon: 'ph-paint-brush',
                category: 'custom',
                custom: true,
                colors: [theme.colors.panel, theme.colors.accent, theme.colors.second],
                tags: ['tema seu', ...layoutTagsFor(theme.base)]
            };
        });
    }

    function thumbnailFor(base, colors, size = '') {
        const info = meta(base) || meta('default') || {};
        const safe = value => (HEX.test(String(value || '')) ? value : '#000000');
        const vars = FIELDS.map(([key]) => `--t-${key}:${safe((colors || info)[key])}`).join(';');
        const nav = /^[a-z-]+$/.test(info.nav || '') ? info.nav : 'left';
        const deck = /^[a-z-]+$/.test(info.deck || '') ? info.deck : 'bottom';
        return `<span class="theme-thumb ${size} nav-${nav} deck-${deck}" style="${vars}" aria-hidden="true"><i class="tt-nav"></i><i class="tt-main"><b></b><b></b><b></b></i><i class="tt-deck"><b></b></i></span>`;
    }

    function thumbnail(themeId, size = '') {
        const custom = find(themeId);
        return custom ? thumbnailFor(custom.base, custom.colors, size) : thumbnailFor(themeId, null, size);
    }

    // ---- Cover colors ------------------------------------------------------------------
    let coverRequest = 0;
    let lastCoverUrl = '';
    const coverEnabled = () => localStorage.getItem(COVER_KEY) === 'on';

    async function paletteFromCover(url) {
        if (!window.electronAPI?.getCoverPalette) throw new Error('Precisa do app de desktop.');
        const result = await window.electronAPI.getCoverPalette(url);
        if (!result || result.error) throw new Error(result?.error || 'Nao foi possivel ler a capa.');
        const colors = {};
        FIELDS.forEach(([key]) => { if (HEX.test(String(result[key] || ''))) colors[key] = result[key]; });
        return colors;
    }

    function currentCoverUrl() {
        const track = typeof queue !== 'undefined' && typeof currentIndex !== 'undefined' ? queue[currentIndex] : null;
        return String(track?.thumbnail || '');
    }

    async function refreshCoverColors() {
        if (!coverEnabled()) {
            if (coverColors) {
                coverColors = null;
                writeVars();
            }
            return;
        }
        const url = currentCoverUrl();
        if (url === lastCoverUrl && coverColors) return;
        lastCoverUrl = url;
        const request = ++coverRequest;
        try {
            const colors = await paletteFromCover(url);
            if (request !== coverRequest) return;
            // Over a custom theme the cover sets only the accents; over a built-in theme the full palette.
            coverColors = activeCustom ? { accent: colors.accent, second: colors.second } : colors;
        } catch {
            if (request !== coverRequest) return;
            coverColors = null;
        }
        writeVars();
    }

    function setCoverEnabled(on) {
        localStorage.setItem(COVER_KEY, on ? 'on' : 'off');
        lastCoverUrl = '';
        refreshCoverColors();
    }

    // ---- Editor ------------------------------------------------------------------------
    function openEditor(existing, onDone) {
        const activeId = localStorage.getItem('fluxo_theme') || 'default';
        const startBase = existing?.base || (isBaseId(activeId) ? activeId : find(activeId)?.base || 'default');
        let draft = sanitize(existing || { name: 'Meu tema', base: startBase, colors: find(activeId)?.colors || meta(startBase) || {} });
        if (!existing) draft.id = '';
        const isEditing = Boolean(existing);

        panelTitle.innerText = isEditing ? 'EDITAR TEMA' : 'CRIAR TEMA';
        queueCounter.innerText = 'layout + cores';
        const baseOptions = baseThemes().map(theme => `<option value="${escapeHtml(theme.id)}" ${theme.id === draft.base ? 'selected' : ''}>${escapeHtml(theme.name)}</option>`).join('');
        resultsList.innerHTML = `
            <li class="feature-view theme-editor">
                <div class="theme-editor-grid">
                    <div class="theme-editor-fields">
                        <label class="theme-editor-field"><span>Nome</span><input id="teName" class="inline-input" maxlength="40" value="${escapeHtml(draft.name)}"></label>
                        <label class="theme-editor-field"><span>Layout (de qual tema)</span><select id="teBase" class="inline-input">${baseOptions}</select></label>
                        <div class="theme-editor-colors">
                            ${FIELDS.map(([key, , label]) => `<label class="theme-editor-color"><input type="color" data-color="${key}" value="${draft.colors[key]}"><span>${label}</span></label>`).join('')}
                        </div>
                        <p class="theme-editor-contrast" id="teContrast" role="status"></p>
                        <p class="theme-editor-hint">Alguns layouts tem detalhes desenhados com cores proprias; as suas cores mudam fundo, paineis, textos e destaques.</p>
                        <div class="theme-editor-actions">
                            <button class="btn-confirm" id="teSave"><i class="ph ph-check"></i> Salvar e aplicar</button>
                            <button class="btn-action" id="teCover"><i class="ph ph-image"></i> Cores da capa atual</button>
                            <button class="btn-action" id="teFromBase"><i class="ph ph-arrow-counter-clockwise"></i> Cores do layout</button>
                            <button class="btn-action" id="teBack"><i class="ph ph-arrow-left"></i> Voltar</button>
                            ${isEditing ? '<button class="btn-action theme-editor-delete" id="teDelete"><i class="ph ph-trash"></i> Excluir</button>' : ''}
                        </div>
                    </div>
                    <div class="theme-editor-side">
                        <div id="tePreview"></div>
                        <label class="theme-editor-field"><span>Compartilhar</span>
                            <span class="theme-editor-code"><input id="teCode" class="inline-input" readonly><button class="btn-action" id="teCopy" title="Copiar codigo"><i class="ph ph-copy"></i></button></span>
                        </label>
                        <label class="theme-editor-field"><span>Importar codigo de um amigo</span>
                            <span class="theme-editor-code"><input id="teImport" class="inline-input" placeholder="FLUXO-TEMA:..."><button class="btn-action" id="teImportBtn" title="Importar"><i class="ph ph-download-simple"></i></button></span>
                        </label>
                    </div>
                </div>
            </li>`;
        const $ = id => resultsList.querySelector(`#${id}`);
        const contrastEl = $('teContrast');
        resultsList.querySelector('.theme-editor').addEventListener('keydown', event => event.stopPropagation());

        const preview = () => {
            // Live preview on the whole app: the base layout plus the draft colors.
            const previewTheme = { ...draft, id: draft.id || 'custompreview0' };
            applyThemeClass(previewTheme.base);
            applyVars(previewTheme);
            $('tePreview').innerHTML = thumbnailFor(draft.base, draft.colors, 'theme-thumb-large');
            $('teCode').value = encode(draft);
            const warnings = [];
            if (contrast(draft.colors.text, draft.colors.panel) < 4.5) warnings.push('o texto fica dificil de ler nos paineis');
            if (contrast(draft.colors.muted, draft.colors.panel) < 3) warnings.push('o texto fraco quase some');
            if (contrast(draft.colors.accent, draft.colors.panel) < 3) warnings.push('o destaque aparece pouco');
            contrastEl.textContent = warnings.length ? `Atencao: ${warnings.join(', ')}.` : 'Contraste ok.';
            contrastEl.classList.toggle('warn', warnings.length > 0);
        };
        const syncInputs = () => {
            resultsList.querySelectorAll('[data-color]').forEach(input => { input.value = draft.colors[input.dataset.color]; });
            $('teName').value = draft.name;
            $('teBase').value = draft.base;
        };

        $('teName').addEventListener('input', event => { draft.name = event.target.value; $('teCode').value = encode(draft); });
        $('teBase').addEventListener('change', event => { draft.base = event.target.value; preview(); });
        resultsList.querySelectorAll('[data-color]').forEach(input => input.addEventListener('input', () => {
            draft.colors[input.dataset.color] = input.value;
            preview();
        }));
        $('teFromBase').addEventListener('click', () => {
            draft.colors = sanitize({ base: draft.base }).colors;
            syncInputs();
            preview();
        });
        $('teCover').addEventListener('click', async () => {
            contrastEl.textContent = 'Lendo a capa...';
            try {
                draft.colors = { ...draft.colors, ...(await paletteFromCover(currentCoverUrl())) };
                syncInputs();
                preview();
            } catch (error) {
                contrastEl.textContent = error.message;
                contrastEl.classList.add('warn');
            }
        });
        $('teCopy').addEventListener('click', async () => {
            $('teCode').select();
            try {
                await navigator.clipboard.writeText($('teCode').value);
                $('teCopy').innerHTML = '<i class="ph ph-check"></i>';
            } catch {
                document.execCommand('copy');
            }
        });
        $('teImportBtn').addEventListener('click', () => {
            try {
                const imported = decode($('teImport').value);
                draft = { ...imported, id: draft.id };
                syncInputs();
                preview();
                contrastEl.textContent = `Tema "${draft.name}" importado. Clique em Salvar para guardar.`;
            } catch (error) {
                contrastEl.textContent = error.message;
                contrastEl.classList.add('warn');
            }
        });
        const finish = () => {
            applyThemeClass(localStorage.getItem('fluxo_theme') || 'default');
            onDone?.();
        };
        $('teBack').addEventListener('click', finish);
        $('teDelete')?.addEventListener('click', () => {
            remove(draft.id);
            if (localStorage.getItem('fluxo_theme') === draft.id) localStorage.setItem('fluxo_theme', draft.base);
            finish();
        });
        $('teSave').addEventListener('click', () => {
            const saved = save(draft);
            localStorage.setItem('fluxo_theme', saved.id);
            if (typeof updateNowPlayingWidget === 'function') updateNowPlayingWidget();
            finish();
        });
        preview();
    }

    window.FluxoCustomThemes = {
        FIELDS, list, find, save, remove, encode, decode, sanitize, applyVars, contrast,
        pickerEntries, thumbnail, thumbnailFor, layoutTagsFor, openEditor, refreshCoverColors, setCoverEnabled, coverEnabled
    };

    window.addEventListener('DOMContentLoaded', () => {
        const player = typeof audioPlayer !== 'undefined' ? audioPlayer : null;
        player?.addEventListener('loadedmetadata', () => refreshCoverColors());
        if (coverEnabled()) refreshCoverColors();
        window.FluxoPrefs?.addRow({
            id: 'prefCoverColors',
            title: 'Cores da capa no tema',
            hint: 'A cada musica, o tema pega as cores da capa do album. Em um tema seu, muda so os destaques.',
            control: {
                html: id => `<input type="checkbox" id="${id}" ${coverEnabled() ? 'checked' : ''}>`,
                bind: element => element.addEventListener('change', () => setCoverEnabled(element.checked))
            }
        });
    });
})();
