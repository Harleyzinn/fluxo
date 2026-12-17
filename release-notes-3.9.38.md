# Fluxo Music 3.9.38

## Seguranca
- O controle local do Fluxo (usado pelo Stream Deck, em 127.0.0.1) aceitava comandos de qualquer site aberto no navegador: uma pagina podia pausar a musica, trocar o tema ou fazer buscas sem o usuario saber. Agora o Fluxo recusa pedidos vindos de paginas da web e de outros nomes de host (DNS rebinding). Stream Deck, curl, atalhos e URLs digitadas continuam funcionando; o audio do proprio app continua passando pelo servidor.
- Um id de tema com espaco ou aspas (enviado por plugin, automacao ou pelo controle local) fazia o app quebrar ao abrir, todas as vezes, ate os dados serem apagados. Agora ids invalidos viram o tema padrao.
- `window.open` e cliques em links nao abrem mais paginas dentro de uma janela do Fluxo (que teria acesso as funcoes internas do app). Enderecos http/https vao para o navegador do sistema.

## Downloads
- Titulos com `%` (por exemplo "100% Hits") eram lidos pelo yt-dlp como parte do modelo do nome do arquivo.
- Nomes reservados do Windows (CON, PRN, AUX, NUL, COM1, LPT1...), pontos e espacos no final, caracteres de controle e nomes como `..` agora viram nomes de arquivo validos dentro da pasta Fluxo Music.

## Temas
- Os 30 temas de anime mostram etiquetas do layout (posicao do menu, do player e formato da fila), e a busca de temas encontra por essas etiquetas: experimente "menu no topo" ou "player flutuante".
- Cada filtro de temas mostra quantos temas ele tem para a busca atual.
- Campos de horario do tema automatico nao cortam mais o horario.

## Acessibilidade
- Contorno de foco visivel ao navegar com o teclado em todos os temas, inclusive nos sliders de volume e equalizador.
- Com a opcao do sistema "reduzir animacoes" ligada, as animacoes e transicoes da interface ficam desligadas (os indicadores de carregamento continuam girando).

## Instalacao
Baixe e execute **Fluxo-Music-Setup-3.9.38.exe** nos arquivos desta release. Nao precisa baixar o codigo fonte. Quem ja utiliza o Fluxo recebe esta versao pelo atualizador automatico.
