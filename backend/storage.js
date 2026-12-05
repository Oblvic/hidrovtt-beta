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
const isAssetName = (f) => typeof f === 'string' && /^[a-z0-9][a-z0-9-]{0,80}\.(png|jpg|webp|gif)$/.test(f);
function cleanLayer(l, i) {
  l = l || {};
  if (!isAssetName(l.asset)) return null;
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

// Token no mapa. owner = id do personagem, ou "p:<nome do jogador>", ou vazio (NPC do mestre)
function cleanToken(t, i) {
  t = t || {};
  return {
    id: (typeof t.id === "string" && /^[a-z0-9-]{1,40}$/.test(t.id)) ? t.id : `token-${i + 1}`,
    owner: String(t.owner || '').slice(0, 64),
    name: String(t.name || 'Token').trim().slice(0, 30) || 'Token',
    color: isColor(t.color) ? t.color : null,
    x: clamp(t.x, -100000, 100000, 0), y: clamp(t.y, -100000, 100000, 0),
    size: clamp(t.size, 0.5, 6, 1),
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
  };
}
function cleanTable(t = {}) {
  let scenes = (Array.isArray(t.scenes) ? t.scenes : []).slice(0, 50).map(cleanScene);
  // ids únicos
  const seen = new Set();
  scenes.forEach((sc, i) => { while (seen.has(sc.id)) sc.id = `${sc.id}-${i}`; seen.add(sc.id); });
  // a mesa pode começar sem nenhuma cena; o mestre cria quando quiser
  const activeScene = scenes.some((sc) => sc.id === t.activeScene) ? t.activeScene : scenes.length ? scenes[0].id : null;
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
    w.characters = Array.isArray(w.characters) ? w.characters : [];
    w.cover = w.cover || null;
    if (!Array.isArray(w.blocks)) w.blocks = w.description ? [{ type: 'text', text: w.description }] : [];
    Object.assign(w, cleanTable(w));
    return w;
  } catch {
    return null;
  }
}

function saveWorld(world) {
  const dir = worldDir(world.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'world.json'), JSON.stringify(world, null, 2), 'utf8');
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

/* ---------- Ativos: imagens da campanha (mapas, sobreposições...) em <campanha>/assets ---------- */
const MAX_ASSET_BYTES = 40 * 1024 * 1024;
const assetsDir = (id) => path.join(worldDir(id), 'assets');
function listAssets(id) {
  if (!getWorld(id)) throw new Error('Campanha não encontrada.');
  const dir = assetsDir(id);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(isAssetName).map((file) => {
    const st = fs.statSync(path.join(dir, file));
    return { file, size: st.size, added: st.mtime.toISOString() };
  }).sort((a, b) => b.added.localeCompare(a.added));
}
// Guarda uma imagem enviada (dataURL) com um nome seguro e único
function addAsset(id, { name, data } = {}) {
  if (!getWorld(id)) throw new Error('Campanha não encontrada.');
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(String(data || ''));
  if (!m) throw new Error('Imagem inválida.');
  const ext = IMAGE_TYPES[m[1].toLowerCase()];
  if (!ext) throw new Error('Use imagens PNG, JPG, WEBP ou GIF.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_ASSET_BYTES) throw new Error('Imagem muito grande (máximo 40 MB).');
  const dir = assetsDir(id);
  fs.mkdirSync(dir, { recursive: true });
  const base = slugify(String(name || 'imagem').replace(/\.[a-z0-9]+$/i, '')).slice(0, 60) || 'imagem';
  let file = `${base}.${ext}`;
  for (let n = 2; fs.existsSync(path.join(dir, file)); n++) file = `${base}-${n}.${ext}`;
  fs.writeFileSync(path.join(dir, file), buf);
  return { file, size: buf.length, added: new Date().toISOString() };
}
// Remove uma imagem (vai para a Lixeira). Recusa se alguma cena ainda usa.
function deleteAsset(id, file) {
  const w = getWorld(id);
  if (!w) throw new Error('Campanha não encontrada.');
  if (!isAssetName(file)) throw new Error('Arquivo inválido.');
  const used = (w.scenes || []).filter((sc) => (sc.layers || []).some((l) => l.asset === file)).map((sc) => sc.name);
  if (used.length) throw new Error(`Essa imagem está em uso em: ${used.join(', ')}.`);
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

module.exports = { saveTable, cleanScene, listAssets, addAsset, deleteAsset, assetPath, setDataDir, listWorlds, getWorld, getWorldForEdit, createWorld, updateWorld, deleteWorld, touchWorld, mediaPath, dataDirPath: () => dataDir, FONTS, DEFAULT_PAGE, CUSTOM_FONT };
