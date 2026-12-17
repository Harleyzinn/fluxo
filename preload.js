const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    // FUNÇÕES DE JANELA (Que você já deve ter aí)
    minimizeWindow: () => ipcRenderer.send('minimize-window'),
    closeWindow: () => ipcRenderer.send('close-window'),
    toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
    
    // =========================================================
    // AS FUNÇÕES DE ÁUDIO QUE ESTAVAM FALTANDO!
    // =========================================================
    searchAudio: (query) => ipcRenderer.invoke('search-audio', query),
    getStreamUrl: (id, quality, options) => ipcRenderer.invoke('get-stream-url', id, quality, options),
    resolveTrackStream: (track, quality, options) => ipcRenderer.invoke('resolve-track-stream', track, quality, options),
    downloadAudio: (id, title, collectionTitle) => ipcRenderer.invoke('download-audio', id, title, collectionTitle),
    getSpotifyInfo: (url) => ipcRenderer.invoke('get-spotify-info', url),
    getDeezerInfo: (url) => ipcRenderer.invoke('get-deezer-info', url),
    updateDiscordPresence: (track, state) => ipcRenderer.send('discord-presence-update', track, state),
    clearDiscordPresence: () => ipcRenderer.send('discord-presence-clear'),
    getDiscordStatus: () => ipcRenderer.invoke('discord-status-get'),
    resetDiscordPresence: () => ipcRenderer.invoke('discord-presence-reset'),
    testDiscordPresence: () => ipcRenderer.invoke('discord-presence-test'),
    onDiscordStatus: (callback) => ipcRenderer.on('discord-status-update', callback),
    onRemoteControlAction: (callback) => ipcRenderer.on('remote-control-action', callback),
    onInviteLink: (callback) => ipcRenderer.on('invite-link', callback),
    sendPlaybackState: (state) => ipcRenderer.send('playback-state', state),
    setDesktopSettings: (settings) => ipcRenderer.send('desktop-settings', settings),
    getPhoneRemote: () => ipcRenderer.invoke('phone-remote-get'),
    setPhoneRemote: (options) => ipcRenderer.invoke('phone-remote-set', options),
    getAppInfo: () => ipcRenderer.invoke('app-info-get'),
    recordError: (entry) => ipcRenderer.send('error-report-record', entry),
    getErrorReport: () => ipcRenderer.invoke('error-report-get'),
    openErrorLogFolder: () => ipcRenderer.invoke('error-report-open-folder'),
    listPlugins: () => ipcRenderer.invoke('plugins-list'),
    listLocalLibrary: () => ipcRenderer.invoke('local-library-list'),
    getCoverPalette: (url) => ipcRenderer.invoke('cover-palette', url),
    openLocalLibraryFolder: () => ipcRenderer.invoke('local-library-open-folder'),
    openPluginsFolder: () => ipcRenderer.invoke('plugins-open-folder'),
    openExternalUrl: (url) => ipcRenderer.invoke('external-url-open', url),
    runNetworkDiagnostics: () => ipcRenderer.invoke('network-diagnostics-run'),
    clearStreamCache: () => ipcRenderer.invoke('stream-cache-clear'),
    diagnoseMedia: (track, quality) => ipcRenderer.invoke('diagnose-media', track, quality),
    openNowPlayingWidget: (mode) => ipcRenderer.invoke('now-playing-widget-open', mode),
    updateNowPlayingWidget: (payload) => ipcRenderer.send('now-playing-widget-update', payload),
    convertCurrentTrack: (track, format) => ipcRenderer.invoke('convert-current-track', track, format),
    exportTrackSample: (track, startSeconds, endSeconds) => ipcRenderer.invoke('export-track-sample', track, startSeconds, endSeconds),
    
    // Funções do Mini Player e Always On Top
    toggleMiniPlayer: (isMini) => ipcRenderer.send('toggle-mini-player', isMini),
    toggleAlwaysOnTop: (isPinned) => ipcRenderer.send('toggle-always-on-top', isPinned),
    
    // Funções de Atalho Global e Atualização (Mantenha se já tiver)
    registerGlobalShortcuts: (hotkeys) => ipcRenderer.invoke('register-global-shortcuts', hotkeys),
    unregisterGlobalShortcuts: () => ipcRenderer.send('unregister-global-shortcuts'),
    onGlobalShortcutAction: (callback) => ipcRenderer.on('global-shortcut-action', callback),
    onUpdateMessage: (callback) => ipcRenderer.on('update-message', callback),
    onUpdateError: (callback) => ipcRenderer.on('update-error', callback),
    onUpdateProgress: (callback) => ipcRenderer.on('update-progress', callback)
});
