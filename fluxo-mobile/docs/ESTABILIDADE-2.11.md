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

## Testes

- Executados aqui: 54 testes de dados (`npm test`), 8 verificacoes de autorizacao e 186 do novo `PlaybackWatchdogTest` (`scripts/test-audio-policy.ps1` agora roda os dois).
- `AudioDiagnostics.java` compila contra o Android 14; `PlaybackService.java` passou sem erro de sintaxe, mas **nao foi compilado por completo** (Media3 inacessivel neste ambiente).
- **Nao executados:** suites `test:android:*` e UI (exigem emulador/Edge). O JavaScript nao foi alterado.

## Pendente / recomendado

1. Compilar (`npm run android:debug`) e rodar `test:android:player`, `test:android:background` e `test:android:focus` antes de publicar. Validar manualmente: faixa invalida no meio de playlist, modo aviao durante a musica, Bluetooth e POCO/HyperOS.
2. Retomar sozinho ao voltar a rede exigiria manter o foco enquanto offline sem perder o servico em primeiro plano; nao implementado por risco sem teste em dispositivo.
3. Habilitar o diagnostico por padrao em builds de teste para capturar saidas inesperadas.
4. `recoverPlayback` chama `prepare()` e `retryPlayback` refaz `stop()`+`prepare()` logo depois; redundante, mas inofensivo e nao alterado.
