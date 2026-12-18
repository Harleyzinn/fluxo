// Gives the page the same window.electronAPI it had under Electron, on top of the Rust
// commands of the Tauri build. Loaded first, before any other script of the app.
(function () {
    'use strict';
    const tauri = window.__TAURI__;
    if (!tauri || !tauri.core) return;
    const invoke = tauri.core.invoke;
    const listen = tauri.event.listen;
    const fire = (cmd, args) => { invoke(cmd, args).catch(() => {}); };

    // Electron callbacks got (event, payload): keep that shape.
    const on = (name) => (callback) => {
        if (typeof callback !== 'function') return;
        listen(name, (event) => callback({}, event.payload));
    };

    const inviteCallbacks = [];

    window.electronAPI = {
        minimizeWindow: () => fire('minimize_window'),
        closeWindow: () => fire('close_window'),
        toggleFullscreen: () => fire('toggle_fullscreen'),

        searchAudio: (query) => invoke('search_audio', { query: String(query || '') }),
        getStreamUrl: (id, quality, options) => invoke('get_stream_url', { id, quality, options }),
        resolveTrackStream: (track, quality, options) => invoke('resolve_track_stream', { track, quality, options }),
        downloadAudio: (id, title, collectionTitle) => invoke('download_audio', { id, title, collectionTitle }),
        getSpotifyInfo: (url) => invoke('get_spotify_info', { url: String(url || '') }),
        getDeezerInfo: (url) => invoke('get_deezer_info', { url: String(url || '') }),
        updateDiscordPresence: (track, state) => fire('discord_presence_update', { track, playState: state }),
        clearDiscordPresence: () => fire('discord_presence_clear'),
        getDiscordStatus: () => invoke('discord_status_get'),
        resetDiscordPresence: () => invoke('discord_presence_reset'),
        testDiscordPresence: () => invoke('discord_presence_test'),
        onDiscordStatus: on('discord-status-update'),
        onRemoteControlAction: on('remote-control-action'),
        onInviteLink: (callback) => {
            if (typeof callback !== 'function') return;
            inviteCallbacks.push(callback);
            listen('invite-link', (event) => callback({}, event.payload));
        },
        sendPlaybackState: (state) => fire('playback_state', { payload: state || {} }),
        setDesktopSettings: (settings) => fire('desktop_settings', { settings: settings || {} }),
        getPhoneRemote: () => invoke('phone_remote_get'),
        setPhoneRemote: (options) => invoke('phone_remote_set', { options: options || {} }),
        getAppInfo: () => invoke('app_info_get'),
        recordError: (entry) => fire('error_report_record', { entry: entry || {} }),
        getErrorReport: () => invoke('error_report_get'),
        openErrorLogFolder: () => invoke('error_report_open_folder'),
        listPlugins: () => invoke('plugins_list'),
        listLocalLibrary: () => invoke('local_library_list'),
        getCoverPalette: (url) => invoke('cover_palette', { url: String(url || '') }),
        openLocalLibraryFolder: () => invoke('local_library_open_folder'),
        openPluginsFolder: () => invoke('plugins_open_folder'),
        openExternalUrl: (url) => invoke('external_url_open', { url: String(url || '') }),
        runNetworkDiagnostics: () => invoke('network_diagnostics_run'),
        clearStreamCache: () => invoke('stream_cache_clear'),
        diagnoseMedia: (track, quality) => invoke('diagnose_media', { track, quality }),
        openNowPlayingWidget: () => invoke('now_playing_widget_open'),
        updateNowPlayingWidget: (payload) => fire('now_playing_widget_update', { payload: payload || {} }),
        convertCurrentTrack: (track, format) => invoke('convert_current_track', { track, format }),
        exportTrackSample: (track, startSeconds, endSeconds) => invoke('export_track_sample', { track, startSeconds, endSeconds }),

        toggleMiniPlayer: (isMini) => fire('toggle_mini_player', { isMini: Boolean(isMini) }),
        toggleAlwaysOnTop: (isPinned) => fire('toggle_always_on_top', { isPinned: Boolean(isPinned) }),

        registerGlobalShortcuts: (hotkeys) => invoke('register_global_shortcuts', { hotkeys: hotkeys || {} }),
        unregisterGlobalShortcuts: () => fire('unregister_global_shortcuts'),
        onGlobalShortcutAction: on('global-shortcut-action'),
        onUpdateMessage: on('update-message'),
        onUpdateError: on('update-error'),
        onUpdateProgress: on('update-progress')
    };

    // The window has no system frame: the CSS marks drag areas with -webkit-app-region,
    // which the WebView does not act on by itself.
    const INTERACTIVE = 'button, input, select, textarea, a, label, [contenteditable], [role="button"], [role="slider"]';
    // Engines that do not expose the property (WebKitGTK) fall back to the same areas style.css marks.
    const DRAG_FALLBACK = '#customTitleBar, body.mini-mode, body.party-mode';
    const NO_DRAG_FALLBACK = '.window-controls';
    function regionOf(element) {
        let known = false;
        for (let el = element; el && el !== document.documentElement; el = el.parentElement) {
            const style = getComputedStyle(el);
            const region = style.webkitAppRegion || style.getPropertyValue('-webkit-app-region') || style.getPropertyValue('app-region');
            if (region) known = true;
            if (region === 'drag' || region === 'no-drag') return region;
        }
        if (known) return '';
        if (element.closest(NO_DRAG_FALLBACK)) return 'no-drag';
        return element.closest(DRAG_FALLBACK) ? 'drag' : '';
    }
    const appWindow = tauri.window && tauri.window.getCurrentWindow ? tauri.window.getCurrentWindow() : null;
    document.addEventListener('mousedown', (event) => {
        if (!appWindow || event.button !== 0) return;
        const target = event.target instanceof Element ? event.target : null;
        if (!target || target.closest(INTERACTIVE)) return;
        if (regionOf(target) !== 'drag') return;
        event.preventDefault();
        if (event.detail === 2) appWindow.toggleMaximize().catch(() => {});
        else appWindow.startDragging().catch(() => {});
    }, true);

    // Pages never load inside the Fluxo window: links go to the system browser.
    document.addEventListener('click', (event) => {
        const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
        if (!link) return;
        const href = link.getAttribute('href') || '';
        if (/^https?:\/\//i.test(href)) {
            event.preventDefault();
            invoke('plugin:opener|open_url', { url: href }).catch(() => {});
        }
    }, true);

    window.addEventListener('error', (event) => {
        fire('error_report_record', { entry: { message: String(event.message || 'erro'), stack: String(event.error && event.error.stack || '') } });
    });

    // First start of the Rust build: bring playlists, settings and history over from the
    // Electron version (its localStorage belonged to another origin), then reload once.
    const ORIGIN_FLAG = 'fluxo_storage_origin';
    if (!localStorage.getItem(ORIGIN_FLAG)) {
        invoke('legacy_storage_take').then((result) => {
            const entries = (result && result.entries) || {};
            const keys = Object.keys(entries);
            let copied = 0;
            keys.forEach((key) => {
                try { localStorage.setItem(key, String(entries[key])); copied += 1; } catch (_) {}
            });
            localStorage.setItem(ORIGIN_FLAG, 'tauri');
            if (result && result.error) fire('error_report_record', { entry: { message: `Migracao do Electron: ${result.error}` } });
            return invoke('legacy_storage_done', { count: copied }).then(() => {
                if (copied) location.reload();
            });
        }).catch(() => {});
    }

    // A fluxo://sala/CODE link that opened the app arrives once the page has its listeners.
    window.addEventListener('load', () => {
        setTimeout(() => {
            invoke('page_ready').then((code) => {
                if (code) inviteCallbacks.forEach((callback) => callback({}, { room: code }));
            }).catch(() => {});
        }, 400);
    });
})();
