# Assinar o instalador do Windows

Sem assinatura digital, o Windows SmartScreen mostra "O Windows protegeu o
computador" para quem baixa o Fluxo. Para assinar e preciso um **certificado de
assinatura de codigo** (code signing), comprado de uma autoridade certificadora
(por exemplo Certum, Sectigo, DigiCert, SSL.com). Nao da para gerar um valido
sozinho. Certificados "Open Source" da Certum costumam ser a opcao mais barata
para projetos abertos.

## Com o certificado em maos

O `electron-builder` assina automaticamente quando encontra estas variaveis:

| Variavel | Conteudo |
| --- | --- |
| `CSC_LINK` | arquivo `.pfx` em base64 (ou caminho para ele) |
| `CSC_KEY_PASSWORD` | senha do `.pfx` |

### No GitHub Actions

1. Converta o certificado: `base64 -w0 certificado.pfx > cert.txt`
   (no PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("certificado.pfx"))`).
2. Em *Settings > Secrets and variables > Actions*, crie os segredos
   `WINDOWS_CERTIFICATE` (conteudo do cert.txt) e `WINDOWS_CERTIFICATE_PASSWORD`.
3. Crie uma tag de versao (`git tag v3.9.40 && git push --tags`). O workflow
   *Fluxo Desktop* roda os testes, gera e assina o instalador e deixa o `.exe`
   nos artefatos da execucao.

### No seu PC

```
set CSC_LINK=C:\caminho\certificado.pfx
set CSC_KEY_PASSWORD=sua-senha
npm run build
```

Certificados novos ganham reputacao no SmartScreen aos poucos: os primeiros
downloads ainda podem mostrar o aviso. Certificados EV eliminam o aviso desde o
inicio, mas exigem um token USB ou assinatura em nuvem e custam mais.

Nunca coloque o `.pfx` ou a senha no repositorio (o `.gitignore` ja bloqueia
`*.pfx`).
