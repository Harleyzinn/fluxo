# Fluxo Mobile: auditoria de estabilidade do player

Escopo: somente `fluxo-mobile/` (Capacitor/Android). O app de PC nao foi tocado.
Ambiente da auditoria: container Linux sem Android SDK, sem Media3 e sem dispositivo. Nada abaixo foi executado em Android.

## Problemas encontrados

| # | Problema | Causa | Gravidade |
|---|----------|-------|-----------|
| 1 | Uma faixa que falha 3 vezes **para a fila inteira** | `recoverPlayback` pausava e soltava o foco, sem tentar a proxima faixa | Alta (musica "morre" no meio da playlist) |
| 2 | Recuperacao so ocorre em erro explicito ou 45 s de buffering | Sem deteccao de posicao congelada nem de player ocioso com intencao de tocar | Alta (reproducao travada sem erro) |
| 3 | O orcamento de 3 tentativas nunca voltava na mesma faixa | `retries` so zerava em troca de faixa; URL expirada 20 min depois de uma recuperacao herdava o gasto | Media |
| 4 | Fila serializada a cada evento do player | `onEvents` chamava `publish()` com a fila completa (um JSON por item, no thread principal) | Media (playlists longas) |
| 5 | Diagnostico sem causa do erro e sem rede/saida do processo | Log guardava so codigo numerico; sem eventos de rede, troca de faixa ou motivo de saida anterior | Media |

Observado e mantido de proposito: politica de foco da 2.8 (nao retomar foco sem acao do usuario) e recuperacao do renderer da 2.10.

## Correcoes

- `PlaybackWatchdog` (novo, Java puro, testavel na JVM): deteccao de posicao congelada (12 s), devolucao das tentativas apos 15 s de progresso real e limite de 3 saltos consecutivos.
- `PlaybackService`: no `tick` valida congelamento e player ocioso com foco ativo; ao esgotar tentativas, **pula a faixa** (so com rede validada ou arquivo local, no maximo 3 seguidas; sem rede mantem pausa com mensagem). Acoes do usuario zeram o controle. Fila so e reenviada quando a timeline muda.
- `AudioDiagnostics`: nome do codigo de erro (somente `[A-Z0-9_]`), indice, troca de faixa, rede perdida/disponivel, recuperacoes (`stalled`, `idle_with_intent`, `buffering_timeout`, `skipped_track`) e motivo das saidas anteriores do processo (API 30+, cada uma uma vez). Continua opcional e sem titulos, URLs ou contas.

## Interrupcoes de audio (ligacao, assistente de voz)

Problema 6: uma perda **temporaria** de foco (`AUDIOFOCUS_LOSS_TRANSIENT`) era tratada como perda definitiva: o Fluxo parava o player, soltava o foco e nunca voltava. Depois de uma ligacao a musica ficava muda ate o usuario tocar Play.

**Mudanca de decisao em relacao a 2.8** (`docs/RELATORIO-2.8.md` dizia "nao retomam automaticamente"): a 2.8 corrigiu o app que retomava foco por conta propria. Agora o Fluxo nunca pede foco sozinho; ele pausa, **mantem o pedido ja existente** e so retoma quando o proprio Android devolve `GAIN`, em ate 10 minutos. Fora da janela, libera o foco sem tocar. Perda permanente, pausa/limpar/novo play do usuario e timer de sono cancelam a retomada. Regras em `FocusPolicy` (Java puro).

Risco: o teste `test:android:focus` (player externo com foco transitorio) precisa ser repetido. O criterio da 2.8 (player externo continua tocando, `losses=0`) deve continuar valendo, pois o Fluxo nao disputa foco; a expectativa antiga de que o Fluxo fique `playWhenReady=false` ate toque manual muda para "retoma quando o outro app termina".

## Ajustes adicionais

- A posicao de reproducao e salva a cada 10 s (por tempo). Antes era a cada 10 ciclos: ~40 s em segundo plano, que era o que se perdia se o Android encerrasse o processo.
- Deslizar o app da lista de recentes durante uma pausa por ligacao nao encerra mais o servico, para a retomada ainda poder ocorrer.
- `PlaybackStressTest`: 200 mil passos aleatorios sobre o watchdog e a politica de foco, com invariantes (saltos nunca acima de 3 seguidos, retomada so apos pausa valida, sem falso travamento). **Estresse da logica na JVM; nao substitui horas de reproducao em aparelho.**

- O player passou a explicar a pausa causada por outro app: o servico informa `focusHold` e o texto fica "Pausada por outro app. Retoma sozinha.". A regra dos textos de status foi movida para `playbackStatus` (`www/player-state.js`), com teste de prioridade (erro > reconectando > preparando > pausa por outro app > timer > radio > estado normal).
- Quando o player pula uma faixa indisponivel, o servico publica um aviso (`notice`, 8 s) e a interface mostra um toast uma unica vez (`freshNotice`). O titulo aparece somente na tela, nunca no log.

## Testes

- Executados aqui: 56 testes de dados (`npm test`), 8 verificacoes de autorizacao, 186 do `PlaybackWatchdogTest`, 17 do `FocusPolicyTest` e 974.998 do `PlaybackStressTest` (`scripts/test-audio-policy.ps1` roda os quatro testes Java).
- `AudioDiagnostics.java` e `AudioFocusController.java` compilam contra o Android 14; `PlaybackService.java` passou sem erro de sintaxe, mas **nao foi compilado por completo** (Media3 inacessivel neste ambiente).
- Suites de navegador (Chromium, `BROWSER_CHANNEL=chromium`): player, ui, experience, refinements, collections, professional, library-tools, appearance e studio passaram.
- O CI do GitHub compila o APK (`assembleDebug`) e roda `testDebugUnitTest`; passou nos commits anteriores.
- **Nao executados:** suites `test:android:*` (exigem emulador/aparelho).

## Pendente / recomendado

1. Compilar (`npm run android:debug`) e rodar `test:android:player`, `test:android:background` e `test:android:focus` antes de publicar. Validar manualmente: faixa invalida no meio de playlist, modo aviao durante a musica, Bluetooth e POCO/HyperOS.
2. Retomar sozinho ao voltar a rede exigiria manter o foco enquanto offline sem perder o servico em primeiro plano; nao implementado por risco sem teste em dispositivo.
3. Habilitar o diagnostico por padrao em builds de teste para capturar saidas inesperadas.
4. `recoverPlayback` chama `prepare()` e `retryPlayback` refaz `stop()`+`prepare()` logo depois; redundante, mas inofensivo e nao alterado.
