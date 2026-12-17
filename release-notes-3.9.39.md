# Fluxo Music 3.9.39

## Atalhos
- Com "Atalhos em Segundo Plano" ligado, os atalhos padrao (Espaco, Seta para cima e Seta para baixo) eram registrados no Windows inteiro: enquanto o Fluxo estava aberto, a barra de espaco e as setas paravam de funcionar em outros programas. Agora so atalhos com Ctrl, Alt, Win ou teclas F (F1 a F24) viram globais; os outros continuam funcionando com o Fluxo em foco.
- A tela de atalhos mostra quais atalhos ficaram so no app e quais ja estao em uso por outro programa (antes falhavam em silencio).
- Teclas de midia do teclado (play/pause, proxima, anterior) controlam o Fluxo quando os atalhos globais estao ligados.

## Seguranca
- A janela principal ganhou uma Content-Security-Policy: so executa scripts do proprio app e do Firebase usado pela sessao compartilhada. Um script injetado de qualquer outro endereco e recusado.
- Os tres botoes que ainda usavam codigo embutido no HTML (cancelar pedido, alterar identidade e voltar ao lobby) foram reescritos.

## Instalacao
Baixe e execute **Fluxo-Music-Setup-3.9.39.exe** nos arquivos desta release. Nao precisa baixar o codigo fonte. Quem ja utiliza o Fluxo recebe esta versao pelo atualizador automatico.
