// Idioma da interface. The app's text is written in Portuguese inside the code; this
// module swaps whole phrases on screen (text, placeholders, tooltips) for English or
// Spanish, and in Portuguese puts back the accents older screens were written without.
// Track names, artists, chat and lyrics are never touched.
(function () {
    'use strict';

    const KEY = 'fluxo_language';
    const LANGS = { pt: 'Português', en: 'English', es: 'Español' };
    const lang = LANGS[localStorage.getItem(KEY)] ? localStorage.getItem(KEY) : 'pt';

    // source text -> [Portuguese with accents (or ''), English, Spanish]
    const PHRASES = {
        // Navigation
        'Fila Atual': ['', 'Current Queue', 'Cola actual'],
        'Apoiar Fluxo': ['', 'Support Fluxo', 'Apoyar Fluxo'],
        'Sessão Compart.': ['', 'Shared Session', 'Sesión compartida'],
        'Rádios Ao Vivo': ['', 'Live Radio', 'Radios en vivo'],
        'Biblioteca': ['', 'Library', 'Biblioteca'],
        'Inbox': ['', 'Inbox', 'Bandeja'],
        'Favoritas': ['', 'Favorites', 'Favoritas'],
        'Histórico Recente': ['', 'Recent History', 'Historial reciente'],
        'Letra da Música': ['', 'Lyrics', 'Letra'],
        'Equalizador': ['', 'Equalizer', 'Ecualizador'],
        'Sleep Timer': ['', 'Sleep Timer', 'Temporizador'],
        'Central Fluxo': ['', 'Fluxo Hub', 'Central Fluxo'],
        'Temas & UI': ['', 'Themes & UI', 'Temas e interfaz'],
        'Atalhos (Hotkeys)': ['', 'Shortcuts (Hotkeys)', 'Atajos (teclas)'],
        'Changelog': ['', 'Changelog', 'Novedades'],
        'MODO FESTA': ['', 'PARTY MODE', 'MODO FIESTA'],
        'MINI PLAYER': ['', 'MINI PLAYER', 'MINI REPRODUCTOR'],
        // Player
        'SISTEMA INICIADO': ['', 'SYSTEM READY', 'SISTEMA INICIADO'],
        'Aguardando comando': ['', 'Waiting for a command', 'Esperando una orden'],
        'Aleatório': ['', 'Shuffle', 'Aleatorio'],
        'Anterior': ['', 'Previous', 'Anterior'],
        'Próximo': ['', 'Next', 'Siguiente'],
        'Proxima': ['Próxima', 'Next', 'Siguiente'],
        'Repetição': ['', 'Repeat', 'Repetir'],
        'Play/Pause': ['', 'Play/Pause', 'Reproducir/Pausa'],
        'Auto-Mix (Rádio Infinito)': ['', 'Auto-Mix (endless radio)', 'Auto-Mix (radio infinita)'],
        'Transição Suave (Crossfade)': ['', 'Smooth transition (crossfade)', 'Transición suave (crossfade)'],
        'Velocidade, Reverb e DSP': ['', 'Speed, reverb and DSP', 'Velocidad, reverb y DSP'],
        'Ligar/Desligar Vídeo': ['', 'Video on/off', 'Activar/desactivar video'],
        'Modo Flutuante': ['', 'Floating mode', 'Modo flotante'],
        'Tela Cheia': ['', 'Fullscreen', 'Pantalla completa'],
        'Mutar/Desmutar': ['', 'Mute/Unmute', 'Silenciar/Activar sonido'],
        'Minimizar': ['', 'Minimize', 'Minimizar'],
        'Maximizar': ['', 'Maximize', 'Maximizar'],
        'Fechar': ['', 'Close', 'Cerrar'],
        'Voltar ao player': ['', 'Back to the player', 'Volver al reproductor'],
        'Sair do Modo Festa': ['', 'Leave party mode', 'Salir del modo fiesta'],
        'Sair do modo Foco ou Ambiente': ['', 'Leave focus or ambient mode', 'Salir del modo enfoque o ambiente'],
        // Search and queue
        'Busque uma musica ou cole um link de faixa, playlist ou mix...': ['Busque uma música ou cole um link de faixa, playlist ou mix...', 'Search for a song or paste a track, playlist or mix link...', 'Busca una canción o pega un enlace de pista, playlist o mix...'],
        'Busca rapida no Fluxo ou YouTube...': ['Busca rápida no Fluxo ou YouTube...', 'Quick search in Fluxo or YouTube...', 'Búsqueda rápida en Fluxo o YouTube...'],
        'Buscar': ['', 'Search', 'Buscar'],
        'Sua fila esta vazia.': ['Sua fila está vazia.', 'Your queue is empty.', 'Tu cola está vacía.'],
        'Continuar ouvindo': ['', 'Keep listening', 'Seguir escuchando'],
        'LIMPAR FILA': ['', 'CLEAR QUEUE', 'VACIAR COLA'],
        'Limpar Fila Atual': ['', 'Clear current queue', 'Vaciar cola actual'],
        'Desafixar do Topo': ['', 'Unpin from top', 'Desfijar de arriba'],
        'Procurando dados...': ['', 'Looking up data...', 'Buscando datos...'],
        'TERMINAL DE RESULTADOS': ['', 'RESULTS TERMINAL', 'TERMINAL DE RESULTADOS'],
        'SOLTE O ARQUIVO AQUI PARA ADICIONAR À FILA': ['', 'DROP THE FILE HERE TO ADD IT TO THE QUEUE', 'SUELTA EL ARCHIVO AQUÍ PARA AÑADIRLO A LA COLA'],
        'Nenhum resultado encontrado.': ['', 'No results found.', 'No se encontraron resultados.'],
        'VOLTAR': ['', 'BACK', 'VOLVER'],
        'TOCAR TUDO': ['', 'PLAY ALL', 'REPRODUCIR TODO'],
        'CANCELAR': ['', 'CANCEL', 'CANCELAR'],
        'EJETAR': ['', 'EJECT', 'EXPULSAR'],
        'Deseja ejetar todos os dados?': ['', 'Eject all data?', '¿Expulsar todos los datos?'],
        'ATENÇÃO SISTEMA': ['', 'SYSTEM WARNING', 'AVISO DEL SISTEMA'],
        'FAZER PEDIDO': ['', 'REQUEST A SONG', 'PEDIR CANCIÓN'],
        'ENVIAR PEDIDO': ['', 'SEND REQUEST', 'ENVIAR PEDIDO'],
        'Mensagem para o Anfitrião (Ex: Toca essa por favor!)...': ['', 'Message for the host (e.g. Play this one please!)...', 'Mensaje para el anfitrión (ej.: ¡Pon esta por favor!)...'],
        // Panel titles
        'FILA DE REPRODUÇÃO': ['', 'PLAY QUEUE', 'COLA DE REPRODUCCIÓN'],
        'CENTRAL FLUXO': ['', 'FLUXO HUB', 'CENTRAL FLUXO'],
        'DIRETÓRIO: BIBLIOTECA': ['', 'DIRECTORY: LIBRARY', 'DIRECTORIO: BIBLIOTECA'],
        'MUSICAS FAVORITAS': ['MÚSICAS FAVORITAS', 'FAVORITE SONGS', 'CANCIONES FAVORITAS'],
        'TOCADAS RECENTEMENTE': ['', 'RECENTLY PLAYED', 'REPRODUCIDAS RECIENTEMENTE'],
        'INBOX DE MUSICAS': ['INBOX DE MÚSICAS', 'SONG INBOX', 'BANDEJA DE CANCIONES'],
        'FREQUÊNCIAS DE RÁDIO 24/7': ['', '24/7 RADIO STATIONS', 'EMISORAS DE RADIO 24/7'],
        'SISTEMA OS: SELEÇÃO DE INTERFACE': ['', 'SYSTEM OS: INTERFACE SELECTION', 'SISTEMA OS: SELECCIÓN DE INTERFAZ'],
        'CONFIGURAÇÃO DE ATALHOS (KEYBINDS)': ['', 'SHORTCUT SETTINGS (KEYBINDS)', 'CONFIGURACIÓN DE ATAJOS'],
        'SESSÃO COMPARTILHADA (LOBBY)': ['', 'SHARED SESSION (LOBBY)', 'SESIÓN COMPARTIDA (SALA)'],
        'SESSÃO COMPARTILHADA (IDENTIFICAÇÃO)': ['', 'SHARED SESSION (NAME)', 'SESIÓN COMPARTIDA (NOMBRE)'],
        'SESSÃO COMPARTILHADA INDISPONÍVEL': ['', 'SHARED SESSION UNAVAILABLE', 'SESIÓN COMPARTIDA NO DISPONIBLE'],
        'CHANGELOG DO FLUXO': ['', 'WHAT\'S NEW IN FLUXO', 'NOVEDADES DE FLUXO'],
        'HISTORICO COM CALENDARIO': ['HISTÓRICO COM CALENDÁRIO', 'HISTORY CALENDAR', 'HISTORIAL CON CALENDARIO'],
        'DIAGNOSTICO DE REDE': ['DIAGNÓSTICO DE REDE', 'NETWORK DIAGNOSTICS', 'DIAGNÓSTICO DE RED'],
        'DIAGNOSTICO DE MIDIA': ['DIAGNÓSTICO DE MÍDIA', 'MEDIA DIAGNOSTICS', 'DIAGNÓSTICO DE MEDIOS'],
        'AUTOMACOES MUSICAIS': ['AUTOMAÇÕES MUSICAIS', 'MUSIC AUTOMATIONS', 'AUTOMATIZACIONES MUSICALES'],
        'COMENTARIOS LOCAIS': ['COMENTÁRIOS LOCAIS', 'LOCAL COMMENTS', 'COMENTARIOS LOCALES'],
        'PRESETS COMPARTILHAVEIS': ['PRESETS COMPARTILHÁVEIS', 'SHAREABLE PRESETS', 'PRESETS COMPARTIBLES'],
        'LIXEIRA DE PLAYLISTS': ['', 'PLAYLIST TRASH', 'PAPELERA DE PLAYLISTS'],
        'APOIAR O FLUXO': ['', 'SUPPORT FLUXO', 'APOYAR FLUXO'],
        'BIBLIOTECA INTELIGENTE': ['', 'SMART LIBRARY', 'BIBLIOTECA INTELIGENTE'],
        'CONQUISTAS DO FLUXO': ['', 'FLUXO ACHIEVEMENTS', 'LOGROS DE FLUXO'],
        // New screens
        'PREFERENCIAS': ['PREFERÊNCIAS', 'PREFERENCES', 'PREFERENCIAS'],
        'Preferencias': ['Preferências', 'Preferences', 'Preferencias'],
        'reproducao e app': ['reprodução e app', 'playback and app', 'reproducción y app'],
        'RETROSPECTIVA': ['', 'YOUR YEAR IN MUSIC', 'RETROSPECTIVA'],
        'Retrospectiva': ['', 'Year in music', 'Retrospectiva'],
        'suas estatisticas': ['suas estatísticas', 'your stats', 'tus estadísticas'],
        'Mais ouvidas': ['', 'Most played', 'Más escuchadas'],
        'Artistas': ['', 'Artists', 'Artistas'],
        'Quando voce ouve': ['Quando você ouve', 'When you listen', 'Cuándo escuchas'],
        'ouvindo': ['', 'listening', 'escuchando'],
        'musicas tocadas': ['músicas tocadas', 'songs played', 'canciones reproducidas'],
        'artistas': ['', 'artists', 'artistas'],
        'dia seguido': ['', 'day streak', 'día seguido'],
        'dias seguidos': ['', 'day streak', 'días seguidos'],
        '7 dias': ['', '7 days', '7 días'],
        '30 dias': ['', '30 days', '30 días'],
        '12 meses': ['', '12 months', '12 meses'],
        'Tudo': ['', 'All time', 'Todo'],
        'BIBLIOTECA OFFLINE': ['', 'OFFLINE LIBRARY', 'BIBLIOTECA SIN CONEXIÓN'],
        'Biblioteca offline': ['', 'Offline library', 'Biblioteca sin conexión'],
        'Tocar tudo': ['', 'Play all', 'Reproducir todo'],
        'Embaralhar': ['', 'Shuffle', 'Mezclar'],
        'Salvar playlist': ['', 'Save playlist', 'Guardar playlist'],
        'Filtrar por nome, artista ou pasta': ['', 'Filter by name, artist or folder', 'Filtrar por nombre, artista o carpeta'],
        'CELULAR E OBS': ['', 'PHONE AND OBS', 'MÓVIL Y OBS'],
        'Celular e OBS': ['', 'Phone and OBS', 'Móvil y OBS'],
        'controle remoto': ['', 'remote control', 'control remoto'],
        'Controle pelo celular': ['', 'Phone remote', 'Control desde el móvil'],
        'Painel para OBS': ['', 'OBS overlay', 'Panel para OBS'],
        'Ligar controle pelo celular': ['', 'Turn on phone remote', 'Activar control desde el móvil'],
        'Gerar novo QR': ['', 'New QR code', 'Nuevo código QR'],
        'Desligar': ['', 'Turn off', 'Apagar'],
        'Copiar endereco': ['Copiar endereço', 'Copy address', 'Copiar dirección'],
        'Copiar convite': ['', 'Copy invite', 'Copiar invitación'],
        'Criar tema': ['', 'Create theme', 'Crear tema'],
        'CRIAR TEMA': ['', 'CREATE THEME', 'CREAR TEMA'],
        'EDITAR TEMA': ['', 'EDIT THEME', 'EDITAR TEMA'],
        'Meus temas': ['', 'My themes', 'Mis temas'],
        'Salvar e aplicar': ['', 'Save and apply', 'Guardar y aplicar'],
        'Cores da capa atual': ['', 'Colors from the current cover', 'Colores de la portada actual'],
        'Cores do layout': ['', 'Layout colors', 'Colores del diseño'],
        'Voltar': ['', 'Back', 'Volver'],
        'Excluir': ['', 'Delete', 'Eliminar'],
        'Nome': ['', 'Name', 'Nombre'],
        'Layout (de qual tema)': ['', 'Layout (from which theme)', 'Diseño (de qué tema)'],
        'Compartilhar': ['', 'Share', 'Compartir'],
        'Importar codigo de um amigo': ['Importar código de um amigo', 'Import a friend\'s code', 'Importar el código de un amigo'],
        'Fundo': ['', 'Background', 'Fondo'],
        'Paineis': ['Painéis', 'Panels', 'Paneles'],
        'Texto': ['', 'Text', 'Texto'],
        'Texto fraco': ['', 'Muted text', 'Texto tenue'],
        'Destaque': ['', 'Accent', 'Acento'],
        'Segundo destaque': ['', 'Second accent', 'Segundo acento'],
        'Contraste ok.': ['', 'Contrast ok.', 'Contraste correcto.'],
        // Preferences rows
        'Normalizar volume': ['', 'Normalize volume', 'Normalizar volumen'],
        'Continuar com musicas parecidas': ['Continuar com músicas parecidas', 'Keep going with similar songs', 'Seguir con canciones parecidas'],
        'Duracao do crossfade': ['Duração do crossfade', 'Crossfade length', 'Duración del crossfade'],
        'Fechar para a bandeja': ['', 'Close to tray', 'Cerrar a la bandeja'],
        'Tema surpresa ao abrir': ['', 'Surprise theme on start', 'Tema sorpresa al abrir'],
        'Rodizio de temas': ['Rodízio de temas', 'Theme rotation', 'Rotación de temas'],
        'Desligado': ['', 'Off', 'Desactivado'],
        'A cada musica': ['A cada música', 'Every song', 'En cada canción'],
        'A cada 15 minutos': ['', 'Every 15 minutes', 'Cada 15 minutos'],
        'A cada hora': ['', 'Every hour', 'Cada hora'],
        'Recentes': ['', 'Recent', 'Recientes'],
        'Troca de tema sozinho a cada musica ou de tempos em tempos. Com duas ou mais favoritas, so entre elas. O dia/noite automatico tem prioridade.': ['Troca de tema sozinho a cada música ou de tempos em tempos. Com duas ou mais favoritas, só entre elas. O dia/noite automático tem prioridade.', 'Switches theme by itself on every song or every so often. With two or more favorites, only among them. Day/night automation comes first.', 'Cambia de tema solo en cada canción o cada cierto tiempo. Con dos o más favoritos, solo entre ellos. El día/noche automático tiene prioridad.'],
        // 4.0: command palette, playlist theme and welcome view
        'Acao': ['Ação', 'Action', 'Acción'],
        'Musica': ['Música', 'Song', 'Canción'],
        'Tema': ['', 'Theme', 'Tema'],
        'Manter o atual': ['', 'Keep the current one', 'Mantener el actual'],
        'Tema aleatorio': ['Tema aleatório', 'Random theme', 'Tema aleatorio'],
        'Setas para escolher, Enter para abrir, Esc para fechar.': ['', 'Arrows to choose, Enter to open, Esc to close.', 'Flechas para elegir, Enter para abrir, Esc para cerrar.'],
        'Nada no Fluxo com esse nome. Pressione Enter para buscar no YouTube.': ['', 'Nothing in Fluxo with that name. Press Enter to search YouTube.', 'Nada en Fluxo con ese nombre. Pulsa Enter para buscar en YouTube.'],
        'Novidades da 4.0': ['', 'What is new in 4.0', 'Novedades de la 4.0'],
        'Bem-vindo ao': ['', 'Welcome to', 'Bienvenido a'],
        'A maior atualizacao do Fluxo. Veja o que mudou e escolha um tema para comecar.': ['A maior atualização do Fluxo. Veja o que mudou e escolha um tema para começar.', 'The biggest Fluxo update yet. See what changed and pick a theme to start.', 'La mayor actualización de Fluxo. Mira qué cambió y elige un tema para empezar.'],
        'Experimente um tema novo': ['', 'Try a new theme', 'Prueba un tema nuevo'],
        'Comecar': ['Começar', 'Start', 'Empezar'],
        'Ver todos os temas': ['', 'See every theme', 'Ver todos los temas'],
        'Abrir a paleta (Ctrl+K)': ['', 'Open the palette (Ctrl+K)', 'Abrir la paleta (Ctrl+K)'],
        'Aprender com as musicas puladas': ['Aprender com as músicas puladas', 'Learn from skipped songs', 'Aprender de las canciones saltadas'],
        'Pular uma musica nos primeiros 30 segundos faz o Auto-Mix sugerir menos esse artista; ouvir ate o fim faz sugerir mais. Desligar para de aprender e ignora o que ja foi aprendido.': ['Pular uma música nos primeiros 30 segundos faz o Auto-Mix sugerir menos esse artista; ouvir até o fim faz sugerir mais. Desligar para de aprender e ignora o que já foi aprendido.', 'Skipping a song in its first 30 seconds makes Auto-Mix suggest that artist less; listening to the end makes it suggest more. Turning it off stops learning and ignores what was learned.', 'Saltar una canción en sus primeros 30 segundos hace que Auto-Mix sugiera menos a ese artista; escucharla hasta el final hace que lo sugiera más. Desactivarlo deja de aprender e ignora lo aprendido.'],
        'Experimentar por 10 segundos': ['', 'Try it for 10 seconds', 'Probar por 10 segundos'],
        'Manter': ['', 'Keep', 'Mantener'],
        '120 temas novos': ['', '120 new themes', '120 temas nuevos'],
        '60 de jogos e 60 de animes, cada um mudando o layout do app. Agora sao 252.': ['60 de jogos e 60 de animes, cada um mudando o layout do app. Agora são 252.', '60 from games and 60 from anime, each one changing the app layout. 252 in total now.', '60 de juegos y 60 de anime, cada uno cambia el diseño de la app. Ahora son 252.'],
        'Paleta de comandos': ['', 'Command palette', 'Paleta de comandos'],
        'Ctrl+K busca musicas, playlists, temas e qualquer acao do app.': ['Ctrl+K busca músicas, playlists, temas e qualquer ação do app.', 'Ctrl+K finds songs, playlists, themes and any app action.', 'Ctrl+K busca canciones, playlists, temas y cualquier acción de la app.'],
        'Tema por playlist': ['', 'Theme per playlist', 'Tema por playlist'],
        'Cada playlist pode entrar com o proprio tema quando comeca a tocar.': ['Cada playlist pode entrar com o próprio tema quando começa a tocar.', 'Each playlist can bring its own theme when it starts playing.', 'Cada playlist puede traer su propio tema cuando empieza a sonar.'],
        'Tema surpresa': ['', 'Surprise theme', 'Tema sorpresa'],
        'O Fluxo pode abrir com um tema diferente a cada vez (Preferencias).': ['O Fluxo pode abrir com um tema diferente a cada vez (Preferências).', 'Fluxo can open with a different theme every time (Preferences).', 'Fluxo puede abrirse con un tema distinto cada vez (Preferencias).'],
        'Instalador novo': ['', 'New installer', 'Instalador nuevo'],
        'Em portugues, com escolha de pasta e atalhos na area de trabalho e no menu Iniciar.': ['Em português, com escolha de pasta e atalhos na área de trabalho e no menu Iniciar.', 'Lets you pick the folder and adds desktop and Start menu shortcuts.', 'Permite elegir la carpeta y crea accesos directos en el escritorio y en el menú Inicio.'],
        'Cada vez que o Fluxo abre, entra com um tema diferente. Com duas ou mais favoritas, sorteia so entre elas.': ['Cada vez que o Fluxo abre, entra com um tema diferente. Com duas ou mais favoritas, sorteia só entre elas.', 'Every time Fluxo opens it starts with a different theme. With two or more favorites it picks only among them.', 'Cada vez que Fluxo se abre, empieza con un tema distinto. Con dos o más favoritos, elige solo entre ellos.'],
        'Cores da capa no tema': ['', 'Cover colors in the theme', 'Colores de la portada en el tema'],
        'Relatorio de erros': ['Relatório de erros', 'Error report', 'Informe de errores'],
        'Copiar relatorio': ['Copiar relatório', 'Copy report', 'Copiar informe'],
        'Idioma': ['', 'Language', 'Idioma'],
        'Automatico (pelo ritmo)': ['Automático (pelo ritmo)', 'Automatic (by tempo)', 'Automático (por ritmo)'],
        'Karaoke': ['Karaokê', 'Karaoke', 'Karaoke'],
        'Deixa musicas baixas e altas com volume parecido, sem precisar mexer no volume a cada faixa.': ['Deixa músicas baixas e altas com volume parecido, sem precisar mexer no volume a cada faixa.', 'Makes quiet and loud songs play at a similar volume, so you do not have to adjust it every track.', 'Hace que las canciones bajas y altas suenen a un volumen parecido, sin tocar el volumen en cada pista.'],
        'Quando a fila acaba, o Fluxo toca uma musica parecida em vez de parar, evitando repetir o mesmo artista em seguida.': ['Quando a fila acaba, o Fluxo toca uma música parecida em vez de parar, evitando repetir o mesmo artista em seguida.', 'When the queue ends, Fluxo plays a similar song instead of stopping, without repeating the same artist back to back.', 'Cuando la cola termina, Fluxo pone una canción parecida en vez de parar, sin repetir el mismo artista seguido.'],
        'Vale quando o crossfade esta ligado. Cada playlist pode ter a sua propria duracao na tela da playlist.': ['Vale quando o crossfade está ligado. Cada playlist pode ter a sua própria duração na tela da playlist.', 'Used when crossfade is on. Each playlist can have its own length on the playlist screen.', 'Se usa cuando el crossfade está activado. Cada playlist puede tener su propia duración en su pantalla.'],
        'O X esconde o Fluxo perto do relogio e a musica continua. Clique no icone para voltar; Sair fica no menu do icone.': ['O X esconde o Fluxo perto do relógio e a música continua. Clique no ícone para voltar; Sair fica no menu do ícone.', 'The X hides Fluxo next to the clock and the music keeps playing. Click the icon to come back; Quit is in the icon menu.', 'La X oculta Fluxo junto al reloj y la música sigue. Haz clic en el icono para volver; Salir está en el menú del icono.'],
        'Idioma das telas principais. Para trocar, o app recarrega a tela (a musica para).': ['Idioma das telas principais. Para trocar, o app recarrega a tela (a música para).', 'Language of the main screens. Changing it reloads the window (the music stops).', 'Idioma de las pantallas principales. Al cambiarlo la ventana se recarga (la música se detiene).'],
        'A cada musica, o tema pega as cores da capa do album. Em um tema seu, muda so os destaques.': ['A cada música, o tema pega as cores da capa do álbum. Em um tema seu, muda só os destaques.', 'With every song the theme takes the colors of the album cover. On a theme of your own only the accents change.', 'Con cada canción el tema toma los colores de la portada. En un tema tuyo solo cambian los acentos.'],
        'Os erros ficam guardados so no seu PC. Copie o relatorio para mandar a quem for ajudar; ele nao tem seu nome de usuario nem suas musicas.': ['Os erros ficam guardados só no seu PC. Copie o relatório para mandar a quem for ajudar; ele não tem seu nome de usuário nem suas músicas.', 'Errors are kept only on your PC. Copy the report to send it to whoever is helping you; it has neither your user name nor your songs.', 'Los errores se guardan solo en tu PC. Copia el informe para enviarlo a quien te ayude; no incluye tu nombre de usuario ni tus canciones.']
    };

    const lookup = new Map();
    Object.entries(PHRASES).forEach(([source, [pt, en, es]]) => {
        const target = { pt: pt || source, en, es }[lang];
        if (target && target !== source) lookup.set(source, target);
    });

    const SKIP = '.result-title, .result-artist, .np-title, .np-artist, #title, #artist, .mp-chat-msg, .lyric-line, .lyrics-text, .karaoke-overlay, .offline-track-text, .theme-tags, .stats-columns ol, .yt-import-root .result-item, code, script, style';
    const ATTRS = ['placeholder', 'title', 'aria-label'];

    function translateText(value) {
        const trimmed = value.trim();
        if (!trimmed) return null;
        const hit = lookup.get(trimmed);
        return hit ? value.replace(trimmed, hit) : null;
    }

    function translateElementAttrs(element) {
        ATTRS.forEach(attr => {
            const value = element.getAttribute?.(attr);
            if (!value) return;
            const next = translateText(value);
            if (next && next !== value) element.setAttribute(attr, next);
        });
    }

    // The player shows these two before any track loads, inside fields that otherwise hold track names.
    const IDLE_TEXT = new Set(['SISTEMA INICIADO', 'Aguardando comando']);

    function translateTree(root) {
        if (!lookup.size || !root) return;
        if (root.nodeType === Node.TEXT_NODE) {
            const parent = root.parentElement;
            if (!parent || (parent.closest(SKIP) && !IDLE_TEXT.has(root.nodeValue.trim()))) return;
            const next = translateText(root.nodeValue);
            if (next && next !== root.nodeValue) root.nodeValue = next;
            return;
        }
        if (root.nodeType !== Node.ELEMENT_NODE || root.closest(SKIP)) return;
        translateElementAttrs(root);
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
            acceptNode: node => (node.nodeType === Node.ELEMENT_NODE && node.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
        });
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (node.nodeType === Node.TEXT_NODE) {
                const next = translateText(node.nodeValue);
                if (next && next !== node.nodeValue) node.nodeValue = next;
            } else {
                translateElementAttrs(node);
            }
        }
    }

    function start() {
        document.documentElement.lang = { pt: 'pt-BR', en: 'en', es: 'es' }[lang];
        if (!lookup.size) return;
        translateTree(document.body);
        ['title', 'artist'].forEach(id => {
            const element = document.getElementById(id);
            if (element && IDLE_TEXT.has(element.textContent.trim())) element.textContent = lookup.get(element.textContent.trim()) || element.textContent;
        });
        new MutationObserver(mutations => {
            mutations.forEach(mutation => {
                if (mutation.type === 'attributes') translateElementAttrs(mutation.target);
                else mutation.addedNodes.forEach(translateTree);
            });
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ATTRS });
    }

    window.FluxoPrefs?.addRow({
        id: 'prefLanguage',
        title: 'Idioma',
        hint: 'Idioma das telas principais. Para trocar, o app recarrega a tela (a musica para).',
        control: {
            html: id => `<select id="${id}" class="inline-input">${Object.entries(LANGS).map(([code, label]) => `<option value="${code}" ${code === lang ? 'selected' : ''}>${label}</option>`).join('')}</select>`,
            bind: element => element.addEventListener('change', () => {
                localStorage.setItem(KEY, element.value);
                location.reload();
            })
        }
    });

    window.FluxoI18n = { lang, t: text => lookup.get(text) || text, translateTree };
    start();
})();
