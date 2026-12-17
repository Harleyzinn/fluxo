// Controle pelo celular + painel do OBS: both read the same "now playing" state.
(function () {
    'use strict';
    const KEY = 'fluxo_phone_remote';

    async function render(action) {
        panelTitle.innerText = 'CELULAR E OBS';
        queueCounter.innerText = 'controle remoto';
        if (!window.electronAPI?.getPhoneRemote) {
            resultsList.innerHTML = '<li class="stats-empty">Precisa do app de desktop.</li>';
            return;
        }
        let info;
        if (action) {
            info = await window.electronAPI.setPhoneRemote(action);
            localStorage.setItem(KEY, info.enabled ? 'on' : 'off');
        } else {
            info = await window.electronAPI.getPhoneRemote();
        }
        const appInfo = await window.electronAPI.getAppInfo?.().catch(() => null);
        const obsUrl = appInfo?.controlServer?.url ? `${appInfo.controlServer.url}/obs` : '';
        // The QR SVG comes from the qrcode library in the main process; drop anything that is not plain SVG shapes.
        const qr = /^<svg[\s\S]*<\/svg>\s*$/.test(info.qrSvg || '') && !/<script|on[a-z]+=|href/i.test(info.qrSvg) ? info.qrSvg : '';
        resultsList.innerHTML = `
            <li class="feature-view remote-view">
                <section class="remote-card">
                    <h4><i class="ph ph-device-mobile"></i> Controle pelo celular</h4>
                    <p>Com o celular no mesmo Wi-Fi do PC, escaneie o QR code com a camera. Da para tocar, pausar, pular e mudar o volume, sem instalar nada.</p>
                    ${info.enabled ? `
                        <div class="remote-qr">${qr}</div>
                        <code class="remote-url">${escapeHtml(info.url)}</code>
                        <p class="remote-note">Se o Windows perguntar, permita o Fluxo em <strong>redes privadas</strong>. Quem tiver esse QR controla a musica: gere um novo para desconectar todos.</p>
                        <div class="remote-actions">
                            <button class="btn-action" data-remote="renew"><i class="ph ph-arrows-clockwise"></i> Gerar novo QR</button>
                            <button class="btn-abort" data-remote="off"><i class="ph ph-power"></i> Desligar</button>
                        </div>` : `
                        <button class="btn-confirm" data-remote="on"><i class="ph ph-qr-code"></i> Ligar controle pelo celular</button>`}
                    ${info.error ? `<p class="remote-error" role="alert">${escapeHtml(info.error)}</p>` : ''}
                </section>
                <section class="remote-card">
                    <h4><i class="ph ph-broadcast"></i> Painel para OBS</h4>
                    <p>No OBS, adicione uma fonte <strong>Navegador</strong> com este endereco. Mostra a musica atual, as proximas da fila e os pedidos da sessao, com fundo transparente.</p>
                    ${obsUrl ? `<code class="remote-url">${escapeHtml(obsUrl)}</code>
                    <p class="remote-note">Opcoes: <code>?fila=0</code> esconde a fila, <code>?pedidos=0</code> esconde os pedidos. Tamanho sugerido: 600 x 400.</p>
                    <div class="remote-actions"><button class="btn-action" data-remote="copy-obs"><i class="ph ph-copy"></i> Copiar endereco</button></div>`
                    : '<p class="remote-error">O servidor local nao esta ativo.</p>'}
                </section>
            </li>`;
        resultsList.querySelector('[data-remote="on"]')?.addEventListener('click', () => render({ enabled: true }));
        resultsList.querySelector('[data-remote="off"]')?.addEventListener('click', () => render({ enabled: false }));
        resultsList.querySelector('[data-remote="renew"]')?.addEventListener('click', () => render({ enabled: true, renew: true }));
        resultsList.querySelector('[data-remote="copy-obs"]')?.addEventListener('click', async event => {
            const button = event.currentTarget;
            try {
                await navigator.clipboard.writeText(obsUrl);
                button.innerHTML = '<i class="ph ph-check"></i> Copiado';
            } catch {}
        });
    }

    registerFluxoLabExtra({ icon: 'ph-device-mobile', label: 'Celular e OBS', open: () => render() });
    if (localStorage.getItem(KEY) === 'on') window.electronAPI?.setPhoneRemote?.({ enabled: true });
    window.FluxoPhoneRemote = { render };
})();
