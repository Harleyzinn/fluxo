// Relatorio de erros: page errors go to the local log kept by the main process.
// Nothing is sent anywhere; Preferencias has a button to copy the report.
(function () {
    'use strict';
    let sent = 0;
    const record = (message, stack) => {
        // A broken loop must not flood the log.
        if (++sent > 60 || !window.electronAPI?.recordError) return;
        window.electronAPI.recordError({ message: String(message || 'erro').slice(0, 600), stack: String(stack || '').slice(0, 1600) });
    };
    window.addEventListener('error', event => {
        if (event.target && event.target !== window) return; // failed <img>/<audio> loads are not app bugs
        record(event.message, event.error?.stack);
    });
    window.addEventListener('unhandledrejection', event => {
        const reason = event.reason;
        record(reason?.message || reason, reason?.stack);
    });

    window.addEventListener('DOMContentLoaded', () => {
        window.FluxoPrefs?.addRow({
            id: 'prefErrorReport',
            title: 'Relatorio de erros',
            hint: 'Os erros ficam guardados so no seu PC. Copie o relatorio para mandar a quem for ajudar; ele nao tem seu nome de usuario nem suas musicas.',
            control: {
                html: id => `<span class="prefs-buttons"><button class="btn-action" id="${id}">Copiar relatorio</button><button class="btn-action" id="${id}Folder" title="Abrir a pasta dos logs"><i class="ph ph-folder-open"></i></button></span>`,
                bind: element => {
                    element.addEventListener('click', async event => {
                        event.preventDefault();
                        try {
                            const report = await window.electronAPI.getErrorReport();
                            await navigator.clipboard.writeText(report);
                            element.textContent = 'Copiado';
                        } catch {
                            element.textContent = 'Nao foi possivel copiar';
                        }
                    });
                    document.getElementById(`${element.id}Folder`)?.addEventListener('click', event => {
                        event.preventDefault();
                        window.electronAPI?.openErrorLogFolder?.();
                    });
                }
            }
        });
    });
})();
