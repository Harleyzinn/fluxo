# Componentes de Terceiros

| Componente | Versao | Licenca | Fonte |
| --- | --- | --- | --- |
| NewPipeExtractor | v0.26.5 | GPL-3.0-or-later | https://github.com/TeamNewPipe/NewPipeExtractor/tree/v0.26.5 |
| AndroidX Media3 | 1.9.4 | Apache-2.0 | https://github.com/androidx/media |
| AndroidX WorkManager | 2.11.2 | Apache-2.0 | https://android.googlesource.com/platform/frameworks/support/+/androidx-main/work/ |
| Capacitor | 8.3.4 | MIT | https://github.com/ionic-team/capacitor |
| OkHttp | 4.12.0 | Apache-2.0 | https://github.com/square/okhttp |
| Lucide | 0.468.0 | ISC | https://github.com/lucide-icons/lucide |

Os arquivos de icone e as paletas Fluxo vieram do projeto existente. A licenca do Lucide acompanha `www/vendor/LUCIDE-LICENSE`. As dependencias transitivas e suas versoes sao determinadas por `package-lock.json` e Gradle; seus respectivos avisos de licenca permanecem aplicaveis.

O codigo do aplicativo mobile correspondente ao APK acompanha a entrega. Ao redistribuir o APK, distribua este codigo e a licenca GPL no mesmo local. A copia de desenvolvimento anterior e o aplicativo desktop nao fazem parte do novo pacote mobile.

## Fontes embutidas (SIL Open Font License 1.1)

- Bricolage Grotesque (variavel), via `@fontsource-variable/bricolage-grotesque` 5.3.2. Licenca em `www/fonts/OFL-Bricolage-Grotesque.txt`.
- Figtree (variavel), via `@fontsource-variable/figtree` 5.3.1. Licenca em `www/fonts/OFL-Figtree.txt`.

Os arquivos `woff2` ficam em `www/fonts/` e sao carregados localmente; o aplicativo nao busca fontes na internet.
