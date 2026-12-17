# Sessao compartilhada: login anonimo e regras do Firebase

A partir da 3.9.40 cada pessoa entra na Sala com um **login anonimo** do Firebase
(sem e-mail nem senha). As regras do banco usam esse login para saber quem e o
anfitriao:

- so o anfitriao muda a fila, as configuracoes, expulsa pessoas e encerra a sala;
- convidados so entram depois que o anfitriao aceita o pedido;
- cada pessoa so escreve o proprio nome, o proprio pedido de entrada e os proprios votos;
- chat, reacoes e pedidos de musica so aceitam quem esta na sala;
- salas param de aceitar alteracoes 24 h depois de criadas.

As regras ficam em `firebase.database.rules.json`, geradas por
`tools/firebase-rules.py`. O teste `npm run test:rules` roda 33 verificacoes no
emulador do Firebase (precisa de Java).

## Como ativar (na ordem)

1. **Ligue o login anonimo:** Firebase Console > projeto *fluxo-music* >
   Authentication > Sign-in method > Anonymous > Ativar.
2. **Publique o app 3.9.40** e espere a maioria das pessoas atualizar. Versoes
   antigas nao fazem login e, com as regras novas, nao conseguem criar nem entrar
   em salas.
3. **Teste no seu PC:** crie uma sala no Fluxo e entre com outro computador ou
   outro usuario do Windows. As regras antigas continuam valendo ate o passo 4,
   entao isso so confirma que o login anonimo funciona.
4. **Publique as regras:** `npx firebase deploy --only database` (com
   `npx firebase login` antes, se for a primeira vez).

Se algo der errado depois do passo 4, publique de novo a versao anterior do
arquivo de regras (`git show v3.9.39:firebase.database.rules.json`).

## O que continua visivel

Quem tem login e sabe o codigo de 4 letras de uma sala consegue ler a sala
(fila, nomes e chat): o convidado precisa ver a sala antes de ser aceito, e no
Realtime Database a leitura vale para a sala inteira. Ninguem consegue listar as
salas existentes.
