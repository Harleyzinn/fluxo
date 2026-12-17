// Fluxo theme registry: every theme the picker lists, in display order.
// Loaded before script.js. Volume seven is written by tools/anime-themes.py.
const FLUXO_THEMES_NEW_IN = '3.9.40';
const REWORKED_THEMES = [
    { id: 'minecraft', name: 'Minecraft / Mesa de Trabalho', desc: 'Inventario em blocos: hotbar no rodape, fila em slots e player no topo.', icon: 'ph-cube', category: 'games', colors: ['#332d26', '#7fd14f', '#f2c84b'], tags: ['menu no rodape', 'player no topo', 'fila em grade'] },
    { id: 'souleater', name: 'Soul Eater / Academia Gotica', desc: 'Manga gotico torto: lua amarela, cartas inclinadas e player lateral esquerdo.', icon: 'ph-moon-stars', category: 'anime', colors: ['#1f1822', '#ffd23f', '#ff5a5f'], tags: ['menu a direita', 'player lateral', 'fila deslocada'] },
    { id: 'adolla', name: 'Adolla (Fire Force) / Chama Negra', desc: 'Chamas pretas e brancas com brasa fria, trilho de icones a direita e fila em fichas.', icon: 'ph-fire', category: 'anime', colors: ['#16161b', '#d9d2ff', '#ff6b3d'], tags: ['menu de icones a direita', 'player embaixo', 'fila em ingressos'] },
    { id: 'excalibur', name: 'Dark Excalibur / Energia Void', desc: 'Armadura escura com filetes dourados, energia ciano, menu no topo e player lateral.', icon: 'ph-sword', category: 'games', colors: ['#161b25', '#e0bd62', '#4fe3e0'], tags: ['menu no topo', 'player lateral', 'fila em grade'] },
    { id: 'error', name: 'Fatal Error / Tela de Falha', desc: 'Tela de travamento azul em monoespacado: trilho de icones, player flutuante e linhas de varredura.', icon: 'ph-warning-octagon', category: 'design', colors: ['#0c3aa8', '#ffe066', '#7fe0ff'], tags: ['menu de icones', 'player flutuante', 'fila em lista'] }
];
const VOLUME_SEVEN_THEMES = [
    { id: 'demonslayer', name: 'Demon Slayer / Corpo de Cacadores', desc: 'Haori xadrez, glicinias e um player lateral de vigilia.', icon: 'ph-sword', category: 'anime', colors: ['#1a2620', '#4fc99a', '#ef6a5a'], tags: ['menu a esquerda', 'player lateral', 'fila em lista'] },
    { id: 'heroacademia', name: 'My Hero Academia / Agencia', desc: 'Quadrinho de herois: retícula, balões e menu no topo.', icon: 'ph-lightning', category: 'anime', colors: ['#fffdf6', '#1f4fbf', '#c8362a'], tags: ['menu no topo', 'player embaixo', 'fila em grade'] },
    { id: 'hunterxhunter', name: 'Hunter x Hunter / Licenca', desc: 'Carteira de licenca, trilho de icones e player no topo.', icon: 'ph-identification-card', category: 'anime', colors: ['#f8fbf6', '#23724a', '#b3392c'], tags: ['menu de icones', 'player no topo', 'fila em ingressos'] },
    { id: 'alchemist', name: 'Fullmetal Alchemist / Circulo', desc: 'Circulos de transmutacao, latao e menu a direita.', icon: 'ph-circle-notch', category: 'anime', colors: ['#2a211a', '#e0ac4a', '#e2685c'], tags: ['menu a direita', 'player embaixo', 'fila em lista'] },
    { id: 'bleach', name: 'Bleach / Sociedade das Almas', desc: 'Preto e branco absoluto, placar de indices e player no topo.', icon: 'ph-moon', category: 'anime', colors: ['#151517', '#ff8a2a', '#7ab4ff'], tags: ['menu a esquerda', 'player no topo', 'fila em partitura'] },
    { id: 'spyfamily', name: 'Spy x Family / Operacao Strix', desc: 'Dossie anos 60, menu no rodape e player flutuante.', icon: 'ph-detective', category: 'anime', colors: ['#fbf5e8', '#a2342c', '#2f6266'], tags: ['menu no rodape', 'player flutuante', 'fila deslocada'] },
    { id: 'frieren', name: 'Frieren / Diario de Viagem', desc: 'Grimorio pastel, trilho a direita e player flutuante.', icon: 'ph-sparkle', category: 'anime', colors: ['#fafbfc', '#3f6f9a', '#7d5aa6'], tags: ['menu de icones a direita', 'player flutuante', 'fila em lista'] },
    { id: 'mobpsycho', name: 'Mob Psycho 100 / Medidor', desc: 'Medidor de emocao no deck, menu no topo e player lateral.', icon: 'ph-gauge', category: 'anime', colors: ['#ffffff', '#6236c9', '#d23c70'], tags: ['menu no topo', 'player lateral', 'fila em lista'] },
    { id: 'onepunch', name: 'One Punch Man / Um Soco', desc: 'Minimalismo plano, marca gigante e fila em grade.', icon: 'ph-hand-fist', category: 'anime', colors: ['#ffffff', '#c8102e', '#1a5fa8'], tags: ['menu a esquerda', 'player embaixo', 'fila em grade'] },
    { id: 'tokyoghoul', name: 'Tokyo Ghoul / Anteiku', desc: 'Kagune vermelho, menu a direita e player lateral esquerdo.', icon: 'ph-mask-sad', category: 'anime', colors: ['#1a1214', '#ff4d5a', '#a9b0b8'], tags: ['menu a direita', 'player lateral', 'fila em ingressos'] },
    { id: 'haikyuu', name: 'Haikyuu / Quadra', desc: 'Placar de jogo, linhas de quadra e menu no topo.', icon: 'ph-volleyball', category: 'anime', colors: ['#1a2440', '#ff8f33', '#f5cf55'], tags: ['menu no topo', 'player embaixo', 'fila em partitura'] },
    { id: 'gurrenlagann', name: 'Gurren Lagann / Espiral', desc: 'Espiral de broca, cantos chanfrados e player no topo.', icon: 'ph-spiral', category: 'anime', colors: ['#27140c', '#ff6a2e', '#58bdff'], tags: ['menu a esquerda', 'player no topo', 'fila deslocada'] },
    { id: 'killlakill', name: 'Kill la Kill / Uniforme', desc: 'Tipografia gigante, trilho de icones e player lateral.', icon: 'ph-scissors', category: 'anime', colors: ['#141414', '#ff2a3d', '#f5f5f5'], tags: ['menu de icones', 'player lateral', 'fila em partitura'] },
    { id: 'steinsgate', name: 'Steins;Gate / Divergencia', desc: 'Tubos nixie, laboratorio e indice numerado.', icon: 'ph-clock-countdown', category: 'anime', colors: ['#17120c', '#ffa244', '#6fd3c7'], tags: ['menu a esquerda', 'player embaixo', 'fila em lista'] },
    { id: 'codegeass', name: 'Code Geass / Xeque', desc: 'Tabuleiro de xadrez, menu a direita e player no topo.', icon: 'ph-crown', category: 'anime', colors: ['#1c1429', '#e05ad8', '#e8c15a'], tags: ['menu a direita', 'player no topo', 'fila em grade'] },
    { id: 'berserk', name: 'Berserk / Marca', desc: 'Ferro rebitado, player flutuante e fila de ingressos.', icon: 'ph-shield', category: 'anime', colors: ['#1a1816', '#d0503f', '#a9a99f'], tags: ['menu a esquerda', 'player flutuante', 'fila em ingressos'] },
    { id: 'vinland', name: 'Vinland Saga / Mar do Norte', desc: 'Ondas, menu no topo e player flutuante sobre o mar.', icon: 'ph-anchor', category: 'anime', colors: ['#f5f8f9', '#255a7a', '#a0532a'], tags: ['menu no topo', 'player flutuante', 'fila em lista'] },
    { id: 'edgerunners', name: 'Cyberpunk Edgerunners / Netrunner', desc: 'Neon amarelo, menu no rodape e player lateral.', icon: 'ph-cpu', category: 'anime', colors: ['#151a22', '#f6e94b', '#3ee6d6'], tags: ['menu no rodape', 'player lateral', 'fila deslocada'] },
    { id: 'ghostshell', name: 'Ghost in the Shell / Secao 9', desc: 'Rede de dados, trilho a direita e player no topo.', icon: 'ph-globe-hemisphere-west', category: 'anime', colors: ['#0d1d18', '#3de6a2', '#86b8ff'], tags: ['menu de icones a direita', 'player no topo', 'fila em lista'] },
    { id: 'violet', name: 'Violet Evergarden / Cartas', desc: 'Papel pautado, maquina de escrever e fila de cartas.', icon: 'ph-envelope-open', category: 'anime', colors: ['#fbf7ef', '#2e4a7d', '#a1445a'], tags: ['menu a esquerda', 'player embaixo', 'fila deslocada'] },
    { id: 'bocchi', name: 'Bocchi the Rock / Pedaleira', desc: 'Pedais de guitarra no menu, menu a direita e fila em grade.', icon: 'ph-guitar', category: 'anime', colors: ['#fff4f7', '#c1306b', '#2a69ab'], tags: ['menu a direita', 'player flutuante', 'fila em grade'] },
    { id: 'oshinoko', name: 'Oshi no Ko / Palco', desc: 'Estrelas nos olhos, menu no topo e player lateral esquerdo.', icon: 'ph-star-four', category: 'anime', colors: ['#22142f', '#ff6cbc', '#86dcff'], tags: ['menu no topo', 'player lateral', 'fila em lista'] },
    { id: 'bluelock', name: 'Blue Lock / Ego', desc: 'Prancheta tatica, trilho de icones e fila em grade.', icon: 'ph-soccer-ball', category: 'anime', colors: ['#10203f', '#4f93ff', '#c8f04b'], tags: ['menu de icones', 'player embaixo', 'fila em grade'] },
    { id: 'sololeveling', name: 'Solo Leveling / Sistema', desc: 'Janela de sistema, menu no rodape e player no topo.', icon: 'ph-sword', category: 'anime', colors: ['#0f1830', '#55a8ff', '#b585ff'], tags: ['menu no rodape', 'player no topo', 'fila em lista'] },
    { id: 'madeinabyss', name: 'Made in Abyss / Camadas', desc: 'Camadas de profundidade, menu no topo e placar de indice.', icon: 'ph-stack', category: 'anime', colors: ['#f6efe1', '#8a3b1d', '#2c6a6a'], tags: ['menu no topo', 'player flutuante', 'fila em partitura'] },
    { id: 'champloo', name: 'Samurai Champloo / Edo Beats', desc: 'Hip-hop de Edo, disco e player lateral direito.', icon: 'ph-vinyl-record', category: 'anime', colors: ['#faf3e3', '#ae3a1a', '#265f6c'], tags: ['menu a esquerda', 'player lateral', 'fila deslocada'] },
    { id: 'trigun', name: 'Trigun / Planeta Areia', desc: 'Deserto de dois sois, menu a direita e placar de indice.', icon: 'ph-sun-dim', category: 'anime', colors: ['#fbf1dc', '#b0241c', '#1d6a86'], tags: ['menu a direita', 'player embaixo', 'fila em partitura'] },
    { id: 'yuyuhakusho', name: 'Yu Yu Hakusho / Detetive', desc: 'Energia espiritual, trilho de icones e player no topo.', icon: 'ph-hand-pointing', category: 'anime', colors: ['#16261b', '#62d66f', '#ffcf43'], tags: ['menu de icones', 'player no topo', 'fila deslocada'] },
    { id: 'lain', name: 'Serial Experiments Lain / Wired', desc: 'Fios eletricos, protocolo e player flutuante.', icon: 'ph-plugs-connected', category: 'anime', colors: ['#12121a', '#c9a0ff', '#ff7373'], tags: ['menu a esquerda', 'player flutuante', 'fila em ingressos'] },
    { id: 'kaguya', name: 'Kaguya-sama / Conselho', desc: 'Sala do conselho estudantil, menu no rodape e fila em grade.', icon: 'ph-heart-half', category: 'anime', colors: ['#fff7f8', '#b01f4b', '#2c5c9e'], tags: ['menu no rodape', 'player embaixo', 'fila em grade'] }
];
const VOLUME_SIX_THEMES = [
    { id: 'sakura', name: 'Sakura / Hanami', desc: 'Indice a pincel, petalas discretas e deck cor de flor.', icon: 'ph-flower', category: 'mood', colors: ['#fdf7f8', '#b23a62', '#3a2a30'] },
    { id: 'desert', name: 'Deserto / Miragem', desc: 'Gabinete queimado de sol a direita, faixas terracota e linhas de calor.', icon: 'ph-sun', category: 'mood', colors: ['#f8eedc', '#a8431c', '#2f6f73'] },
    { id: 'lanhouse', name: 'LAN House / 2003', desc: 'Barra de tarefas em degrade no rodape e abas chanfradas.', icon: 'ph-desktop-tower', category: 'design', colors: ['#f2f6fb', '#1d5fb8', '#2f7d32'] },
    { id: 'concert', name: 'Sala de Concerto / Temporada', desc: 'Cortina de veludo no topo e deck dourado de proscenio.', icon: 'ph-piano-keys', category: 'music', colors: ['#2a1118', '#e2b45a', '#d8798a'] },
    { id: 'boombox', name: 'Boombox / Rua 88', desc: 'Alto-falantes, adesivos tortos e transporte preto pesado.', icon: 'ph-speaker-hifi', category: 'music', colors: ['#1c1c1c', '#f5d90a', '#ff5aa5'] },
    { id: 'polaroid', name: 'Album de Fotos / Rolo 36', desc: 'Menu em fotos e fila em cartoes instantaneos levemente tortos.', icon: 'ph-camera', category: 'design', colors: ['#f7f4ee', '#2c2a26', '#b2452e'] },
    { id: 'mainframe', name: 'Mainframe / Cartao 80 Colunas', desc: 'Livro de cartoes perfurados, numeros de job e lampadas de console.', icon: 'ph-cpu', category: 'design', colors: ['#f4eedd', '#26231c', '#9a3412'] },
    { id: 'forest', name: 'Floresta / Musgo', desc: 'Mata fechada, pedras arredondadas e destaques cor de liquen.', icon: 'ph-tree-evergreen', category: 'mood', colors: ['#17241c', '#9ccc65', '#e0a96d'] },
    { id: 'vhs', name: 'VHS / Fita Rebobinada', desc: 'Faixas de tracking, titulos cromaticos e deck de menu na tela.', icon: 'ph-film-strip', category: 'cinema', colors: ['#141426', '#6ee7ff', '#ff6bb5'] },
    { id: 'lofiroom', name: 'Lofi / Quarto Chuvoso', desc: 'Quarto roxo ao entardecer, luz de abajur e cartoes macios.', icon: 'ph-coffee', category: 'music', colors: ['#272338', '#ffb38a', '#a5b4fc'] }
];
const VOLUME_FIVE_THEMES = [
    { id: 'vinyl', name: 'Lado B / Listening Lounge', desc: 'Gabinete de nogueira, capa em forma de disco e luz quente de bar.', icon: 'ph-vinyl-record', category: 'music', colors: ['#30241d', '#f1e6d2', '#e3a857'] },
    { id: 'aurora', name: 'Aurora Boreal / Polar Night', desc: 'Faixa de horizonte no topo e costura de aurora sobre o player.', icon: 'ph-mountains', category: 'mood', colors: ['#121d2e', '#5fe0b0', '#b590f0'] },
    { id: 'vaporwave', name: 'Plaza 1995 / Vaporwave', desc: 'Diretorio de shopping no rodape, xadrez e sombras pastel.', icon: 'ph-storefront', category: 'design', colors: ['#fdf1f7', '#167f86', '#c2367a'] },
    { id: 'zen', name: 'Jardim Zen / Karesansui', desc: 'Areia rastelada, indice centralizado e linhas largas e calmas.', icon: 'ph-leaf', category: 'mood', colors: ['#f2ede2', '#4d6b45', '#a04f37'] },
    { id: 'drafting', name: 'Planta Tecnica / Folha A1', desc: 'Grade de desenho tecnico, folhas numeradas e cotas tracejadas.', icon: 'ph-ruler', category: 'design', colors: ['#16467a', '#ffffff', '#ffd36b'] },
    { id: 'noir', name: 'Noir / Chuva de Neon', desc: 'Asfalto molhado, letreiro ambar e chuva sobre o deck.', icon: 'ph-cloud-rain', category: 'cinema', colors: ['#17181e', '#ffb347', '#ff5f7a'] },
    { id: 'riso', name: 'Zine Press / Risografia', desc: 'Impressao em duas cores, registro desalinhado e indice em blocos.', icon: 'ph-printer', category: 'design', colors: ['#fbf8f1', '#c4246c', '#1d5fae'] },
    { id: 'amber', name: 'Phosphor 84 / Terminal Ambar', desc: 'Monitor monocromatico ambar com linhas de varredura suaves.', icon: 'ph-terminal-window', category: 'design', colors: ['#1b1104', '#ffb000', '#ff7a1a'] },
    { id: 'abyss', name: 'Oceano Abissal / Bioluminescencia', desc: 'Aguas profundas, capsulas arredondadas e bordas que brilham.', icon: 'ph-drop', category: 'mood', colors: ['#08182a', '#3ef0e1', '#f26bd3'] },
    { id: 'tropicalia', name: 'Tropicalia / Verao 68', desc: 'Cartaz tropicalista: faixas verde, amarelo, laranja e azul.', icon: 'ph-sun-horizon', category: 'music', colors: ['#fffaea', '#1f7a3d', '#d2541c'] }
];
const VOLUME_FOUR_THEMES = [
    { id: 'megaman', name: 'Mega Man / Stage Select', desc: 'Laboratorio Light. Selecione sua proxima fase.', icon: 'ph-cpu', category: 'games', colors: ['#e1edf3', '#155e9a', '#a72e42'] },
    { id: 'silenthill', name: 'Silent Hill / Missing Signal', desc: 'Uma frequencia perdida na neblina.', icon: 'ph-radio', category: 'games', colors: ['#d4d9d4', '#303a36', '#7f353a'] },
    { id: 'sailormoon', name: 'Sailor Moon / Moon Prism', desc: 'Radio do observatorio lunar.', icon: 'ph-moon-stars', category: 'anime', colors: ['#eef1f9', '#62426e', '#a9325f'] },
    { id: 'akira', name: 'Akira / Neo Tokyo 2019', desc: 'Arquivo de transmissao de Neo Tokyo.', icon: 'ph-lightning', category: 'anime', colors: ['#eeeae7', '#b52330', '#21262b'] },
    { id: 'dune', name: 'Dune / Arrakis Archives', desc: 'Arquivo sonoro da Casa Atreides.', icon: 'ph-compass', category: 'cinema', colors: ['#202b2a', '#e6e9dc', '#89c6c6'] },
    { id: 'aviation', name: 'Airband / Flight Deck', desc: 'Canal aberto. Frequencia de cruzeiro.', icon: 'ph-airplane', category: 'design', colors: ['#202628', '#eff1df', '#d6bc65'] },
    { id: 'swiss', name: 'Swiss Studio / Edition 07', desc: 'Arquivo de escuta. Zurique, 1957.', icon: 'ph-layout', category: 'design', colors: ['#f3f4ef', '#1d2526', '#bc333d'] }
];
const VOLUME_THREE_THEMES = [
    { id: 'pokedex', name: 'Pokemon / Pokedex', desc: 'Registro de campo. Uma nova descoberta em cada faixa.', icon: 'ph-circles-three', category: 'games', colors: ['#a72e3b', '#f3f6f2', '#216b77'] },
    { id: 'nier', name: 'NieR Automata / YoRHa', desc: 'Registro operacional da unidade YoRHa.', icon: 'ph-crosshair', category: 'games', colors: ['#e3e5df', '#353b37', '#8b3945'] },
    { id: 'splatoon', name: 'Splatoon / Turf Radio', desc: 'Transmissao ao vivo de Inkopolis.', icon: 'ph-paint-brush', category: 'games', colors: ['#172124', '#67dfd7', '#ffb765'] },
    { id: 'nostromo', name: 'Alien / Nostromo', desc: 'USCSS Nostromo. Canal de comunicacao da tripulacao.', icon: 'ph-hard-drives', category: 'cinema', colors: ['#242b25', '#e5e8d9', '#e9b568'] },
    { id: 'sonic', name: 'Sonic / Green Hill FM', desc: 'Sintonizado na velocidade do som.', icon: 'ph-lightning', category: 'games', colors: ['#f5f9fd', '#175aba', '#ac3439'] },
    { id: 'discoelysium', name: 'Disco Elysium / Revachol', desc: 'Radio Revachol. Casos abertos, discos esquecidos.', icon: 'ph-detective', category: 'games', colors: ['#e6ebeb', '#a33f3f', '#316d70'] },
    { id: 'win98', name: 'Windows 98 / Desktop Radio', desc: 'Meu computador. Minha colecao de musica.', icon: 'ph-desktop', category: 'design', colors: ['#277e7e', '#d8dbd8', '#172b7c'] }
];
const VOLUME_TWO_THEMES = [
    { id: 'hades', name: 'Hades / House of Hades', desc: 'Uma nova noite na Casa de Hades.', icon: 'ph-skull', category: 'games', colors: ['#18352f', '#e7ddbc', '#bc443e'] },
    { id: 'metroid', name: 'Metroid / Chozo Frequency', desc: 'Transmissao da caçadora. Setor Chozo.', icon: 'ph-target', category: 'games', colors: ['#24252a', '#f3b44c', '#73d6d0'] },
    { id: 'animalcrossing', name: 'Animal Crossing / Island Mail', desc: 'Correio da ilha. Uma carta para cada musica.', icon: 'ph-envelope-simple', category: 'games', colors: ['#e5f3ee', '#246b5c', '#b74652'] },
    { id: 'castlevania', name: 'Castlevania / Nocturne', desc: 'O castelo desperta ao cair da noite.', icon: 'ph-castle-turret', category: 'games', colors: ['#19171f', '#e2d4ba', '#c06e83'] },
    { id: 'chainsawman', name: 'Chainsaw Man / Public Safety', desc: 'Divisao especial. Frequencia de seguranca publica.', icon: 'ph-warning', category: 'anime', colors: ['#f2ece0', '#171a18', '#b8292d'] },
    { id: 'dragonball', name: 'Dragon Ball / Tenkaichi', desc: 'Direto da arena do Torneio de Artes Marciais.', icon: 'ph-sun', category: 'anime', colors: ['#f7fbfd', '#176696', '#b84420'] },
    { id: 'bebop', name: 'Cowboy Bebop / Red Tail', desc: 'See you, space cowboy.', icon: 'ph-music-notes', category: 'anime', colors: ['#16181b', '#ede5cc', '#db504b'] },
    { id: 'ghibli', name: 'Studio Ghibli / Forest Station', desc: 'Proxima parada: a estacao da floresta.', icon: 'ph-train', category: 'anime', colors: ['#edf5ed', '#285c50', '#a64242'] },
    { id: 'interstellar', name: 'Interstellar / Endurance', desc: 'Registro de bordo. Frequencia da Endurance.', icon: 'ph-planet', category: 'cinema', colors: ['#15191b', '#e9edf0', '#d3b775'] },
    { id: 'cassette', name: 'Cassette Deck / Side A', desc: 'Lado A. Gravado para ouvir de novo.', icon: 'ph-cassette-tape', category: 'design', colors: ['#dedfd8', '#202a2b', '#9d4930'] }
];
// 3.9.40 rebuilt five older themes instead of adding new ones.
const FLUXO_NEW_THEMES = [...REWORKED_THEMES];
const COLLECTION_THEMES = [
    { id: 'portal', name: 'Portal / Aperture', desc: 'Centro de enriquecimento. Camara de testes 07.', icon: 'ph-aperture' },
    { id: 'residentevil', name: 'Resident Evil / Save Room', desc: 'Raccoon City. Arquivo de sobrevivencia.', icon: 'ph-first-aid-kit' },
    { id: 'doom', name: 'DOOM / UAC', desc: 'Mars City. Frequencia da UAC.', icon: 'ph-shield-chevron' },
    { id: 'aceattorney', name: 'Ace Attorney / Court Record', desc: 'Tribunal distrital. Registro de evidencias.', icon: 'ph-gavel' },
    { id: 'deathnote', name: 'Death Note / Case Files', desc: 'Investigacao Kira. Acesso restrito.', icon: 'ph-notebook' },
    { id: 'dandadan', name: 'Dandadan / Occult FM', desc: 'Frequencia paranormal. Sintonize o inexplicavel.', icon: 'ph-broadcast' },
    { id: 'artdeco', name: 'Art Deco / Grand Salon', desc: 'Salao 1925. Programacao da noite.', icon: 'ph-buildings' },
    { id: 'bauhaus', name: 'Bauhaus / Form & Sound', desc: 'Dessau, 1926. Estudos de forma e ritmo.', icon: 'ph-shapes' },
    ...VOLUME_TWO_THEMES,
    ...VOLUME_THREE_THEMES,
    ...VOLUME_FOUR_THEMES,
    ...VOLUME_FIVE_THEMES,
    ...VOLUME_SIX_THEMES,
    ...VOLUME_SEVEN_THEMES,
    ...REWORKED_THEMES
];

const LEGACY_THEMES = [
    { id: 'default', name: 'Cyber Deck', desc: 'Neon Cyan & Pink. Poligonal, afiado e hacker.' },
    { id: 'galaxy', name: 'Galáxia (Glass)', desc: 'Vidro embaçado, flutuante, tons de nebulosa.' },
    { id: 'bw', name: 'Terminal Grafite', desc: 'Terminal em fio e cinzas frios. Preciso e técnico.' },
    { id: 'pipboy', name: 'RobCo Terminal', desc: 'Simulação CRT verde animada. Foco em dados.' },
    { id: 'blood', name: 'Blood Dragon', desc: 'Vermelho e preto. Chanfros, glitch e agressividade.' },
    { id: 'gold', name: 'Deus Ex (Cyberpunk)', desc: 'Preto e Ouro. Alto contraste, chanfros corporativos.' },
    { id: 'nightcity', name: 'Night City', desc: 'Amarelo estourado e preto. Estilo 2077.' },
    { id: 'ocean', name: 'Deep Ocean', desc: 'Ilhas flutuantes azuis que respiram. Calmo.' },
    { id: 'matrix', name: 'Hacker Matrix', desc: 'Código verde puro no terminal. Sem imagens.' },
    { id: 'tron', name: 'Tron Grid', desc: 'Perspectiva 3D synthwave escuro com neons.' },
    { id: 'glasslight', name: 'Neumorphism Light', desc: 'Branco fosco, clean, com sombras muito suaves.' },
    { id: 'minimal', name: 'Minimal Dark', desc: 'Preto absoluto. Sem bordas grosas, foco no disco.' },
    { id: 'gruvbox', name: 'Gruvbox', desc: 'O clássico de Devs. Tons pastéis, areia e quente.' },
    { id: 'nord', name: 'Nord (Ártico)', desc: 'Azul gelo, cinza profundo. Calmo e técnico.' },
    { id: 'kawaii', name: 'Kawaii Pop', desc: 'Rosa pastel, fofo, bordas arredondadas e pontilhadas.' },
    { id: 'dracula', name: 'Dracula Dark', desc: 'O clássico tema de código. Elegante, roxo e escuro.' },
    { id: 'blueprint', name: 'Engenharia CAD', desc: 'Planta baixa de engenharia, grade e linhas brancas.' },
    { id: 'arcade', name: 'Arcade 80s', desc: 'Neon puro, vibrante, lembrando fliperamas clássicos.' },
    { id: 'cafe', name: 'Cozy Café', desc: 'Tons terrosos, madeira e café. Quente e relaxante.' },
    { id: 'cybersec', name: 'Kali CyberSec', desc: 'Azul noturno, técnico, focado em painéis táticos.' },
    { id: 'aero', name: 'Frutiger Aero', desc: 'Anos 2000, botões glossy de vidro, azul e verde.' },
    { id: 'raiden', name: 'MGR: Jack the Ripper', desc: 'Ciano elétrico, cortes poligonais e aço.' },
    { id: 'sam', name: 'MGR: Jetstream Sam', desc: 'Elegância Samurai em Carmesim e Ouro.' },
    { id: 'armstrong', name: 'MGR: Senator Armstrong', desc: 'Nanomachines, asfalto pesado e fogo.' },
    { id: 'tensura', name: 'Tensura (Rimuru)', desc: 'Slime azul, bordas extremamente arredondadas, aura mágica e UI fluida.' },
    { id: 'halinhu', name: 'Halinhu', desc: 'Conjuração Isekai: Paineis Grimório flutuantes, Aura Ouro e Roxo, UI RPG de Status.' },
    { id: 'manga', name: 'Manga Edition', desc: 'Isekai HQ: UI Cel-Shaded desenhada à mão, fontes pretas, Círculos Mágicos.' },
    { id: 'synthwave', name: 'Synthwave Retrowave', desc: 'Sol poente, grid roxo e letreiros neon.' },
    { id: 'lua', name: 'Patas da Lua', desc: 'Confortável e macio. Tons pastéis, pelos brancos e pelagem mista.' },
    { id: 'ophiuchus', name: 'Constelação Ophiuchus', desc: 'O 13º signo cravado na pele e nas estrelas. Neon cósmico.' },
    { id: 'darkbrotherhood', name: 'Dark Brotherhood', desc: 'Santuário de contrato: mão negra, veludo, prata e sangue ritual.' },
    { id: 'orokin', name: 'Orokin Cell', desc: 'Luxo marfim e decorações em ouro direto do Void.' },
    { id: 'morioh', name: 'Morioh-Cho Radio', desc: 'Céu amarelo bizarro, painéis rosa choque e clima de verão.' },
    { id: 'terraria', name: 'Terraria RPG', desc: 'Madeira rica, pedra esculpida e poções mágicas com visual de aventura.' },
    { id: 'eldenring', name: 'Elden Ring', desc: 'Runas douradas, pedra antiga, boss fog e altar de status.' },
    { id: 'persona5', name: 'Persona 5', desc: 'Phantom UI: recortes agressivos, vermelho, preto e branco editorial.' },
    { id: 'hollowknight', name: 'Hollow Knight', desc: 'Máscara vazia, caverna azul fria, linhas finas e silêncio elegante.' },
    { id: 'zelda', name: 'Zelda Ancient', desc: 'Tecnologia Sheikah: pedra escura, circuitos azuis e brilho âmbar.' },
    { id: 'onepiece', name: 'One Piece Log Pose', desc: 'Mapa marítimo, bússola, cordame e painel de convés.' },
    { id: 'naruto', name: 'Naruto Chakra', desc: 'Pergaminhos ninja, selos, chakra laranja e azul disciplinado.' },
    { id: 'jujutsu', name: 'Jujutsu Kaisen', desc: 'Talismãs, energia amaldiçoada violeta e UI de barreira.' },
    { id: 'aot', name: 'Attack on Titan', desc: 'Dossiê militar, muralhas, couro verde e relatórios táticos.' },
    { id: 'evangelion', name: 'Evangelion NERV', desc: 'HUD NERV angular, alertas MAGI e contraste verde-laranja.' },
    { id: 'undertale', name: 'Undertale Battle', desc: 'Caixa de batalha, coração vermelho, tipografia mono e preto puro.' },
    { id: 'fluxobug', name: 'Fluxo Bug', desc: 'Sátira interna: painel de crash bonito, TODOs falsos, alertas tortos e caos controlado.' }
];

const ALL_THEMES = [...LEGACY_THEMES, ...COLLECTION_THEMES];
const THEME_GAME_IDS = new Set(['pipboy', 'blood', 'gold', 'nightcity', 'raiden', 'sam', 'armstrong', 'darkbrotherhood', 'orokin', 'excalibur', 'minecraft', 'terraria', 'eldenring', 'persona5', 'hollowknight', 'zelda', 'undertale', 'portal', 'residentevil', 'doom', 'aceattorney']);
const THEME_ANIME_IDS = new Set(['tensura', 'halinhu', 'manga', 'morioh', 'souleater', 'adolla', 'onepiece', 'naruto', 'jujutsu', 'aot', 'evangelion', 'deathnote', 'dandadan']);

function themeGroupOf(theme) {
    return theme.category || (THEME_GAME_IDS.has(theme.id) ? 'games' : THEME_ANIME_IDS.has(theme.id) ? 'anime' : theme.id === 'tron' ? 'cinema' : 'design');
}
