#!/usr/bin/env python3
"""Generates themes-volume-seven.css and the matching JS registry block.

Each theme is a unique combination of composition modules (navigation, deck,
queue, menu, header, cover, texture and party scene) plus its own palette.
The script refuses duplicate compositions and palettes with weak contrast, so
new entries stay legible and genuinely different. Run:

    python3 tools/anime-themes.py

It rewrites themes-volume-seven.css and the VOLUME_SEVEN_THEMES block in themes-registry.js.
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
            'rail-left': 'menu de icones', 'rail-right': 'menu de icones a direita'}
DECK_TAGS = {'bottom': 'player embaixo', 'top': 'player no topo', 'side-right': 'player lateral',
             'side-left': 'player lateral', 'float': 'player flutuante'}
QUEUE_TAGS = {'rows': 'fila em lista', 'grid': 'fila em grade', 'offset': 'fila deslocada',
              'ticket': 'fila em ingressos', 'score': 'fila em partitura'}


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
}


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
        out.append(f"{T} {{ background-image:{body_tex}; }}")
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
    elif menu == 'rail':
        out.append(f"{T} .sidebar-btn.active {{ {fill(a)} box-shadow:0 0 0 2px {line}; }}")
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
    elif q == 'score':
        out += [f"{item} {{ border-bottom:2px solid {line}; }}",
                f"{item} > div:nth-child(2) {{ font-size:1.35rem; font-weight:900; color:{a}; width:44px !important; font-variant-numeric:tabular-nums; }}"]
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
        out.append(f"{T}.party-mode {{ background-image:{body_tex if body_tex != 'none' else 'none'}; }}")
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


if __name__ == '__main__':
    main()
    main_rework()
