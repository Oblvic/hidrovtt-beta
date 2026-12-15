// Armazenamento das campanhas (no código ainda chamadas de "world").
// Cada campanha é uma pasta <dataDir>/<id>. No app, dataDir = Documentos\Hidro VTT\Campanhas
// (definido em desktop/main.js); sem o app (standalone), o padrão é bd/worlds. Conteúdo:
//   world.json        dados + configuração da página do jogador
//   cover.<ext>       foto da campanha (opcional)
//   background.<ext>  fundo da página do jogador (opcional)
//   font.<ext>        fonte própria enviada pelo mestre (opcional)
//   desc-<n>.<ext>    imagens dos blocos da descrição
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assetRefs = require('./asset-references');

let dataDir = path.resolve(__dirname, '..', 'bd', 'worlds');

const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_FONT_BYTES = 10 * 1024 * 1024;
// assinatura (primeiros bytes) de cada formato de fonte aceito
const FONT_MAGIC = { ttf: ['00010000', '74727565'], otf: ['4f54544f'], woff: ['774f4646'], woff2: ['774f4632'] };
const CUSTOM_FONT = 'custom'; // valor de theme.font/titleFont que usa a fonte enviada

// Fontes que existem em qualquer Windows (o app funciona offline)
const FONTS = [
  'Palatino Linotype', 'Georgia', 'Garamond', 'Book Antiqua', 'Cambria', 'Constantia',
  'Times New Roman', 'Segoe UI', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Candara',
  'Franklin Gothic Medium', 'Impact', 'Consolas', 'Courier New',
];

const DEFAULT_PAGE = {
  theme: {
    accent: '#3fa9f5',      // bordas, botão, destaques
    panel: '#08101e',       // cor de fundo dos painéis
    titleColor: '#ffffff',  // texto do título da campanha
    infoColor: '#e6eefb',   // texto do painel de descrição
    joinColor: '#eef4ff',   // texto do painel de entrada
    font: 'Palatino Linotype',
    titleFont: 'Palatino Linotype',
    titleSize: 3.4,         // em % da largura da tela
    panelOpacity: 0.55,
    radius: 0.6,            // cantos dos painéis
    bgBlur: 0.35,           // desfoque do fundo
    bgDim: 0.7,             // brilho do fundo (1 = sem escurecer)
    infoMax: 30,            // altura máxima do painel de descrição (% da largura); passou disso, rola
  },
  // posição do CENTRO de cada componente, em % da tela
  layout: {
    logo: { x: 11, y: 10 },
    title: { x: 50, y: 12 },
    info: { x: 25, y: 58 },
    join: { x: 75, y: 58 },
  },
  show: { logo: true, title: true, info: true },
};

function setDataDir(dir) {
  dataDir = dir;
  baseCache = null;
}
function ensureDir() {
  fs.mkdirSync(dataDir, { recursive: true });
}
function worldDir(id) {
  if (!/^[a-z0-9-]+$/.test(String(id))) throw new Error('Campanha inválida.');
  return path.join(dataDir, id);
}

function slugify(name) {
  return (
    String(name)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'campanha'
  );
}

/* ---------- validação ---------- */
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
// tamanho máximo de cada campo do cartão (HTML, CSS, JS)
const CARD_MAX = 300000;
// altura do cartão: 0 = automática (segue o conteúdo); senão 80–1200 px
const cardHeight = (v) => { const h = Math.round(Number(v) || 0); return h <= 0 ? 0 : Math.min(1200, Math.max(80, h)); };
const clamp = (n, min, max, def) => (n !== null && n !== '' && Number.isFinite(Number(n)) ? Math.min(max, Math.max(min, Number(n))) : def);

function cleanPage(input = {}, hasCustomFont = false) {
  const t = input.theme || {};
  const d = DEFAULT_PAGE;
  const okFont = (f, def) => (FONTS.includes(f) || (f === CUSTOM_FONT && hasCustomFont) ? f : def);
  const layout = {};
  for (const key of Object.keys(d.layout)) {
    const p = (input.layout || {})[key] || {};
    layout[key] = { x: clamp(p.x, 0, 100, d.layout[key].x), y: clamp(p.y, 0, 100, d.layout[key].y) };
  }
  const show = {};
  for (const key of Object.keys(d.show)) show[key] = (input.show || {})[key] !== false;
  return {
    theme: {
      accent: isColor(t.accent) ? t.accent : d.theme.accent,
      panel: isColor(t.panel) ? t.panel : d.theme.panel,
      // campanhas antigas tinham uma única cor de texto (t.text)
      titleColor: isColor(t.titleColor) ? t.titleColor : isColor(t.text) ? t.text : d.theme.titleColor,
      infoColor: isColor(t.infoColor) ? t.infoColor : isColor(t.text) ? t.text : d.theme.infoColor,
      joinColor: isColor(t.joinColor) ? t.joinColor : isColor(t.text) ? t.text : d.theme.joinColor,
      font: okFont(t.font, d.theme.font),
      titleFont: okFont(t.titleFont, d.theme.titleFont),
      titleSize: clamp(t.titleSize, 1.5, 7, d.theme.titleSize),
      panelOpacity: clamp(t.panelOpacity, 0.1, 0.95, d.theme.panelOpacity),
      radius: clamp(t.radius, 0, 2.5, d.theme.radius),
      bgBlur: clamp(t.bgBlur, 0, 1.5, d.theme.bgBlur),
      bgDim: clamp(t.bgDim, 0.15, 1, d.theme.bgDim),
      infoMax: clamp(t.infoMax, 12, 50, d.theme.infoMax),
    },
    layout,
    show,
    background: typeof input.background === 'string' ? input.background : null,
    customFont: input.customFont && typeof input.customFont.file === 'string' ? { file: input.customFont.file, name: String(input.customFont.name || '').slice(0, 80) } : null,
  };
}

function saveFont(dir, font) {
  const name = String((font && font.name) || '');
  const ext = (name.match(/\.(ttf|otf|woff2?)$/i) || [])[1];
  if (!ext) throw new Error('Use uma fonte .ttf, .otf, .woff ou .woff2.');
  const m = /^data:[^;,]*;base64,(.+)$/.exec(String(font.data || ''));
  if (!m) throw new Error('Arquivo de fonte inválido.');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > MAX_FONT_BYTES) throw new Error('Fonte muito grande (máximo 10 MB).');
  const head = buf.subarray(0, 4).toString('hex');
  if (!FONT_MAGIC[ext.toLowerCase()].includes(head)) throw new Error('Esse arquivo não parece ser uma fonte válida.');
  const file = `font.${ext.toLowerCase()}`;
  fs.writeFileSync(path.join(dir, file), buf);
  return { file, name: name.slice(0, 80) };
}

function saveImage(dir, base, dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!m) throw new Error('Imagem inválida.');
  const ext = IMAGE_TYPES[m[1].toLowerCase()];
  if (!ext) throw new Error('Use imagens PNG, JPG, WEBP ou GIF.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_IMAGE_BYTES) throw new Error('Imagem muito grande (máximo 15 MB).');
  const file = `${base}.${ext}`;
  fs.writeFileSync(path.join(dir, file), buf);
  return file;
}

const MAX_BLOCKS = 40;
function saveBlocks(dir, blocks) {
  if (!Array.isArray(blocks)) return [];
  const out = [];
  let n = 0;
  for (const b of blocks.slice(0, MAX_BLOCKS)) {
    if (!b) continue;
    if (b.type === 'heading' || b.type === 'text') {
      const text = String(b.text || '').trim().slice(0, b.type === 'heading' ? 120 : 4000);
      if (text) out.push({ type: b.type, text });
    } else if (b.type === 'image' && b.data) {
      out.push({ type: 'image', file: saveImage(dir, `desc-${++n}`, b.data), caption: String(b.caption || '').trim().slice(0, 200) });
    }
  }
  return out;
}

// Texto corrido da descrição (para listas e resumos)
function plainDescription(blocks) {
  return blocks.filter((b) => b.type !== 'image').map((b) => b.text).join('\n\n');
}

/* ---------- mesa: cenas e atalhos ---------- */
const HOTBAR_SIZE = 10; // teclas 1..9 e 0
function defaultScene(n = 1) {
  return { id: `cena-${n}`, name: `Cena ${n}`, cols: 30, rows: 20, cell: 70, bg: '#6b6e74', grid: true, gridColor: '#000000', gridOpacity: 0.25 };
}
// Camada de imagem da cena (mapa base, sobreposições como telhado/segundo andar...)
//   x, y = centro em pixels da cena; w, h = tamanho desenhado; rot em graus.
//   trigger = área (x, y, w, h) que liga/desliga a camada; clip = só aparece dentro da área.
const { isAssetName } = assetRefs;
const isImageAsset = (f) => isAssetName(f) && /\.(png|jpg|webp|gif)$/.test(f);
const isAudioAsset = (f) => isAssetName(f) && /\.(mp3|ogg|wav|m4a)$/.test(f);
const AUDIO_TYPES = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a' };
const cleanId = (v, def) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : def);
function cleanLayer(l, i) {
  l = l || {};
  if (!isImageAsset(l.asset)) return null;
  const n = (v, min, max, def) => clamp(v, min, max, def);
  const t = l.trigger;
  return {
    id: (typeof l.id === "string" && /^[a-z0-9-]{1,40}$/.test(l.id)) ? l.id : `camada-${i + 1}`,
    name: String(l.name || `Camada ${i + 1}`).trim().slice(0, 40) || `Camada ${i + 1}`,
    asset: l.asset,
    x: n(l.x, -100000, 100000, 0), y: n(l.y, -100000, 100000, 0),
    w: n(l.w, 4, 200000, 1000), h: n(l.h, 4, 200000, 1000),
    nw: n(l.nw, 1, 100000, n(l.w, 4, 200000, 1000)), nh: n(l.nh, 1, 100000, n(l.h, 4, 200000, 1000)), // tamanho original da imagem
    rot: n(l.rot, -360, 360, 0),
    opacity: n(l.opacity, 0, 1, 1),
    flipX: !!l.flipX,
    hidden: !!l.hidden,     // ninguém vê (nem o mestre, fica só esmaecida na edição)
    gmOnly: !!l.gmOnly,     // só o mestre vê
    locked: !!l.locked,     // não dá para arrastar no mapa
    trigger: t && typeof t === 'object' ? {
      x: n(t.x, -100000, 100000, 0), y: n(t.y, -100000, 100000, 0),
      w: n(t.w, 10, 200000, 200), h: n(t.h, 10, 200000, 200),
      active: !!t.active, clip: t.clip === true, // clip: recorta a imagem na área (por padrão aparece inteira)
    } : null,
  };
}

// owner = id do personagem, "u:<id do jogador>" ou vazio (NPC).
// "p:<nome>" antigo fica sem permissão até o mestre reatribuir.
function cleanToken(t, i) {
  t = t || {};
  return {
    id: (typeof t.id === "string" && /^[a-z0-9-]{1,40}$/.test(t.id)) ? t.id : `token-${i + 1}`,
    owner: String(t.owner || '').slice(0, 64),
    char: cleanId(t.char, ''),          // ficha ligada ao token (Fichas e Jogadores)
    img: typeof t.img === 'string' && t.img.length <= 120 && !/[\\/]/.test(t.img) ? t.img : '', // imagem do token (retrato da ficha)
    name: String(t.name || 'Token').trim().slice(0, 30) || 'Token',
    color: isColor(t.color) ? t.color : null,
    x: clamp(t.x, -100000, 100000, 0), y: clamp(t.y, -100000, 100000, 0),
    size: clamp(t.size, 0.5, 6, 1),
    vision: t.vision === true,          // enxerga (revela a névoa)
    sight: clamp(t.sight, 0, 200, 0),   // alcance da visão em quadrados (0 = sem limite)
    darkvision: clamp(t.darkvision, 0, 200, 0), // visão no escuro: quadrados ao redor no entardecer/noite
    light: cleanLightSpec(t.light),     // luz que o token carrega (tocha, lanterna...) ou null
  };
}

// Luz: raios em quadrados (claro / penumbra), cor e animação
const LIGHT_ANIMS = ['none', 'flicker', 'pulse', 'blink'];
function cleanLightSpec(l) {
  if (!l || typeof l !== 'object') return null;
  const dim = clamp(l.dim, 0, 100, 0);
  if (!(dim > 0)) return null;
  return {
    preset: typeof l.preset === 'string' ? l.preset.replace(/[^a-z]/g, '').slice(0, 20) : '',
    bright: clamp(l.bright, 0, dim, Math.min(dim, 4)),
    dim,
    color: isColor(l.color) ? l.color : '#ffb35c',
    intensity: clamp(l.intensity, 0.1, 1, 0.8),  // força do brilho
    anim: LIGHT_ANIMS.includes(l.anim) ? l.anim : 'none',
    period: clamp(l.period, 0.1, 30, 2.5),       // segundos por ciclo da animação (velocidade)
    amp: clamp(l.amp, 0, 1, 0.5),                // força da animação
    off: clamp(l.off, 0.02, 10, 0.25),           // piscar: tempo apagada em cada ciclo (s)
  };
}
function cleanLight(l, i) {
  l = l || {};
  const spec = cleanLightSpec(l);
  if (!spec) return null;
  return {
    id: cleanId(l.id, `luz-${i + 1}`),
    name: String(l.name || `Luz ${i + 1}`).trim().slice(0, 40) || `Luz ${i + 1}`,
    x: clamp(l.x, -100000, 100000, 0), y: clamp(l.y, -100000, 100000, 0),
    ...spec,
    on: l.on !== false,
  };
}

// Parede, janela ou porta: segmento em pixels da cena (veja frontend/shared/vision.js)
const WALL_KINDS = ['wall', 'translucent', 'temp', 'window', 'door'];
function cleanWall(w, i) {
  w = w || {};
  const p = (v) => Math.round(clamp(v, -100000, 100000, NaN));
  const out = {
    id: cleanId(w.id, `parede-${i + 1}`),
    kind: WALL_KINDS.includes(w.kind) ? w.kind : 'wall',
    x1: p(w.x1), y1: p(w.y1), x2: p(w.x2), y2: p(w.y2),
  };
  if ([out.x1, out.y1, out.x2, out.y2].some((v) => !Number.isFinite(v))) return null;
  if (out.x1 === out.x2 && out.y1 === out.y2) return null;
  if (out.kind === 'temp') out.seen = w.seen === true; // já foi vista (e sumiu)
  if (out.kind === 'window' || out.kind === 'door') {
    if (Number.isFinite(Number(w.rot))) out.rot = ((Math.round(Number(w.rot)) % 360) + 360) % 360; // ângulo (graus)
    // o que a porta/janela tirou do quadrado e as ligações que criou (para devolver ao apagar)
    const seg = (f) => Array.isArray(f) && f.length === 4 && f.every((v) => Number.isFinite(v) && Math.abs(v) <= 100000);
    out.fill = (Array.isArray(w.fill) ? w.fill : []).filter(seg).slice(0, 12).map((f) => f.map(Math.round));
    out.links = (Array.isArray(w.links) ? w.links : []).filter((id) => typeof id === 'string' && /^[a-z0-9-]{1,40}$/.test(id)).slice(0, 12);
  }
  if (out.kind === 'door') {
    out.name = String(w.name || '').trim().slice(0, 30);
    out.open = w.open === true;
    out.locked = w.locked === true; // jogadores não abrem
    out.secret = w.secret === true; // jogadores só veem como parede enquanto fechada
  }
  return out;
}

// Objeto da mesa: imagem (PNG etc.) colocada por cima do mapa, fora das camadas
function cleanObject(o, i) {
  o = o || {};
  if (!isImageAsset(o.asset)) return null;
  const n = (v, min, max, def) => clamp(v, min, max, def);
  return {
    id: cleanId(o.id, `objeto-${i + 1}`),
    name: String(o.name || `Objeto ${i + 1}`).trim().slice(0, 40) || `Objeto ${i + 1}`,
    asset: o.asset,
    x: n(o.x, -100000, 100000, 0), y: n(o.y, -100000, 100000, 0),
    w: n(o.w, 4, 100000, 70), h: n(o.h, 4, 100000, 70),
    nw: n(o.nw, 1, 100000, 70), nh: n(o.nh, 1, 100000, 70),
    rot: n(o.rot, -360, 360, 0),
    opacity: n(o.opacity, 0, 1, 1),
    gmOnly: o.gmOnly === true,
    locked: o.locked === true,
  };
}

// Som colocado na cena: toca para quem está perto (raio em quadrados; 0 = a cena toda)
function cleanSound(s, i) {
  s = s || {};
  if (!isAudioAsset(s.asset)) return null;
  return {
    id: cleanId(s.id, `som-${i + 1}`),
    name: String(s.name || `Som ${i + 1}`).trim().slice(0, 40) || `Som ${i + 1}`,
    asset: s.asset,
    x: clamp(s.x, -100000, 100000, 0), y: clamp(s.y, -100000, 100000, 0),
    radius: clamp(s.radius, 0, 200, 6),
    volume: clamp(s.volume, 0, 1, 0.8),
    loop: s.loop !== false,
    playing: s.playing === true,
    at: Math.round(clamp(s.at, 0, 1e14, 0)), // quando começou a tocar (para tocar de novo os sons sem repetição)
  };
}

// Névoa: explored = o que já foi visto (4 × 4 sub-quadrados por quadrado, em trechos base 36; veja vision.js).
// Se a cena mudar de tamanho, a memória é descartada.
// Área de gatilho (Ativos › Interativos): veja frontend/shared/triggers.js
const TRIG_ICONS = ['none', 'alert', 'question', 'hand', 'eye', 'scroll', 'star', 'door'];
function cleanAction(a) {
  a = a || {};
  const txt = (v, n) => String(v == null ? '' : v).slice(0, n);
  const pick = (v, list, def) => (list.includes(v) ? v : def);
  switch (a.type) {
    case 'door': return { type: 'door', target: cleanId(a.target, ''), op: pick(a.op, ['open', 'close', 'toggle'], 'toggle') };
    case 'light': return { type: 'light', target: cleanId(a.target, ''), op: pick(a.op, ['on', 'off', 'toggle'], 'toggle') };
    case 'sound': return { type: 'sound', target: cleanId(a.target, ''), op: pick(a.op, ['play', 'stop'], 'play') };
    case 'sfx': return isAudioAsset(a.asset) ? { type: 'sfx', asset: a.asset, volume: clamp(a.volume, 0, 1, 0.8) } : { type: 'sfx', asset: '', volume: clamp(a.volume, 0, 1, 0.8) };
    case 'image': return { type: 'image', asset: isImageAsset(a.asset) ? a.asset : '', title: txt(a.title, 80), caption: txt(a.caption, 300) };
    case 'html': return { type: 'html', title: txt(a.title, 80), html: txt(a.html, CARD_MAX), css: txt(a.css, CARD_MAX), js: txt(a.js, CARD_MAX), width: Math.round(clamp(a.width, 240, 1000, 520)), height: cardHeight(a.height) };
    case 'chat': return { type: 'chat', text: txt(a.text, 500), to: pick(a.to, ['all', 'self', 'gm'], 'all') };
    case 'reveal': return { type: 'reveal' };
    case 'teleport': return { type: 'teleport', x: clamp(a.x, -100000, 100000, NaN), y: clamp(a.y, -100000, 100000, NaN) };
    default: return null;
  }
}
function cleanTrigger(t, i) {
  t = t || {};
  const n = (v, def) => clamp(v, -100000, 100000, def);
  const w = clamp(t.w, 10, 200000, NaN), h = clamp(t.h, 10, 200000, NaN);
  if (!Number.isFinite(w) || !Number.isFinite(h)) return null;
  const pick = (v, list, def) => (list.includes(v) ? v : def);
  return {
    id: cleanId(t.id, `gatilho-${i + 1}`),
    name: String(t.name || `Gatilho ${i + 1}`).trim().slice(0, 40) || `Gatilho ${i + 1}`,
    x: n(t.x, 0), y: n(t.y, 0), w, h,
    on: t.on !== false,
    when: pick(t.when, ['enter', 'leave', 'click', 'both'], 'enter'),
    who: pick(t.who, ['players', 'any'], 'players'),
    repeat: pick(t.repeat, ['once', 'perPlayer', 'always'], 'once'),
    audience: pick(t.audience, ['self', 'all'], 'self'),
    near: t.near !== false,
    visible: t.visible === true,
    icon: pick(t.icon, TRIG_ICONS, 'alert'),
    label: String(t.label || '').slice(0, 40),
    used: t.used === true,
    usedBy: (Array.isArray(t.usedBy) ? t.usedBy : []).filter((x) => typeof x === 'string' && x.length <= 64).slice(-1000),
    actions: (Array.isArray(t.actions) ? t.actions : []).slice(0, 20).map(cleanAction).filter(Boolean),
  };
}

function cleanFog(f, cols, rows) {
  f = f || {};
  const dims = `${cols}x${rows}@4`;
  const explored = f.dims === dims && typeof f.explored === 'string' && f.explored.length <= 500000 && /^[0-9a-z.]*$/.test(f.explored) ? f.explored : '';
  return {
    enabled: f.enabled === true,
    mode: f.mode === 'dynamic' ? 'dynamic' : 'radius',
    time: f.time === 'dusk' || f.time === 'night' ? f.time : 'day', // período: dia, entardecer ou noite
    nightBase: clamp(f.nightBase, 0, 50, 1),  // noite: quadrados ao redor que todo token enxerga
    duskBase: clamp(f.duskBase, 0, 50, 6),    // entardecer: idem
    explored, dims,
  };
}

// Moldes de área de efeito (régua de magia): origem + vetor do arrasto
const TEMPLATE_SHAPES = ['circle', 'cone', 'line', 'square'];
const cleanOwner = (v) => (typeof v === 'string' && /^[a-zA-Z0-9:_-]{0,80}$/.test(v) ? v : '');
function cleanTemplate(t, i) {
  t = t || {};
  if (!TEMPLATE_SHAPES.includes(t.shape)) return null;
  const n = (v) => Math.round(clamp(v, -100000, 100000, 0));
  const dx = n(t.dx), dy = n(t.dy);
  if (!dx && !dy) return null;
  return { id: cleanId(t.id, `molde-${i + 1}`), shape: t.shape, x: n(t.x), y: n(t.y), dx, dy, color: isColor(t.color) ? t.color : '#ff7a3c', owner: cleanOwner(t.owner) };
}
// Desenhos e anotações: traço livre, linha, retângulo, elipse, texto
const DRAW_KINDS = ['free', 'line', 'rect', 'ellipse', 'text'];
function cleanDrawing(d, i) {
  d = d || {};
  if (!DRAW_KINDS.includes(d.kind)) return null;
  const max = d.kind === 'free' ? 3000 : d.kind === 'text' ? 1 : 2;
  const pts = (Array.isArray(d.pts) ? d.pts : []).slice(0, max)
    .filter((p) => Array.isArray(p) && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
    .map((p) => [Math.round(clamp(p[0], -100000, 100000, 0)), Math.round(clamp(p[1], -100000, 100000, 0))]);
  if (pts.length < (d.kind === 'text' ? 1 : 2)) return null;
  const text = d.kind === 'text' ? String(d.text || '').slice(0, 500) : '';
  if (d.kind === 'text' && !text.trim()) return null;
  return {
    id: cleanId(d.id, `desenho-${i + 1}`), kind: d.kind, pts,
    color: isColor(d.color) ? d.color : '#ff5a5a',
    width: Math.round(clamp(d.width, 1, 60, 4)),
    fill: !!d.fill && (d.kind === 'rect' || d.kind === 'ellipse'),
    text, size: Math.round(clamp(d.size, 8, 300, 28)),
    gmOnly: !!d.gmOnly, owner: cleanOwner(d.owner),
  };
}
function uniqueIds(list) {
  const seen = new Set();
  list.forEach((x, k) => { while (seen.has(x.id)) x.id = `${x.id}-${k}`; seen.add(x.id); });
  return list;
}

function cleanScene(sc, i) {
  const d = defaultScene(i + 1);
  sc = sc || {};
  const cell = Math.round(clamp(sc.cell, 20, 300, d.cell));
  const layers = (Array.isArray(sc.layers) ? sc.layers : []).slice(0, 30).map(cleanLayer).filter(Boolean);
  const seen = new Set();
  layers.forEach((l, k) => { while (seen.has(l.id)) l.id = `${l.id}-${k}`; seen.add(l.id); });
  return {
    id: (typeof sc.id === "string" && /^[a-z0-9-]{1,40}$/.test(sc.id)) ? sc.id : d.id,
    name: String(sc.name || d.name).trim().slice(0, 40) || d.name,
    cols: Math.round(clamp(sc.cols, 5, 200, d.cols)),
    rows: Math.round(clamp(sc.rows, 5, 200, d.rows)),
    cell,
    bg: isColor(sc.bg) ? sc.bg : d.bg,
    grid: sc.grid !== false,
    gridColor: isColor(sc.gridColor) ? sc.gridColor : d.gridColor,
    gridOpacity: clamp(sc.gridOpacity, 0, 1, d.gridOpacity),
    // deslocamento da grade (para casar com a grade desenhada na imagem do mapa)
    gridOffX: Math.round(clamp(sc.gridOffX, 0, cell - 1, 0)),
    gridOffY: Math.round(clamp(sc.gridOffY, 0, cell - 1, 0)),
    // quanto vale cada quadrado na régua (ex.: 1,5 m)
    gridDist: clamp(sc.gridDist, 0.01, 1000, 1.5),
    gridUnit: String(sc.gridUnit == null ? 'm' : sc.gridUnit).trim().slice(0, 8),
    layers,
    tokens: uniqueIds((Array.isArray(sc.tokens) ? sc.tokens : []).slice(0, 100).map(cleanToken)),
    walls: uniqueIds((Array.isArray(sc.walls) ? sc.walls : []).slice(0, 2000).map(cleanWall).filter(Boolean)),
    objects: uniqueIds((Array.isArray(sc.objects) ? sc.objects : []).slice(0, 300).map(cleanObject).filter(Boolean)),
    sounds: uniqueIds((Array.isArray(sc.sounds) ? sc.sounds : []).slice(0, 50).map(cleanSound).filter(Boolean)),
    lights: uniqueIds((Array.isArray(sc.lights) ? sc.lights : []).slice(0, 100).map(cleanLight).filter(Boolean)),
    triggers: uniqueIds((Array.isArray(sc.triggers) ? sc.triggers : []).slice(0, 100).map(cleanTrigger).filter(Boolean)),
    templates: uniqueIds((Array.isArray(sc.templates) ? sc.templates : []).slice(0, 100).map(cleanTemplate).filter(Boolean)),
    drawings: uniqueIds((Array.isArray(sc.drawings) ? sc.drawings : []).slice(0, 500).map(cleanDrawing).filter(Boolean)),
    fog: cleanFog(sc.fog, Math.round(clamp(sc.cols, 5, 200, d.cols)), Math.round(clamp(sc.rows, 5, 200, d.rows))),
  };
}
function cleanTable(t = {}) {
  let scenes = (Array.isArray(t.scenes) ? t.scenes : []).slice(0, 50).map(cleanScene);
  // ids únicos
  const seen = new Set();
  scenes.forEach((sc, i) => { while (seen.has(sc.id)) sc.id = `${sc.id}-${i}`; seen.add(sc.id); });
  // a mesa pode começar sem nenhuma cena; o mestre cria quando quiser
  const activeScene = t.activeScene === null ? null : scenes.some((sc) => sc.id === t.activeScene) ? t.activeScene : scenes.length ? scenes[0].id : null;
  const hotbar = Array.from({ length: HOTBAR_SIZE }, (_, i) => {
    const h = (Array.isArray(t.hotbar) ? t.hotbar : [])[i];
    if (!h || !String(h.command || '').trim()) return null;
    return { name: String(h.name || '').trim().slice(0, 30), command: String(h.command).trim().slice(0, 300) };
  });
  // cena inicial: a que abre (e que os jogadores veem) quando a mesa é aberta
  const startScene = scenes.some((sc) => sc.id === t.startScene) ? t.startScene : null;
  return { scenes, activeScene, startScene, hotbar };
}

/* ---------- leitura/escrita ---------- */
function listWorlds() {
  ensureDir();
  return fs
    .readdirSync(dataDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => getWorld(d.name))
    .filter(Boolean)
    .sort((a, b) => (b.lastPlayed || b.createdAt).localeCompare(a.lastPlayed || a.createdAt));
}

function getWorld(id) {
  let file;
  try { file = path.join(worldDir(id), 'world.json'); } catch { return null; }
  if (!fs.existsSync(file)) return null;
  try {
    const w = JSON.parse(fs.readFileSync(file, 'utf8'));
    w.playerPage = cleanPage(w.playerPage, !!(w.playerPage && w.playerPage.customFont));
    w.characters = (Array.isArray(w.characters) ? w.characters : []).map(cleanCharacter).filter(Boolean);
    w.items = (Array.isArray(w.items) ? w.items : []).map((e, i) => cleanEntry(e, i, 'item', false)).filter(Boolean);
    w.abilities = (Array.isArray(w.abilities) ? w.abilities : []).map((e, i) => cleanEntry(e, i, 'ability', false)).filter(Boolean);
    // catálogos de características: raças, antecedentes, classes, línguas, proficiências, origens
    for (const [kind, T] of Object.entries(SHEET_DEFAULTS.TRAITS)) w[T.list] = uniqueIds((Array.isArray(w[T.list]) ? w[T.list] : []).map((e, i) => cleanTrait(e, i, kind)).filter(Boolean));
    w.sheet = cleanSheet(w.sheet, w.system);
    w.cover = w.cover || null;
    if (!Array.isArray(w.blocks)) w.blocks = w.description ? [{ type: 'text', text: w.description }] : [];
    Object.assign(w, cleanTable(w));
    return w;
  } catch {
    return null;
  }
}

function atomicJson(file, value) {
  const tmp = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(tmp, file);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

function saveWorld(world) {
  const dir = worldDir(world.id);
  fs.mkdirSync(dir, { recursive: true });
  atomicJson(path.join(dir, 'world.json'), world);
  return world;
}

// Grava o conteúdo editável de uma campanha (dados + arquivos) dentro de `dir`.
// data: { name, system, blocks, cover (dataURL), background (dataURL),
//         font ({ name, data: dataURL }), playerPage }
// blocks: [{ type: 'heading'|'text', text } | { type: 'image', data: dataURL, caption }]
function writeContent(dir, data) {
  const name = String(data.name || '').trim();
  if (!name) throw new Error('A campanha precisa de um nome.');
  const customFont = data.font ? saveFont(dir, data.font) : null;
  const page = cleanPage(data.playerPage, !!customFont);
  page.background = data.background ? saveImage(dir, 'background', data.background) : null;
  page.customFont = customFont;
  const blocks = saveBlocks(dir, data.blocks);
  return {
    name: name.slice(0, 60),
    system: String(data.system || '').trim().slice(0, 60),
    blocks,
    description: plainDescription(blocks).slice(0, 1200),
    cover: data.cover ? saveImage(dir, 'cover', data.cover) : null,
    playerPage: page,
  };
}

function createWorld(data = {}) {
  if (!String(data.name || '').trim()) throw new Error('A campanha precisa de um nome.');
  ensureDir();
  const base = slugify(data.name);
  let id = base;
  let n = 2;
  while (fs.existsSync(path.join(dataDir, id))) id = `${base}-${n++}`;
  const dir = worldDir(id);
  fs.mkdirSync(dir, { recursive: true });
  try {
    return saveWorld({ id, ...writeContent(dir, data), characters: [], createdAt: new Date().toISOString(), lastPlayed: null });
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true }); // não deixa campanha pela metade
    throw err;
  }
}

// Arquivos que writeContent controla; o resto da pasta (ex.: personagens no futuro) é preservado
const MANAGED = /^(world\.json|cover\.\w+|background\.\w+|font\.\w+|desc-\d+\.\w+)$/;

// Salva a edição numa pasta nova e só troca no final: se algo der errado,
// a campanha antiga continua intacta.
function updateWorld(id, data = {}) {
  const old = getWorld(id);
  if (!old) throw new Error('Campanha não encontrada.');
  const dir = worldDir(id);
  const tmp = path.join(dataDir, `${id}.salvando`);
  const bak = path.join(dataDir, `${id}.antigo`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!MANAGED.test(f)) fs.cpSync(path.join(dir, f), path.join(tmp, f), { recursive: true });
    }
    const world = { ...old, ...writeContent(tmp, data), id };
    fs.writeFileSync(path.join(tmp, 'world.json'), JSON.stringify(world, null, 2), 'utf8');
    fs.rmSync(bak, { recursive: true, force: true });
    fs.renameSync(dir, bak);
    fs.renameSync(tmp, dir);
    fs.rmSync(bak, { recursive: true, force: true });
    return getWorld(id);
  } catch (err) {
    fs.rmSync(tmp, { recursive: true, force: true });
    if (!fs.existsSync(dir) && fs.existsSync(bak)) fs.renameSync(bak, dir);
    throw err;
  }
}

// Salva o estado da mesa (cenas, cena ativa, atalhos) sem mexer no resto
function saveTable(id, table) {
  const w = getWorld(id);
  if (!w) throw new Error('Campanha não encontrada.');
  Object.assign(w, cleanTable(table));
  saveWorld(w);
  return { scenes: w.scenes, activeScene: w.activeScene, startScene: w.startScene, hotbar: w.hotbar };
}

// O servidor também persiste a cena e os movimentos, sem depender da janela do mestre.
function saveScene(id, scene) {
  const w = getWorld(id);
  if (!w) throw new Error('Campanha não encontrada.');
  if (scene === null) {
    w.activeScene = null;
  } else {
    const sc = cleanScene(scene, 0);
    const index = w.scenes.findIndex((s) => s.id === sc.id);
    if (index < 0) {
      if (w.scenes.length >= 50) throw new Error('Limite de 50 cenas atingido.');
      w.scenes.push(sc);
    } else w.scenes[index] = sc;
    w.activeScene = sc.id;
  }
  return saveWorld(w);
}

// Credenciais ficam fora de world.json e nunca são enviadas na lista de jogadores.
function getPlayers(id) {
  const file = path.join(worldDir(id), 'players.json');
  if (!fs.existsSync(file)) return [];
  const records = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(records)) throw new Error('Cadastro de jogadores inválido.');
  return records;
}
function addPlayer(id, player) {
  if (!getWorld(id)) throw new Error('Campanha não encontrada.');
  const players = getPlayers(id);
  if (players.length >= 1000) throw new Error('Limite de jogadores cadastrados atingido.');
  if (players.some((p) => p.name.toLocaleLowerCase('pt-BR') === player.name.toLocaleLowerCase('pt-BR'))) {
    throw new Error('Esse nome já está cadastrado. Use o navegador original ou escolha outro nome.');
  }
  atomicJson(path.join(worldDir(id), 'players.json'), [...players, player]);
}

// O mestre cadastra o jogador antes dele entrar: a conta fica sem credencial até o primeiro login com esse nome.
function registerPlayer(id, name) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  if (!clean) throw new Error('Digite o nome do jogador.');
  const player = { id: crypto.randomUUID(), name: clean, tokenHash: '', registered: true };
  addPlayer(id, player);
  return { id: player.id, name: player.name, claimed: false };
}
function claimPlayer(id, accountId, tokenHash) {
  const players = getPlayers(id).map((p) => (p.id === accountId ? { ...p, tokenHash, registered: false } : p));
  atomicJson(path.join(worldDir(id), 'players.json'), players);
}
function removePlayer(id, accountId) {
  atomicJson(path.join(worldDir(id), 'players.json'), getPlayers(id).filter((p) => p.id !== accountId));
  const w = getWorld(id);
  if (!w) return;
  let changed = false;
  for (const c of w.characters) if ((c.players || []).includes(accountId)) { c.players = c.players.filter((x) => x !== accountId); changed = true; }
  if (changed) saveWorld(w);
}

/* ---------- Fichas, NPCs, itens e habilidades (aba "Fichas e Jogadores") ---------- */
// Modelo da ficha (montável pelo mestre): atributos, recursos (com atual/máximo) e campos.
const SHEET_KEY = /^[a-z0-9_]{1,24}$/;
const SHEET_DEFAULTS = require('../frontend/shared/sheetdefault');
const ENTRY_ICONS = require('../frontend/shared/entryicons');
const DEFAULT_SHEET = SHEET_DEFAULTS.DEFAULT;
const SYSTEMS = require('../frontend/shared/systems');
const keyName = (x, i, prefix) => ({
  key: typeof x.key === 'string' && SHEET_KEY.test(x.key) ? x.key : `${prefix}${i + 1}`,
  name: String(x.name || '').trim().slice(0, 40) || `${prefix.toUpperCase()} ${i + 1}`,
});
const uniqueKeys = (list) => { const seen = new Set(); return list.filter((x) => !seen.has(x.key) && seen.add(x.key)); };
const oneLine = (v, n) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').slice(0, n);
const COLOR_OR = (c, def) => (isColor(c) ? c : def);
const BLOCK_KEY = /^[a-zA-Z0-9_]{1,24}$/;
// blocos da folha: posição, tamanho e opções (texto curto) de cada um
function cleanBlock(b, i) {
  if (!b || typeof b !== 'object' || !SHEET_DEFAULTS.TYPES.includes(b.type)) return null;
  const p = {};
  for (const [k, v] of Object.entries(b.p && typeof b.p === 'object' ? b.p : {}).slice(0, 20)) {
    if (BLOCK_KEY.test(k) && ['string', 'number', 'boolean'].includes(typeof v)) p[k] = typeof v === 'string' ? oneLine(v, 400) : typeof v === 'boolean' ? (v ? '1' : '') : v;
  }
  return {
    id: cleanId(b.id, `b${i + 1}`), type: b.type,
    x: Math.round(clamp(b.x, -2000, 4000, 0)), y: Math.round(clamp(b.y, -2000, 4000, 0)),
    w: Math.round(clamp(b.w, 8, 4000, 100)), h: Math.round(clamp(b.h, 8, 4000, 40)), p,
  };
}
// system: o sistema da campanha. A ficha padrão de D&D (e a troca automática para a versão nova dela) só vale
// para D&D 5e e sistema próprio; nos outros a ficha começa com o básico (SHEET_DEFAULTS.GENERIC).
function cleanSheet(s, system) {
  const full = SYSTEMS.completo(system);
  // modelo da versão anterior (sem folha de blocos) ou campanha nova: volta ao modelo inicial do sistema
  if (!s || typeof s !== 'object' || !s.layout) return JSON.parse(JSON.stringify(SHEET_DEFAULTS.forSystem(system)));
  const D = DEFAULT_SHEET;
  const list = (v, max) => (Array.isArray(v) ? v : []).slice(0, max).filter((x) => x && typeof x === 'object');
  const roll = (v) => oneLine(v, 120);
  const rules = s.rules && typeof s.rules === 'object' ? s.rules : {};
  const th = s.layout.theme && typeof s.layout.theme === 'object' ? s.layout.theme : {};
  const cu = s.custom && typeof s.custom === 'object' ? s.custom : {};
  // Reconhece os três blocos da disposição original. Outros layouts continuam
  // com os recursos que o mestre tenha configurado.
  const originalResources = [['b12', 'fome', 514, 376], ['b13', 'sede', 652, 376], ['b14', 'tochas', 514, 458]];
  const blocks = list(s.layout.blocks, 150);
  const oldDefault = originalResources.every(([id, key, x, y]) =>
    blocks.some(b => b.id === id && b.type === 'res' && b.p?.key === key && b.x === x && b.y === y && b.w === 132 && b.h === 74));
  // disposição padrão antiga, sem mudanças do mestre: passa para a ficha padrão nova (0.20)
  const kept = blocks.filter(b => !oldDefault || !originalResources.some(([id]) => b.id === id));
  if (full && SHEET_DEFAULTS.isPrevDefault({ blocks: kept })) return cleanSheet(SHEET_DEFAULTS.upgrade({ ...s, layout: { ...s.layout, blocks: kept } }), system);
  return {
    attrs: uniqueKeys(list(s.attrs, 30).map((x, i) => ({ ...keyName(x, i, 'a'), abbr: oneLine(x.abbr, 6), def: Math.round(clamp(x.def, -999, 9999, 10)), roll: roll(x.roll), saveRoll: roll(x.saveRoll) }))),
    res: uniqueKeys(list(s.res, 24).map((x, i) => ({ ...keyName(x, i, 'r'), max: Math.round(clamp(x.max, 0, 99999, 10)), color: COLOR_OR(x.color, '#5ab4ff'), ...(x.empty === true ? { empty: true } : {}) }))),
    fields: uniqueKeys(list(s.fields, 40).map((x, i) => ({ ...keyName(x, i, 'c'), type: ['text', 'number', 'long'].includes(x.type) ? x.type : 'text' })))
      // nomes antigos do modelo padrão para o campo de raça
      .map((f) => (f.key === 'origem' && ['Raça / origem', 'Espécie'].includes(f.name) ? { ...f, name: 'Raça' } : f)),
    stats: uniqueKeys(list(s.stats, 40).map((x, i) => ({ ...keyName(x, i, 'e'), formula: oneLine(x.formula, 200) }))),
    skills: uniqueKeys(list(s.skills, 80).map((x, i) => ({ ...keyName(x, i, 'p'), attr: typeof x.attr === 'string' && SHEET_KEY.test(x.attr) ? x.attr : '', roll: roll(x.roll) }))),
    rules: {
      mod: oneLine(rules.mod, 120) || D.rules.mod, check: roll(rules.check) || D.rules.check,
      skill: roll(rules.skill) || D.rules.skill, save: roll(rules.save) || D.rules.save, saves: rules.saves !== false,
      playerEntries: rules.playerEntries !== false, // jogador pode criar itens/habilidades próprios na ficha
    },
    // papéis: qual recurso é a vida, qual campo é o nível etc. (usados pelos atalhos hp, level, ac, speed, initiative)
    roles: Object.fromEntries(['hp', 'level', 'ac', 'speed', 'initiative', 'hitDice', 'deathOk', 'deathFail', 'inspiration', 'xp', 'spellSlots'].map((k) => [k, typeof (s.roles || {})[k] === 'string' && SHEET_KEY.test(s.roles[k]) ? s.roles[k] : ''])),
    layout: {
      w: Math.round(clamp(s.layout.w, 200, 3000, D.layout.w)), h: Math.round(clamp(s.layout.h, 120, 3000, D.layout.h)),
      transparent: typeof s.layout.transparent === 'boolean' ? s.layout.transparent : !th.bg || th.bg === D.layout.theme.bg,
      ornate: s.layout.ornate === true, // ornamentos (molduras, cantos, escudos)
      theme: Object.fromEntries(['bg', 'panel', 'line', 'accent', 'text', 'muted'].map((k) => [k, COLOR_OR(th[k], D.layout.theme[k])])),
      blocks: uniqueIds(kept.map((b, i) => cleanBlock(b, i)).filter(Boolean)),
    },
    custom: {
      on: cu.on === true, html: txt(cu.html, CARD_MAX), css: txt(cu.css, CARD_MAX), js: txt(cu.js, CARD_MAX),
      w: Math.round(clamp(cu.w, 300, 2000, 760)), h: Math.round(clamp(cu.h, 200, 2000, 560)),
    },
  };
}
const txt = (v, n) => String(v == null ? '' : v).slice(0, n);
// item / habilidade do catálogo (e a cópia que vai para a ficha, com quantidade e de onde veio)
function cleanEntry(e, i, kind, owned) {
  e = e || {};
  const name = String(e.name || '').trim().slice(0, 60);
  if (!name) return null;
  const out = {
    id: cleanId(e.id, `${kind === 'ability' ? 'hab' : 'item'}-${i + 1}`),
    name, tag: txt(e.tag, 30).trim(), details: txt(e.details, 120), desc: txt(e.desc, 5000),
  };
  // ícone, dados, atributo cujo modificador soma, bônus e alcance (para rolar da ficha)
  out.icon = ENTRY_ICONS.valid(e.icon) ? e.icon : '';
  out.dice = /^[0-9dD+\- ]{0,40}$/.test(String(e.dice || '')) ? String(e.dice || '').replace(/\s+/g, '').toLowerCase() : '';
  out.attr = typeof e.attr === 'string' && SHEET_KEY.test(e.attr) ? e.attr : '';
  out.mod = Math.round(clamp(e.mod, -999, 999, 0));
  out.range = txt(e.range, 30);
  if (kind === 'ability') {
    out.cost = txt(e.cost, 30);
    // usos (ex.: 3 por descanso) e recurso gasto ao usar (ex.: 2 de PM)
    out.usesMax = Math.round(clamp(e.usesMax, 0, 999, 0));
    out.uses = Math.round(clamp(e.uses == null ? out.usesMax : e.uses, 0, out.usesMax, out.usesMax));
    out.resource = typeof e.resource === 'string' && SHEET_KEY.test(e.resource) ? e.resource : '';
    out.resourceCost = Math.round(clamp(e.resourceCost, 0, 9999, 0));
    out.recharge = txt(e.recharge, 40);
  }
  if (kind === 'item') {
    out.weight = txt(e.weight, 20); out.value = txt(e.value, 30);
    out.consumable = !!e.consumable;            // usar gasta 1 da quantidade
    out.chargesMax = Math.round(clamp(e.chargesMax, 0, 999, 0));
    out.charges = Math.round(clamp(e.charges == null ? out.chargesMax : e.charges, 0, out.chargesMax, out.chargesMax));
  }
  if (!owned) out.shared = !!e.shared; // catálogo: jogadores podem ver e pegar
  if (owned) {
    if (kind === 'item') { out.qty = Math.round(clamp(e.qty, 0, 99999, 1)); out.equipped = !!e.equipped; }
    out.src = cleanId(e.src, '');
  }
  return out;
}
// ---------- lista Padrão (fontes baixadas/carregadas pelo mestre, igual para todas as campanhas) ----------
// Cada fonte (open5e = API Open5e; dnd-data = arquivos do dnd-data que o mestre tem) entra e sai sozinha;
// as entradas guardam a fonte (fonte) e o livro (book).
let baseCache = null;
let baseFileOverride = '';
// o app guarda em Documentos\Hidro VTT\catalogo-padrao.json (setBaseCatalogFile); sem isso, dentro da pasta de dados
const baseFile = () => baseFileOverride || path.join(dataDir, '.catalogo-padrao.json');
function setBaseCatalogFile(file) { baseFileOverride = file || ''; baseCache = null; }
const BASE_SOURCES = { open5e: 'Open5e', dnd5eapi: 'D&D 5e API (português)', 'dnd-data': 'D&D (dnd-data)', legado: 'D&D 5e API (antiga)' };
const BASE_MAX = 40000;
// id curto e estável: srd-<tipo>-<hash da fonte + chave>
function hash32(str, seed) { let h = seed >>> 0; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
const BASE_KIND = { item: 'it', ability: 'hb', race: 'rc', background: 'bg', class: 'cl', language: 'lg', proficiency: 'pf', origin: 'or' };
const baseId = (kind, key) => `srd-${BASE_KIND[kind] || 'x'}-${hash32(key, 2166136261)}${hash32(key, 374761393)}`.slice(0, 40);
function cleanBaseCatalog(data) {
  data = data || {};
  const lists = data.lists || {};
  const out = {};
  for (const kind of ['item', 'ability', ...Object.keys(SHEET_DEFAULTS.TRAITS)]) {
    const seen = new Set();
    out[kind] = (Array.isArray(lists[kind]) ? lists[kind] : []).slice(0, BASE_MAX).map((e, i) => {
      if (!e || typeof e !== 'object') return null;
      const fonte = BASE_SOURCES[e.fonte] ? e.fonte : 'legado';
      const id = typeof e.id === 'string' && /^srd-[a-z0-9-]{1,36}$/.test(e.id) ? e.id : baseId(kind, `${fonte}|${e.api || e.name}|${e.book || ''}`);
      const c = kind === 'item' || kind === 'ability' ? cleanEntry({ ...e, id }, i, kind, false) : cleanTrait({ ...e, id }, i, kind);
      if (!c || seen.has(id)) return null;
      seen.add(id);
      const x = { ...c, id, desc: txt(e.desc, 12000), book: txt(e.book, 60), fonte, shared: true, builtin: true };
      const meta = cleanBaseMeta(e.meta);
      if (meta) x.meta = meta;
      if (e.magic) x.magic = true;
      return x;
    }).filter(Boolean);
  }
  // fontes: { open5e: { fetchedAt, count } }; arquivo antigo (uma fonte só) vira "legado"
  const sources = {};
  const src = data.sources && typeof data.sources === 'object' ? data.sources : data.fetchedAt ? { legado: { fetchedAt: data.fetchedAt } } : {};
  for (const [k, v] of Object.entries(src)) if (BASE_SOURCES[k] && v) sources[k] = { label: BASE_SOURCES[k], fetchedAt: txt(v.fetchedAt, 40), count: Object.values(out).reduce((n, l) => n + l.filter((e) => e.fonte === k).length, 0) };
  return { sources, lists: out };
}
// dados para os filtros avançados (escola e classes da magia, raridade, subclasse de…)
function cleanBaseMeta(m) {
  if (!m || typeof m !== 'object') return null;
  const out = {};
  const t = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : '');
  if (Number.isInteger(m.level) && m.level >= 0 && m.level <= 9) out.level = m.level;
  if (t(m.school, 30)) out.school = t(m.school, 30);
  if (Array.isArray(m.classes)) { const c = [...new Set(m.classes.map((x) => t(x, 40)).filter(Boolean))].slice(0, 20); if (c.length) out.classes = c; }
  if (Number.isInteger(m.rarity) && m.rarity >= 0 && m.rarity <= 6) out.rarity = m.rarity;
  if (t(m.parent, 60)) out.parent = t(m.parent, 60);
  if (t(m.caster, 20)) out.caster = t(m.caster, 20);
  for (const k of ['conc', 'ritual', 'attune', 'magic', 'sub']) if (m[k] === true) out[k] = true;
  return Object.keys(out).length ? out : null;
}
const EMPTY_BASE = () => ({ sources: {}, lists: {} });
function getBaseCatalog() {
  const f = baseFile();
  let mtime = 0;
  try { mtime = fs.statSync(f).mtimeMs; } catch { return EMPTY_BASE(); }
  if (baseCache && baseCache.mtime === mtime) return baseCache.data;
  let data;
  try { data = cleanBaseCatalog(JSON.parse(fs.readFileSync(f, 'utf8'))); } catch { data = EMPTY_BASE(); }
  baseCache = { mtime, data };
  return data;
}
function writeBase(data) {
  const clean = cleanBaseCatalog(data);
  fs.mkdirSync(path.dirname(baseFile()), { recursive: true });
  const tmp = baseFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(clean));
  fs.renameSync(tmp, baseFile());
  baseCache = null;
  return clean;
}
// troca só as entradas de uma fonte (as das outras fontes ficam)
function saveBaseSource(fonte, data) {
  if (!BASE_SOURCES[fonte] || fonte === 'legado') throw new Error('Fonte desconhecida.');
  const cur = getBaseCatalog();
  const lists = {};
  const kinds = new Set([...Object.keys(cur.lists), ...Object.keys((data && data.lists) || {})]);
  for (const k of kinds) lists[k] = [...(cur.lists[k] || []).filter((e) => e.fonte !== fonte), ...(((data && data.lists) || {})[k] || []).map((e) => ({ ...e, id: undefined, fonte }))];
  return writeBase({ sources: { ...cur.sources, [fonte]: { fetchedAt: (data && data.fetchedAt) || new Date().toISOString() } }, lists });
}
function removeBaseSource(fonte) {
  const cur = getBaseCatalog();
  const lists = {};
  for (const [k, l] of Object.entries(cur.lists)) lists[k] = l.filter((e) => e.fonte !== fonte);
  const sources = { ...cur.sources }; delete sources[fonte];
  return writeBase({ sources, lists });
}
// compatibilidade: gravar uma lista inteira (vira a fonte "open5e")
const saveBaseCatalog = (data) => saveBaseSource('open5e', data);

// raça, antecedente, classe, língua, proficiência ou origem do catálogo da campanha
function cleanTrait(e, i, kind) {
  e = e || {};
  const name = String(e.name || '').trim().slice(0, 60);
  if (!name) return null;
  const T = SHEET_DEFAULTS.TRAITS[kind];
  const out = {
    id: cleanId(e.id, `${T.prefix}-${i + 1}`), name, tag: txt(e.tag, 30).trim(), details: txt(e.details, 160), desc: txt(e.desc, 5000),
    icon: ENTRY_ICONS.valid(e.icon) ? e.icon : '',
    shared: e.shared !== false, // características ficam visíveis aos jogadores, salvo se o mestre esconder
  };
  if (kind === 'class') out.hitDie = /^d\d{1,3}$/.test(String(e.hitDie || '')) ? String(e.hitDie) : '';
  return out;
}
const PLAYER_ID = /^[0-9a-f-]{36}$/;
function cleanCharacter(c, i) {
  c = c || {};
  const name = String(c.name || '').trim().slice(0, 40);
  if (!name) return null;
  const num = (v) => Math.round(clamp(v, -99999, 99999, 0));
  const attrs = {}, res = {}, fields = {}, skills = {}, saves = {};
  for (const [k, v] of Object.entries(c.attrs && typeof c.attrs === 'object' ? c.attrs : {}).slice(0, 60)) if (SHEET_KEY.test(k)) attrs[k] = num(v);
  for (const [k, v] of Object.entries(c.res && typeof c.res === 'object' ? c.res : {}).slice(0, 24)) if (SHEET_KEY.test(k) && v && typeof v === 'object') res[k] = { cur: num(v.cur), max: num(v.max) };
  for (const [k, v] of Object.entries(c.skills && typeof c.skills === 'object' ? c.skills : {}).slice(0, 120)) if (SHEET_KEY.test(k)) skills[k] = Math.round(clamp(v, 0, 2, 0));
  for (const [k, v] of Object.entries(c.saves && typeof c.saves === 'object' ? c.saves : {}).slice(0, 60)) if (SHEET_KEY.test(k)) saves[k] = Math.round(clamp(v, 0, 2, 0));
  for (const [k, v] of Object.entries(c.fields && typeof c.fields === 'object' ? c.fields : {}).slice(0, 80)) if (SHEET_KEY.test(k)) fields[k] = typeof v === 'number' ? num(v) : txt(v, 2000);
  return {
    id: cleanId(c.id, `ficha-${i + 1}`),
    name, subtitle: txt(c.subtitle, 60).trim(),
    kind: c.kind === 'npc' ? 'npc' : 'pc',
    // categoria do NPC na aba Tokens: '' (NPC) ou 'monstro'
    cat: c.kind === 'npc' && c.cat === 'monstro' ? 'monstro' : '',
    color: isColor(c.color) ? c.color : '#5ab4ff',
    // jogadores que podem escolher esta ficha ao entrar na mesa (ids das contas)
    players: [...new Set((Array.isArray(c.players) ? c.players : []).filter((p) => typeof p === 'string' && PLAYER_ID.test(p)))].slice(0, 50),
    attrs, res, fields, skills, saves,
    portrait: typeof c.portrait === 'string' && c.portrait.length <= 120 && !/[\\/]/.test(c.portrait) ? c.portrait : '',
    items: uniqueIds((Array.isArray(c.items) ? c.items : []).slice(0, 300).map((e, k) => cleanEntry(e, k, 'item', true)).filter(Boolean)),
    abilities: uniqueIds((Array.isArray(c.abilities) ? c.abilities : []).slice(0, 300).map((e, k) => cleanEntry(e, k, 'ability', true)).filter(Boolean)),
    notes: txt(c.notes, 20000),
    conditions: [...new Set((Array.isArray(c.conditions) ? c.conditions : []).map((x) => oneLine(x, 30).trim()).filter(Boolean))].slice(0, 30),
    gmNotes: txt(c.gmNotes, 20000), // só o mestre vê
    rev: Math.round(clamp(c.rev, 0, 1e12, 0)), // revisão: sobe a cada gravação
  };
}
const COMP_LISTS = { character: 'characters', item: 'items', ability: 'abilities', ...Object.fromEntries(Object.entries(SHEET_DEFAULTS.TRAITS).map(([k, T]) => [k, T.list])) };
function cleanComp(kind, obj, i) {
  if (kind === 'character') return cleanCharacter(obj, i);
  if (SHEET_DEFAULTS.TRAITS[kind]) return cleanTrait(obj, i, kind);
  return cleanEntry(obj, i, kind, false);
}
const COMP_MAX = { characters: 300, items: 1000, abilities: 1000, ...Object.fromEntries(Object.values(SHEET_DEFAULTS.TRAITS).map((T) => [T.list, 500])) };
// grava (cria ou substitui) uma ficha, item ou habilidade; devolve a versão limpa
function saveComp(id, kind, obj) {
  const key = COMP_LISTS[kind];
  if (!key) throw new Error('Tipo inválido.');
  const w = getWorld(id);
  if (!w) throw new Error('Campanha não encontrada.');
  const list = w[key];
  const clean = cleanComp(kind, obj, list.length);
  if (!clean) throw new Error('Dê um nome.');
  const i = list.findIndex((x) => x.id === clean.id);
  if (kind === 'character') clean.rev = (i >= 0 ? list[i].rev || 0 : 0) + 1;
  if (i >= 0) list[i] = clean;
  else {
    if (list.length >= COMP_MAX[key]) throw new Error('Limite atingido.');
    list.push(clean);
  }
  saveWorld(w);
  return clean;
}
function deleteComp(id, kind, objId) {
  const key = COMP_LISTS[kind];
  if (!key) throw new Error('Tipo inválido.');
  const w = getWorld(id);
  if (!w) throw new Error('Campanha não encontrada.');
  w[key] = w[key].filter((x) => x.id !== objId);
  saveWorld(w);
  return true;
}
function saveSheet(id, sheet) {
  const w = getWorld(id);
  if (!w) throw new Error('Campanha não encontrada.');
  w.sheet = cleanSheet(sheet, w.system);
  saveWorld(w);
  return w.sheet;
}
// jogadores cadastrados (sem as credenciais)
const listPlayers = (id) => getPlayers(id).map((p) => ({ id: p.id, name: p.name, claimed: !!p.tokenHash }));

/* ---------- Ativos: imagens da campanha (mapas, sobreposições...) em <campanha>/assets ---------- */
const MAX_ASSET_BYTES = 40 * 1024 * 1024;
const assetsDir = (id) => path.join(worldDir(id), 'assets');
function listAssets(id) {
  if (!getWorld(id)) throw new Error('Campanha não encontrada.');
  const dir = assetsDir(id);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(isAssetName).map((file) => {
    const st = fs.statSync(path.join(dir, file));
    return { file, size: st.size, added: st.mtime.toISOString(), kind: isAudioAsset(file) ? 'audio' : 'image' };
  }).sort((a, b) => b.added.localeCompare(a.added));
}
// Guarda uma imagem ou um som enviado (dataURL) com um nome seguro e único
function addAsset(id, { name, data } = {}) {
  if (!getWorld(id)) throw new Error('Campanha não encontrada.');
  const m = /^data:((?:image|audio)\/[a-z0-9.+-]+);base64,(.+)$/i.exec(String(data || ''));
  if (!m) throw new Error('Arquivo inválido.');
  const type = m[1].toLowerCase();
  const ext = IMAGE_TYPES[type] || AUDIO_TYPES[type];
  if (!ext) throw new Error('Use imagens PNG, JPG, WEBP ou GIF, ou sons MP3, OGG, WAV ou M4A.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_ASSET_BYTES) throw new Error('Arquivo muito grande (máximo 40 MB).');
  const dir = assetsDir(id);
  fs.mkdirSync(dir, { recursive: true });
  const base = slugify(String(name || 'imagem').replace(/\.[a-z0-9]+$/i, '')).slice(0, 60) || 'imagem';
  let file = `${base}.${ext}`;
  for (let n = 2; fs.existsSync(path.join(dir, file)); n++) file = `${base}-${n}.${ext}`;
  fs.writeFileSync(path.join(dir, file), buf);
  return { file, size: buf.length, added: new Date().toISOString(), kind: AUDIO_TYPES[type] ? 'audio' : 'image' };
}
// Remove uma imagem (vai para a Lixeira). Recusa se alguma cena ainda usa.
function deleteAsset(id, file) {
  const w = getWorld(id);
  if (!w) throw new Error('Campanha não encontrada.');
  if (!isAssetName(file)) throw new Error('Arquivo inválido.');
  const used = assetRefs.assetUsers(w, file);
  if (used.length) throw new Error(`Esse arquivo está em uso em: ${used.join(', ')}.`);
  const full = path.join(assetsDir(id), file);
  if (!fs.existsSync(full)) return true;
  const trash = path.join(path.dirname(dataDir), 'Lixeira', 'ativos');
  fs.mkdirSync(trash, { recursive: true });
  fs.renameSync(full, path.join(trash, `${id}_${Date.now()}_${file}`));
  return true;
}
function assetPath(id, file) {
  if (!isAssetName(file) || !/^[a-z0-9-]+$/.test(String(id))) return null;
  const full = path.join(assetsDir(id), file);
  return fs.existsSync(full) ? full : null;
}

// "Excluir" move a pasta para Hidro VTT\Lixeira, para dar para recuperar.
function deleteWorld(id) {
  const dir = worldDir(id);
  if (!fs.existsSync(dir)) throw new Error('Campanha não encontrada.');
  const trash = path.join(path.dirname(dataDir), 'Lixeira');
  fs.mkdirSync(trash, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.renameSync(dir, path.join(trash, `${id}_${stamp}`));
  return true;
}

// Tudo o que a página de edição precisa, com as imagens/fonte como dataURL
const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' };
function toDataUrl(full) {
  const ext = path.extname(full).slice(1).toLowerCase();
  return `data:${MIME[ext] || 'application/octet-stream'};base64,${fs.readFileSync(full).toString('base64')}`;
}
function getWorldForEdit(id) {
  const w = getWorld(id);
  if (!w) throw new Error('Campanha não encontrada.');
  const media = (kind, i) => {
    const f = mediaPath(w, kind, i);
    return f ? toDataUrl(f) : null;
  };
  const fontFile = mediaPath(w, 'font');
  return {
    id: w.id,
    name: w.name,
    system: w.system,
    blocks: w.blocks.map((b, i) => (b.type === 'image' ? { type: 'image', data: media('desc', i), caption: b.caption || '' } : { ...b }))
      .filter((b) => b.type !== 'image' || b.data),
    cover: media('cover'),
    background: media('background'),
    font: fontFile ? { name: w.playerPage.customFont.name || path.basename(fontFile), data: toDataUrl(fontFile) } : null,
    playerPage: { theme: w.playerPage.theme, layout: w.playerPage.layout, show: w.playerPage.show },
  };
}

function touchWorld(id) {
  const w = getWorld(id);
  if (!w) return null;
  w.lastPlayed = new Date().toISOString();
  return saveWorld(w);
}

// Caminho de um arquivo de mídia da campanha, ou null.
// kind: 'cover' | 'background' | 'font' | 'desc' (com index do bloco)
function mediaPath(world, kind, index) {
  const p = world.playerPage;
  let file = null;
  if (kind === 'cover') file = world.cover;
  else if (kind === 'background') file = p.background;
  else if (kind === 'font') file = p.customFont && p.customFont.file;
  else if (kind === 'desc') {
    const b = world.blocks[Number(index)];
    file = b && b.type === 'image' ? b.file : null;
  }
  if (!file || !/^[a-z0-9-]+\.[a-z0-9]+$/.test(file)) return null;
  const full = path.join(worldDir(world.id), file);
  return fs.existsSync(full) ? full : null;
}

module.exports = { getBaseCatalog, saveBaseCatalog, saveBaseSource, removeBaseSource, setBaseCatalogFile, cleanBaseCatalog, registerPlayer, claimPlayer, removePlayer, saveComp, deleteComp, saveSheet, listPlayers, cleanCharacter, cleanSheet, cleanTemplate, cleanDrawing, saveTable, saveScene, getPlayers, addPlayer, cleanScene, listAssets, addAsset, deleteAsset, assetPath, setDataDir, listWorlds, getWorld, getWorldForEdit, createWorld, updateWorld, deleteWorld, touchWorld, mediaPath, dataDirPath: () => dataDir, FONTS, DEFAULT_PAGE, CUSTOM_FONT };
