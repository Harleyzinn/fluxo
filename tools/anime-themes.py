#!/usr/bin/env python3
"""Generates the Volume Seven, Volume Eight and reworked theme stylesheets and their registry blocks.

Each theme is a unique combination of composition modules (navigation, deck,
queue, menu, header, cover, texture and party scene) plus its own palette.
The script refuses duplicate compositions and palettes with weak contrast, so
new entries stay legible and genuinely different. Run:

    python3 tools/anime-themes.py

It rewrites themes-volume-seven.css, themes-rework.css and themes-volume-eight.css,
plus the matching VOLUME_SEVEN_THEMES, REWORKED_THEMES and VOLUME_EIGHT_THEMES blocks in themes-registry.js.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# id, name, desc, icon, palette (bg, panel, text, muted, accent, second, third, line),
# font, label, radius, nav, deck, queue, menu, header, cover, texture, party
THEMES = [
    dict(id='demonslayer', name='Demon Slayer / Corpo de Cacadores', desc='Haori xadrez, glicinias e um player lateral de vigilia.', icon='ph-sword',
         pal=('#111a16', '#1a2620', '#eef1e8', '#a9b8ad', '#4fc99a', '#ef6a5a', '#c3a6e6', '#33463b'), font="'Outfit',Arial,sans-serif",
         label='CORPO DE CACADORES / VIGILIA', radius=4, nav='left', deck='side-right', queue='rows', menu='numbered', header='tab', cover='hex', texture='checker', party='row'),
    dict(id='heroacademia', name='My Hero Academia / Agencia', desc='Quadrinho de herois: retícula, balões e menu no topo.', icon='ph-lightning',
         pal=('#f3efe4', '#fffdf6', '#1d2440', '#4d5677', '#1f4fbf', '#c8362a', '#a87b00', '#cfc6ad'), font="'Chakra Petch',Arial,sans-serif",
         label='AGENCIA DE HEROIS / PLUS ULTRA', radius=10, nav='top', deck='bottom', queue='grid', menu='pills', header='solid', cover='burst', texture='halftone', party='column'),
    dict(id='hunterxhunter', name='Hunter x Hunter / Licenca', desc='Carteira de licenca, trilho de icones e player no topo.', icon='ph-identification-card',
         pal=('#e7eee6', '#f8fbf6', '#1f2a24', '#4f5f55', '#23724a', '#b3392c', '#3b5f8a', '#bccbbd'), font="'Space Mono',monospace",
         label='HUNTER / LICENCA PROFISSIONAL', radius=8, nav='rail-left', deck='top', queue='ticket', menu='rail', header='outline', cover='card', texture='grid', party='row-reverse'),
    dict(id='alchemist', name='Fullmetal Alchemist / Circulo', desc='Circulos de transmutacao, latao e menu a direita.', icon='ph-circle-notch',
         pal=('#1d1712', '#2a211a', '#f0e4cf', '#c3b096', '#e0ac4a', '#e2685c', '#8fb6d4', '#4d3e30'), font="'Cinzel',Georgia,serif",
         label='ALQUIMIA / CIRCULO DE TRANSMUTACAO', radius=2, nav='right', deck='bottom', queue='rows', menu='underline', header='line', cover='circle', texture='circles', party='column'),
    dict(id='bleach', name='Bleach / Sociedade das Almas', desc='Preto e branco absoluto, placar de indices e player no topo.', icon='ph-moon',
         pal=('#0c0c0e', '#151517', '#f3f3f3', '#a9a9ad', '#ff8a2a', '#7ab4ff', '#d8d8d8', '#2c2c30'), font="'Outfit',Arial,sans-serif",
         label='SOCIEDADE DAS ALMAS / 13 DIVISOES', radius=0, nav='left', deck='top', queue='score', menu='list', header='giant', cover='slash', texture='vertical', party='row'),
    dict(id='spyfamily', name='Spy x Family / Operacao Strix', desc='Dossie anos 60, menu no rodape e player flutuante.', icon='ph-detective',
         pal=('#f3ead8', '#fbf5e8', '#2a2320', '#62564d', '#a2342c', '#2f6266', '#8c6420', '#d8c8a6'), font='Georgia,serif',
         label='OPERACAO STRIX / ARQUIVO WISE', radius=6, nav='bottom', deck='float', queue='offset', menu='boxed', header='stamp', cover='diamond', texture='diamonds', party='row'),
    dict(id='frieren', name='Frieren / Diario de Viagem', desc='Grimorio pastel, trilho a direita e player flutuante.', icon='ph-sparkle',
         pal=('#edf0f4', '#fafbfc', '#2c3540', '#5b6673', '#3f6f9a', '#7d5aa6', '#4f8a62', '#cdd5df'), font='Georgia,serif',
         label='DIARIO DE VIAGEM / MIL ANOS', radius=14, nav='rail-right', deck='float', queue='rows', menu='rail', header='line', cover='arch', texture='sparkle', party='column'),
    dict(id='mobpsycho', name='Mob Psycho 100 / Medidor', desc='Medidor de emocao no deck, menu no topo e player lateral.', icon='ph-gauge',
         pal=('#f5f2ff', '#ffffff', '#24203a', '#5a5478', '#6236c9', '#d23c70', '#2f7d6b', '#d6cff0'), font="'Outfit',Arial,sans-serif",
         label='MOB / MEDIDOR 100%', radius=16, nav='top', deck='side-right', queue='rows', menu='pills', header='meter', cover='blob', texture='meter', party='row-reverse'),
    dict(id='onepunch', name='One Punch Man / Um Soco', desc='Minimalismo plano, marca gigante e fila em grade.', icon='ph-hand-fist',
         pal=('#fbfaf4', '#ffffff', '#1c1c1c', '#55555a', '#c8102e', '#1a5fa8', '#9a7400', '#dedbd0'), font="'Chakra Petch',Arial,sans-serif",
         label='HEROI POR HOBBY / CLASSE B', radius=0, nav='left', deck='bottom', queue='grid', menu='underline', header='giant', cover='circle', texture='none', party='column'),
    dict(id='tokyoghoul', name='Tokyo Ghoul / Anteiku', desc='Kagune vermelho, menu a direita e player lateral esquerdo.', icon='ph-mask-sad',
         pal=('#100b0c', '#1a1214', '#efe6e6', '#b5a5a7', '#ff4d5a', '#a9b0b8', '#d98c5f', '#3a2629'), font="'Outfit',Arial,sans-serif",
         label='ANTEIKU / CAFE 20 BAIRRO', radius=2, nav='right', deck='side-left', queue='ticket', menu='numbered', header='tab', cover='slash', texture='diagonal', party='row'),
    dict(id='haikyuu', name='Haikyuu / Quadra', desc='Placar de jogo, linhas de quadra e menu no topo.', icon='ph-volleyball',
         pal=('#121a2e', '#1a2440', '#f4f6fb', '#aeb8d0', '#ff8f33', '#f5cf55', '#71c8ff', '#2d3a5e'), font="'Chakra Petch',Arial,sans-serif",
         label='QUADRA / SET POINT', radius=6, nav='top', deck='bottom', queue='score', menu='boxed', header='solid', cover='circle', texture='court', party='row'),
    dict(id='gurrenlagann', name='Gurren Lagann / Espiral', desc='Espiral de broca, cantos chanfrados e player no topo.', icon='ph-spiral',
         pal=('#1a0d08', '#27140c', '#fbeee2', '#d0b4a2', '#ff6a2e', '#58bdff', '#ffd25a', '#4a2a1c'), font="'Chakra Petch',Arial,sans-serif",
         label='BROCA ESPIRAL / ROMPA OS CEUS', radius=0, nav='left', deck='top', queue='offset', menu='tiles', header='chamfer', cover='star', texture='spiral', party='column'),
    dict(id='killlakill', name='Kill la Kill / Uniforme', desc='Tipografia gigante, trilho de icones e player lateral.', icon='ph-scissors',
         pal=('#0b0b0b', '#141414', '#f5f5f5', '#b0b0b0', '#ff2a3d', '#f5f5f5', '#ffcf3a', '#2b2b2b'), font="'Chakra Petch',Arial,sans-serif",
         label='ACADEMIA HONNOUJI / ESTRELA 3', radius=0, nav='rail-left', deck='side-right', queue='score', menu='rail', header='giant', cover='slash', texture='bands', party='row-reverse'),
    dict(id='steinsgate', name='Steins;Gate / Divergencia', desc='Tubos nixie, laboratorio e indice numerado.', icon='ph-clock-countdown',
         pal=('#0e0b08', '#17120c', '#f3e3cc', '#bba78c', '#ffa244', '#6fd3c7', '#e58a8a', '#3a2c1d'), font="'Space Mono',monospace",
         label='LAB 8 / DIVERGENCIA 1.048596', radius=4, nav='left', deck='bottom', queue='rows', menu='numbered', header='nixie', cover='card', texture='scan', party='column'),
    dict(id='codegeass', name='Code Geass / Xeque', desc='Tabuleiro de xadrez, menu a direita e player no topo.', icon='ph-crown',
         pal=('#120c1c', '#1c1429', '#efe9f7', '#b6a9c9', '#e05ad8', '#e8c15a', '#8fb0ff', '#3a2b52'), font="'Cinzel',Georgia,serif",
         label='ORDEM DOS CAVALEIROS NEGROS', radius=2, nav='right', deck='top', queue='grid', menu='list', header='line', cover='diamond', texture='chess', party='row'),
    dict(id='berserk', name='Berserk / Marca', desc='Ferro rebitado, player flutuante e fila de ingressos.', icon='ph-shield',
         pal=('#100f0e', '#1a1816', '#e8e2d8', '#aba396', '#d0503f', '#a9a99f', '#c99b4a', '#38332d'), font="'Cinzel',Georgia,serif",
         label='BANDO DO FALCAO / ECLIPSE', radius=0, nav='left', deck='float', queue='ticket', menu='underline', header='rivet', cover='shield', texture='rivets', party='row-reverse'),
    dict(id='vinland', name='Vinland Saga / Mar do Norte', desc='Ondas, menu no topo e player flutuante sobre o mar.', icon='ph-anchor',
         pal=('#e6ecee', '#f5f8f9', '#1f2c33', '#4e5f68', '#255a7a', '#a0532a', '#4b7a4c', '#c4d0d5'), font='Georgia,serif',
         label='MAR DO NORTE / TERRA PROMETIDA', radius=8, nav='top', deck='float', queue='rows', menu='underline', header='line', cover='arch', texture='waves', party='column'),
    dict(id='edgerunners', name='Cyberpunk Edgerunners / Netrunner', desc='Neon amarelo, menu no rodape e player lateral.', icon='ph-cpu',
         pal=('#0d0f14', '#151a22', '#f2f7f2', '#a8b3b0', '#f6e94b', '#3ee6d6', '#ff5c93', '#2a3340'), font="'Chakra Petch',Arial,sans-serif",
         label='NIGHT CITY / NETRUNNER', radius=0, nav='bottom', deck='side-right', queue='offset', menu='pills', header='chamfer', cover='chamfer', texture='glitch', party='row'),
    dict(id='ghostshell', name='Ghost in the Shell / Secao 9', desc='Rede de dados, trilho a direita e player no topo.', icon='ph-globe-hemisphere-west',
         pal=('#07120f', '#0d1d18', '#d8f5e6', '#8fb9a4', '#3de6a2', '#86b8ff', '#e8d36a', '#1e3a31'), font="'Fira Code',monospace",
         label='SECAO 9 / CIBERCEREBRO', radius=2, nav='rail-right', deck='top', queue='rows', menu='rail', header='outline', cover='hex', texture='datagrid', party='row-reverse'),
    dict(id='violet', name='Violet Evergarden / Cartas', desc='Papel pautado, maquina de escrever e fila de cartas.', icon='ph-envelope-open',
         pal=('#f2ece1', '#fbf7ef', '#2d2a3a', '#625c70', '#2e4a7d', '#a1445a', '#6a7d3e', '#d9cfbd'), font='Georgia,serif',
         label='CARTAS / BONECA DE AUTOMEMORIAS', radius=4, nav='left', deck='bottom', queue='offset', menu='pills', header='stamp', cover='envelope', texture='ruled', party='column'),
    dict(id='bocchi', name='Bocchi the Rock / Pedaleira', desc='Pedais de guitarra no menu, menu a direita e fila em grade.', icon='ph-guitar',
         pal=('#f7dfe6', '#fff4f7', '#2a2130', '#655570', '#c1306b', '#2a69ab', '#a77a00', '#e4bccb'), font="'Outfit',Arial,sans-serif",
         label='KESSOKU BAND / AO VIVO', radius=12, nav='right', deck='float', queue='grid', menu='tiles', header='solid', cover='pick', texture='cables', party='row'),
    dict(id='oshinoko', name='Oshi no Ko / Palco', desc='Estrelas nos olhos, menu no topo e player lateral esquerdo.', icon='ph-star-four',
         pal=('#160d1f', '#22142f', '#fbefff', '#c8b2d6', '#ff6cbc', '#86dcff', '#ffd36a', '#3e2a52'), font="'Outfit',Arial,sans-serif",
         label='PALCO / B KOMACHI', radius=18, nav='top', deck='side-left', queue='rows', menu='pills', header='tab', cover='star', texture='stars', party='column'),
    dict(id='bluelock', name='Blue Lock / Ego', desc='Prancheta tatica, trilho de icones e fila em grade.', icon='ph-soccer-ball',
         pal=('#0b1730', '#10203f', '#eaf2ff', '#a9bbdc', '#4f93ff', '#c8f04b', '#ff7a7a', '#22396a'), font="'Chakra Petch',Arial,sans-serif",
         label='BLUE LOCK / EGO ACIMA DE TUDO', radius=6, nav='rail-left', deck='bottom', queue='grid', menu='rail', header='outline', cover='chamfer', texture='pitch', party='row'),
    dict(id='sololeveling', name='Solo Leveling / Sistema', desc='Janela de sistema, menu no rodape e player no topo.', icon='ph-sword',
         pal=('#0a0f1f', '#0f1830', '#e8f0ff', '#a3b4d6', '#55a8ff', '#b585ff', '#ffcf5a', '#20335c'), font="'Chakra Petch',Arial,sans-serif",
         label='SISTEMA / NIVEL MAXIMO', radius=4, nav='bottom', deck='top', queue='rows', menu='tiles', header='system', cover='hex', texture='glow', party='row-reverse'),
    dict(id='madeinabyss', name='Made in Abyss / Camadas', desc='Camadas de profundidade, menu no topo e placar de indice.', icon='ph-stack',
         pal=('#e9e0cf', '#f6efe1', '#2b2418', '#62563f', '#8a3b1d', '#2c6a6a', '#6b5a1d', '#cdbf9f'), font='Georgia,serif',
         label='ABISMO / SEXTA CAMADA', radius=10, nav='top', deck='float', queue='score', menu='boxed', header='line', cover='arch', texture='layers', party='row'),
    dict(id='champloo', name='Samurai Champloo / Edo Beats', desc='Hip-hop de Edo, disco e player lateral direito.', icon='ph-vinyl-record',
         pal=('#f1e6d0', '#faf3e3', '#2b211a', '#665446', '#ae3a1a', '#265f6c', '#7a5c1a', '#d8c6a2'), font="'Chakra Petch',Arial,sans-serif",
         label='EDO BEATS / VIAGEM DO GIRASSOL', radius=2, nav='left', deck='side-right', queue='offset', menu='underline', header='stamp', cover='circle', texture='brush', party='column'),
    dict(id='trigun', name='Trigun / Planeta Areia', desc='Deserto de dois sois, menu a direita e placar de indice.', icon='ph-sun-dim',
         pal=('#f4e3c3', '#fbf1dc', '#3a1f14', '#6e4c3a', '#b0241c', '#1d6a86', '#7a5a1a', '#e0c79c'), font="'Chakra Petch',Arial,sans-serif",
         label='PLANETA AREIA / 60 BILHOES', radius=0, nav='right', deck='bottom', queue='score', menu='tiles', header='tab', cover='circle', texture='suns', party='row-reverse'),
    dict(id='yuyuhakusho', name='Yu Yu Hakusho / Detetive', desc='Energia espiritual, trilho de icones e player no topo.', icon='ph-hand-pointing',
         pal=('#0f1a12', '#16261b', '#eef7ea', '#a7c0a5', '#62d66f', '#ffcf43', '#7fc1ff', '#2a4430'), font="'Outfit',Arial,sans-serif",
         label='DETETIVE ESPIRITUAL / REIKAI', radius=10, nav='rail-left', deck='top', queue='offset', menu='rail', header='glow', cover='circle', texture='aura', party='column'),
    dict(id='lain', name='Serial Experiments Lain / Wired', desc='Fios eletricos, protocolo e player flutuante.', icon='ph-plugs-connected',
         pal=('#0b0b10', '#12121a', '#e6e3f0', '#a7a2bb', '#c9a0ff', '#ff7373', '#8ee0c1', '#2a2838'), font="'VT323','Space Mono',monospace",
         label='WIRED / PROTOCOLO 7', radius=0, nav='left', deck='float', queue='ticket', menu='numbered', header='nixie', cover='card', texture='wires', party='row'),
    dict(id='kaguya', name='Kaguya-sama / Conselho', desc='Sala do conselho estudantil, menu no rodape e fila em grade.', icon='ph-heart-half',
         pal=('#f8eef0', '#fff7f8', '#2b1d24', '#66515b', '#b01f4b', '#2c5c9e', '#8a6a12', '#e8cfd6'), font='Georgia,serif',
         label='CONSELHO ESTUDANTIL / SHUCHIIN', radius=8, nav='bottom', deck='bottom', queue='grid', menu='pills', header='stamp', cover='heart', texture='hearts', party='row'),
]


def lum(hex_color):
    r, g, b = (int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5))
    f = lambda v: v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
    return .2126 * f(r) + .7152 * f(g) + .0722 * f(b)


def contrast(a, b):
    hi, lo = sorted((lum(a), lum(b)), reverse=True)
    return (hi + .05) / (lo + .05)


# Plain-language layout tags shown in the theme picker and matched by its search.
NAV_TAGS = {'left': 'menu a esquerda', 'right': 'menu a direita', 'top': 'menu no topo', 'bottom': 'menu no rodape',
            'rail-left': 'menu de icones', 'rail-right': 'menu de icones a direita',
            'dock-top': 'dock de icones no topo', 'dock-bottom': 'dock de icones no rodape',
            'card-left': 'menu em cartao a esquerda', 'card-right': 'menu em cartao a direita'}
DECK_TAGS = {'bottom': 'player embaixo', 'top': 'player no topo', 'side-right': 'player lateral',
             'side-left': 'player lateral', 'float': 'player flutuante'}
QUEUE_TAGS = {'rows': 'fila em lista', 'grid': 'fila em grade', 'offset': 'fila deslocada',
              'ticket': 'fila em ingressos', 'score': 'fila em partitura', 'striped': 'fila listrada',
              'tiles3': 'fila em mosaico', 'timeline': 'fila em linha do tempo', 'bignum': 'fila com numeros grandes',
              'cards': 'fila em cartoes', 'disc': 'fila com discos numerados'}


def layout_tags(t):
    return [NAV_TAGS[t['nav']], DECK_TAGS[t['deck']], QUEUE_TAGS[t['queue']]]


def check(themes):
    seen = {}
    for t in themes:
        bg, panel, text, muted, a, b, c, line = t['pal']
        key = (t['nav'], t['deck'], t['queue'], t['menu'], t['header'])
        assert key not in seen, f"{t['id']} repeats the composition of {seen[key]}"
        seen[key] = t['id']
        assert contrast(text, panel) >= 7, (t['id'], 'text', contrast(text, panel))
        assert contrast(muted, panel) >= 4.5, (t['id'], 'muted', contrast(muted, panel))
        assert contrast(a, panel) >= 3, (t['id'], 'accent', contrast(a, panel))
        assert contrast(b, panel) >= 3, (t['id'], 'second', contrast(b, panel))
        assert re.fullmatch(r'[a-z0-9]+', t['id'])
        assert "'" not in t['name'] + t['desc'] + t['label'], t['id']
    assert len({t['id'] for t in themes}) == len(themes)


def on(color):
    """Ink that reads on a filled accent."""
    return '#111111' if lum(color) > .28 else '#ffffff'


TEXTURES = {
    'none': ('none', 'none'),
    # Volume Eleven.
    'rain': ('repeating-linear-gradient(100deg,{a} 0 2px,transparent 2px 8px)', 'repeating-linear-gradient(100deg,{line}2a 0 1px,transparent 1px 14px)'),
    'redstrip': ('linear-gradient(90deg,{a} 0 18px,{text} 18px)', 'linear-gradient(90deg,{line}30 1px,transparent 1px) 0 0/120px 100%'),
    'silhouette': ('linear-gradient(90deg,{text},{muted})', 'linear-gradient(180deg,transparent 55%,{line}66),radial-gradient(ellipse at 50% 0,#ffffff55,transparent 60%)'),
    'lamb': ('repeating-linear-gradient(90deg,{a} 0 6px,{bg} 6px 9px)', 'repeating-conic-gradient(from 0deg at 50% 50%,{a}0d 0 10deg,transparent 10deg 30deg)'),
    'beat': ('repeating-linear-gradient(90deg,{a} 0 8px,{b} 8px 16px,{c} 16px 24px)', 'repeating-linear-gradient(90deg,{a}12 0 2px,transparent 2px 24px)'),
    'leafy': ('linear-gradient(90deg,{a},{c},{b})', 'radial-gradient(ellipse at 20% 30%,{a}1c 0 80px,transparent 81px),radial-gradient(ellipse at 80% 70%,{b}14 0 120px,transparent 121px)'),
    'sails': ('repeating-linear-gradient(90deg,{a} 0 20px,{bg} 20px 24px)', 'repeating-radial-gradient(ellipse at 50% 120%,{line}30 0 2px,transparent 2px 26px)'),
    'parkour': ('linear-gradient(90deg,{a} 0 30%,{text} 30%)', 'linear-gradient(115deg,transparent 0 70%,{a}14 70% 72%,transparent 72%)'),
    'wind': ('linear-gradient(90deg,{a},{text})', 'repeating-linear-gradient(170deg,{a}12 0 1px,transparent 1px 40px),radial-gradient(circle at 85% 15%,{b}22 0 60px,transparent 61px)'),
    'bonfire': ('linear-gradient(90deg,{bg},{a},{bg})', 'radial-gradient(ellipse at 50% 110%,{a}26 0 30%,transparent 60%)'),
    'puzzle': ('repeating-linear-gradient(45deg,{a} 0 6px,{b} 6px 12px)', 'radial-gradient(circle at 0 50%,{line} 0 5px,transparent 6px) 0 0/40px 40px,linear-gradient({line}55 1px,transparent 1px) 0 0/40px 40px'),
    'scales': ('radial-gradient(circle at 50% 0,{a} 0 6px,{panel} 7px) 0 0/14px 10px', 'radial-gradient(circle at 50% 0,transparent 0 14px,{line}44 15px 16px,transparent 17px) 0 0/32px 22px'),
    'jelly': ('repeating-linear-gradient(90deg,{a} 0 12px,{b} 12px 24px,{c} 24px 36px)', 'radial-gradient(circle,{a}16 0 14px,transparent 15px) 0 0/90px 90px,radial-gradient(circle,{b}12 0 10px,transparent 11px) 45px 45px/90px 90px'),
    'onebit': ('repeating-linear-gradient(90deg,{text} 0 1px,transparent 1px 3px)', 'repeating-linear-gradient(0deg,{text}0d 0 1px,transparent 1px 3px)'),
    'cards': ('repeating-linear-gradient(90deg,{a} 0 14px,{bg} 14px 18px)', 'linear-gradient({line}44 1px,transparent 1px) 0 0/90px 120px,linear-gradient(90deg,{line}44 1px,transparent 1px) 0 0/90px 120px'),
    'psycho': ('linear-gradient(90deg,{a},{b})', 'repeating-linear-gradient(90deg,{a}0f 0 1px,transparent 1px 6px),linear-gradient(180deg,transparent,{a}0c)'),
    'citylights': ('linear-gradient(90deg,{a},{b})', 'radial-gradient(circle,{a}2a 0 2px,transparent 3px) 0 0/34px 34px,radial-gradient(circle,{b}22 0 2px,transparent 3px) 17px 17px/34px 34px'),
    'jazz': ('repeating-linear-gradient(90deg,{a} 0 3px,{bg} 3px 6px)', 'repeating-linear-gradient(90deg,{line}22 0 2px,transparent 2px 60px)'),
    'brigade': ('linear-gradient(90deg,{a},{b})', 'radial-gradient(circle at 10% 10%,{a}20 0 50px,transparent 51px),radial-gradient(circle at 90% 90%,{b}1a 0 70px,transparent 71px)'),
    'teatime': ('repeating-linear-gradient(90deg,{a} 0 10px,{panel} 10px 20px)', 'radial-gradient(circle,{a}18 0 5px,transparent 6px) 0 0/48px 48px'),
    'staff': ('repeating-linear-gradient(0deg,{a} 0 1px,transparent 1px 4px)', 'repeating-linear-gradient(0deg,{line}66 0 1px,transparent 1px 10px) 0 0/100% 70px'),
    'paperwarm': ('linear-gradient(90deg,{a},{b})', 'repeating-linear-gradient(0deg,{line}55 0 1px,transparent 1px 28px)'),
    'meadow': ('linear-gradient(90deg,{c},{a})', 'linear-gradient(180deg,transparent 55%,{a}14),radial-gradient(ellipse at 20% 100%,{c}18 0 200px,transparent 201px)'),
    'neonsign': ('linear-gradient(90deg,{a},{b},{c})', 'repeating-linear-gradient(0deg,{a}0a 0 2px,transparent 2px 5px)'),
    'taxi': ('repeating-linear-gradient(90deg,{a} 0 10px,{text} 10px 20px)', 'linear-gradient(90deg,{line} 50%,transparent 50%) 0 0/40px 2px'),
    'ramp': ('linear-gradient(90deg,{a},{b})', 'repeating-linear-gradient(-30deg,{line}30 0 2px,transparent 2px 22px)'),
    'ice': ('linear-gradient(90deg,{a},{c})', 'radial-gradient(ellipse at 50% 120%,{a}18 0 40%,transparent 41%),repeating-linear-gradient(120deg,{line}55 0 1px,transparent 1px 30px)'),
    'ropes': ('repeating-linear-gradient(0deg,{a} 0 2px,{bg} 2px 5px)', 'linear-gradient(transparent 0 calc(30% - 2px),{a}22 calc(30% - 2px) 30%,transparent 30% calc(60% - 2px),{a}22 calc(60% - 2px) 60%,transparent 60%)'),
    'bar': ('linear-gradient(90deg,{a},{b})', 'repeating-linear-gradient(90deg,{line}22 0 1px,transparent 1px 16px),linear-gradient(180deg,{a}10,transparent 40%)'),
    'pages': ('repeating-linear-gradient(90deg,{a} 0 2px,{panel} 2px 5px)', 'repeating-linear-gradient(0deg,{line}2e 0 1px,transparent 1px 24px),linear-gradient(90deg,transparent 0 48px,{b}22 48px 50px,transparent 50px)'),
    'checker': ('repeating-conic-gradient({a} 0 25%, {bg} 0 50%) 0 0/16px 16px', 'repeating-conic-gradient({a}14 0 25%, transparent 0 50%) 0 0/48px 48px'),
    'halftone': ('radial-gradient({b} 30%, transparent 32%) 0 0/8px 8px, {a}', 'radial-gradient({line} 1.2px, transparent 1.6px) 0 0/10px 10px'),
    'grid': ('repeating-linear-gradient(90deg,{a} 0 10px,{panel} 10px 14px)', 'linear-gradient({line}55 1px,transparent 1px) 0 0/22px 22px,linear-gradient(90deg,{line}55 1px,transparent 1px) 0 0/22px 22px'),
    'circles': ('repeating-radial-gradient(circle at 50% 50%,{a} 0 2px,{panel} 2px 7px)', 'radial-gradient(circle at 85% 20%,transparent 0 120px,{a}22 121px 123px,transparent 124px 160px,{a}18 161px 162px,transparent 163px)'),
    'vertical': ('linear-gradient(90deg,{text} 0 50%,{bg} 50%)', 'linear-gradient(90deg,transparent 0 calc(100% - 3px),{line} calc(100% - 3px)) 0 0/180px 100%'),
    'diamonds': ('repeating-linear-gradient(45deg,{a} 0 6px,{panel} 6px 12px)', 'repeating-linear-gradient(45deg,{line}40 0 1px,transparent 1px 28px),repeating-linear-gradient(-45deg,{line}40 0 1px,transparent 1px 28px)'),
    'sparkle': ('linear-gradient(90deg,{a},{b},{c})', 'radial-gradient({a}30 1.5px,transparent 2px) 0 0/34px 34px,radial-gradient({b}26 1px,transparent 1.5px) 17px 17px/34px 34px'),
    'meter': ('linear-gradient(90deg,{a} 0 72%,{line} 72%)', 'none'),
    'diagonal': ('repeating-linear-gradient(-45deg,{a} 0 8px,{bg} 8px 16px)', 'linear-gradient(115deg,transparent 0 70%,{a}12 70% 72%,transparent 72%)'),
    'court': ('linear-gradient(90deg,{a} 0 33%,{text} 33% 34%,{b} 34% 66%,{text} 66% 67%,{c} 67%)', 'linear-gradient(90deg,transparent 0 calc(50% - 1px),{line} calc(50% - 1px) calc(50% + 1px),transparent calc(50% + 1px))'),
    'spiral': ('repeating-conic-gradient(from 0deg,{a} 0 15deg,{panel} 15deg 30deg)', 'repeating-conic-gradient(from 0deg at 100% 0,{a}10 0 6deg,transparent 6deg 12deg)'),
    'bands': ('linear-gradient(90deg,{a} 0 70%,{text} 70% 80%,{a} 80%)', 'linear-gradient(180deg,{a}16 0 6px,transparent 6px) 0 0/100% 60px'),
    'scan': ('repeating-linear-gradient(90deg,{a} 0 3px,transparent 3px 7px)', 'repeating-linear-gradient(0deg,rgba(0,0,0,.18) 0 1px,transparent 1px 3px)'),
    'chess': ('repeating-conic-gradient({a} 0 25%,{panel} 0 50%) 0 0/20px 20px', 'repeating-conic-gradient({a}0f 0 25%,transparent 0 50%) 0 0/64px 64px'),
    'rivets': ('radial-gradient(circle,{muted} 2px,{line} 2.5px) 0 0/16px 100%', 'radial-gradient(circle,{line} 1.5px,transparent 2px) 0 0/40px 40px'),
    'waves': ('repeating-radial-gradient(circle at 50% 120%,{a} 0 3px,{panel} 3px 8px)', 'repeating-radial-gradient(ellipse at 50% 130%,transparent 0 22px,{line}60 22px 23px)'),
    'glitch': ('linear-gradient(90deg,{a} 0 40%,{b} 40% 55%,{c} 55% 62%,{a} 62%)', 'linear-gradient(0deg,transparent 0 calc(100% - 2px),{b}22 calc(100% - 2px)) 0 0/100% 46px'),
    'datagrid': ('repeating-linear-gradient(90deg,{a} 0 2px,transparent 2px 6px)', 'linear-gradient({a}14 1px,transparent 1px) 0 0/18px 18px,linear-gradient(90deg,{a}14 1px,transparent 1px) 0 0/18px 18px'),
    'ruled': ('repeating-linear-gradient(90deg,{a} 0 18px,{panel} 18px 24px)', 'repeating-linear-gradient(0deg,{line}70 0 1px,transparent 1px 28px)'),
    'cables': ('linear-gradient(90deg,{a},{b},{c},{a})', 'radial-gradient(circle at 10% 90%,{a}14 0 60px,transparent 61px),radial-gradient(circle at 90% 10%,{b}12 0 80px,transparent 81px)'),
    'stars': ('linear-gradient(90deg,{a},{b})', 'radial-gradient({c}55 1px,transparent 1.5px) 0 0/40px 40px,radial-gradient({a}40 1px,transparent 1.5px) 20px 20px/40px 40px'),
    'pitch': ('linear-gradient(90deg,{a} 0 49%,{text} 49% 51%,{a} 51%)', 'linear-gradient(90deg,transparent 0 calc(50% - 1px),{line} calc(50% - 1px) calc(50% + 1px),transparent calc(50% + 1px)),radial-gradient(circle at 50% 50%,transparent 0 90px,{line} 90px 92px,transparent 92px)'),
    'glow': ('linear-gradient(90deg,transparent,{a},transparent)', 'radial-gradient(ellipse at 50% -10%,{a}22,transparent 55%)'),
    'layers': ('linear-gradient(90deg,{a} 0 20%,{b} 20% 40%,{c} 40% 60%,{muted} 60% 80%,{text} 80%)', 'linear-gradient(180deg,transparent 0 33%,{line}50 33% 34%,transparent 34% 66%,{line}50 66% 67%,transparent 67%)'),
    'brush': ('linear-gradient(90deg,{a} 0 85%,transparent 85% 88%,{a} 88%)', 'radial-gradient(circle at 92% 88%,transparent 0 70px,{a}20 71px 80px,transparent 81px)'),
    'suns': ('linear-gradient(90deg,{a} 0 50%,{c} 50%)', 'radial-gradient(circle at 85% 12%,{a}26 0 36px,transparent 37px),radial-gradient(circle at 93% 22%,{c}22 0 22px,transparent 23px)'),
    'aura': ('linear-gradient(90deg,{a},{c})', 'radial-gradient(ellipse at 0 100%,{a}1e,transparent 55%)'),
    'wires': ('repeating-linear-gradient(90deg,{muted} 0 1px,transparent 1px 9px)', 'linear-gradient(170deg,transparent 0 30%,{line} 30% calc(30% + 1px),transparent calc(30% + 1px) 60%,{line} 60% calc(60% + 1px),transparent calc(60% + 1px))'),
    'hearts': ('repeating-linear-gradient(90deg,{a} 0 10px,{b} 10px 20px)', 'radial-gradient({a}1a 3px,transparent 3.5px) 0 0/30px 30px'),
    # Volume Eight.
    'peaks': ('linear-gradient(90deg,{a},{b})', 'linear-gradient(160deg,transparent 0 70%,{a}12 70% 71%,transparent 71%),linear-gradient(20deg,transparent 0 76%,{b}10 76% 77%,transparent 77%),radial-gradient({text}40 1px,transparent 1.5px) 0 0/46px 46px'),
    'plaid': ('repeating-linear-gradient(90deg,{a} 0 12px,{b} 12px 16px,{a} 16px 28px,{c} 28px 30px)', 'repeating-linear-gradient(0deg,{a}0d 0 10px,transparent 10px 40px),repeating-linear-gradient(90deg,{b}0b 0 10px,transparent 10px 40px)'),
    'grain': ('linear-gradient(90deg,{a} 0 33%,{text} 33% 34%,{b} 34%)', 'radial-gradient(ellipse at 50% 50%,transparent 55%,{line}aa 100%),radial-gradient({text}12 .8px,transparent 1.2px) 0 0/5px 5px'),
    'orbits': ('linear-gradient(90deg,{c},{a},{b})', 'radial-gradient(circle at 88% 14%,{a}33 0 18px,transparent 19px 70px,{line}90 70px 71px,transparent 72px 120px,{line}70 120px 121px,transparent 122px)'),
    'felt': ('repeating-linear-gradient(90deg,{a} 0 14px,{b} 14px 28px)', 'radial-gradient(ellipse at 50% 40%,{a}0d,transparent 60%),radial-gradient({text}0a 1px,transparent 1.4px) 0 0/6px 6px'),
    'sunset': ('linear-gradient(90deg,{c},{a},{b})', 'linear-gradient(180deg,transparent 0 58%,{a}10 58% 60%,transparent 60% 66%,{a}0c 66% 68%,transparent 68% 74%,{b}0c 74% 76%,transparent 76%)'),
    'hazard': ('repeating-linear-gradient(-45deg,{a} 0 10px,{bg} 10px 20px)', 'linear-gradient({line}50 1px,transparent 1px) 0 0/60px 60px,linear-gradient(90deg,{line}50 1px,transparent 1px) 0 0/60px 60px'),
    'moss': ('linear-gradient(90deg,{a},{c})', 'radial-gradient(circle at 8% 92%,{a}18 0 90px,transparent 91px),radial-gradient(circle at 18% 100%,{c}14 0 60px,transparent 61px),radial-gradient(circle at 96% 6%,{b}10 0 70px,transparent 71px)'),
    'runes': ('repeating-linear-gradient(90deg,{a} 0 6px,transparent 6px 10px,{b} 10px 12px,transparent 12px 18px)', 'repeating-linear-gradient(60deg,{line}30 0 1px,transparent 1px 36px),repeating-linear-gradient(-60deg,{line}30 0 1px,transparent 1px 36px)'),
    'crystal': ('linear-gradient(90deg,{a},{b},{c})', 'linear-gradient(180deg,{a}14,transparent 35%),repeating-linear-gradient(135deg,transparent 0 60px,{b}0c 60px 61px)'),
    'blocks': ('linear-gradient(90deg,{a} 0 25%,{b} 25% 50%,{c} 50% 75%,{a} 75%)', 'linear-gradient({line}66 1px,transparent 1px) 0 0/24px 24px,linear-gradient(90deg,{line}66 1px,transparent 1px) 0 0/24px 24px'),
    'pellets': ('radial-gradient(circle,{a} 0 3px,transparent 3.5px) 0 50%/16px 100% repeat-x,{panel}', 'radial-gradient({a}30 1.6px,transparent 2px) 0 0/28px 28px'),
    'speed': ('linear-gradient(90deg,{b},{a})', 'repeating-linear-gradient(100deg,transparent 0 40px,{a}0a 40px 42px,transparent 42px 90px)'),
    'clouds': ('linear-gradient(90deg,{a},{c},{b})', 'radial-gradient(ellipse 120px 50px at 12% 18%,#ffffffaa,transparent 70%),radial-gradient(ellipse 160px 60px at 82% 30%,#ffffff99,transparent 70%),radial-gradient({a}1c 2px,transparent 2.5px) 0 0/36px 36px'),
    'clock': ('repeating-linear-gradient(90deg,{a} 0 2px,transparent 2px 8px)', 'repeating-conic-gradient(from 0deg at 92% 12%,{a}14 0 1deg,transparent 1deg 30deg)'),
    'cracks': ('linear-gradient(90deg,{a},{c})', 'linear-gradient(115deg,transparent 0 40%,{line} 40% calc(40% + 1px),transparent calc(40% + 1px)),linear-gradient(65deg,transparent 0 72%,{line} 72% calc(72% + 1px),transparent calc(72% + 1px))'),
    'clover': ('linear-gradient(90deg,{a},{b})', 'radial-gradient(circle at 30% 30%,{a}12 0 6px,transparent 7px) 0 0/40px 40px,radial-gradient(circle at 70% 70%,{a}12 0 6px,transparent 7px) 0 0/40px 40px'),
    'embers': ('linear-gradient(90deg,{a},{b})', 'radial-gradient({a}55 1.5px,transparent 2px) 0 0/52px 52px,radial-gradient({b}40 1px,transparent 1.5px) 26px 13px/52px 52px,radial-gradient(ellipse at 50% 110%,{a}1c,transparent 55%)'),
    'hexgrid': ('linear-gradient(90deg,{a},{b})', 'repeating-linear-gradient(60deg,{line}55 0 1px,transparent 1px 30px),repeating-linear-gradient(-60deg,{line}55 0 1px,transparent 1px 30px),repeating-linear-gradient(0deg,{line}55 0 1px,transparent 1px 26px)'),
    'comet': ('linear-gradient(90deg,{b},{a})', 'linear-gradient(150deg,transparent 0 30%,{a}1e 30% 31%,transparent 31.5%),radial-gradient({text}55 1px,transparent 1.5px) 0 0/44px 44px'),
    'tatami': ('repeating-linear-gradient(90deg,{a} 0 30px,{text} 30px 33px)', 'repeating-linear-gradient(0deg,{line}50 0 2px,transparent 2px 90px),repeating-linear-gradient(90deg,{line}50 0 2px,transparent 2px 180px)'),
    'beads': ('radial-gradient(circle,{a} 0 4px,transparent 4.5px) 0 50%/14px 100% repeat-x,{panel}', 'radial-gradient(circle at 50% -20%,transparent 0 300px,{a}22 301px 305px,transparent 306px)'),
    'cells': ('linear-gradient(90deg,{a},{b})', 'radial-gradient(circle,transparent 0 14px,{line}70 15px 16px,transparent 17px) 0 0/48px 48px,radial-gradient(circle,transparent 0 9px,{line}50 10px 11px,transparent 12px) 24px 24px/48px 48px'),
    'fence': ('repeating-linear-gradient(90deg,{a} 0 3px,transparent 3px 14px)', 'repeating-linear-gradient(90deg,{line}80 0 2px,transparent 2px 70px),linear-gradient(0deg,transparent 0 92%,{line}80 92% 93%,transparent 93%)'),
    'chips': ('repeating-linear-gradient(90deg,{a} 0 18px,{c} 18px 22px,{b} 22px 40px,{c} 40px 44px)', 'repeating-radial-gradient(circle at 92% 88%,{a}12 0 10px,transparent 10px 22px)'),
    'petals': ('linear-gradient(90deg,{a},{b})', 'radial-gradient(ellipse 6px 10px at 50% 50%,{a}22 99%,transparent) 0 0/60px 60px,radial-gradient(ellipse 10px 6px at 50% 50%,{b}1a 99%,transparent) 30px 30px/60px 60px'),
    # Volume Nine.
    'ink': ('linear-gradient(90deg,{a} 0 60%,transparent 60% 64%,{a} 64% 80%,transparent 80% 83%,{a} 83%)', 'radial-gradient(ellipse 220px 40px at 15% 90%,{a}14,transparent 70%),radial-gradient(ellipse 160px 30px at 85% 12%,{b}12,transparent 70%)'),
    'dunes': ('linear-gradient(90deg,{a},{b})', 'radial-gradient(ellipse 140% 40% at 30% 110%,{a}1a,transparent 60%),radial-gradient(ellipse 120% 35% at 80% 115%,{b}14,transparent 60%)'),
    'gothic': ('repeating-linear-gradient(90deg,{a} 0 4px,transparent 4px 12px)', 'radial-gradient(ellipse at 50% -20%,{a}18,transparent 50%),repeating-linear-gradient(90deg,transparent 0 58px,{line}55 58px 60px)'),
    'hud': ('linear-gradient(90deg,{a},transparent 40%,transparent 60%,{a})', 'radial-gradient(circle at 50% 50%,transparent 0 46%,{a}0e 46% 46.4%,transparent 46.6%),linear-gradient({line}40 1px,transparent 1px) 0 0/100% 34px'),
    'nebula': ('linear-gradient(90deg,{a},{c},{b})', 'radial-gradient(ellipse at 15% 20%,{c}1e,transparent 45%),radial-gradient(ellipse at 85% 80%,{a}18,transparent 45%),radial-gradient({text}40 1px,transparent 1.5px) 0 0/50px 50px'),
    'checkflag': ('repeating-conic-gradient({text} 0 25%,{bg} 0 50%) 0 0/12px 12px', 'linear-gradient(90deg,transparent 0 calc(100% - 26px),{line} calc(100% - 26px)) 0 0/100% 100%'),
    'confetti': ('linear-gradient(90deg,{a} 0 20%,{b} 20% 40%,{c} 40% 60%,{a} 60% 80%,{b} 80%)', 'radial-gradient(circle,{a}40 3px,transparent 3.5px) 0 0/70px 70px,radial-gradient(circle,{b}40 4px,transparent 4.5px) 35px 20px/70px 70px,radial-gradient(circle,{c}40 2px,transparent 2.5px) 15px 45px/70px 70px'),
    'static': ('repeating-linear-gradient(90deg,{a} 0 2px,{bg} 2px 3px,{a} 3px 6px,{bg} 6px 9px)', 'repeating-linear-gradient(0deg,{text}06 0 1px,transparent 1px 2px),radial-gradient(ellipse at 50% 50%,transparent 50%,#000000aa 100%)'),
    'leaves': ('linear-gradient(90deg,{a},{b})', 'radial-gradient(ellipse 5px 11px at 50% 50%,{a}26 99%,transparent) 0 0/64px 64px,radial-gradient(ellipse 11px 5px at 50% 50%,{b}1c 99%,transparent) 32px 32px/64px 64px'),
    'road': ('repeating-linear-gradient(90deg,{a} 0 24px,transparent 24px 40px)', 'linear-gradient(90deg,transparent 0 calc(50% - 2px),{a}22 calc(50% - 2px) calc(50% + 2px),transparent calc(50% + 2px)) 0 0/100% 60px'),
    'washi': ('linear-gradient(90deg,{a} 0 50%,{b} 50%)', 'radial-gradient({line} 1px,transparent 1.5px) 0 0/9px 13px,radial-gradient({line}80 .8px,transparent 1.2px) 4px 6px/11px 9px'),
    'smoke': ('linear-gradient(90deg,{a},{c})', 'radial-gradient(ellipse 300px 120px at 20% 80%,{muted}14,transparent 70%),radial-gradient(ellipse 260px 100px at 80% 20%,{muted}12,transparent 70%)'),
    'shards': ('linear-gradient(90deg,{a} 0 33%,{b} 33% 66%,{c} 66%)', 'linear-gradient(30deg,transparent 0 60%,{a}10 60% 75%,transparent 75%),linear-gradient(-40deg,transparent 0 70%,{b}10 70% 82%,transparent 82%)'),
    'snow': ('linear-gradient(90deg,{a},{b})', 'radial-gradient({text}50 1.5px,transparent 2px) 0 0/38px 38px,radial-gradient({text}30 1px,transparent 1.5px) 19px 11px/38px 38px'),
    'fireflies': ('linear-gradient(90deg,{a},{b})', 'radial-gradient(circle,{a}55 0 2px,{a}14 3px 7px,transparent 8px) 0 0/90px 90px,radial-gradient(circle,{b}40 0 1.5px,{b}10 2px 6px,transparent 7px) 45px 30px/90px 90px'),
    'safety': ('repeating-linear-gradient(90deg,{a} 0 6px,{text} 6px 8px)', 'repeating-linear-gradient(45deg,{line}24 0 2px,transparent 2px 9px)'),
    # Volume Ten.
    'bubbles': ('linear-gradient(90deg,{a},{b})', 'radial-gradient(circle,transparent 0 6px,{a}24 7px 8px,transparent 9px) 0 0/70px 90px,radial-gradient(circle,transparent 0 3px,{b}20 4px 5px,transparent 6px) 35px 45px/70px 90px,linear-gradient(180deg,{a}0c,transparent 50%)'),
    'neonfloor': ('linear-gradient(90deg,{a},{b},{a})', 'linear-gradient({a}10 2px,transparent 2px) 0 0/100% 40px,linear-gradient(90deg,{b}0c 2px,transparent 2px) 0 0/40px 100%'),
    'velvet': ('linear-gradient(90deg,{a},{c})', 'radial-gradient(ellipse at 50% 0,{a}1c,transparent 60%),repeating-linear-gradient(90deg,transparent 0 30px,#00000018 30px 32px)'),
    'codec': ('repeating-linear-gradient(90deg,{a} 0 4px,transparent 4px 6px)', 'repeating-linear-gradient(0deg,{a}08 0 1px,transparent 1px 4px)'),
    'artdeco2': ('linear-gradient(90deg,{a} 0 45%,{text} 45% 46%,{a} 46% 54%,{text} 54% 55%,{a} 55%)', 'repeating-linear-gradient(90deg,transparent 0 40px,{a}10 40px 41px),radial-gradient(ellipse at 50% 120%,{a}18,transparent 50%)'),
    'aurora2': ('linear-gradient(90deg,{a},{c},{b})', 'linear-gradient(170deg,transparent 0 20%,{a}12 30%,transparent 45%),linear-gradient(190deg,transparent 0 40%,{c}10 52%,transparent 65%)'),
    'gems': ('linear-gradient(90deg,{a},{b},{c})', 'linear-gradient(45deg,{a}0e 25%,transparent 25% 75%,{a}0e 75%) 0 0/36px 36px,linear-gradient(-45deg,{b}0c 25%,transparent 25% 75%,{b}0c 75%) 0 0/36px 36px'),
    'crates': ('repeating-linear-gradient(90deg,{a} 0 16px,{c} 16px 18px)', 'linear-gradient({line}66 2px,transparent 2px) 0 0/56px 56px,linear-gradient(90deg,{line}66 2px,transparent 2px) 0 0/56px 56px,linear-gradient(45deg,transparent 49%,{line}40 49% 51%,transparent 51%) 0 0/56px 56px'),
    'sprouts': ('linear-gradient(90deg,{a},{b},{c})', 'radial-gradient(ellipse 8px 14px at 50% 100%,{a}26 99%,transparent) 0 100%/48px 60px repeat-x,radial-gradient({c}30 2px,transparent 2.5px) 0 0/48px 48px'),
    'pixeldust': ('linear-gradient(90deg,{a},{b})', 'linear-gradient({a}22 4px,transparent 4px) 0 0/44px 44px,linear-gradient(90deg,{b}1a 4px,transparent 4px) 22px 22px/44px 44px'),
    'dust': ('linear-gradient(90deg,{a},{c})', 'radial-gradient(ellipse 140% 50% at 50% 115%,{a}1e,transparent 60%),radial-gradient({muted}22 1px,transparent 1.5px) 0 0/24px 24px'),
    'panelgrid': ('linear-gradient(90deg,{a} 0 30%,{b} 30% 60%,{c} 60%)', 'linear-gradient(90deg,{line} 0 2px,transparent 2px) 0 0/33.33% 100%,linear-gradient({line} 0 2px,transparent 2px) 0 0/100% 50%'),
    'filmstrip': ('repeating-linear-gradient(90deg,{a} 0 10px,{bg} 10px 14px)', 'repeating-linear-gradient(180deg,{line} 0 10px,transparent 10px 20px) 0 0/14px 100% repeat-y,repeating-linear-gradient(180deg,{line} 0 10px,transparent 10px 20px) 100% 0/14px 100% repeat-y'),
    'wheat': ('linear-gradient(90deg,{a},{c})', 'repeating-linear-gradient(80deg,transparent 0 22px,{a}12 22px 24px),radial-gradient(ellipse at 50% 120%,{a}22,transparent 55%)'),
    'blossom': ('linear-gradient(90deg,{a},{b},{c})', 'radial-gradient(circle,{a}30 0 4px,transparent 5px) 0 0/56px 56px,radial-gradient(circle,{b}26 0 3px,transparent 4px) 28px 28px/56px 56px,radial-gradient(circle,{c}24 0 2px,transparent 3px) 14px 40px/56px 56px'),
    'pyramid': ('linear-gradient(90deg,{a},{b})', 'linear-gradient(60deg,transparent 0 48%,{a}10 48% 49%,transparent 49%),linear-gradient(-60deg,transparent 0 48%,{a}10 48% 49%,transparent 49%)'),
}

COVERS = {
    'circle': 'border-radius:50%;',
    'hex': 'border-radius:0; clip-path:polygon(25% 3%,75% 3%,100% 50%,75% 97%,25% 97%,0 50%);',
    'card': 'border-radius:10px;',
    'burst': 'border-radius:0; clip-path:polygon(50% 0,61% 22%,85% 15%,78% 39%,100% 50%,78% 61%,85% 85%,61% 78%,50% 100%,39% 78%,15% 85%,22% 61%,0 50%,22% 39%,15% 15%,39% 22%);',
    'slash': 'border-radius:0; clip-path:polygon(0 0,100% 0,100% 82%,82% 100%,0 100%);',
    'diamond': 'border-radius:0; clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%);',
    'arch': 'border-radius:50% 50% 6px 6px;',
    'blob': 'border-radius:42% 58% 55% 45% / 48% 42% 58% 52%;',
    'star': 'border-radius:0; clip-path:polygon(50% 0,63% 35%,100% 38%,71% 60%,81% 97%,50% 76%,19% 97%,29% 60%,0 38%,37% 35%);',
    'shield': 'border-radius:0; clip-path:polygon(0 0,100% 0,100% 62%,50% 100%,0 62%);',
    'chamfer': 'border-radius:0; clip-path:polygon(12% 0,100% 0,100% 88%,88% 100%,0 100%,0 12%);',
    'envelope': 'border-radius:2px; clip-path:polygon(0 0,50% 14%,100% 0,100% 100%,0 100%);',
    'pick': 'border-radius:50% 50% 50% 50% / 38% 38% 62% 62%;',
    'heart': 'border-radius:0; clip-path:polygon(50% 18%,62% 5%,80% 2%,96% 14%,100% 34%,92% 56%,50% 98%,8% 56%,0 34%,4% 14%,20% 2%,38% 5%);',
    'octagon': 'border-radius:0; clip-path:polygon(30% 0,70% 0,100% 30%,100% 70%,70% 100%,30% 100%,0 70%,0 30%);',
    'tilt': 'border-radius:6px; transform:rotate(-4deg);',
    'squircle': 'border-radius:32%;',
    'ticket': 'border-radius:4px; clip-path:polygon(0 0,100% 0,100% 40%,92% 50%,100% 60%,100% 100%,0 100%,0 60%,8% 50%,0 40%);',
    'leaf': 'border-radius:0 60% 0 60%;',
    'window': 'border-radius:50% 50% 0 0 / 30% 30% 0 0;',
    'ring': 'border-radius:50%; outline:3px solid var(--neon-cyan); outline-offset:4px;',
    'pill': 'border-radius:999px;',
    'drop': 'border-radius:50% 0 50% 50%;',
    'shard': 'border-radius:0; clip-path:polygon(10% 0,100% 8%,88% 100%,0 90%);',
    'double': 'border-radius:6px; box-shadow:0 0 0 3px var(--bg-panel),0 0 0 6px var(--neon-cyan);',
}


def split_layers(value):
    """Split a background list on its top-level commas."""
    layers, depth, start = [], 0, 0
    for i, ch in enumerate(value):
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        elif ch == ',' and depth == 0:
            layers.append(value[start:i].strip())
            start = i + 1
    layers.append(value[start:].strip())
    return layers


def background_decl(value):
    """Texture layers may carry a position/size and a repeat after the gradient
    ('radial-gradient(...) 0 0/70px 90px repeat-y'). background-image rejects those,
    and the browser then drops the whole texture, so they go to their own longhands."""
    images, positions, sizes, repeats = [], [], [], []
    for layer in split_layers(value):
        depth, end = 0, len(layer)
        for i, ch in enumerate(layer):
            if ch == '(':
                depth += 1
            elif ch == ')':
                depth -= 1
                if depth == 0:
                    end = i + 1
                    break
        image, rest = layer[:end], layer[end:].split()
        repeat = next((w for w in rest if w in ('repeat', 'no-repeat', 'repeat-x', 'repeat-y', 'space', 'round')), 'repeat')
        rest = [w for w in rest if w != repeat]
        place = ' '.join(rest)
        position, _, size = place.partition('/')
        images.append(image)
        positions.append(position.strip() or '0 0')
        sizes.append(size.strip() or 'auto')
        repeats.append(repeat)
    return (f"background-image:{','.join(images)}; background-position:{','.join(positions)}; "
            f"background-size:{','.join(sizes)}; background-repeat:{','.join(repeats)};")


def css_for(t):
    bg, panel, text, muted, a, b, c, line = t['pal']
    T = f"body.theme-{t['id']}"
    fill = lambda col: f"background:{col}; color:{on(col)};"
    v = dict(bg=bg, panel=panel, text=text, muted=muted, a=a, b=b, c=c, line=line)
    strip, body_tex = (x.format(**v) for x in TEXTURES[t['texture']])
    r = t['radius']
    out = [f"/* {t['name']}: nav {t['nav']}, deck {t['deck']}, queue {t['queue']}, menu {t['menu']}, header {t['header']}. */",
           f"{T} {{ --bg-base:{bg}; --bg-panel:{panel}; --text-main:{text}; --text-muted:{muted}; --neon-cyan:{a}; --neon-pink:{b}; --neon-purple:{c}; --theme-line:{line}; --global-font:{t['font']}; --collection-label:'{t['label']}'; --item-radius:{r}px; }}"]
    if body_tex != 'none':
        out.append(f"{T} {{ {background_decl(body_tex)} }}")
    nav, deck = t['nav'], t['deck']
    # Navigation placement.
    if nav == 'left':
        out.append(f"{T} .sidebar {{ width:190px; border-right:3px solid {line}; }}")
    elif nav == 'right':
        out.append(f"{T} .sidebar {{ order:2; width:190px; border-right:0; border-left:3px solid {line}; }}")
    elif nav in ('top', 'bottom'):
        direction = 'column' if nav == 'top' else 'column-reverse'
        edge = 'bottom' if nav == 'top' else 'top'
        out += [f"{T}:not(.party-mode):not(.mini-mode) .app-layout {{ flex-direction:{direction}; }}",
                f"{T} .sidebar {{ width:100%; height:142px; flex-direction:row; border-right:0; border-{edge}:3px solid {line}; }}",
                f"{T} .brand {{ width:170px; flex-shrink:0; align-self:center; }}",
                f"{T} .sidebar-menu {{ display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); align-content:start; gap:4px; padding:7px; }}",
                f"{T} .sidebar-btn {{ min-height:32px; padding:6px; font-size:.64rem; }}",
                f"{T} .sidebar-donate {{ margin:0; width:100%; }}",
                f"{T} .sidebar-bottom {{ width:136px; flex-shrink:0; padding:10px; border:0; align-self:center; }}",
                f"{T} .sidebar-bottom button {{ font-size:.62rem; }}",
                f"@media (max-width:1100px) {{ {T} .brand {{ width:120px; font-size:1rem; }} {T} .sidebar-menu {{ grid-template-columns:repeat(4,minmax(0,1fr)); }} {T} .sidebar-btn {{ min-height:30px; font-size:.58rem; }} {T} .sidebar-bottom {{ width:118px; padding:8px; }} }}"]
    elif nav.startswith('card'):
        right = nav == 'card-right'
        out += [f"{T} .sidebar {{ {'order:2; ' if right else ''}width:196px; margin:10px; border:2px solid {line}; border-radius:{max(r, 6) * 2}px; box-shadow:0 12px 30px rgba(0,0,0,.25); overflow:hidden; }}",
                f"{T} .brand {{ border-bottom:2px solid {line}; }}"]
    elif nav.startswith('dock'):
        top = nav == 'dock-top'
        edge = 'bottom' if top else 'top'
        out += [f"{T}:not(.party-mode):not(.mini-mode) .app-layout {{ flex-direction:{'column' if top else 'column-reverse'}; }}",
                f"{T} .sidebar {{ width:100%; height:66px; flex-direction:row; align-items:center; border-right:0; border-{edge}:3px solid {line}; }}",
                f"{T} .brand {{ width:auto; flex-shrink:0; padding:0 18px; font-size:0; border:0; }}",
                f"{T} .brand span {{ font-size:1.35rem; }}",
                f"{T} .brand::after {{ display:none !important; }}",
                f"{T} .sidebar-menu {{ display:flex; flex-direction:row; flex:1; min-width:0; justify-content:safe center; align-items:center; gap:5px; padding:6px; overflow-x:auto; overflow-y:hidden; scrollbar-width:none; }}",
                f"{T} .sidebar-menu .sidebar-btn {{ flex:0 0 46px; width:46px; min-height:46px; margin:0; padding:0; font-size:0; gap:0; justify-content:center; border-radius:{max(r, 8)}px; }}",
                f"{T} .sidebar-menu .sidebar-btn i {{ font-size:1.3rem; margin:0; }}",
                f"{T} .sidebar-btn:hover {{ transform:translateY({'2px' if top else '-3px'}); }}",
                f"{T} .sidebar-donate {{ margin:0; }}",
                f"{T} .sidebar-bottom {{ flex-direction:row !important; width:auto; flex-shrink:0; padding:8px 14px; border:0; }}",
                f"{T} .sidebar-bottom button {{ width:auto !important; font-size:0 !important; padding:11px !important; }}",
                f"{T} .sidebar-bottom button i {{ font-size:1.2rem; }}",
                f"@media (max-width:1100px) {{ {T} .sidebar-menu {{ gap:2px; padding:4px; }} {T} .sidebar-menu .sidebar-btn {{ flex-basis:34px; width:34px; min-height:38px; }} {T} .sidebar-menu .sidebar-btn i {{ font-size:1.05rem; }} {T} .brand {{ padding:0 8px; }} {T} .sidebar-bottom {{ gap:4px !important; padding:6px; }} {T} .sidebar-bottom button {{ padding:9px !important; }} }}"]
    elif nav.startswith('rail'):
        side = 'left' if nav == 'rail-left' else 'right'
        out += [f"{T} .sidebar {{ width:76px; {'order:2; border-left' if side == 'right' else 'border-right'}:3px solid {line}; {'border-right:0;' if side == 'right' else ''} }}",
                f"{T} .brand {{ padding:16px 0; font-size:0; text-align:center; }}",
                f"{T} .brand span {{ font-size:1.3rem; }}",
                f"{T} .brand::after {{ display:none !important; }}",
                f"{T} .sidebar-menu {{ padding:6px 8px; gap:4px; }}",
                f"{T} .sidebar-btn {{ justify-content:center; min-height:40px; padding:8px 0; font-size:0; gap:0; border-radius:{max(r, 6)}px; }}",
                f"{T} .sidebar-btn i {{ font-size:1.25rem; margin:0; }}",
                f"{T} .sidebar-bottom {{ padding:8px; }}",
                f"{T} .sidebar-bottom button {{ font-size:0 !important; padding:10px 0 !important; }}",
                f"{T} .sidebar-bottom button i {{ font-size:1.15rem; }}"]
    # Deck placement.
    if deck == 'top':
        out.append(f"@media (min-width:1100px) {{ {T}:not(.party-mode):not(.mini-mode) {{ display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:32px 122px minmax(0,1fr); }} "
                   f"{T}:not(.party-mode):not(.mini-mode) #customTitleBar {{ grid-row:1; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .player-deck {{ grid-row:2; height:122px; padding:12px 18px; gap:16px; border-top:0; border-bottom:4px solid {a}; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .now-playing {{ width:200px; min-width:0; gap:10px; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .volume-container {{ width:90px; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .app-layout {{ grid-row:3; min-height:0; }} }}")
    elif deck in ('side-right', 'side-left'):
        right = deck == 'side-right'
        cols = 'minmax(0,1fr) 244px' if right else '244px minmax(0,1fr)'
        out.append(f"@media (min-width:1150px) {{ {T}:not(.party-mode):not(.mini-mode) {{ display:grid; grid-template-columns:{cols}; grid-template-rows:32px minmax(0,1fr); }} "
                   f"{T}:not(.party-mode):not(.mini-mode) #customTitleBar {{ grid-column:1/-1; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .app-layout {{ grid-column:{1 if right else 2}; grid-row:2; min-height:0; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .player-deck {{ grid-column:{2 if right else 1}; grid-row:2; display:flex; flex-direction:column; width:244px; height:100%; gap:22px; padding:22px 16px; border-top:0; border-{'left' if right else 'right'}:4px solid {a}; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .now-playing {{ width:100%; max-width:100%; flex-direction:column; gap:18px; align-items:flex-start; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .np-cover {{ width:186px; height:186px; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .deck-controls {{ width:100%; min-width:0; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .hardware-buttons {{ display:flex !important; flex-wrap:wrap; justify-content:center; gap:18px; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .deck-media-center {{ order:-1; width:100%; }} "
                   f"{T}:not(.party-mode):not(.mini-mode) .volume-container {{ width:100%; margin-top:auto; }} }}")
    elif deck == 'float':
        out.append(f"{T}:not(.party-mode):not(.mini-mode) .player-deck {{ margin:0 12px 10px; border:2px solid {line}; border-radius:{max(r, 4) * 2}px; box-shadow:0 10px 28px rgba(0,0,0,.22); }}")
    # Deck skin and accent strip (texture), shared by every placement.
    edge = {'top': 'bottom', 'side-right': 'left', 'side-left': 'right'}.get(deck, 'top')
    out.append(f"{T} .player-deck {{ background:{panel}; }}")
    if strip != 'none' and deck in ('bottom', 'float'):
        out.append(f"{T}:not(.party-mode):not(.mini-mode) .player-deck {{ border-top:6px solid transparent; border-image:{strip.split(' 0 0/')[0] if ' 0 0/' in strip else strip} 6; }}" if deck == 'bottom' else
                   f"{T}:not(.party-mode):not(.mini-mode) .player-deck::before {{ content:''; position:absolute; inset:0 0 auto 0; height:5px; background:{strip}; border-radius:inherit; pointer-events:none; }} {T}:not(.party-mode):not(.mini-mode) .player-deck {{ position:relative; }}")
    out.append(f"{T} .deck-media-center {{ {fill(a)} border-radius:{r * 3 if r else 0}px; }} {T} .deck-media-center .btn {{ color:{on(a)}; }}")
    out.append(f"{T} .np-cover:not(.video-active) {{ {COVERS[t['cover']]} border:0; box-shadow:0 0 0 3px {line}; }}")
    # Brand plate.
    if strip != 'none':
        out.append(f"{T} .brand {{ border-bottom:0; box-shadow:inset 0 -5px 0 {a}; }}")
    # Menu style (vertical navigation; horizontal docks reuse the shape).
    menu = t['menu']
    active = f"{T} .sidebar-btn.active {{ {fill(a)} }}"
    if menu == 'numbered':
        out += [f"{T} .sidebar-menu {{ counter-reset:item; }}",
                f"{T} .sidebar-btn {{ counter-increment:item; border:0; border-bottom:1px solid {line}; font-size:.76rem; }}",
                f"{T} .sidebar-btn::after {{ content:counter(item,decimal-leading-zero); margin-left:auto; font-size:.62rem; opacity:.75; }}", active]
    elif menu == 'pills':
        out += [f"{T} .sidebar-btn {{ border:1px solid {line}; border-radius:30px; margin:2px 8px; font-size:.76rem; }}", active]
    elif menu == 'underline':
        out += [f"{T} .sidebar-btn {{ border:0; border-bottom:1px solid {line}; font-size:.78rem; }}",
                f"{T} .sidebar-btn.active {{ color:{a}; background:transparent; box-shadow:inset 0 -4px 0 {a}; }}"]
    elif menu == 'tiles':
        if nav in ('left', 'right'):
            out.append(f"{T} .sidebar-menu {{ display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); align-content:start; gap:5px; padding:7px; }} "
                       f"{T} .sidebar-btn {{ flex-direction:column; min-height:64px; padding:8px 4px; text-align:center; font-size:.62rem; }}")
        out += [f"{T} .sidebar-btn {{ border:2px solid {line}; border-radius:{r}px; background:{bg}; }}", active]
    elif menu == 'boxed':
        out += [f"{T} .sidebar-btn {{ border:1px solid {line}; background:{panel}; border-radius:{r}px; }}",
                f"{T} .sidebar-btn.active {{ {fill(b)} border-color:{b}; }}"]
    elif menu == 'bracket':
        out += [f"{T} .sidebar-btn {{ border:0; font-size:.78rem; }}",
                f"{T} .sidebar-btn.active {{ color:{a}; background:transparent; }}",
                f"{T} .sidebar-btn.active::before {{ content:'['; color:{a}; font-weight:900; }} {T} .sidebar-btn.active::after {{ content:']'; color:{a}; font-weight:900; margin-left:2px; }}"]
    elif menu == 'dots':
        out += [f"{T} .sidebar-btn {{ border:0; font-size:.78rem; }}",
                f"{T} .sidebar-btn::before {{ content:''; flex:0 0 7px; height:7px; border-radius:50%; background:{line}; }}",
                f"{T} .sidebar-btn.active {{ color:{a}; background:transparent; }} {T} .sidebar-btn.active::before {{ background:{a}; box-shadow:0 0 0 3px {a}44; }}"]
    elif menu == 'rail':
        out.append(f"{T} .sidebar-btn.active {{ {fill(a)} box-shadow:0 0 0 2px {line}; }}")
    elif menu == 'tabs':
        tab = max(r, 6)
        out += [f"{T} .sidebar-btn {{ border:1px solid {line}; border-bottom-width:3px; border-radius:{tab}px {tab}px 2px 2px; margin:3px 6px; background:{bg}; font-size:.76rem; }}",
                f"{T} .sidebar-btn.active {{ background:{panel}; color:{a}; border-color:{a}; }}"]
    elif menu == 'slant':
        out += [f"{T} .sidebar-btn {{ border:0; margin:3px 8px; background:{bg}; clip-path:polygon(8px 0,100% 0,calc(100% - 8px) 100%,0 100%); padding-inline:16px; font-size:.76rem; }}",
                f"{T} .sidebar-btn.active {{ {fill(a)} }}"]
    else:  # list
        out += [f"{T} .sidebar-btn {{ border:0; border-left:4px solid transparent; font-size:.8rem; }}",
                f"{T} .sidebar-btn.active {{ color:{a}; background:{bg}; border-left-color:{a}; }}"]
    # Panel header.
    h = t['header']
    hdr = {
        'tab': f"{T} .panel-header {{ border-bottom:3px solid {a}; }} {T} #panelTitle {{ {fill(a)} padding:4px 12px; border-radius:{r}px {r}px 0 0; }}",
        'solid': f"{T} .panel-header {{ {fill(a)} }}",
        'outline': f"{T} .panel-header {{ border:2px solid {a}; border-radius:{r}px; margin:8px; }}",
        'line': f"{T} .panel-header {{ border-bottom:2px solid {a}; letter-spacing:.08em; }}",
        'giant': f"{T} .panel-header {{ border-bottom:6px solid {a}; }} {T} #panelTitle {{ font-size:1.15rem; font-weight:900; letter-spacing:.04em; }}",
        'stamp': f"{T} .panel-header {{ border-bottom:1px dashed {line}; }} {T} #panelTitle {{ color:{b}; border:2px solid {b}; padding:2px 10px; transform:rotate(-1.5deg); display:inline-block; }}",
        'meter': f"{T} .panel-header {{ border-bottom:0; background:linear-gradient({a},{a}) 0 100%/72% 5px no-repeat, linear-gradient({line},{line}) 0 100%/100% 5px no-repeat, {panel}; }} {T} #panelTitle::after {{ content:'  72%'; color:{a}; font-weight:900; }}",
        'chamfer': f"{T} .panel-header {{ {fill(a)} clip-path:polygon(0 0,100% 0,calc(100% - 14px) 100%,0 100%); }}",
        'nixie': f"{T} #panelTitle {{ color:{a}; text-shadow:0 0 8px {a}99; }} {T} .panel-header {{ border-bottom:1px solid {line}; }}",
        'rivet': f"{T} .panel-header {{ border-block:4px double {line}; }} {T} #panelTitle {{ color:{a}; }}",
        'system': f"{T} .panel-header {{ border:1px solid {a}; box-shadow:0 0 14px {a}44, inset 0 0 14px {a}22; margin:8px; border-radius:{r}px; }} {T} #panelTitle::before {{ content:'[ '; }} {T} #panelTitle::after {{ content:' ]'; }}",
        'glow': f"{T} #panelTitle {{ color:{a}; text-shadow:0 0 10px {a}88; }} {T} .panel-header {{ border-bottom:2px solid {a}; }}",
        'tag': f"{T} .panel-header {{ border-bottom:1px solid {line}; }} {T} #panelTitle {{ display:inline-block; padding:4px 14px; border:2px solid {a}; border-radius:30px; background:{a}22; color:{text}; }}",
        'split': f"{T} .panel-header {{ border-bottom:2px solid {line}; background:linear-gradient(90deg,{a} 0 6px,transparent 6px); padding-left:22px; }} {T} #panelTitle {{ color:{a}; font-weight:900; }}",
        'banner': f"{T} .panel-header {{ background:linear-gradient(90deg,{a},{a} 55%,{b}); color:{on(a)}; }} {T} .panel-header .btn, {T} .panel-header i {{ color:{on(a)}; }}",
        'bracket': f"{T} .panel-header {{ margin:8px; border:0; background:linear-gradient({a},{a}) 0 0/18px 2px,linear-gradient({a},{a}) 0 0/2px 18px,linear-gradient({a},{a}) 100% 100%/18px 2px,linear-gradient({a},{a}) 100% 100%/2px 18px,{panel}; background-repeat:no-repeat; }} {T} #panelTitle {{ color:{a}; letter-spacing:.06em; }}",
        'stripe': f"{T} .panel-header {{ border-bottom:2px solid {a}; background:repeating-linear-gradient(-45deg,{a}22 0 8px,transparent 8px 16px),{panel}; }} {T} #panelTitle {{ font-weight:900; }}",
        'diamond': f"{T} .panel-header {{ border-bottom:1px solid {line}; }} {T} #panelTitle::before {{ content:''; display:inline-block; width:9px; height:9px; margin-right:12px; background:{a}; transform:rotate(45deg); vertical-align:1px; }}",
        'ribbon': f"{T} .panel-header {{ border-bottom:2px solid {line}; }} {T} #panelTitle {{ {fill(a)} display:inline-block; padding:4px 22px 4px 12px; clip-path:polygon(0 0,100% 0,calc(100% - 10px) 50%,100% 100%,0 100%); }}",
    }[h]
    out.append(hdr)
    # Queue arrangement (only the queue and lists, never the theme picker).
    q = t['queue']
    rows = f"{T} .results-list:has(> .result-item):not(:has(.theme-result-item))"
    item = f"{T} .result-item:not(.theme-result-item)"
    if q == 'rows':
        out.append(f"{item} {{ border-bottom:1px solid {line}; }}")
    elif q == 'grid':
        out += [f"{rows} {{ display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; padding:12px; align-content:start; }}",
                f"{T} .results-list > :not(.result-item) {{ grid-column:1/-1; }}",
                f"{item} {{ flex-wrap:wrap; gap:10px; padding:12px; border:1px solid {line}; border-top:5px solid {a}; border-radius:{r}px; background:{bg}; }}",
                f"{item}:nth-child(even) {{ border-top-color:{b}; }}",
                f"@media (max-width:950px) {{ {rows} {{ grid-template-columns:minmax(0,1fr); }} }}"]
    elif q == 'offset':
        out += [f"{item} {{ border:1px solid {line}; border-radius:{r}px; margin:6px 30px 6px 10px; background:{bg}; }}",
                f"{item}:nth-child(even) {{ margin:6px 10px 6px 30px; }}"]
    elif q == 'ticket':
        out.append(f"{item} {{ margin:6px 10px; border:1px dashed {line}; border-left:6px solid {a}; border-radius:{r}px; "
                   f"background:radial-gradient(circle at 0 50%,{panel} 0 7px,transparent 8px),radial-gradient(circle at 100% 50%,{panel} 0 7px,transparent 8px),{bg}; }}")
    elif q == 'striped':
        out += [f"{item} {{ border:0; border-left:4px solid transparent; }}",
                f"{item}:nth-child(odd) {{ background:{bg}; }}",
                f"{item}:hover {{ border-left-color:{a}; }}"]
    elif q == 'bignum':
        out += [f"{item} {{ border:0; border-bottom:1px solid {line}; padding-block:12px; }}",
                f"{T} .result-item.draggable > div:nth-child(2) {{ font-size:2rem; font-weight:200; line-height:1; color:{muted}; width:60px !important; font-variant-numeric:tabular-nums; letter-spacing:-.04em; }}",
                f"{T} .result-item.draggable:hover > div:nth-child(2) {{ color:{a}; }}"]
    elif q == 'timeline':
        out += [f"{rows} {{ position:relative; padding-left:26px; background:linear-gradient({line},{line}) 22px 0/2px 100% no-repeat; }}",
                f"{item} {{ position:relative; border:0; margin:4px 10px 4px 18px; border-radius:{r}px; }}",
                f"{item}::before {{ content:''; position:absolute; left:-25px; top:50%; width:12px; height:12px; margin-top:-6px; border-radius:50%; background:{panel}; border:2px solid {line}; }}",
                f"{item}:hover::before, {item}:nth-child(1 of .result-item:not(.theme-result-item))::before {{ background:{a}; border-color:{a}; }}"]
    elif q == 'tiles3':
        first = f"{T} .result-item:nth-child(1 of .result-item:not(.theme-result-item))"
        out += [f"{rows} {{ display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; padding:10px; align-content:start; }}",
                f"{T} .results-list > :not(.result-item) {{ grid-column:1/-1; }}",
                f"{item} {{ flex-wrap:wrap; gap:8px; padding:10px; border:2px solid {line}; border-radius:{r}px; background:{panel}; }}",
                f"{item}:nth-child(4n+1), {item}:nth-child(4n+4) {{ background:{bg}; }}",
                f"{item}:hover {{ border-color:{a}; }}",
                f"{first} {{ grid-column:1/-1; padding:16px 14px; border-color:{a}; border-width:2px 2px 2px 8px; background:{bg}; }}",
                f"@media (min-width:1500px) {{ {rows} {{ grid-template-columns:repeat(3,minmax(0,1fr)); }} }}",
                f"@media (max-width:950px) {{ {rows} {{ grid-template-columns:minmax(0,1fr); }} }}"]
    elif q == 'cards':
        out += [f"{item} {{ margin:6px 10px; border:1px solid {line}; border-radius:{r}px; background:{bg}; box-shadow:0 3px 0 {line}; }}",
                f"{item}:hover {{ border-color:{a}; box-shadow:0 3px 0 {a}; }}"]
    elif q == 'disc':
        out += [f"{item} {{ border-bottom:1px solid {line}; }}",
                f"{T} .result-item.draggable > div:nth-child(2) {{ flex:0 0 34px; width:34px !important; height:34px; margin-right:10px; border-radius:50%; display:grid; place-items:center; "
                f"background:{bg}; border:2px solid {line}; font-size:.74rem; font-weight:800; font-variant-numeric:tabular-nums; }}",
                f"{T} .result-item.draggable:nth-child(1 of .draggable) > div:nth-child(2), {T} .result-item.draggable:hover > div:nth-child(2) {{ background:{a}; border-color:{a}; color:{on(a)}; }}"]
    elif q == 'score':
        out += [f"{item} {{ border-bottom:2px solid {line}; }}",
                f"{T} .result-item.draggable > div:nth-child(2) {{ font-size:1.35rem; font-weight:900; color:{a}; width:44px !important; font-variant-numeric:tabular-nums; }}"]
    # Equalizer skin.
    out.append(f"{T} .eq-band {{ border:1px solid {line}; border-top:5px solid {a}; border-radius:{r}px; background:{bg}; }} {T} .eq-band:nth-child(3n) {{ border-top-color:{b}; }} {T} .eq-card {{ border:1px solid {line}; border-left:4px solid {c}; border-radius:{r}px; }}")
    # Party scene.
    p = t['party']
    party_cover = COVERS[t['cover']].replace(';', ' !important;')
    out.append(f"{T}.party-mode .np-cover:not(.video-active) {{ {party_cover} border:0 !important; box-shadow:0 0 0 6px {a}, 0 0 0 12px {line} !important; }}")
    if p in ('row', 'row-reverse'):
        out.append(f"{T}.party-mode .now-playing {{ flex-direction:{p} !important; gap:40px !important; text-align:{'left' if p == 'row' else 'right'} !important; }} "
                   f"{T}.party-mode .np-info {{ align-items:{'flex-start' if p == 'row' else 'flex-end'} !important; border-{'left' if p == 'row' else 'right'}:6px solid {a}; padding-inline:18px; }}")
    else:
        out.append(f"{T}.party-mode .np-info {{ border-top:4px solid {a}; padding-top:14px; }}")
    if t['texture'] != 'none':
        out.append(f"{T}.party-mode {{ {background_decl(body_tex) if body_tex != 'none' else 'background-image:none;'} }}")
    return '\n'.join(out)


HEADER = """/* Volume Seven: thirty anime-inspired layouts, generated by tools/anime-themes.py.
   Edit the THEMES table there and rerun it rather than editing this file. Only
   palettes, shapes and composition are used: no logos, characters or artwork. */
body.volume-seven-theme .sidebar-donate { background:transparent; box-shadow:none; border-radius:var(--item-radius); }
body.volume-seven-theme .btn:hover { text-shadow:none; }
body.volume-seven-theme .eq-band-value { font-variant-numeric:tabular-nums; }
body.volume-seven-theme.party-mode .now-playing:has(.video-active) { flex-direction:column !important; }
body.volume-seven-theme.party-mode .now-playing:has(.video-active) .np-info { border:0; padding:0; background:none; align-items:center !important; }
body.volume-seven-theme.mini-mode .np-cover { clip-path:none !important; border-radius:var(--item-radius) !important; }
body.volume-seven-theme.mini-mode .player-deck { margin:0 !important; border-image:none !important; }
@media (max-width:850px) {
    body.volume-seven-theme.party-mode .np-title { font-size:1.4rem !important; }
    body.volume-seven-theme.party-mode .now-playing { gap:22px !important; }
}
"""


def main():
    check(THEMES)
    css = HEADER + '\n' + '\n\n'.join(css_for(t) for t in THEMES) + '\n'
    (ROOT / 'themes-volume-seven.css').write_text(css, encoding='utf-8')
    entries = ',\n'.join(
        f"    {{ id: '{t['id']}', name: '{t['name']}', desc: '{t['desc']}', icon: '{t['icon']}', category: 'anime', colors: ['{t['pal'][1]}', '{t['pal'][4]}', '{t['pal'][5]}'], tags: [{', '.join(repr(tag) for tag in layout_tags(t))}] }}"
        for t in THEMES)
    block = f"const VOLUME_SEVEN_THEMES = [\n{entries}\n];\n"
    script = (ROOT / 'themes-registry.js').read_text(encoding='utf-8')
    pattern = re.compile(r"const VOLUME_SEVEN_THEMES = \[\n.*?\n\];\n", re.S)
    if pattern.search(script):
        script = pattern.sub(lambda _: block, script)
    else:
        script = script.replace('const VOLUME_SIX_THEMES = [', block + 'const VOLUME_SIX_THEMES = [', 1)
    (ROOT / 'themes-registry.js').write_text(script, encoding='utf-8')
    print(f'{len(THEMES)} themes written')


# Older themes rebuilt with the same composition system (3.9.40). They keep their ids,
# so anyone using them gets the new look, and live in themes-rework.css.
REWORKED = [
    dict(id='minecraft', name='Minecraft / Mesa de Trabalho', desc='Inventario em blocos: hotbar no rodape, fila em slots e player no topo.', icon='ph-cube',
         category='games', pal=('#221e19', '#332d26', '#f6f1e4', '#c9bea6', '#7fd14f', '#f2c84b', '#5fd6d0', '#5a5145'), font="'VT323','Space Mono',monospace",
         label='MESA DE TRABALHO / INVENTARIO', radius=0, nav='bottom', deck='top', queue='grid', menu='tiles', header='rivet', cover='card', texture='grid', party='column',
         extra="""{T} {{ font-size:17px; }}
@media (min-width:1100px) {{ {T}:not(.party-mode):not(.mini-mode) .now-playing {{ width:270px; }} }}
{T} .sidebar-btn, {T} .btn-action, {T} .btn-confirm, {T} .deck-media-center .btn, {T} .result-item:not(.theme-result-item) {{ box-shadow:inset 3px 3px 0 #ffffff22, inset -3px -3px 0 #00000055 !important; }}
{T} .sidebar-btn.active {{ box-shadow:inset 3px 3px 0 #ffffff55, inset -3px -3px 0 #2e6b14 !important; }}
{T} .np-title, {T} #panelTitle {{ letter-spacing:.04em; text-shadow:2px 2px 0 #00000080; }}
{T} .progress-bar, {T} input[type=range] {{ image-rendering:pixelated; }}"""),
    dict(id='souleater', name='Soul Eater / Academia Gotica', desc='Manga gotico torto: lua amarela, cartas inclinadas e player lateral esquerdo.', icon='ph-moon-stars',
         category='anime', pal=('#141016', '#1f1822', '#f6efe3', '#bcaebc', '#ffd23f', '#ff5a5f', '#a98be6', '#3d3040'), font="'Outfit',Arial,sans-serif",
         label='ACADEMIA GOTICA / CACA DE ALMAS', radius=6, nav='right', deck='side-left', queue='offset', menu='boxed', header='stamp', cover='burst', texture='diagonal', party='row-reverse',
         extra="""{T} {{ background-image:repeating-linear-gradient(-45deg,#ffffff05 0 2px,transparent 2px 22px); }}
{T} .player-deck {{ background:radial-gradient(circle at 50% 80%,#ffd23f 0 34px,#ffd23f2e 35px 46px,transparent 47px),#1f1822; }}
{T} .result-item:not(.theme-result-item):nth-child(odd) {{ transform:rotate(-.6deg); }}
{T} .result-item:not(.theme-result-item):nth-child(even) {{ transform:rotate(.5deg); }}
{T} .panel-header {{ transform:skewX(-4deg); }} {T} .panel-header > * {{ transform:skewX(4deg); }}
{T} .brand {{ font-weight:900; transform:rotate(-2deg); }}"""),
    dict(id='adolla', name='Adolla (Fire Force) / Chama Negra', desc='Chamas pretas e brancas com brasa fria, trilho de icones a direita e fila em fichas.', icon='ph-fire',
         category='anime', pal=('#0b0b0e', '#16161b', '#f3f2f7', '#a8a7b4', '#d9d2ff', '#ff6b3d', '#8f80ff', '#2e2d38'), font="'Chakra Petch',Arial,sans-serif",
         label='CHAMA NEGRA / BRIGADA', radius=3, nav='rail-right', deck='bottom', queue='ticket', menu='rail', header='glow', cover='shield', texture='glow', party='column',
         extra="""{T} {{ background-image:radial-gradient(ellipse 60% 38% at 50% 108%,#ffffff1f,transparent 70%),radial-gradient(ellipse 34% 26% at 22% 104%,#ff6b3d1c,transparent 70%),radial-gradient(ellipse 30% 22% at 80% 104%,#8f80ff22,transparent 70%); }}
{T} .player-deck {{ box-shadow:0 -18px 40px -24px #d9d2ff66; }}
{T} .deck-media-center {{ box-shadow:0 0 22px #d9d2ff55; }}
{T} .np-cover:not(.video-active) {{ box-shadow:0 0 0 3px #2e2d38, 0 0 24px #ff6b3d44; }}"""),
    dict(id='excalibur', name='Dark Excalibur / Energia Void', desc='Armadura escura com filetes dourados, energia ciano, menu no topo e player lateral.', icon='ph-sword',
         category='games', pal=('#0d1017', '#161b25', '#eef3fa', '#a3afc1', '#e0bd62', '#4fe3e0', '#a77bff', '#2f3747'), font="'Chakra Petch',Arial,sans-serif",
         label='ARMADURA / ENERGIA VOID', radius=2, nav='top', deck='side-left', queue='grid', menu='underline', header='chamfer', cover='chamfer', texture='rivets', party='row',
         extra="""{T} {{ background-image:linear-gradient(135deg,transparent 0 46%,#4fe3e00d 46% 54%,transparent 54%),radial-gradient(ellipse at 100% 0,#a77bff1c,transparent 55%); }}
{T} .results-area, {T} .player-deck {{ clip-path:polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px); }}
{T} .result-item:not(.theme-result-item) {{ border-top-color:#e0bd62 !important; box-shadow:inset 0 0 0 1px #4fe3e022; }}
{T} .brand, {T} #panelTitle {{ font-family:'Orbitron','Chakra Petch',sans-serif; letter-spacing:.12em; }}"""),
    dict(id='error', name='Fatal Error / Tela de Falha', desc='Tela de travamento azul em monoespacado: trilho de icones, player flutuante e linhas de varredura.', icon='ph-warning-octagon',
         category='design', pal=('#0a2f8f', '#0c3aa8', '#ffffff', '#c6d6ff', '#ffe066', '#7fe0ff', '#ffb0c8', '#3d66cf'), font="'Fira Code','Space Mono',monospace",
         label='STOP CODE / FLUXO_EXCEPTION', radius=0, nav='rail-left', deck='float', queue='rows', menu='rail', header='system', cover='card', texture='scan', party='column',
         extra="""{T} .results-area::after {{ content:'Se a musica parar, o Fluxo tenta de novo sozinho.'; display:block; padding:8px 14px; font-size:.72rem; color:var(--text-muted); border-top:1px solid #3d66cf; }}
{T} .result-item:not(.theme-result-item):hover {{ background:#ffffff14; }}"""),
]


def main_rework():
    check(THEMES + REWORKED)
    blocks = []
    for t in REWORKED:
        T = f"body.theme-{t['id']}"
        blocks.append(css_for(t) + '\n' + t['extra'].format(T=T))
    header = HEADER.split('*/', 1)[1].replace('body.volume-seven-theme', 'body.rework-theme')
    css = ('/* Reworked themes (3.9.40), generated by tools/anime-themes.py from the REWORKED table.\n'
           '   Same composition system as Volume Seven. Only palettes, shapes and composition. */' + header + '\n' + '\n\n'.join(blocks) + '\n')
    (ROOT / 'themes-rework.css').write_text(css, encoding='utf-8')
    entries = ',\n'.join(
        f"    {{ id: '{t['id']}', name: '{t['name']}', desc: '{t['desc']}', icon: '{t['icon']}', category: '{t['category']}', colors: ['{t['pal'][1]}', '{t['pal'][4]}', '{t['pal'][5]}'], tags: [{', '.join(repr(tag) for tag in layout_tags(t))}] }}"
        for t in REWORKED)
    block = f"const REWORKED_THEMES = [\n{entries}\n];\n"
    script = (ROOT / 'themes-registry.js').read_text(encoding='utf-8')
    pattern = re.compile(r"const REWORKED_THEMES = \[\n.*?\n\];\n", re.S)
    if pattern.search(script):
        script = pattern.sub(lambda _: block, script)
    else:
        script = script.replace('const VOLUME_SEVEN_THEMES = [', block + 'const VOLUME_SEVEN_THEMES = [', 1)
    (ROOT / 'themes-registry.js').write_text(script, encoding='utf-8')
    print(f'{len(REWORKED)} reworked themes written')


# Volume Eight (3.9.41): fifteen games and fifteen anime. Same rules as Volume Seven:
# palettes, shapes and composition only, never logos, characters or artwork.
G, A = 'games', 'anime'
SANS, MONO, SERIF, TECH = "'Outfit',Arial,sans-serif", "'Space Mono',monospace", "Georgia,'Times New Roman',serif", "'Chakra Petch',Arial,sans-serif"
VOLUME_EIGHT = [
    dict(id='celeste', category=G, name='Celeste / Montanha', desc='Escalada noturna: neve rosada, morango e player flutuante.', icon='ph-mountains',
         pal=('#1b1530', '#262046', '#f7f1ff', '#bdb2dc', '#ff6fa5', '#5fd3ff', '#ffd166', '#463d73'), font=MONO,
         label='CUME / CAPITULO 7', radius=6, nav='right', deck='float', queue='striped', menu='pills', header='bracket', cover='octagon', texture='peaks', party='column'),
    dict(id='stardew', category=G, name='Stardew Valley / Fazenda', desc='Dia de colheita: dock de ferramentas, player no topo e fila em canteiros.', icon='ph-plant',
         pal=('#f4e7c5', '#fff6de', '#3b2a14', '#6e5636', '#3f7f2a', '#b4471f', '#2e6fa8', '#d9c28d'), font=MONO,
         label='FAZENDA / PRIMAVERA DIA 1', radius=6, nav='dock-bottom', deck='top', queue='tiles3', menu='tiles', header='ribbon', cover='card', texture='plaid', party='row'),
    dict(id='cuphead', category=G, name='Cuphead / Desenho de 1930', desc='Animacao em sepia com granulado de filme, menu no topo e cabecalho de cartaz.', icon='ph-film-reel',
         pal=('#efe3c4', '#f8eed4', '#22170c', '#5a4a33', '#b8201a', '#1f4e8c', '#7a5a12', '#c9b48a'), font=SERIF,
         label='PROGRAMA DUPLO / 1930', radius=10, nav='top', deck='bottom', queue='offset', menu='boxed', header='banner', cover='circle', texture='grain', party='column',
         extra="""{T} .results-area, {T} .player-deck {{ box-shadow:inset 0 0 60px #5a4a3340; }}
{T} .np-title, {T} #panelTitle {{ font-weight:900; letter-spacing:.03em; }}"""),
    dict(id='outerwilds', category=G, name='Outer Wilds / Observatorio', desc='Sistema solar em miniatura: orbitas, trilho de icones e player lateral.', icon='ph-planet',
         pal=('#0e1220', '#171d33', '#f2efe6', '#a9adc4', '#f29b38', '#6ad0c4', '#b28df0', '#2f3858'), font=SANS,
         label='OBSERVATORIO / LOOP DE 22 MIN', radius=10, nav='rail-left', deck='side-right', queue='score', menu='rail', header='nixie', cover='circle', texture='orbits', party='row'),
    dict(id='balatro', category=G, name='Balatro / Mesa de Cartas', desc='Feltro verde de cassino, fichas e cartas inclinadas em mosaico.', icon='ph-club',
         pal=('#12382d', '#1a4a3c', '#fbf6ea', '#b9d3c6', '#ff6b6b', '#6fb6ff', '#ffc94d', '#2f6b58'), font=MONO,
         label='MESA / APOSTA ALTA', radius=8, nav='left', deck='bottom', queue='tiles3', menu='numbered', header='chamfer', cover='tilt', texture='felt', party='row-reverse',
         extra="""{T} .result-item:not(.theme-result-item):nth-child(3n+1) {{ transform:rotate(-.7deg); }}
{T} .result-item:not(.theme-result-item):nth-child(3n) {{ transform:rotate(.6deg); }}"""),
    dict(id='vicecity', category=G, name='Vice City / Praia 86', desc='Por do sol neon dos anos 80, menu no topo e player flutuante.', icon='ph-sun-horizon',
         pal=('#1a0f2e', '#24163d', '#fff2fb', '#d0b5d8', '#ff4fa8', '#3fe0e0', '#ffb347', '#4a2f6b'), font=SANS,
         label='RADIO DA ORLA / 1986', radius=14, nav='top', deck='float', queue='grid', menu='underline', header='banner', cover='squircle', texture='sunset', party='column'),
    dict(id='halflife', category=G, name='Half-Life / Instalacao de Pesquisa', desc='Laboratorio subterraneo: faixas de perigo, laranja de traje e player lateral.', icon='ph-flask',
         pal=('#16140f', '#211e17', '#f4efe2', '#b6ab93', '#ff8a1f', '#7fc4ff', '#d8c06a', '#3c362a'), font=TECH,
         label='SETOR C / ANOMALIA', radius=2, nav='left', deck='side-left', queue='rows', menu='list', header='rivet', cover='octagon', texture='hazard', party='row'),
    dict(id='lastofus', category=G, name='The Last of Us / Esporos', desc='Cidade tomada pelo musgo, menu a direita e fila em fichas de sobrevivencia.', icon='ph-leaf',
         pal=('#121612', '#1b211b', '#eef1e6', '#a8b3a0', '#9ccc65', '#e0a35a', '#7fb3a8', '#323d31'), font=SANS,
         label='ZONA DE QUARENTENA / 20 ANOS DEPOIS', radius=4, nav='right', deck='bottom', queue='ticket', menu='list', header='line', cover='blob', texture='moss', party='row-reverse'),
    dict(id='godofwar', display="'Cinzel',Georgia,serif", category=G, name='God of War / Runas Nordicas', desc='Pedra fria e runas, dock no topo e player lateral esquerdo.', icon='ph-axe',
         pal=('#141a1f', '#1d252c', '#f1f4f6', '#a9b6c0', '#ff6a55', '#7fc6e8', '#d9b46a', '#34424d'), font=SERIF,
         label='NOVE REINOS / MIDGARD', radius=4, nav='dock-top', deck='side-left', queue='offset', menu='boxed', header='giant', cover='shield', texture='runes', party='row'),
    dict(id='finalfantasy', category=G, name='Final Fantasy / Janela de Menu', desc='Janelas azuis classicas de RPG, trilho a direita e player no topo.', icon='ph-diamond',
         pal=('#0a0f3c', '#16206b', '#ffffff', '#c3cbf5', '#ffd84d', '#7fe3ff', '#ff9bd2', '#8e9ad8'), font=TECH,
         label='MENU / CRISTAL', radius=8, nav='rail-right', deck='top', queue='striped', menu='rail', header='outline', cover='card', texture='crystal', party='column',
         extra="""{T} .results-area, {T} .player-deck, {T} .sidebar {{ background:linear-gradient(180deg,#2a3aa8,#16206b 60%,#0e1650); }}
{T} .results-area {{ border:2px solid #e8ecff; border-radius:8px; box-shadow:0 0 0 2px #0a0f3c, inset 0 0 0 1px #8e9ad8; }}
{T} .result-item:not(.theme-result-item):hover::before {{ content:'\\25B6'; color:#ffd84d; margin-right:6px; }}"""),
    dict(id='tetris', category=G, name='Tetris / Linhas', desc='Pecas caindo: menu no rodape, player no topo e fila em mosaico de blocos.', icon='ph-squares-four',
         pal=('#0d0d14', '#171724', '#f5f5ff', '#adadc8', '#33d1ff', '#ffd23f', '#c46bff', '#33334d'), font="'Press Start 2P','Space Mono',monospace",
         label='NIVEL 9 / LINHAS 120', radius=0, nav='bottom', deck='top', queue='tiles3', menu='tiles', header='solid', cover='card', texture='blocks', party='column',
         extra="""{T} {{ font-size:12px; }}
@media (min-width:1100px) {{ {T}:not(.party-mode):not(.mini-mode) .now-playing {{ width:280px; }} }}
{T} .result-item:not(.theme-result-item) {{ box-shadow:inset 3px 3px 0 #ffffff1c, inset -3px -3px 0 #00000066; }}"""),
    dict(id='pacman', category=G, name='Pac-Man / Labirinto', desc='Labirinto azul de fliperama, pastilhas no player e trilho de icones.', icon='ph-circle-half',
         pal=('#000010', '#07072a', '#ffffff', '#b8b8e6', '#ffe14d', '#ff6fb1', '#3db7ff', '#2a2aa8'), font="'Press Start 2P','Space Mono',monospace",
         label='1UP / HIGH SCORE', radius=8, nav='rail-left', deck='bottom', queue='rows', menu='rail', header='glow', cover='circle', texture='pellets', party='column',
         extra="""{T} {{ font-size:12px; }}
{T} .results-area {{ border:3px double #3d4bff; border-radius:12px; }}
{T} .sidebar {{ border-right:3px double #3d4bff !important; }}"""),
    dict(id='streetfighter', category=G, name='Street Fighter / Versus', desc='Tela de luta: linhas de velocidade, placar e player lateral.', icon='ph-hand-fist',
         pal=('#1a0d0a', '#26140f', '#fff4e8', '#d4b9a5', '#ffb020', '#ff5a48', '#4fa8ff', '#4a2a20'), font=TECH,
         label='ROUND 1 / LUTE', radius=2, nav='top', deck='side-right', queue='score', menu='pills', header='chamfer', cover='slash', texture='speed', party='row',
         extra="""{T} .np-title, {T} #panelTitle {{ font-style:italic; font-weight:900; text-transform:uppercase; }}"""),
    dict(id='kirby', category=G, name='Kirby / Terra dos Sonhos', desc='Nuvens cor de rosa, cantos macios e player flutuante.', icon='ph-cloud',
         pal=('#ffeef5', '#fff8fb', '#3a1630', '#6e4a63', '#c42a6e', '#2d6fd1', '#8a5a00', '#f4c6dc'), font=SANS,
         label='TERRA DOS SONHOS / ESTRELA', radius=18, nav='left', deck='float', queue='grid', menu='pills', header='banner', cover='blob', texture='clouds', party='column'),
    dict(id='genshin', display="'Cinzel',Georgia,serif", category=G, name='Genshin / Continente', desc='Mapa de aventura com estrelas douradas, menu a direita e player no topo.', icon='ph-compass',
         pal=('#141a2c', '#1d2540', '#f6f1e3', '#b6b7c9', '#e7c77c', '#6fd3e6', '#c99cff', '#3a4466'), font=SERIF,
         label='DIARIO DO VIAJANTE / ESTATUA', radius=6, nav='right', deck='top', queue='grid', menu='underline', header='bracket', cover='diamond', texture='stars', party='row'),
    dict(id='rezero', category=A, name='Re Zero / Ciclo de Retorno', desc='Relogio que volta: ponteiros, fila listrada e player lateral.', icon='ph-clock-counter-clockwise',
         pal=('#120f1a', '#1c1727', '#f4f0fb', '#b3a9c6', '#8fb7ff', '#d27ae0', '#ff6b8b', '#352d48'), font=SERIF,
         label='PONTO DE RETORNO / DE NOVO', radius=8, nav='left', deck='side-right', queue='striped', menu='numbered', header='line', cover='arch', texture='clock', party='row-reverse'),
    dict(id='konosuba', category=A, name='Konosuba / Guilda', desc='Quadro de missoes da guilda: fichas, estrelas e menu no topo.', icon='ph-scroll',
         pal=('#eef4ff', '#fbfdff', '#1b2340', '#4c5678', '#2f5fd0', '#c23a6b', '#9a5400', '#cdd8f0'), font=SANS,
         label='QUADRO DE MISSOES / RANK D', radius=10, nav='top', deck='bottom', queue='ticket', menu='pills', header='ribbon', cover='star', texture='sparkle', party='column'),
    dict(id='drstone', category=A, name='Dr. Stone / Laboratorio de Pedra', desc='Ciencia do zero: pedra rachada, codigo verde e player lateral.', icon='ph-test-tube',
         pal=('#141815', '#1e2420', '#eef3ec', '#a8b4a9', '#7ee081', '#c9a4ff', '#e6c35a', '#38433a'), font="'Fira Code','Space Mono',monospace",
         label='REINO DA CIENCIA / ANO 5738', radius=4, nav='bottom', deck='side-left', queue='rows', menu='list', header='system', cover='hex', texture='cracks', party='row'),
    dict(id='blackclover', display="'Cinzel',Georgia,serif", category=A, name='Black Clover / Grimorio', desc='Grimorio escuro de trevo, trilho a direita e player flutuante.', icon='ph-book-open',
         pal=('#0f1110', '#181b19', '#f1f3ef', '#a7aea7', '#5ed38a', '#e4c25b', '#ff6464', '#2f3631'), font=SERIF,
         label='GRIMORIO / ESQUADRAO', radius=4, nav='rail-right', deck='float', queue='offset', menu='rail', header='stamp', cover='shield', texture='clover', party='column'),
    dict(id='fairytail', category=A, name='Fairy Tail / Guilda das Fadas', desc='Salao de guilda em chamas: brasas, menu a direita e fila em grade.', icon='ph-flame',
         pal=('#1a0f12', '#26171b', '#fff1ee', '#d2b0aa', '#ff7a45', '#ffd166', '#7fb6ff', '#4a2a30'), font=SANS,
         label='SALAO DA GUILDA / MAGNOLIA', radius=8, nav='right', deck='bottom', queue='grid', menu='boxed', header='banner', cover='circle', texture='embers', party='row'),
    dict(id='sao', category=A, name='Sword Art Online / Interface', desc='Interface clara de realidade virtual: hexagonos, trilho e player no topo.', icon='ph-sword',
         pal=('#e9edf2', '#f8fafc', '#1a2230', '#4d5869', '#b85d00', '#2a6fd6', '#7a4fd0', '#c9d2de'), font=SANS,
         label='LINK START / ANDAR 1', radius=10, nav='rail-left', deck='top', queue='striped', menu='rail', header='outline', cover='circle', texture='hexgrid', party='column'),
    dict(id='kiminonawa', category=A, name='Your Name / Cometa', desc='Ceu de crepusculo com cometa, menu no topo e player flutuante.', icon='ph-shooting-star',
         pal=('#121a3a', '#1b2550', '#f6f2ff', '#b9bfe0', '#ff9ec0', '#8fd6ff', '#ffd27a', '#38457a'), font=SERIF,
         label='CREPUSCULO / KATAWAREDOKI', radius=12, nav='top', deck='float', queue='rows', menu='underline', header='glow', cover='circle', texture='comet', party='column'),
    dict(id='gintama', category=A, name='Gintama / Faz-Tudo', desc='Escritorio de faz-tudo em Edo: tatame, carimbos e player no topo.', icon='ph-briefcase',
         pal=('#f3f1ec', '#fdfcf9', '#1e1f24', '#55565e', '#1f6fb8', '#b0233b', '#7a5a12', '#d9d4c8'), font=SANS,
         label='FAZ-TUDO / KABUKICHO', radius=4, nav='left', deck='top', queue='offset', menu='list', header='stamp', cover='card', texture='tatami', party='row'),
    dict(id='inuyasha', display="'Cinzel',Georgia,serif", category=A, name='Inuyasha / Era Feudal', desc='Japao feudal: colar de contas, menu a direita e fila em fichas.', icon='ph-torii-gate',
         pal=('#1a0f0f', '#261616', '#fbefe6', '#d0b1a4', '#e8504a', '#e9e2c9', '#9ac0e6', '#4a2a26'), font=SERIF,
         label='ERA FEUDAL / POCO ANTIGO', radius=6, nav='right', deck='side-left', queue='ticket', menu='numbered', header='ribbon', cover='arch', texture='beads', party='row'),
    dict(id='parasyte', category=A, name='Parasyte / Hospedeiro', desc='Celulas sob o microscopio, dock no rodape e player lateral.', icon='ph-dna',
         pal=('#0f1214', '#181c1f', '#eef2f4', '#a6b0b6', '#ff5c5c', '#9fe3ff', '#d0d6da', '#2f363b'), font=SANS,
         label='AMOSTRA / HOSPEDEIRO', radius=12, nav='dock-bottom', deck='side-right', queue='rows', menu='rail', header='line', cover='blob', texture='cells', party='row-reverse'),
    dict(id='neverland', category=A, name='The Promised Neverland / Orfanato', desc='Casa no campo cercada por muros, trilho de icones e placar numerado.', icon='ph-house-line',
         pal=('#eef1ea', '#fbfcf8', '#1e2a22', '#4f5e54', '#2c6b45', '#a8322a', '#5a4fa0', '#cdd6c9'), font=SERIF,
         label='CASA / TESTE DIARIO', radius=6, nav='rail-left', deck='side-right', queue='score', menu='rail', header='line', cover='arch', texture='fence', party='row'),
    dict(id='kakegurui', category=A, name='Kakegurui / Mesa de Aposta', desc='Clube de apostas em vermelho e dourado, fichas e cartas em mosaico.', icon='ph-poker-chip',
         pal=('#1a0b0f', '#260f16', '#fff0f2', '#d6aab3', '#ff3d5e', '#f5d76e', '#e5e5e5', '#4a1c27'), font=SERIF,
         label='CONSELHO / APOSTA', radius=6, nav='left', deck='bottom', queue='tiles3', menu='boxed', header='outline', cover='diamond', texture='chips', party='column'),
    dict(id='dungeonmeshi', category=A, name='Dungeon Meshi / Receitas', desc='Caderno de receitas do calabouco: papel pautado e player flutuante.', icon='ph-cooking-pot',
         pal=('#f2e8d5', '#fbf5e8', '#2b2014', '#61523e', '#a2431b', '#2f6c3a', '#3b5ea8', '#dccbaa'), font=SERIF,
         label='RECEITAS / ANDAR 5', radius=8, nav='right', deck='float', queue='striped', menu='tiles', header='ribbon', cover='circle', texture='ruled', party='row'),
    dict(id='cardcaptor', category=A, name='Cardcaptor Sakura / Cartas', desc='Cartas magicas e petalas, dock no topo e fila em mosaico.', icon='ph-cards',
         pal=('#fff0f6', '#fffafc', '#3a1530', '#6f4864', '#c2185b', '#6a3fb5', '#8a6212', '#f2c7dc'), font=SANS,
         label='CARTAS / SELO', radius=14, nav='dock-top', deck='bottom', queue='tiles3', menu='pills', header='banner', cover='star', texture='petals', party='column'),
    dict(id='yugioh', display="'Cinzel',Georgia,serif", category=A, name='Yu-Gi-Oh / Duelo', desc='Campo de duelo: cartas em mosaico, menu no topo e player lateral.', icon='ph-pyramid',
         pal=('#151020', '#201831', '#f8f2e4', '#bcb0c9', '#e8b84a', '#b06cff', '#5ec0ff', '#3e3058'), font=SERIF,
         label='CAMPO DE DUELO / 4000 LP', radius=4, nav='top', deck='side-left', queue='tiles3', menu='tiles', header='chamfer', cover='card', texture='pyramid', party='row'),
]


def write_volume(themes, css_file, const_name, body_class, insert_before, intro):
    """Writes one generated volume: its stylesheet and its block in themes-registry.js."""
    blocks = []
    for t in themes:
        T = f"body.theme-{t['id']}"
        css = css_for(t)
        if t.get('display'):
            css += f"\n{T} .brand, {T} #panelTitle, {T} .np-title, {T} .modal-title {{ font-family:{t['display']}; letter-spacing:.04em; }}"
        blocks.append(css + ('\n' + t['extra'].format(T=T) if t.get('extra') else ''))
    header = HEADER.split('*/', 1)[1].replace('body.volume-seven-theme', f'body.{body_class}')
    (ROOT / css_file).write_text(f'/* {intro}\n   Generated by tools/anime-themes.py. Only palettes, shapes and composition. */' + header + '\n' + '\n\n'.join(blocks) + '\n', encoding='utf-8')
    entries = ',\n'.join(
        f"    {{ id: '{t['id']}', name: '{t['name']}', desc: '{t['desc']}', icon: '{t['icon']}', category: '{t['category']}', colors: ['{t['pal'][1]}', '{t['pal'][4]}', '{t['pal'][5]}'], tags: [{', '.join(repr(tag) for tag in layout_tags(t))}] }}"
        for t in themes)
    block = f"const {const_name} = [\n{entries}\n];\n"
    script = (ROOT / 'themes-registry.js').read_text(encoding='utf-8')
    pattern = re.compile(rf"const {const_name} = \[\n.*?\n\];\n", re.S)
    if pattern.search(script):
        script = pattern.sub(lambda _: block, script)
    else:
        script = script.replace(f'const {insert_before} = [', block + f'const {insert_before} = [', 1)
    (ROOT / 'themes-registry.js').write_text(script, encoding='utf-8')
    print(f'{len(themes)} themes written to {css_file}')


def main_eight():
    check(THEMES + REWORKED + VOLUME_EIGHT)
    write_volume(VOLUME_EIGHT, 'themes-volume-eight.css', 'VOLUME_EIGHT_THEMES', 'volume-eight-theme', 'REWORKED_THEMES',
                 'Volume Eight (3.9.41): fifteen game and fifteen anime layouts from the VOLUME_EIGHT table.')

# Volume Nine (3.9.42): another fifteen games and fifteen anime.
VOLUME_NINE = [
    dict(id='deltarune', category=G, name='Deltarune / Mundo Sombrio', desc='Caixas de dialogo pixeladas, menu em cartao e fila em linha do tempo.', icon='ph-heart',
         pal=('#0b0b12', '#14141f', '#ffffff', '#b4b4cc', '#36d1ff', '#ff5ec4', '#ffe14d', '#3a3a52'), font="'Press Start 2P','Space Mono',monospace",
         label='MUNDO SOMBRIO / CAPITULO 2', radius=0, nav='card-left', deck='bottom', queue='timeline', menu='boxed', header='outline', cover='card', texture='static', party='column',
         extra="""{T} {{ font-size:12px; }}
{T} .results-area, {T} .player-deck {{ box-shadow:inset 0 0 0 3px #ffffff; }}
{T} .sidebar-btn {{ font-size:.56rem; letter-spacing:0; line-height:1.5; }}"""),
    dict(id='okami', category=G, name='Okami / Pincel Celestial', desc='Pintura de nanquim em papel claro, menu com pontos e player lateral.', icon='ph-paint-brush',
         pal=('#f2ede0', '#fbf8ef', '#1d1a17', '#56504a', '#b8282b', '#2f5d8a', '#8a6a12', '#d8cfbd'), font=SERIF,
         label='PINCEL CELESTIAL / NIPPON', radius=4, nav='left', deck='side-right', queue='rows', menu='dots', header='split', cover='circle', texture='ink', party='row'),
    dict(id='journey', category=G, name='Journey / Deserto', desc='Dunas douradas ao entardecer, menu no topo e player flutuante.', icon='ph-sun',
         pal=('#2a1610', '#3a2016', '#fff2e2', '#e0bfa2', '#ffb35c', '#ff7a6b', '#ffd98a', '#5c3424'), font=SANS,
         label='PEREGRINACAO / A MONTANHA', radius=16, nav='top', deck='float', queue='timeline', menu='dots', header='line', cover='arch', texture='dunes', party='column'),
    dict(id='sekiro', category=G, name='Sekiro / Postura', desc='Japao em guerra: folhas caindo, barra de postura e player lateral.', icon='ph-sword',
         pal=('#121010', '#1c1818', '#f3eee6', '#b4aba0', '#e2553f', '#e8c46a', '#9fc7a8', '#3b3330'), font=SERIF,
         label='POSTURA / ASHINA', radius=2, nav='right', deck='side-left', queue='rows', menu='underline', header='meter', cover='leaf', texture='leaves', party='row-reverse'),
    dict(id='bloodborne', category=G, name='Bloodborne / Cidade Gotica', desc='Lua vermelha sobre torres goticas, menu em cartao e fila em ingressos.', icon='ph-moon',
         pal=('#0e0c10', '#18141a', '#f1ebe4', '#b2a8a4', '#d94a4a', '#c9b37a', '#8f8fb8', '#3a3036'), font=SERIF, display="'Cinzel',Georgia,serif",
         label='CACADA / YHARNAM', radius=3, nav='card-right', deck='bottom', queue='ticket', menu='list', header='giant', cover='window', texture='gothic', party='row'),
    dict(id='masseffect', category=G, name='Mass Effect / Ponte da Nave', desc='Nebulosa azul e laranja, trilho de icones e player no topo.', icon='ph-planet',
         pal=('#0a0f18', '#121a28', '#eef4fb', '#a6b4c8', '#ff8f3d', '#57c7ff', '#c08cff', '#2b3a52'), font=TECH,
         label='PONTE DA NAVE / RELE', radius=4, nav='rail-left', deck='top', queue='timeline', menu='rail', header='split', cover='hex', texture='nebula', party='column'),
    dict(id='halo', category=G, name='Halo / Anel', desc='Visor de armadura verde, menu em cartao e player lateral direito.', icon='ph-crosshair',
         pal=('#0d1210', '#161d1a', '#eef4ef', '#a8b8ae', '#8fd16a', '#5cc8ff', '#e8c45a', '#2e3b35'), font=TECH,
         label='VISOR / ESCUDO 100', radius=6, nav='card-left', deck='side-right', queue='grid', menu='underline', header='bracket', cover='chamfer', texture='hud', party='row'),
    dict(id='overwatch', category=G, name='Overwatch / Arena', desc='Laranja e branco de arena, dock no topo e fila em mosaico.', icon='ph-shield',
         pal=('#eef1f6', '#fbfcfe', '#1b2230', '#4b5568', '#c95c00', '#2a64c9', '#7a4fd0', '#cfd6e2'), font=TECH,
         label='ARENA / PARTIDA RAPIDA', radius=10, nav='dock-top', deck='float', queue='tiles3', menu='boxed', header='chamfer', cover='squircle', texture='speed', party='column'),
    dict(id='amongus', category=G, name='Among Us / Nave', desc='Corredores da nave, tarefas em lista e menu em cartao.', icon='ph-rocket',
         pal=('#141824', '#1d2333', '#f1f4fa', '#aab2c5', '#ff5a5a', '#6be0ff', '#ffe36b', '#36405a'), font=SANS,
         label='TAREFAS / REUNIAO DE EMERGENCIA', radius=14, nav='card-right', deck='top', queue='striped', menu='pills', header='solid', cover='pick', texture='safety', party='column'),
    dict(id='valorant', category=G, name='Valorant / Agente', desc='Vermelho tatico sobre creme, menu no topo e player lateral.', icon='ph-target',
         pal=('#f1ece3', '#fbf8f2', '#1a1d24', '#50545e', '#d33a45', '#1f5f6b', '#7a5a12', '#d8cfc0'), font=TECH,
         label='AGENTE / ROUND 13', radius=0, nav='top', deck='side-left', queue='timeline', menu='underline', header='split', cover='slash', texture='shards', party='row'),
    dict(id='league', category=G, name='League of Legends / Rift', desc='Dourado e azul de arena, menu com pontos e placar numerado.', icon='ph-crown-simple',
         pal=('#0b1218', '#121c24', '#f0e9d8', '#b4ac98', '#d8b15a', '#3fb3c9', '#c96a5a', '#2c3a44'), font=SERIF, display="'Cinzel',Georgia,serif",
         label='RIFT / LANE DO MEIO', radius=2, nav='left', deck='bottom', queue='score', menu='dots', header='bracket', cover='hex', texture='runes', party='row'),
    dict(id='fnaf', category=G, name='Five Nights / Turno da Noite', desc='Cameras de seguranca com estatica, trilho de icones e player no topo.', icon='ph-security-camera',
         pal=('#0b0c0a', '#141512', '#eae8df', '#a8a596', '#e6c84a', '#ff5d4d', '#8fd1a0', '#33342c'), font=MONO,
         label='CAMERA 04 / 3 AM', radius=0, nav='rail-right', deck='top', queue='timeline', menu='rail', header='system', cover='card', texture='static', party='column'),
    dict(id='mariokart', category=G, name='Kart / Grande Premio', desc='Bandeira quadriculada, dock no rodape e fila em placar de corrida.', icon='ph-flag-checkered',
         pal=('#f4f6fb', '#ffffff', '#1a1e2a', '#4c5366', '#d92a2a', '#1f63d1', '#8a6500', '#d3d9e6'), font=SANS,
         label='GRANDE PREMIO / VOLTA 3', radius=12, nav='dock-bottom', deck='side-right', queue='score', menu='pills', header='banner', cover='circle', texture='checkflag', party='row'),
    dict(id='rocketleague', category=G, name='Rocket League / Estadio', desc='Gramado de estadio azul contra laranja, menu no topo e fila listrada.', icon='ph-soccer-ball',
         pal=('#0c1524', '#132036', '#eef4ff', '#a8b6d0', '#ff8a2a', '#3ea0ff', '#d0e85a', '#2a3a58'), font=TECH,
         label='ESTADIO / PRORROGACAO', radius=8, nav='top', deck='bottom', queue='striped', menu='boxed', header='split', cover='circle', texture='pitch', party='column'),
    dict(id='katamari', category=G, name='Katamari / Bola Colorida', desc='Tudo colorido e redondo, menu em cartao e fila em grade.', icon='ph-circles-three',
         pal=('#fff4e0', '#fffbf2', '#2a1f14', '#665542', '#d23a7a', '#2a7a3a', '#2f5fd0', '#efd9b4'), font=SANS,
         label='ROLA ROLA / COSMO', radius=20, nav='card-left', deck='float', queue='grid', menu='dots', header='banner', cover='blob', texture='confetti', party='column'),
    dict(id='hellsing', category=A, name='Hellsing / Organizacao', desc='Vermelho e preto de mansao inglesa, menu a direita e player lateral.', icon='ph-drop',
         pal=('#0d0a0b', '#171214', '#f4ece8', '#b8a6a2', '#e0303f', '#d9c27a', '#9a8cc8', '#3a2b2e'), font=SERIF, display="'Cinzel',Georgia,serif",
         label='ORGANIZACAO / LONDRES', radius=2, nav='right', deck='side-left', queue='timeline', menu='dots', header='giant', cover='window', texture='gothic', party='row'),
    dict(id='toradora', category=A, name='Toradora / Sala de Aula', desc='Listras de caderno pastel, menu em cartao e fila listrada.', icon='ph-notebook',
         pal=('#fff5ec', '#fffbf7', '#2c1f1a', '#66534a', '#c4473a', '#2f63b5', '#8a6312', '#f0d6c4'), font=SANS,
         label='TURMA 2-C / INVERNO', radius=12, nav='card-left', deck='bottom', queue='striped', menu='pills', header='ribbon', cover='squircle', texture='ruled', party='column'),
    dict(id='slamdunk', category=A, name='Slam Dunk / Quadra', desc='Quadra de basquete, placar numerado e menu no topo.', icon='ph-basketball',
         pal=('#1a0f0a', '#26170f', '#fff3ea', '#d2b5a2', '#ff7a2f', '#ff4b5c', '#6fb6ff', '#4a2c1c'), font=TECH,
         label='QUADRA / ULTIMO SEGUNDO', radius=4, nav='top', deck='side-right', queue='score', menu='boxed', header='split', cover='circle', texture='court', party='row'),
    dict(id='initiald', category=A, name='Initial D / Serra', desc='Estrada da serra a noite, faixa central e player flutuante.', icon='ph-steering-wheel',
         pal=('#0c0d10', '#15171c', '#f1f3f6', '#a8adb8', '#ffd13d', '#ff5a3d', '#7fd0ff', '#30343d'), font=TECH,
         label='DESCIDA / 4 DA MANHA', radius=4, nav='left', deck='float', queue='timeline', menu='numbered', header='solid', cover='circle', texture='road', party='row'),
    dict(id='noragami', category=A, name='Noragami / Santuario', desc='Santuario de rua em azul e branco, trilho de icones e fila em fichas.', icon='ph-bell-simple',
         pal=('#eef3f8', '#fbfdff', '#18222f', '#4a5668', '#2a66b8', '#b8323a', '#7a5a12', '#cfdae6'), font=SERIF,
         label='SANTUARIO / 5 IENES', radius=6, nav='rail-left', deck='bottom', queue='ticket', menu='rail', header='split', cover='ticket', texture='washi', party='column'),
    dict(id='mononoke', category=A, name='Mononoke / Papel Antigo', desc='Papel japones texturizado e cores ukiyo-e, menu em cartao e player no topo.', icon='ph-scroll',
         pal=('#efe4cc', '#f8f0dc', '#231a12', '#5c4c38', '#a8322a', '#2a5f6b', '#6a4f9a', '#d6c6a2'), font=SERIF,
         label='FORMA / VERDADE / RAZAO', radius=0, nav='card-right', deck='top', queue='offset', menu='dots', header='stamp', cover='octagon', texture='washi', party='row'),
    dict(id='dorohedoro', category=A, name='Dorohedoro / Hole', desc='Fumaca de cidade suja, fila em mosaico e dock no rodape.', icon='ph-mask-happy',
         pal=('#14130f', '#1e1c17', '#efebe0', '#aea793', '#9fd15a', '#ff6a4a', '#d8b0ff', '#3a372c'), font=MONO,
         label='HOLE / GYOZA', radius=4, nav='dock-bottom', deck='side-left', queue='tiles3', menu='list', header='giant', cover='blob', texture='smoke', party='row'),
    dict(id='jigokuraku', category=A, name='Hells Paradise / Ilha', desc='Ilha de flores bonitas e perigosas, menu com pontos e player lateral.', icon='ph-flower-lotus',
         pal=('#121512', '#1b201b', '#f2f1ea', '#b0b3a5', '#ff7fae', '#8ad66f', '#e8c45a', '#353b33'), font=SERIF,
         label='ILHA / ELIXIR', radius=8, nav='left', deck='side-left', queue='offset', menu='dots', header='glow', cover='blob', texture='petals', party='row'),
    dict(id='kaiju8', category=A, name='Kaiju No. 8 / Forca de Defesa', desc='Alerta de monstro com faixas de seguranca, menu no topo e fila em grade.', icon='ph-siren',
         pal=('#101418', '#182026', '#eef3f6', '#a8b5bd', '#5fd6c2', '#ff7a3a', '#e8d35a', '#2e3a42'), font=TECH,
         label='FORCA DE DEFESA / ALERTA', radius=2, nav='top', deck='bottom', queue='grid', menu='numbered', header='system', cover='chamfer', texture='safety', party='column'),
    dict(id='beastars', category=A, name='Beastars / Clube de Teatro', desc='Palco escuro com luz de holofote, menu em cartao e player lateral.', icon='ph-mask-happy',
         pal=('#120e0c', '#1c1613', '#f6ede6', '#bcaa9c', '#e8a03a', '#d9506a', '#8fb0e0', '#3c302a'), font=SERIF,
         label='CLUBE DE TEATRO / ATO 2', radius=10, nav='card-right', deck='side-left', queue='rows', menu='underline', header='glow', cover='arch', texture='glow', party='row-reverse'),
    dict(id='promare', category=A, name='Promare / Chama Neon', desc='Fogo em triangulos rosa e verde, menu a direita e fila em mosaico.', icon='ph-triangle',
         pal=('#140c1a', '#1e1326', '#fff0fb', '#d2b2cc', '#ff4fae', '#3ff2c0', '#ffd23f', '#43284f'), font=TECH,
         label='BOMBEIROS / CHAMA NEON', radius=0, nav='right', deck='bottom', queue='tiles3', menu='list', header='chamfer', cover='diamond', texture='shards', party='column'),
    dict(id='monster', category=A, name='Monster / Dossie', desc='Hospital e arquivo policial em tons frios, menu com pontos e placar.', icon='ph-folder-notch-open',
         pal=('#eef0ee', '#fafbfa', '#1c201e', '#4d5450', '#8a2a2a', '#2c5a7a', '#5a5a20', '#d0d5d1'), font=SERIF,
         label='DOSSIE / DUSSELDORF', radius=2, nav='right', deck='top', queue='score', menu='dots', header='line', cover='card', texture='ruled', party='row'),
    dict(id='erased', category=A, name='Erased / Inverno de 1988', desc='Neve caindo e marcador vermelho, trilho a direita e player flutuante.', icon='ph-snowflake',
         pal=('#121722', '#1b2232', '#f1f4fa', '#aab3c6', '#ff5b5b', '#8fc6ff', '#ffe08a', '#33405a'), font=SANS,
         label='REVIVAL / 1988', radius=8, nav='rail-right', deck='float', queue='timeline', menu='rail', header='split', cover='circle', texture='snow', party='column'),
    dict(id='mushishi', category=A, name='Mushishi / Floresta Viva', desc='Vagalumes em mata verde e calma, menu em cartao e fila em linha do tempo.', icon='ph-tree',
         pal=('#0f1612', '#17211b', '#eef4ec', '#a7b8aa', '#d8f07a', '#7fd8c0', '#f0c27a', '#2f4035'), font=SERIF,
         label='MATA / LUZ QUE CORRE', radius=12, nav='card-left', deck='side-right', queue='timeline', menu='list', header='glow', cover='leaf', texture='fireflies', party='row'),
    dict(id='nana', category=A, name='NANA / Show Punk', desc='Rosa e preto de banda punk, dock no topo e fila em ingressos.', icon='ph-microphone-stage',
         pal=('#100c0f', '#1a1419', '#fbeef6', '#c8a8bc', '#ff4f9a', '#e8e8e8', '#ffcf4a', '#3e2a38'), font=SANS,
         label='SHOW / APARTAMENTO 707', radius=4, nav='dock-top', deck='side-right', queue='ticket', menu='boxed', header='stamp', cover='star', texture='static', party='row'),
]


def main_nine():
    check(THEMES + REWORKED + VOLUME_EIGHT + VOLUME_NINE)
    write_volume(VOLUME_NINE, 'themes-volume-nine.css', 'VOLUME_NINE_THEMES', 'volume-nine-theme', 'VOLUME_EIGHT_THEMES',
                 'Volume Nine (3.9.42): another fifteen game and fifteen anime layouts from the VOLUME_NINE table.')

# Volume Ten (4.0): a third set of fifteen games and fifteen anime.
VOLUME_TEN = [
    dict(id='subnautica', category=G, name='Subnautica / Oceano Alienigena', desc='Bolhas e bioluminescencia, menu em cartao e fila com numeros grandes.', icon='ph-fish',
         pal=('#06141c', '#0b1f2a', '#e9f7fb', '#9fc2cc', '#3fe0d0', '#ffb347', '#8fa8ff', '#1f3c4a'), font=SANS,
         label='PROFUNDIDADE / 300 M', radius=14, nav='card-left', deck='bottom', queue='bignum', menu='list', header='tag', cover='ring', texture='bubbles', party='column'),
    dict(id='hotlinemiami', category=G, name='Hotline Miami / Neon 89', desc='Neon rosa e piso quadriculado, menu no topo e player lateral.', icon='ph-phone',
         pal=('#140a1c', '#1f0f2a', '#fff0fb', '#d6aed0', '#ff3fa4', '#3fe8ff', '#ffe14d', '#47285c'), font=TECH,
         label='LIGACAO / MIAMI 1989', radius=0, nav='top', deck='side-right', queue='bignum', menu='bracket', header='chamfer', cover='slash', texture='neonfloor', party='row',
         extra="""{T} .np-title, {T} #panelTitle {{ font-style:italic; text-transform:uppercase; text-shadow:2px 2px 0 #3fe8ff66; }}"""),
    dict(id='katanazero', category=G, name='Katana Zero / Fita Rebobinada', desc='VHS chuviscado em roxo e ciano, trilho de icones e player no topo.', icon='ph-film-strip',
         pal=('#100c18', '#191326', '#f4efff', '#b6abcc', '#c27bff', '#4ff0d8', '#ff6a8a', '#382c52'), font=MONO,
         label='REPRODUZIR / FITA 07', radius=2, nav='rail-left', deck='top', queue='bignum', menu='rail', header='tag', cover='card', texture='static', party='column'),
    dict(id='persona3', category=G, name='Persona 3 / Hora Sombria', desc='Azul profundo com lua cheia, menu a direita e fila listrada.', icon='ph-moon',
         pal=('#06101e', '#0c1a30', '#eef5ff', '#9eb6d6', '#4fb8ff', '#ffe066', '#b0d8ff', '#223a5c'), font=TECH,
         label='HORA SOMBRIA / 00:00', radius=4, nav='right', deck='float', queue='striped', menu='bracket', header='tag', cover='circle', texture='stars', party='row',
         extra="""{T} .np-title, {T} #panelTitle {{ font-style:italic; letter-spacing:.06em; }}"""),
    dict(id='kingdomhearts', category=G, name='Kingdom Hearts / Vitral', desc='Vitral colorido e coracoes, dock no topo e player lateral.', icon='ph-key',
         pal=('#0f1022', '#181a34', '#f4f2ff', '#b6b4d4', '#ffd23f', '#4fb0ff', '#ff6fa8', '#353866'), font=SERIF, display="'Cinzel',Georgia,serif",
         label='VITRAL / MUNDO', radius=10, nav='dock-top', deck='side-left', queue='timeline', menu='pills', header='tag', cover='circle', texture='gems', party='row'),
    dict(id='metalgear', category=G, name='Metal Gear / Codec', desc='Tela verde de radio codec, menu em cartao e player no topo.', icon='ph-radio',
         pal=('#07100b', '#0d1a12', '#e6f7ea', '#98bfa2', '#5ff08a', '#ffd34a', '#7fd0ff', '#1f3a28'), font=MONO,
         label='CODEC / 140.85', radius=2, nav='card-right', deck='top', queue='rows', menu='bracket', header='system', cover='chamfer', texture='codec', party='column'),
    dict(id='bioshock', category=G, name='BioShock / Cidade Submersa', desc='Art deco debaixo do mar, menu a esquerda e fila com numeros grandes.', icon='ph-lighthouse',
         pal=('#0c1212', '#141d1d', '#f3efe2', '#b3ad98', '#e8c06a', '#5fc8c0', '#d97a5a', '#2e3b38'), font=SERIF, display="'Cinzel',Georgia,serif",
         label='CIDADE SUBMERSA / 1960', radius=2, nav='left', deck='side-right', queue='bignum', menu='underline', header='rivet', cover='arch', texture='artdeco2', party='row'),
    dict(id='skyrim', category=G, name='Skyrim / Terras Geladas', desc='Pedra e neve nordica, trilho a direita e fila em linha do tempo.', icon='ph-mountains',
         pal=('#121416', '#1b1e21', '#eef0f2', '#a8adb3', '#d8d0b8', '#7fb6d8', '#c9a46a', '#33383d'), font=SERIF, display="'Cinzel',Georgia,serif",
         label='TERRAS GELADAS / CANCAO', radius=2, nav='rail-right', deck='side-left', queue='timeline', menu='rail', header='giant', cover='shield', texture='snow', party='row-reverse'),
    dict(id='witcher', category=G, name='The Witcher / Contrato', desc='Pergaminho de contrato e prata, menu com pontos e numeros grandes na fila.', icon='ph-scroll',
         pal=('#141210', '#1e1b18', '#f2ede4', '#b4ab9e', '#d9a441', '#c9d4dc', '#c25a4a', '#3a342e'), font=SERIF, display="'Cinzel',Georgia,serif",
         label='CONTRATO / RECOMPENSA', radius=4, nav='right', deck='bottom', queue='bignum', menu='dots', header='stamp', cover='octagon', texture='runes', party='row'),
    dict(id='spyro', category=G, name='Spyro / Reino dos Dragoes', desc='Roxo e dourado com gemas, menu no topo e player flutuante.', icon='ph-diamond',
         pal=('#1a0f2a', '#24163a', '#fbf3ff', '#cdb8de', '#c78bff', '#ffd23f', '#5fe0a0', '#47306a'), font=SANS,
         label='REINO DOS DRAGOES / GEMAS', radius=16, nav='top', deck='float', queue='tiles3', menu='pills', header='tag', cover='diamond', texture='gems', party='column'),
    dict(id='crash', category=G, name='Crash / Caixas', desc='Caixas de madeira e laranja vibrante, dock no rodape e fila em grade.', icon='ph-package',
         pal=('#1c1208', '#2a1b0d', '#fff4e6', '#d8bb98', '#ff8a1f', '#4fc0ff', '#e8b45a', '#4c3318'), font=TECH,
         label='ILHA / 100 FRUTAS', radius=6, nav='dock-bottom', deck='top', queue='grid', menu='boxed', header='giant', cover='card', texture='crates', party='row'),
    dict(id='pikmin', category=G, name='Pikmin / Jardim Gigante', desc='Brotos coloridos num jardim enorme, menu em cartao e fila em mosaico.', icon='ph-plant',
         pal=('#eef6e8', '#fafdf7', '#1c2a18', '#4d5d47', '#2f7a2a', '#c2342a', '#2f5fc0', '#cfe0c6'), font=SANS,
         label='DIA 12 / JARDIM', radius=18, nav='card-left', deck='side-right', queue='tiles3', menu='pills', header='tag', cover='leaf', texture='sprouts', party='row'),
    dict(id='hyperlight', category=G, name='Hyper Light Drifter / Ruinas', desc='Pixels rosa e ciano em ruinas, trilho a esquerda e player flutuante.', icon='ph-sword',
         pal=('#140f1e', '#1e172c', '#fbf2ff', '#c4b4d4', '#ff5fa8', '#4ff0e0', '#ffd25a', '#3e2f56'), font=MONO,
         label='RUINAS / DRIFTER', radius=0, nav='rail-left', deck='float', queue='bignum', menu='rail', header='bracket', cover='diamond', texture='pixeldust', party='column'),
    dict(id='deadcells', category=G, name='Dead Cells / Ilha Prisao', desc='Masmorra com brilho verde e laranja, menu a esquerda e fila deslocada.', icon='ph-skull',
         pal=('#0e1014', '#16191f', '#eef1f5', '#a6adb8', '#ff8a3a', '#5ff0c0', '#d0a0ff', '#2f343d'), font=TECH,
         label='CELULAS / BIOMA 3', radius=4, nav='left', deck='top', queue='offset', menu='bracket', header='chamfer', cover='hex', texture='fireflies', party='row'),
    dict(id='reddead', category=G, name='Red Dead / Faroeste', desc='Poeira do oeste e couro, menu com pontos e player lateral.', icon='ph-horse',
         pal=('#1a120c', '#261a12', '#f6ebdc', '#c9b49c', '#d9442f', '#e0b45a', '#8fb0c8', '#4a3424'), font=SERIF,
         label='PROCURADO / 1899', radius=2, nav='left', deck='side-left', queue='ticket', menu='dots', header='stamp', cover='window', texture='dust', party='row'),
    dict(id='gundam', category=A, name='Gundam / Hangar', desc='Branco, azul e vermelho de robo gigante, menu no topo e numeros grandes na fila.', icon='ph-robot',
         pal=('#eef1f6', '#fbfcfe', '#182032', '#4a5468', '#2856c4', '#c8282e', '#9a7400', '#cfd6e4'), font=TECH,
         label='HANGAR / UNIDADE 78', radius=2, nav='top', deck='bottom', queue='bignum', menu='boxed', header='chamfer', cover='chamfer', texture='panelgrid', party='column'),
    dict(id='macross', category=A, name='Macross / Idol no Espaco', desc='Show de idol entre caças, trilho a direita e player no topo.', icon='ph-airplane',
         pal=('#0c1020', '#141a32', '#f3f5ff', '#aab3d4', '#ff5fa0', '#5fd0ff', '#ffd25a', '#2e3760'), font=SANS,
         label='SHOW ESPACIAL / VALKYRIE', radius=12, nav='rail-right', deck='top', queue='bignum', menu='rail', header='glow', cover='star', texture='stars', party='column'),
    dict(id='devilman', category=A, name='Devilman Crybaby / Pista', desc='Vermelho cru e linhas de corrida, menu em cartao e player lateral.', icon='ph-drop',
         pal=('#0c0a0c', '#161214', '#f6eeee', '#b8a8aa', '#ff3a46', '#f0f0f0', '#8fa0ff', '#3a2a2e'), font=SANS,
         label='PISTA / CHORE', radius=0, nav='card-right', deck='side-left', queue='bignum', menu='list', header='giant', cover='slash', texture='speed', party='row-reverse'),
    dict(id='perfectblue', category=A, name='Perfect Blue / Reflexo', desc='Azul de espelho e quarto de idol, menu no topo e fila listrada.', icon='ph-mirror',
         pal=('#0c1426', '#132038', '#f1f5ff', '#a9b7d6', '#7fb2ff', '#ff6f9a', '#e0d4ff', '#2b3c64'), font=SANS,
         label='REFLEXO / QUEM E VOCE', radius=6, nav='top', deck='side-left', queue='striped', menu='underline', header='tag', cover='circle', texture='glitch', party='row'),
    dict(id='paprika', category=A, name='Paprika / Desfile dos Sonhos', desc='Desfile colorido de sonhos, menu com pontos e fila em mosaico.', icon='ph-mask-happy',
         pal=('#1a0f14', '#26161e', '#fff1f6', '#d8b2c4', '#ff5a7a', '#ffd23f', '#5fd0ff', '#4c2a3a'), font=SANS,
         label='DESFILE / SONHO', radius=14, nav='right', deck='top', queue='tiles3', menu='dots', header='banner', cover='blob', texture='confetti', party='column'),
    dict(id='redline', category=A, name='Redline / Corrida', desc='Corrida intergalactica em amarelo e vermelho, dock no topo e placar.', icon='ph-flag',
         pal=('#140e08', '#20160c', '#fff6e8', '#d8c0a0', '#ffd02f', '#ff4a3a', '#5fc8ff', '#4a3418'), font=TECH,
         label='LARGADA / ROUBO', radius=2, nav='dock-top', deck='bottom', queue='score', menu='boxed', header='banner', cover='slash', texture='road', party='row'),
    dict(id='blueperiod', category=A, name='Blue Period / Atelie', desc='Atelie de pintura em azul, menu em cartao e fila em linha do tempo.', icon='ph-paint-brush-broad',
         pal=('#eef3fa', '#fbfdff', '#152238', '#475672', '#1f5fc0', '#c0402e', '#7a5a12', '#cfdbec'), font=SERIF,
         label='ATELIE / AZUL DA MANHA', radius=6, nav='card-left', deck='top', queue='timeline', menu='bracket', header='line', cover='squircle', texture='ink', party='row'),
    dict(id='sangatsu', category=A, name='March Comes in Like a Lion / Shogi', desc='Tabuleiro de shogi e rio ao entardecer, menu a esquerda e placar.', icon='ph-grid-nine',
         pal=('#f5eee0', '#fcf8ef', '#24201a', '#5a5246', '#2a5f8a', '#b8402e', '#6a5a12', '#ddd2bc'), font=SERIF,
         label='TABULEIRO / 3 DE MARCO', radius=2, nav='left', deck='float', queue='score', menu='bracket', header='tag', cover='card', texture='tatami', party='row'),
    dict(id='ouran', category=A, name='Ouran / Clube dos Anfitrioes', desc='Salao rosa com veludo e rosas, menu a direita e player flutuante.', icon='ph-flower-tulip',
         pal=('#fff0f4', '#fffafb', '#3a1426', '#6e4558', '#c2185b', '#6a3fb5', '#8a6212', '#f2c8d6'), font=SERIF, display="'Cinzel',Georgia,serif",
         label='CLUBE / SALA DE MUSICA 3', radius=16, nav='right', deck='float', queue='offset', menu='pills', header='ribbon', cover='heart', texture='velvet', party='column'),
    dict(id='fruitsbasket', category=A, name='Fruits Basket / Jardim', desc='Jardim pastel de frutas, dock no rodape e fila em linha do tempo.', icon='ph-orange',
         pal=('#fff6ea', '#fffbf5', '#2e2014', '#665240', '#b8481f', '#2f7a4a', '#5a4fa0', '#f0dcc0'), font=SANS,
         label='JARDIM / DOZE', radius=16, nav='dock-bottom', deck='side-left', queue='timeline', menu='pills', header='tag', cover='blob', texture='blossom', party='row'),
    dict(id='ranma', category=A, name='Ranma / Dojo', desc='Dojo dos anos 80 em vermelho e preto, menu no topo e fila deslocada.', icon='ph-yin-yang',
         pal=('#f6efe6', '#fdf9f3', '#1e1814', '#544a42', '#c0282e', '#1f5aa8', '#7a5a12', '#ddd0c0'), font=SANS,
         label='DOJO / AGUA FRIA', radius=4, nav='top', deck='side-right', queue='offset', menu='boxed', header='tag', cover='circle', texture='washi', party='row'),
    dict(id='clannad', category=A, name='Clannad / Cidade Pequena', desc='Colina com cerejeiras e luz quente, trilho a esquerda e fila em ingressos.', icon='ph-tree',
         pal=('#f6f0f6', '#fdfafd', '#2a1e2c', '#5e5062', '#a83a7a', '#2f6aa8', '#7a5a20', '#e2d4e2'), font=SERIF,
         label='COLINA / DEPOIS DA HISTORIA', radius=10, nav='rail-left', deck='side-right', queue='ticket', menu='rail', header='tag', cover='arch', texture='petals', party='row'),
    dict(id='akame', category=A, name='Akame ga Kill / Noite Vermelha', desc='Assassinos noturnos em vermelho, menu com pontos e fila com numeros grandes.', icon='ph-knife',
         pal=('#120a0c', '#1c1114', '#f8eef0', '#bea8ac', '#ff3d4f', '#d8c08a', '#8fa8d8', '#40252a'), font=SANS,
         label='NOITE VERMELHA / ALVO', radius=2, nav='card-left', deck='side-right', queue='bignum', menu='dots', header='split', cover='slash', texture='gothic', party='row-reverse'),
    dict(id='zom100', category=A, name='Zom 100 / Lista de Desejos', desc='Apocalipse colorido em neon, menu no topo e fila em mosaico.', icon='ph-list-checks',
         pal=('#120f1e', '#1c172c', '#fbf6ff', '#c4b8d8', '#ff4fd0', '#5fff9a', '#ffe14d', '#3a2f56'), font=TECH,
         label='LISTA / 100 DESEJOS', radius=10, nav='top', deck='float', queue='tiles3', menu='bracket', header='banner', cover='star', texture='confetti', party='column'),
    dict(id='spicewolf', category=A, name='Spice and Wolf / Rota Comercial', desc='Trigo dourado e couro de mercador, menu a direita e player lateral.', icon='ph-coins',
         pal=('#1a140c', '#241c12', '#f8efe0', '#ccb898', '#e8b44a', '#c86a3a', '#9fc0a0', '#4a3a22'), font=SERIF,
         label='ROTA COMERCIAL / COLHEITA', radius=6, nav='right', deck='side-left', queue='striped', menu='underline', header='tag', cover='circle', texture='wheat', party='row-reverse'),
]


def main_ten():
    check(THEMES + REWORKED + VOLUME_EIGHT + VOLUME_NINE + VOLUME_TEN)
    write_volume(VOLUME_TEN, 'themes-volume-ten.css', 'VOLUME_TEN_THEMES', 'volume-ten-theme', 'VOLUME_NINE_THEMES',
                 'Volume Ten (4.0): a third set of fifteen game and fifteen anime layouts from the VOLUME_TEN table.')

# Volume Eleven (4.0): a fourth set of fifteen games and fifteen anime, with the
# tab and slanted menus, striped and diamond headers, and card and disc queues.
VOLUME_ELEVEN = [
    dict(id='deathstranding', category=G, name='Death Stranding / Entrega', desc='Chuva que envelhece e cabos de conexao, menu inclinado a direita e fila em cartoes.', icon='ph-package',
         pal=('#0c1014', '#151b21', '#eef3f6', '#9fb0bb', '#e8c55a', '#7fb6d9', '#c9d3da', '#2a3640'), font=TECH,
         label='ENTREGA / CONEXAO', radius=4, nav='right', deck='bottom', queue='cards', menu='slant', header='stripe', cover='drop', texture='rain', party='column'),
    dict(id='control', category=G, name='Control / Casa Antiga', desc='Concreto bruto e alerta vermelho, menu em abas e fila com discos numerados.', icon='ph-door',
         pal=('#0d0d0d', '#161616', '#f2f2f2', '#a6a6a6', '#ff3b3f', '#ffffff', '#8c8c8c', '#333333'), font=TECH,
         label='BUREAU / OFICIO 01', radius=0, nav='left', deck='top', queue='disc', menu='tabs', header='diamond', cover='shard', texture='redstrip', party='row'),
    dict(id='limbo', category=G, name='Limbo / Floresta Muda', desc='Silhueta em preto e cinza, menu inclinado no rodape e player flutuante.', icon='ph-tree',
         pal=('#d9d9d4', '#ecece8', '#121212', '#4a4a48', '#2b2b2b', '#5c5c5c', '#8a8a86', '#b8b8b2'), font=SERIF,
         label='SILENCIO / FLORESTA', radius=0, nav='bottom', deck='float', queue='rows', menu='slant', header='diamond', cover='circle', texture='silhouette', party='column'),
    dict(id='cultlamb', category=G, name='Cult of the Lamb / Sermao', desc='Vermelho de ritual e ouro, menu em abas e fila com discos.', icon='ph-crown',
         pal=('#1a0d12', '#26131a', '#fbe9df', '#c79a9f', '#ff5a5f', '#f2c14e', '#b48aff', '#4a2430'), font=SANS,
         label='CULTO / SERMAO', radius=10, nav='left', deck='float', queue='disc', menu='tabs', header='stripe', cover='heart', texture='lamb', party='row'),
    dict(id='hifirush', category=G, name='Hi-Fi Rush / Batida', desc='Amarelo, rosa e ciano no ritmo, menu no topo e fila em cartoes.', icon='ph-music-notes',
         pal=('#11132a', '#1b1e3d', '#ffffff', '#b9bde6', '#ffd400', '#ff4fa3', '#36d1ff', '#33386b'), font=TECH,
         label='RITMO / 4 POR 4', radius=6, nav='top', deck='bottom', queue='cards', menu='slant', header='banner', cover='burst', texture='beat', party='row'),
    dict(id='ori', category=G, name='Ori / Floresta de Luz', desc='Azul noturno e luz espiritual, menu em cartao a direita e fila em linha do tempo.', icon='ph-leaf',
         pal=('#071420', '#0d2033', '#eaf6ff', '#9cc0d6', '#7fe3ff', '#ffd27a', '#a98bff', '#1d3a52'), font=SERIF,
         label='FLORESTA / LUZ ESPIRITO', radius=18, nav='card-right', deck='bottom', queue='timeline', menu='tabs', header='glow', cover='leaf', texture='leafy', party='column'),
    dict(id='seaofthieves', category=G, name='Sea of Thieves / Mar Aberto', desc='Verde do mar e ouro de bau, menu inclinado e player lateral.', icon='ph-anchor',
         pal=('#0b1d24', '#12303a', '#f4ecd8', '#b3c2bd', '#3fd0b6', '#e8b04a', '#ff8a6e', '#24505c'), font=SERIF,
         label='MAR / BANDEIRA NEGRA', radius=8, nav='left', deck='side-right', queue='ticket', menu='slant', header='ribbon', cover='window', texture='sails', party='row-reverse'),
    dict(id='mirrorsedge', category=G, name='Mirrors Edge / Telhados', desc='Branco limpo com vermelho de rota, menu em abas no topo e fila listrada.', icon='ph-person-simple-run',
         pal=('#f4f5f7', '#ffffff', '#141414', '#5a5f66', '#d62828', '#1d6fd6', '#7a7a7a', '#dcdfe3'), font=SANS,
         label='CORRIDA / TELHADOS', radius=0, nav='top', deck='float', queue='striped', menu='tabs', header='diamond', cover='slash', texture='parkour', party='row'),
    dict(id='tsushima', category=G, name='Ghost of Tsushima / Vento', desc='Papel, ouro e vento, menu em abas a direita e player no topo.', icon='ph-wind',
         pal=('#14110f', '#1e1a17', '#f4ece0', '#b4a796', '#d8c27a', '#e05b57', '#9fbf9a', '#3a322b'), font=SERIF,
         label='VENTO / ILHA', radius=2, nav='right', deck='top', queue='rows', menu='tabs', header='stripe', cover='circle', texture='wind', party='column'),
    dict(id='darksouls', category=G, name='Dark Souls / Fogueira', desc='Cinza e brasa de fogueira, menu em lista e fila com discos.', icon='ph-fire',
         pal=('#0d0c0b', '#171513', '#ece4d6', '#a59c8c', '#f08a3a', '#c9b57a', '#8f8a80', '#3a342e'), font=SERIF,
         label='FOGUEIRA / ERA DO FOGO', radius=0, nav='left', deck='bottom', queue='disc', menu='list', header='diamond', cover='shield', texture='bonfire', party='column'),
    dict(id='layton', category=G, name='Professor Layton / Enigma', desc='Papel antigo e enigmas, menu em abas no topo e fila em cartoes.', icon='ph-puzzle-piece',
         pal=('#f3e6cc', '#fbf3e2', '#2a1d12', '#6b5440', '#a8431c', '#1f6b74', '#8a6a2a', '#e0cba3'), font=SERIF,
         label='ENIGMA / 042', radius=8, nav='top', deck='side-right', queue='cards', menu='tabs', header='stamp', cover='octagon', texture='puzzle', party='row'),
    dict(id='monsterhunter', category=G, name='Monster Hunter / Cacada', desc='Couro, escamas e ambar, menu de icones e fila em cartoes.', icon='ph-sword',
         pal=('#151612', '#20221b', '#f1eedf', '#aaa892', '#d6a23c', '#86b85a', '#e0714f', '#3c3f31'), font=TECH,
         label='CACADA / ALVO GRANDE', radius=4, nav='rail-left', deck='float', queue='cards', menu='rail', header='chamfer', cover='hex', texture='scales', party='row-reverse'),
    dict(id='fallguys', category=G, name='Fall Guys / Rodada Final', desc='Gelatina rosa, azul e amarela, dock no rodape e fila com discos.', icon='ph-star',
         pal=('#fff3fb', '#ffffff', '#2b1840', '#6c5585', '#e0329a', '#2c7be0', '#d98a00', '#f1d6ea'), font=SANS,
         label='RODADA / FINAL', radius=22, nav='dock-bottom', deck='top', queue='disc', menu='pills', header='tag', cover='pill', texture='jelly', party='column'),
    dict(id='obradinn', category=G, name='Obra Dinn / Diario de Bordo', desc='Um bit em papel antigo, menu numerado e cabecalho listrado.', icon='ph-book-open',
         pal=('#e8e2c8', '#f3eed8', '#1b1a14', '#4d4a3a', '#2e2b20', '#5a5540', '#76705a', '#bdb592'), font=MONO,
         label='DIARIO / 1807', radius=0, nav='left', deck='bottom', queue='rows', menu='numbered', header='stripe', cover='card', texture='onebit', party='column'),
    dict(id='inscryption', category=G, name='Inscryption / Cabana', desc='Madeira escura e cartas, menu em caixas a direita e fila em cartoes.', icon='ph-cards',
         pal=('#120e0a', '#1c1611', '#efe3cf', '#ab9a82', '#d9a441', '#e06a56', '#8fa36b', '#3c3024'), font=SERIF,
         label='CABANA / CARTAS', radius=6, nav='right', deck='float', queue='cards', menu='boxed', header='diamond', cover='double', texture='cards', party='row'),
    dict(id='psychopass', category=A, name='Psycho-Pass / Coeficiente', desc='Ciano de holograma e verde de leitura, trilho a direita e fila com discos.', icon='ph-eye',
         pal=('#071216', '#0d1d23', '#e6faff', '#93b8c2', '#2fe0ff', '#7dff9a', '#ff6f7d', '#1e3a44'), font=TECH,
         label='COEFICIENTE / 47', radius=2, nav='rail-right', deck='bottom', queue='disc', menu='rail', header='system', cover='octagon', texture='psycho', party='row'),
    dict(id='durarara', category=A, name='Durarara / Ikebukuro', desc='Noite de cidade e chat amarelo, menu inclinado no topo e player lateral.', icon='ph-chat-circle',
         pal=('#0d0f17', '#151826', '#f0f2ff', '#a3a8c7', '#f5d742', '#5bd1ff', '#ff6aa8', '#2c3150'), font=SANS,
         label='IKEBUKURO / CHAT', radius=10, nav='top', deck='side-left', queue='cards', menu='slant', header='split', cover='squircle', texture='citylights', party='row-reverse'),
    dict(id='baccano', category=A, name='Baccano / Expresso 1931', desc='Jazz, madeira e ouro de trem, menu em abas e fila em ingressos.', icon='ph-train',
         pal=('#17120c', '#221a12', '#f5ead6', '#b6a585', '#e0b45a', '#e27a5c', '#8fb0a0', '#43352a'), font=SERIF,
         label='EXPRESSO / 1931', radius=2, nav='left', deck='top', queue='ticket', menu='tabs', header='ribbon', cover='ticket', texture='jazz', party='column'),
    dict(id='haruhi', category=A, name='Haruhi / Brigada SOS', desc='Laranja e azul de clube escolar, menu em pilulas a direita e fila com discos.', icon='ph-flag-banner',
         pal=('#fff8e6', '#ffffff', '#261a0e', '#6e5a40', '#d9480f', '#2b6fd1', '#c98a00', '#f1e1bd'), font=SANS,
         label='BRIGADA / SOS', radius=14, nav='right', deck='float', queue='disc', menu='pills', header='stripe', cover='star', texture='brigade', party='row'),
    dict(id='kon', category=A, name='K-On / Cha da Tarde', desc='Rosa de banda e cha, menu em cartao e fila em cartoes.', icon='ph-coffee',
         pal=('#fdf6ef', '#ffffff', '#2a2026', '#6d5f66', '#d6336c', '#2f80c4', '#c98a10', '#efdfd2'), font=SANS,
         label='CLUBE / CHA DA TARDE', radius=18, nav='card-left', deck='top', queue='cards', menu='tabs', header='tag', cover='pick', texture='teatime', party='column'),
    dict(id='shigatsu', category=A, name='Your Lie in April / Partitura', desc='Pauta de piano e rosa de cerejeira, menu inclinado e player flutuante.', icon='ph-piano-keys',
         pal=('#f6f8fc', '#ffffff', '#1c2233', '#5a6278', '#2e5fd0', '#d94f7a', '#b88a20', '#d9dfec'), font=SERIF,
         label='PARTITURA / ABRIL', radius=10, nav='left', deck='float', queue='rows', menu='slant', header='diamond', cover='circle', texture='staff', party='row'),
    dict(id='koenokatachi', category=A, name='A Silent Voice / Ponte', desc='Agua clara e papel, menu com pontos no rodape e fila listrada.', icon='ph-hand-heart',
         pal=('#eef5f7', '#fbfeff', '#1a2a30', '#556a72', '#2f8f9d', '#c75a3f', '#8a7fc4', '#cfe0e5'), font=SERIF,
         label='PONTE / CARPAS', radius=12, nav='bottom', deck='top', queue='striped', menu='dots', header='line', cover='drop', texture='paperwarm', party='column'),
    dict(id='wolfchildren', category=A, name='Wolf Children / Montanha', desc='Campo verde e neve, menu em cartao a direita e fila com discos.', icon='ph-mountains',
         pal=('#f2f6ec', '#fbfdf7', '#1f2a18', '#566048', '#3f7d2a', '#5876b8', '#a8691b', '#d7e2c8'), font=SERIF,
         label='MONTANHA / NEVE', radius=16, nav='card-right', deck='float', queue='disc', menu='list', header='tag', cover='leaf', texture='meadow', party='row'),
    dict(id='akudama', category=A, name='Akudama Drive / Neon', desc='Neon magenta e ciano, dock no topo e fila em cartoes.', icon='ph-lightning',
         pal=('#0d0716', '#180d26', '#fbefff', '#bba3cc', '#ff3fd4', '#3ff2ff', '#ffe04a', '#3a2152'), font=TECH,
         label='OSAKA / NEON', radius=0, nav='dock-top', deck='bottom', queue='cards', menu='bracket', header='stripe', cover='shard', texture='neonsign', party='row'),
    dict(id='oddtaxi', category=A, name='Odd Taxi / Corrida', desc='Amarelo de taxi e papel, menu em abas no topo e fila com discos.', icon='ph-taxi',
         pal=('#f4f1e6', '#fffdf4', '#1d1d1d', '#5a574e', '#a87700', '#2c6e49', '#c0392b', '#ded8c4'), font=MONO,
         label='TAXI / CORRIDA 3', radius=6, nav='top', deck='bottom', queue='disc', menu='tabs', header='stamp', cover='squircle', texture='taxi', party='column'),
    dict(id='sk8', category=A, name='SK8 / Rampa', desc='Laranja de pista e ciano, menu inclinado e fila em cartoes.', icon='ph-spiral',
         pal=('#101423', '#191f36', '#f3f6ff', '#a6aed0', '#ff7a1a', '#4fd1ff', '#ff6cbf', '#30385e'), font=TECH,
         label='RAMPA / S', radius=12, nav='left', deck='float', queue='cards', menu='slant', header='glow', cover='tilt', texture='ramp', party='row'),
    dict(id='yurionice', category=A, name='Yuri on Ice / Pista', desc='Gelo azul e rosa, menu em abas a direita e cabecalho com losango.', icon='ph-snowflake',
         pal=('#eef4fb', '#ffffff', '#14233a', '#4f6079', '#2a6fd6', '#c43d6e', '#5d7396', '#d4e0ef'), font=SERIF,
         label='PISTA / PROGRAMA LIVRE', radius=20, nav='right', deck='bottom', queue='rows', menu='tabs', header='diamond', cover='drop', texture='ice', party='column'),
    dict(id='ippo', category=A, name='Hajime no Ippo / Ringue', desc='Cordas do ringue e lona, menu no topo e numeros grandes na fila.', icon='ph-boxing-glove',
         pal=('#141210', '#1f1b18', '#f6efe6', '#b0a698', '#ff4d4d', '#4b9ff0', '#e8c547', '#3d362f'), font=SANS,
         label='RINGUE / ROUND 3', radius=0, nav='top', deck='side-right', queue='bignum', menu='boxed', header='stripe', cover='octagon', texture='ropes', party='row'),
    dict(id='deathparade', category=A, name='Death Parade / Quindecim', desc='Bar escuro, lilas e ouro, menu numerado e player lateral.', icon='ph-martini',
         pal=('#0c0c10', '#16161c', '#f0eff5', '#a3a2b0', '#b9a3ff', '#e8c27a', '#6fd3c4', '#2e2e3a'), font=SERIF,
         label='QUINDECIM / BAR', radius=4, nav='left', deck='side-left', queue='rows', menu='numbered', header='diamond', cover='circle', texture='bar', party='row-reverse'),
    dict(id='bungo', category=A, name='Bungo Stray Dogs / Agencia', desc='Paginas de romance e ouro, menu em lista a direita e fila em cartoes.', icon='ph-books',
         pal=('#14161c', '#1d2029', '#f1efe8', '#a8a69c', '#e0b252', '#6fa3d8', '#e07a6e', '#33384a'), font=SERIF,
         label='AGENCIA / CAPITULO', radius=4, nav='right', deck='top', queue='cards', menu='list', header='stamp', cover='card', texture='pages', party='column'),
]


def main_eleven():
    check(THEMES + REWORKED + VOLUME_EIGHT + VOLUME_NINE + VOLUME_TEN + VOLUME_ELEVEN)
    write_volume(VOLUME_ELEVEN, 'themes-volume-eleven.css', 'VOLUME_ELEVEN_THEMES', 'volume-eleven-theme', 'VOLUME_TEN_THEMES',
                 'Volume Eleven (4.0): a fourth set of fifteen game and fifteen anime layouts from the VOLUME_ELEVEN table.')


if __name__ == '__main__':
    main()
    main_rework()
    main_eight()
    main_nine()
    main_ten()
    main_eleven()
