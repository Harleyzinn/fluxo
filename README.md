# Fluxo Music

Seu player, do seu jeito. O Fluxo Music para Windows e o Fluxo Mobile para Android compartilham a identidade do projeto, com aplicativos independentes para cada plataforma.

**Versao 4.0.0** | [Baixar o Fluxo](https://github.com/Harleyzinn/fluxo/releases/latest) | [Todas as releases](https://github.com/Harleyzinn/fluxo/releases) | [Apoiar no LivePix](https://livepix.gg/devpotato)

Windows: [release 4.0.0](https://github.com/Harleyzinn/fluxo/releases/tag/v4.0.0), com 120 temas novos de jogos e animes, paleta de comandos (Ctrl+K), tema por playlist e instalador novo.

## Fluxo Mobile para Android

**Versao mobile 2.10.0** | [Baixar o APK Android](https://github.com/Harleyzinn/fluxo/releases/download/mobile-v2.10.0/Fluxo-Mobile-2.10.0.apk) | [Release mobile](https://github.com/Harleyzinn/fluxo/releases/tag/mobile-v2.10.0) | [Guia de instalacao](fluxo-mobile/INSTALAR-NO-CELULAR.md)

App independente para **Android 7 ou superior**. Nao e um controle remoto: toca no proprio celular e nao precisa do computador ligado nem de um site hospedado.

- Interface compacta com Biblioteca, Buscar, Fila e Ajustes, capas, miniplayer e player expandido com visualizador.
- Busca de audio no YouTube, importacao de arquivos, downloads automaticos da biblioteca e playlists offline.
- Infinite Radio opcional online/offline; tocar uma musica nao enfileira toda a lista.
- Servico de audio em primeiro plano, tela apagada e central de midia com controles na notificacao.
- Central de downloads, recuperacao de conexao, timer ao fim da faixa e ajustes de bateria/notificacoes para HyperOS.
- Downloads filtrados por estado, agendamento manual persistente e downloads por playlist sem ativar a biblioteca inteira.
- Radio sem reiniciar a faixa, preferencias de recomendacao, selecao em lote e fila salva como playlist.
- Ajustes por categoria, busca local, busca de playlists, fila organizada, volume persistente e temporizador personalizado.
- Player usa o arquivo offline atual, identifica arquivos ausentes e permite desfazer remocoes de playlists.
- Selecao em lote, playlists fixadas, historico completo pesquisavel, retorno a rolagem anterior e atalhos de dez segundos.
- Limpeza parcial da fila sem interromper a musica e reparacao de downloads truncados na migracao antiga, preservando a copia anterior.
- Colecoes por artista, reproducao/criacao de playlists do artista e informacoes de origem, tamanho e disponibilidade das faixas.
- Busca com filtros e cache recente, menus recolhiveis, contagem regressiva no player e protecao contra acoes duplicadas ou menus desatualizados.
- Visual revisado para telas pequenas/texto ampliado, biblioteca com consultas mais leves e correcao de Tocar a seguir em fila vazia.
- Edicao de nome/artista sem reiniciar o audio, descricao de playlists, ordem permanente com desfazer e reproducao a partir de uma faixa escolhida.
- Importacao/exportacao individual de playlists, compartilhamento nativo de links e downloads automaticos por playlist mesmo com o ajuste geral desligado.
- Downloads deduplicados por URL, cancelamento dos identificadores equivalentes, espaco livre e mensagens de espera/falha mais precisas.
- 68 paletas adaptadas do desktop, favoritos, historico, fila editavel, temporizador, velocidade e equalizador.
- Player com barra estavel, protecao contra comandos atrasados, controles durante carregamento e layout em paisagem. Atalhos de 5/10/15/30 segundos e tempo restante persistente.
- Velocidades rapidas, extensao de cinco minutos do timer e preferencias de audio preservadas em atualizacoes parciais.
- Correcao da retomada indevida de foco apos falha de stream; diagnostico opcional, interface silenciosa, modo economico e central de ajustes dividida em cinco categorias.
- Permissao de notificacoes quando necessaria; importacao pelo seletor de arquivos, sem acesso geral ao armazenamento.

**Novidades da 2.1.0:** area de Aparencia dividida em Visual, Player e Estilos salvos; cores principal, secundaria e fundo; fontes e tamanho do texto; espacamento, cantos e formato das capas; temas favoritos; ate 12 estilos pessoais; capas de playlists com icones e cores; visualizadores em barras/onda e player compacto. Playlists alternam entre grade/lista e a fila mostra a ordem das faixas. A personalizacao acompanha o backup.

Envie o APK ao celular, abra o arquivo e autorize a instalacao dessa origem quando o Android solicitar. Para ouvir offline, espere o download terminar. O APK publicado e uma compilacao de desenvolvimento para uso pessoal, nao uma versao da Play Store.

Busca, streaming, download, reproducao offline e tela apagada foram verificados em emulador Android. Servicos externos e restricoes de bateria do aparelho podem afetar o funcionamento. As 68 opcoes mobile sao paletas: nao incluem todos os layouts, animacoes ou recursos exclusivos do desktop. Nao ha versao iOS nesta entrega.

Codigo e instrucoes de compilacao: [fluxo-mobile](fluxo-mobile/README.md). O mobile e distribuido sob **GPL-3.0-or-later**, com codigo correspondente e avisos de terceiros na release. As versoes Windows continuam com seus downloads e atualizacoes separados.

## Baixar e instalar no Windows

Nao precisa usar terminal, clonar o repositorio ou instalar Node.js.

1. Abra a aba [Releases](https://github.com/Harleyzinn/fluxo/releases) deste repositorio.
2. Entre na versao mais recente marcada como **Latest**.
3. Abra **Assets**, abaixo das notas da versao, e baixe o arquivo **Fluxo-Music-Setup-[versao].exe**, com o numero da release escolhida.
4. Execute o instalador e aguarde a conclusao.
5. Abra **Fluxo Music** pelo menu Iniciar ou pelo atalho na area de trabalho.

**Qual arquivo escolher?** O aplicativo vem no `.exe`. Nao baixe `Source code (zip)` ou `Source code (tar.gz)` para instalar. Os arquivos `.blockmap` e `latest.yml` sao usados pela atualizacao automatica.

O aplicativo e destinado a **Windows 10/11 de 64 bits**. Se o Windows mostrar um alerta de editor desconhecido, confirme que o arquivo veio deste repositorio oficial antes de prosseguir. Nao e necessario desativar o antivirus.

## Atualizar sem perder a biblioteca

O Fluxo verifica atualizacoes publicadas no GitHub. Quando uma atualizacao estiver pronta, o aplicativo avisa e reinicia para concluir a instalacao.

Para atualizar manualmente, feche o Fluxo, baixe o novo `.exe` em [Releases](https://github.com/Harleyzinn/fluxo/releases/latest) e execute-o. Nao desinstale nem apague os dados do aplicativo. Voce tambem pode exportar um backup pela Biblioteca antes de atualizar.

## Novidades da 4.0.1

- **Video e PiP de volta:** o YouTube passou a entregar video so em HLS, que o player nao conseguia ler direto; agora o Fluxo repassa o video pelo servidor local e o modo flutuante (PiP) funciona.
- **Titulos longos no lugar:** em 53 temas com player lateral, o titulo e o artista vazavam para fora do player. Agora cortam com reticencias.
- **Atualizacao automatica no app em Rust:** o Fluxo confere a release mais recente, baixa o instalador, confere o SHA-512 e reinstala sozinho. Quem esta na 4.0.0 precisa instalar a 4.0.1 uma vez, a mao; dai em diante e automatico.

## Novidades da 4.0

- **App em Rust:** o nucleo que era Electron foi reescrito em Rust (Tauri 2) e usa o WebView2 que ja vem no Windows. O executavel tem 9 MB, abre mais rapido e usa bem menos memoria. A interface, os 252 temas, a sessao compartilhada, o controle pelo celular, o overlay do OBS, o Discord e o Stream Deck continuam iguais.
- **Seus dados vem junto:** na primeira vez que a 4.0 abre, ela le playlists, favoritos e configuracoes da versao antiga e recarrega ja com tudo no lugar.
- **Instalador feito do zero:** um so arquivo de 52 MB, com o toca-discos girando nas cores dos temas, escolha de pasta, atalhos, convites `fluxo://` e abrir junto com o Windows. Instala sem pedir administrador e troca a versao antiga sozinho. O desinstalador apaga so o que instalou; as musicas baixadas e, se voce quiser, seus dados ficam.
- **120 temas novos** com layout proprio (volumes oito a onze): 60 de jogos e 60 de animes. Agora sao **252 temas**.
- **Experimentar tema:** o botao com o olho aplica o tema por 10 segundos, com Manter e Voltar.
- **Auto-Mix que aprende:** pular uma musica logo no comeco faz o Auto-Mix sugerir menos aquele artista; ouvir ate o fim faz sugerir mais.
- **Rodizio de temas:** troca o tema a cada musica, a cada 15 minutos ou a cada hora (Central Fluxo > Preferencias).
- **Paleta de comandos:** `Ctrl+K` (ou `/`) busca musicas, playlists, temas e acoes do app. Setas escolhem, Enter abre. Com a busca vazia, mostra os itens usados por ultimo.
- **Tema por playlist:** cada playlist pode entrar com o proprio tema quando comeca a tocar.
- **Tela de boas-vindas** com as novidades e temas para experimentar.

Ainda nao portado para a versao em Rust: a janela flutuante "tocando agora" e os botoes de midia na miniatura da barra de tarefas.

Para gerar o instalador a partir do codigo: `npm ci`, `npm run prepare:media` e `npm run build:rust` (precisa de Rust; fora do Windows, de `cargo-xwin`). O arquivo sai em `dist/`.

## Novidades da 3.9.41

- **30 temas novos**, cada um com layout proprio: 15 de jogos (Celeste, Stardew Valley, Cuphead, Outer Wilds, Balatro, Vice City, Half-Life, The Last of Us, God of War, Final Fantasy, Tetris, Pac-Man, Street Fighter, Kirby, Genshin) e 15 de animes (Re Zero, Konosuba, Dr. Stone, Black Clover, Fairy Tail, Sword Art Online, Your Name, Gintama, Inuyasha, Parasyte, The Promised Neverland, Kakegurui, Dungeon Meshi, Cardcaptor Sakura, Yu-Gi-Oh).
- **Layouts novos:** dock so de icones no topo ou no rodape, fila em mosaico com a primeira musica em destaque e fila listrada.
- **Tema surpresa ao abrir** (Central Fluxo > Preferencias).
- Trocar de tema ficou instantaneo, sem a tela passar por um layout esticado no meio.

## Novidades da 3.9.40

- **Karaoke:** letra sincronizada com a linha atual destacada e modo tela cheia.
- **Biblioteca offline** com as musicas baixadas, **importacao do Deezer** e **Retrospectiva** de escuta.
- **Volume normalizado**, crossfade por playlist e fila que continua com musicas parecidas.
- **Editor de temas** com codigo para compartilhar, miniaturas de layout e cores tiradas da capa. Cinco temas antigos refeitos.
- **Controle pelo celular** por QR code, **painel para OBS**, link de convite, bandeja do sistema e botoes na barra de tarefas.
- Ingles e espanhol nas telas principais.

## Novidades da 3.9.39

- **Atalhos globais seguros:** Espaco e setas nao sao mais capturados no Windows inteiro; atalhos globais precisam de Ctrl, Alt ou uma tecla F, e a tela de atalhos avisa quando um atalho ficou de fora ou ja esta em uso.
- **Teclas de midia** do teclado controlam o Fluxo com os atalhos globais ligados.
- **Politica de seguranca de conteudo:** a janela so executa scripts do proprio app e do Firebase.

## Novidades da 3.9.38

- **Seguranca:** sites abertos no navegador nao conseguem mais mandar comandos para o controle local do Fluxo; Stream Deck e atalhos continuam funcionando. Links externos abrem sempre no navegador do sistema.
- Um nome de tema invalido vindo de plugin, automacao ou controle remoto nao impede mais o Fluxo de abrir.
- Downloads com `%` no titulo, nomes reservados do Windows ou pontos no final passam a funcionar.
- **Busca por layout:** os temas de anime mostram etiquetas como *menu no topo*, *player flutuante* e *fila em grade*, e cada filtro mostra quantos temas tem.
- **Acessibilidade:** foco visivel no teclado em todos os temas e respeito a opcao de reduzir animacoes do sistema.

## Novidades da 3.9.37

- **30 temas inspirados em animes**, cada um com um layout proprio: o menu pode ficar no topo, no rodape, em trilho de icones ou do lado direito; o player em cima, embaixo, flutuante ou em coluna lateral; a fila em lista, grade, cartoes deslocados, ingressos ou partitura. Usam so cores, formas e composicao.
- **Volume 6** com dez temas originais: **Sakura, Deserto, LAN House, Sala de Concerto, Boombox, Album de Fotos, Mainframe, Floresta, VHS e Lofi**, totalizando **132 temas desktop**.
- **Tema automatico dia/noite**: um tema para o dia, outro para a noite e o horario de cada troca. Escolher um tema manualmente desliga a automacao.
- Revisao de contraste: Lua, Orokin, Kawaii, Manga, Gold, Night City, Fluxobug, Dark Brotherhood e Minimal foram corrigidos.
- Trocar de tema nao anima mais o layout antigo encolhendo; botoes do menu mostram o nome ao passar o mouse.

## Novidades da 3.9.36

- Dez temas originais: **Lado B, Aurora Boreal, Plaza 1995, Jardim Zen, Planta Tecnica, Noir, Zine Press, Phosphor 84, Oceano Abissal e Tropicalia**, totalizando **92 temas desktop**, cada um com layout, festa, equalizador e mini-player proprios.
- Botao de **tema aleatorio** e novos filtros **Musica** e **Atmosferas**. Escolher ou favoritar um tema nao faz mais a lista pular.
- Correcoes de seguranca: dados enviados por convidados da sala compartilhada e capas de backups importados nao sao mais interpretados como codigo.
- Capas animadas da biblioteca nao deixam temporizadores rodando apos a lista ser redesenhada.

## Novidades da 3.9.35

- Sete novas identidades: **Mega Man, Silent Hill, Sailor Moon, Akira, Dune, Airband e Swiss Studio**, totalizando **82 temas desktop**. Incluem navegacao em setores, arquivo editorial, observatorio superior e painel de voo inferior, com festa e equalizador proprios.
- Spotify importa **musica individual, album e playlist publica**, incluindo links `intl-pt` e URIs `spotify:track:...`.
- Selecione as faixas antes de importar ou salve a selecao na biblioteca. Artista, duracao e capa sao preservados.
- O Spotify fornece os metadados e o Fluxo localiza a gravacao no YouTube. Nao e reproducao direta nem login na conta Spotify. Listas privadas nao sao acessiveis e a lista publica pode ser parcial; o aplicativo nao promete importar faixas que o servico nao forneceu.

### Tambem incluido da 3.9.34

- A nova colecao inclui **Hades, Metroid, Animal Crossing, Castlevania, Chainsaw Man, Dragon Ball, Cowboy Bebop, Studio Ghibli, Interstellar e Cassette Deck**.
- Mais sete temas: **Pokemon/Pokedex, NieR Automata, Splatoon, Alien/Nostromo, Sonic, Disco Elysium e Windows 98**, totalizando **75 temas desktop**. Incluem player acima da lista, menu superior, painéis laterais e novas composicoes para festa e equalizador.
- Composicoes de interface com menu inferior, telemetria a direita, player central, correspondencias em grade e faceplate de equipamento de audio. Os novos temas incluem modo festa, equalizador, mini-player e paletas para widget e OBS.
- Favoritos de temas e filtros por jogos, animes, cinema, design e novidades. Os favoritos acompanham o backup da biblioteca.
- Icones incluidos no aplicativo, disponiveis mesmo sem acesso ao servidor externo de icones.
- Permissoes individuais da sala corrigidas, protecao contra aceitar o mesmo pedido duas vezes e descarte de pedidos de uma sala que ja foi encerrada localmente.
- Barra de progresso protegida contra cliques antes do carregamento da duracao.
- Trocas de tema deixam de animar larguras que cortavam a interface. Os controles de saida do mini-player ficam dentro da janela.
- Foco e Ambiente preservam a area do player nos novos layouts e podem ser encerrados pelo botao de retorno ou Escape.
- Previas da busca e do Deck B descartam carregamentos antigos. Sair do DJ restaura o volume principal e a velocidade normal da previa.
- Selecionar outra faixa encerra a conexao anterior antes da nova resolucao, evitando que um erro antigo provoque um carregamento duplicado.

## Novidades da 3.9.33

- **Oito novos temas:** Portal, Resident Evil, DOOM, Ace Attorney, Death Note, Dandadan, Art Deco e Bauhaus. Sao 58 opcoes no seletor.
- **Layouts diferentes:** menu superior no Ace Attorney, inventario e menu a direita no Resident Evil, player lateral no Death Note e navegacao modular no Bauhaus. Cada novo tema inclui uma composicao para o Modo Festa e o equalizador.
- **Video mais agil:** extracao mais enxuta, sem carregar milhares de metadados de legendas desnecessarios ao player.
- **Fila e transicoes:** cancelar um carregamento, limpar a fila ou escolher outra faixa nao deixa uma operacao antiga tomar o controle do player.
- **Radio:** recomendacoes atrasadas sao descartadas depois de trocar a faixa ou desativar o radio.
- **Audio e video:** a troca de modo preserva a posicao e consegue restaurar um stream HLS se o novo modo falhar.
- **Sessao compartilhada:** pausa recebida durante o carregamento e fim de faixa passam a respeitar o estado do anfitriao. Equalizador compartilhado considera tambem ganho e pan.
- **Mini-player e menus:** ajustes de video, fixacao da janela, rolagem do equalizador e fechamento do aviso de atualizacao em caso de erro.
- **Biblioteca mais resistente:** importacao de registros invalidos e nomes repetidos corrigida; backups parciais preservam as categorias que nao contem.

Baixe esta versao pela aba Releases. O changelog completo tambem esta no aplicativo.

## Base de reproducao da 3.9.32

- **Reproducao recuperada:** extrator atualizado e runtime de midia incluido no instalador. Nao depende de ferramentas instaladas separadamente no computador.
- **Streams por blocos:** ajuste na entrega de audio e video para lidar com recusas HTTP 403 em pedidos abertos e preservar o avanco pela faixa.
- **Video com audio sincronizado:** suporte ao manifesto HLS quando o YouTube entrega audio e imagem separados.
- **Troca de musica consistente:** uma resolucao antiga nao pode substituir a faixa que voce acabou de escolher.
- **Cache renovado de verdade:** links expirados sao descartados no player e no processo principal. Faixas indisponiveis nao viram outra musica silenciosamente.
- **Busca cancelavel:** cancele uma pesquisa demorada ou envie outra. Resultados antigos nao invadem a tela atual.
- **Status por servico:** YouTube e SoundCloud mostram sua disponibilidade separadamente. Uma falha nao precisa inutilizar a busca inteira.
- **Diagnostico melhor:** testes das buscas e da entrega de midia, runtime incluido e limpeza de cache sem apagar a biblioteca.
- **Discord mais tranquilo:** reconexao com intervalo quando o Discord esta fechado, sem disparar tentativas continuamente.
- **Instalador mais restrito:** mapas locais, backups, testes e arquivos privados nao entram no aplicativo distribuido.

As mudancas anteriores, incluindo importacao seletiva de playlists e melhorias do Infinite Radio, continuam disponiveis. O changelog completo fica no proprio app.

## Musica e biblioteca

- Pesquise no **YouTube e SoundCloud** ou cole links de faixas, playlists, mixes e sets publicos.
- Escolha quais musicas importar de uma playlist do YouTube ou importe todas. O Fluxo nao impoe um limite artificial de faixas; a disponibilidade depende do que a plataforma entregar.
- Importe metadados de links do **Spotify** e procure as gravacoes para tocar. O Fluxo nao reproduz diretamente o catalogo protegido do Spotify.
- Organize playlists, favoritos, historico e Inbox. Importe, exporte e faca backup da sua biblioteca.
- Use **Infinite Radio**, reproducao aleatoria, repeticao e transicao suave.
- Use o diagnostico de biblioteca para revisar problemas.

## Audio e personalizacao

O equalizador inclui presets, velocidade, reverb, compressor, ganho e pan, com perfis como **Normal**, **Slowed + Reverb** e **Nightcore**.

Os temas mudam a identidade da interface, do equalizador, do Modo Festa e dos widgets. Entre eles: Soul Eater, Adolla, Minecraft, Tensura, Ophiuchus, Dark Brotherhood, Morioh-Cho, Orokin Cell e Fluxo Bug.

Tambem fazem parte do Fluxo:

- **Modo Festa**, mini-player e controles de video.
- **Discord Rich Presence**, com faixa, capa e tempo de reproducao quando aceitos pelo Discord.
- **Widget e overlay OBS** baseados no tema ativo.
- **Sleep Timer** e ferramentas de conversao e recorte de audio. Conversao e recorte dependem de FFmpeg disponivel no computador; ele ainda nao acompanha o instalador.

## Ouvir junto

Abra **Sessao Compartilhada**, crie uma sala e envie o codigo para seus amigos.

O dono da sala escolhe quem pode controlar a reproducao, se os convidados precisam pedir musicas ou podem adiciona-las diretamente, e se o salto de faixa exige votos de pelo menos metade da sala. Tambem pode ativar Infinite Radio, compartilhar as configuracoes de audio e ligar o video da sessao.

Os participantes podem acompanhar os membros, pedidos e fila, reagir e salvar a fila ou as musicas tocadas em uma playlist. A sincronizacao depende da conexao de cada participante e da disponibilidade das faixas.

## Algo nao funcionou?

**A musica nao inicia:** atualize o Fluxo e abra **Central Fluxo > Rede**. Confira os testes de busca e o runtime de midia. Limpar o cache de streams nao apaga playlists. Use o diagnostico da faixa para verificar a resposta do servidor.

**So uma faixa falha:** confira o link no navegador. Conteudos privados, removidos, com DRM, restricao de idade, login ou bloqueio regional podem nao estar disponiveis. Teste outro resultado explicitamente ou somente audio.

**A busca demora:** cancele pelo botao ao lado da barra e tente novamente. O status dos resultados indica quando um dos provedores esta indisponivel.

**O Discord nao mostra a musica:** mantenha o Discord Desktop aberto e o compartilhamento de atividade ativado. O Fluxo tenta reconectar automaticamente; o painel RPC tambem oferece reset. A exibicao final depende do Discord.

**A sessao nao conecta:** verifique a internet e o teste de sessao compartilhada no diagnostico de rede. O servico depende do Firebase; reinstalar o Fluxo nao resolve uma indisponibilidade do servidor.

Para relatar um problema, abra uma [issue](https://github.com/Harleyzinn/fluxo/issues) com a versao do Fluxo, passos para reproduzir e mensagem de erro. Nao envie senhas, tokens, dados de pagamento ou sua biblioteca privada.

## Apoie o Fluxo

O Fluxo e mantido por um desenvolvedor independente. As doacoes ajudam a manter o projeto e suas atualizacoes.

**[Doar pelo LivePix](https://livepix.gg/devpotato)** ou abra **Apoiar Fluxo** no aplicativo. O pagamento acontece na pagina publica do LivePix; nenhum segredo privado de pagamento precisa ser configurado no player.

---

Fluxo Music e um projeto independente, sem afiliacao com YouTube, SoundCloud, Spotify, Discord ou com as obras que inspiram seus temas. Servicos externos podem mudar suas regras e disponibilidade. Utilize conteudos que voce tem direito de acessar.
