# Fluxo Music 3.9.36

## Temas
- Dez temas originais: Lado B / Listening Lounge, Aurora Boreal / Polar Night, Plaza 1995 / Vaporwave, Jardim Zen / Karesansui, Planta Tecnica / Folha A1, Noir / Chuva de Neon, Zine Press / Risografia, Phosphor 84 / Terminal Ambar, Oceano Abissal / Bioluminescencia e Tropicalia / Verao 68.
- 92 temas desktop. Os novos temas tem navegacao lateral direita, horizonte superior, diretorio inferior, folhas numeradas e indice em blocos, alem de modo festa, equalizador, mini-player e paletas de widget/OBS proprios.
- Botao de tema aleatorio, que respeita a busca e o filtro escolhidos.
- Novos filtros: Musica e Atmosferas. O filtro de novidades mostra os temas da 3.9.36.
- Escolher ou favoritar um tema mantem a linha clicada no mesmo lugar da tela; antes a lista pulava.
- Animacoes de festa respeitam a opcao do sistema para reduzir movimento.

## Correcoes
- Sala compartilhada: nome, titulo e mensagem enviados por convidados eram inseridos como HTML na tela do anfitriao e podiam executar codigo. Agora aparecem como texto e os botoes de aceitar, recusar e expulsar nao usam mais codigo embutido.
- Titulos e artistas da busca, da fila e da previa de playlists passam pelo mesmo escape.
- Capas vindas de backups, playlists importadas e provedores sao validadas antes de entrar no estilo da pagina; enderecos que nao sao de imagem sao ignorados.
- A capa animada da biblioteca deixava um temporizador rodando quando a lista era redesenhada durante o hover. Faixas sem capa tambem nao entram mais no ciclo, e a playlist sem capa volta ao icone.
- A versao exibida no changelog passa a vir de um unico lugar.

## Instalacao
Baixe e execute **Fluxo-Music-Setup-3.9.36.exe** nos arquivos desta release. Nao precisa baixar o codigo fonte. Quem ja utiliza o Fluxo recebe esta versao pelo atualizador automatico.

Verificacao: 22 testes unitarios, auditoria de interface com os 92 temas, regressoes de escape/rolagem/tema aleatorio e smoke dos controles das 60 identidades da colecao em 800x600 e 1200x800.
