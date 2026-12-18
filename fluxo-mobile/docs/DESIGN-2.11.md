# Fluxo Mobile: sistema de design e temas

## Ideia

O Fluxo e uma correnteza: o logo ja e uma onda. A identidade vem de duas coisas e o resto fica quieto.

1. **Capa gerada.** Toda faixa sem imagem ganha uma arte propria (gradientes e curvas de nivel) derivada do ID da faixa e das cores do tema. A mesma faixa sempre recebe a mesma capa.
2. **Player com luz ambiente.** O fundo do player respira a cor da capa (ou da arte gerada). Progresso e mini player usam um fio do destaque para a cor secundaria.

Paleta padrao "Fluxo Noite": azul-noite `#0c0f14`, ardosia `#141a22`, mare `#1d2530`, ambar `#ffb454`, turquesa `#4cc3d9`, texto `#eef1f5`, nevoa `#8e9aab`.
Tipografia: Bricolage Grotesque para titulos e numeros, Figtree para o texto. Rotulos em frase normal, sem caixa alta.

## Como os temas funcionam agora

`www/design.css` (carregado por ultimo) define **tokens semanticos** a partir das variaveis que todo tema ja declara:

| Token | Origem | Uso |
|-------|--------|-----|
| `--accent`, `--accent-2` | `--cyan`, `--pink` | destaque e cor secundaria |
| `--on-accent` | `--accent-ink` (calculado em JS por contraste) | texto sobre o destaque |
| `--ink`, `--ink-2`, `--ink-3` | `--text` e `--muted` | texto principal, secundario, discreto |
| `--surface`, `--surface-2`, `--surface-3` | `--panel`, `--panel-2` | cartoes, controles, elementos elevados |
| `--hairline`, `--tint`, `--glow` | mistura de texto/destaque | bordas, estados ativos, brilho |
| `--r1`, `--r2`, `--r3`, `--pill` | multiplos de `--radius` | cantos (respeitam o ajuste 0/4/8) |

Por isso os **68 temas antigos continuam funcionando** sem alteracao e herdam o novo layout. Texto respeita "Tamanho do texto" (`--type-scale`) e a fonte "mono/serif" dos ajustes troca `--font-display` e `--font-ui`.

### Colecao Fluxo (`www/themes-fluxo.css`)

Nove temas curados, sempre no inicio do seletor: Noite (padrao), Vinil, Floresta, Aurora, Oceano, Grafite, Preto (OLED), Nevoa (claro) e Porcelana (claro).
Um teste (`model.test.mjs`) exige contraste WCAG: texto 7:1, destaque e texto discreto 4,5:1, secundaria 3:1, e texto legivel sobre o botao de destaque.

### Criar um tema

1. Em `www/themes-fluxo.css`, copie uma linha `body.theme-fluxo-*` com 8 variaveis (`--bg --panel --panel-2 --cyan --pink --purple --text --muted`).
2. Registre em `www/themes.js` (`themes.unshift`).
3. Rode `npm test`; o teste de contraste vale para todos `fluxo-*`.

### Migracao

`designVersion: 2` nas configuracoes. Quem ainda estava no padrao antigo (`fluxobug`, "Fluxo Bug") passa **uma unica vez** para "Fluxo Noite". Depois disso, escolher "Fluxo Bug" de novo e respeitado.

## Imagens

`docs/design/`: antes (`antes-player.png`) e depois em 390x844 (biblioteca, player escuro e claro, seletor de temas).

## Verificacao

Navegador (Chromium): 10 suites de interface passaram, incluindo 16 combinacoes do player (320/390/820 px e paisagem), 16 telas e 24 combinacoes de aparencia. Nao foi testado em aparelho Android; o `backdrop-filter` e `color-mix` dependem do WebView do sistema (Android 7+ com WebView atualizado).
