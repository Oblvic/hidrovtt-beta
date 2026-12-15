// Mesa do mestre (estilo Foundry). Abre direto no app, SEM servidor: o mestre
// prepara as cenas sozinho e só abre para os jogadores pelo botão de energia.
// Quando está aberta, esta página se conecta ao próprio servidor como "Mestre".
const api = window.hidro || createMockApi();
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (e) => String((e && e.message) || e).replace(/^.*?Error: /, '');
const GM_COLOR = '#e8b84a';
const ICON = {
  select: '<svg viewBox="0 0 24 24"><path d="M5 3l14 8-6 2-3 6z"/></svg>',
  pan: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>',
  ruler: '<svg viewBox="0 0 24 24"><path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/></svg>',
  ping: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" opacity=".6"/></svg>',
  zin: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M11 8v6M8 11h6"/></svg>',
  zout: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M8 11h6"/></svg>',
  fit: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>',
  live: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>',
  ...window.HidroAnnotIcons,
};

const campaignId = new URLSearchParams(location.search).get('id');
let table = null;        // { id, name, system, scenes, activeScene, hotbar }
let viewId = null;       // cena aberta (o que o mestre está vendo)
let status = { running: false };
let socket = null;
let players = [];

/* ================= Dicas e notificações ================= */
function note(msg) {
  const n = document.createElement('div');
  n.className = 'note'; n.textContent = msg;
  $('#notes').appendChild(n);
  setTimeout(() => n.remove(), 2700);
}
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest('[data-tip]');
  const tip = $('#tip');
  if (!el || (typeof hotbar !== 'undefined' && hotbar.isDragging())) return (tip.hidden = true);
  tip.textContent = el.dataset.tip;
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const t = tip.getBoundingClientRect();
  const side = el.closest('.tools');
  let left = side ? r.right + 10 : Math.min(innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2));
  let top = side ? r.top + r.height / 2 - t.height / 2 : r.bottom + 8;
  if (top + t.height > innerHeight - 8) top = r.top - t.height - 8; // perto do rodapé, mostra acima
  tip.style.left = left + 'px'; tip.style.top = top + 'px';
});
document.addEventListener('mousedown', () => ($('#tip').hidden = true));

/* ================= Mapa (centralizado na tela) ================= */
// Margens iguais dos dois lados: o centro da cena cai no centro da janela.
// Com o painel de ferramentas aberto, a direita fica larga demais: aí cada lado tem a sua margem.
// (calculado pelas variáveis do CSS, porque a faixa de ícones anda com transição)
function mapInsets() {
  const css = getComputedStyle(document.body);
  const px = (v) => parseFloat(css.getPropertyValue(v)) || 0;
  const right = 14 + px('--sbw') + px('--sbgap') + px('--tpw') + 44 + 12;
  const left = $('#layers').getBoundingClientRect().right + 12;
  const side = Math.max(left, right);
  const panel = document.body.classList.contains('tp-open');
  return {
    left: panel ? left : side, right: panel ? right : side,
    top: $('#scenebar').getBoundingClientRect().bottom + 12,
    bottom: innerHeight - $('#hotbar').getBoundingClientRect().top + 12,
  };
}
const map = HidroMap.create($('#map'), {
  pingColor: () => GM_COLOR,
  onPing: (x, y) => { if (socket && socket.connected) socket.emit('ping', { x, y }); },
  onZoom: (z) => { const r = $('#zoom-read'); if (r) r.textContent = Math.round(z * 100) + '%'; },
  insets: mapInsets,
  gm: true,
  // edição de camadas (maptools.js)
  assetUrl: (f) => assetUrl(f),
  onLayerChange: (l, final) => mtOnLayerChange(l, final),
  onLayerSelect: (id) => mtOnLayerSelect(id),
  onTriggerDraw: (r) => mtOnTriggerDraw(r),
  onTriggerClick: (id) => mtOnTriggerClick(id),
  // tokens: o mestre move todos; Ctrl atravessa paredes
  canMoveToken: () => true,
  passWalls: (e) => !!(e && e.ctrlKey),
  onTokenMove: (t, from) => tokenMoved(t, from),
  onBlocked: () => note('Uma parede bloqueia o caminho · segure Ctrl para atravessar'),
  onTokenMenu: (t, x, y) => openTokenMenu(t, x, y),
  tokenColor: (t) => t.color || ownerColor(t),
  // objetos, paredes, portas, sons e névoa (maptools.js)
  onObjectChange: (o, final) => { if (final) sceneChanged(); },
  onObjectSelect: (id) => mtOnObjectSelect(id),
  onWallsChange: (w) => mtOnWallsChange(w),
  onOpeningPlace: (w, joined) => mtOnOpeningPlace(w, joined),
  onWallSelect: (id) => mtOnWallSelect(id),
  onDoorClick: (w) => toggleDoor(w),
  onSoundChange: () => { sceneChanged(); mtRenderSounds(); },
  onSoundClick: (snd) => toggleSound(snd),
  onFogRect: (r, show) => mtOnFogRect(r, show),
  onLightPlace: (x, y) => mtOnLightPlace(x, y),
  lightPreview: () => mtLightPreview(),
  onLightClick: (l) => mtToggleLight(l),
  onLightChange: () => { sceneChanged(); mtRenderLights(); },
  onAreaDraw: (r) => mtOnAreaDraw(r),
  onAreaSelect: (id) => mtOnAreaSelect(id),
  onPickPoint: (x, y) => mtOnPickPoint(x, y),
  // moldes de área e desenhos (o mestre edita todos)
  canEditAnnot: () => true,
  onAnnotAdd: (kind, item) => {
    const sc = scene();
    if (!sc) return;
    const key = kind === 'template' ? 'templates' : 'drawings';
    sc[key] = sc[key] || [];
    let n = sc[key].length + 1;
    const prefix = kind === 'template' ? 'molde' : 'desenho';
    while (sc[key].some((x) => x.id === `${prefix}-${n}`)) n++;
    sc[key].push({ ...item, id: `${prefix}-${n}`, owner: '' });
    map.refresh(); sceneChanged();
  },
  onAnnotDelete: (kind, id) => {
    const sc = scene();
    const key = kind === 'template' ? 'templates' : 'drawings';
    if (!sc) return;
    sc[key] = (sc[key] || []).filter((x) => x.id !== id);
    map.refresh(); sceneChanged();
  },
  // seleção múltipla
  onMultiChange: (sum) => renderMultiBar(sum),
  onMultiEdit: () => afterMultiEdit(),
});
const scene = () => table.scenes.find((s) => s.id === viewId);
// a cena aberta mudou no mapa: salva e, se estiver ao vivo, manda para os jogadores
function sceneChanged() {
  save();
  if (scene() && scene().id === table.activeScene) pushActive();
  syncSound();
}
/* ================= Desfazer / refazer (Ctrl+Z / Ctrl+Y) ================= */
// Cada cena guarda fotos das edições do mestre. Uma "rajada" de mudanças seguidas (arrastar, digitar)
// vira um passo só. Não entram: posição dos tokens, névoa já explorada, portas abertas pelos jogadores,
// gatilhos já disparados, sons tocando e os desenhos/moldes dos jogadores (isso é o jogo acontecendo).
const HIST_MAX = 100;
const hist = new Map(); // id da cena → { undo: [], redo: [], base, burst, t }
let restoring = false;
function snapOf(sc) {
  const { tokens, fog, ...rest } = sc;
  return JSON.stringify({ ...rest, fog: fog ? { ...fog, explored: '' } : fog });
}
function histOf(id) {
  if (!hist.has(id)) hist.set(id, { undo: [], redo: [], base: null, burst: false, t: null });
  return hist.get(id);
}
function recordEdit() {
  const sc = table && scene();
  if (!sc || restoring) return;
  const h = histOf(sc.id);
  const cur = snapOf(sc);
  if (h.base == null) { h.base = cur; return; }
  if (cur === h.base) return;
  if (!h.burst) { h.undo.push(h.base); if (h.undo.length > HIST_MAX) h.undo.shift(); h.redo = []; h.burst = true; }
  clearTimeout(h.t);
  const id = sc.id;
  h.t = setTimeout(() => { h.burst = false; const s = table.scenes.find((x) => x.id === id); if (s) h.base = snapOf(s); }, 450);
}
function settle(h, sc) { clearTimeout(h.t); h.burst = false; h.base = snapOf(sc); }
// começa um passo novo: cada clique no mapa e cada comando (duplicar, apagar, colar...) vira um passo próprio
function histBreak() {
  const sc = table && scene();
  if (!sc) return;
  const h = histOf(sc.id);
  if (h.burst) settle(h, sc);
}
$('#map').addEventListener('pointerdown', histBreak, true);
// aplica uma foto guardando o que é do jogo (tokens, névoa explorada, portas, gatilhos usados, sons, anotações dos jogadores)
function applySnap(sc, str) {
  const data = JSON.parse(str);
  const doors = new Map((sc.walls || []).map((w) => [w.id, w]));
  data.walls = (data.walls || []).map((w) => { const cur = doors.get(w.id); return cur ? { ...w, open: cur.open, seen: cur.seen } : w; });
  const trig = new Map((sc.triggers || []).map((t) => [t.id, t]));
  data.triggers = (data.triggers || []).map((t) => { const cur = trig.get(t.id); return cur ? { ...t, used: cur.used, usedBy: cur.usedBy } : t; });
  const snd = new Map((sc.sounds || []).map((s) => [s.id, s]));
  data.sounds = (data.sounds || []).map((s) => { const cur = snd.get(s.id); return cur ? { ...s, playing: cur.playing, at: cur.at } : s; });
  for (const key of ['templates', 'drawings']) data[key] = [...(data[key] || []).filter((x) => !x.owner), ...(sc[key] || []).filter((x) => x.owner)];
  data.tokens = sc.tokens;
  if (data.fog && sc.fog) data.fog.explored = sc.fog.explored;
  for (const k of Object.keys(sc)) delete sc[k];
  Object.assign(sc, data);
}
function stepHistory(back) {
  const sc = scene();
  if (!sc) return;
  const h = histOf(sc.id);
  settle(h, sc);
  const from = back ? h.undo : h.redo, to = back ? h.redo : h.undo;
  if (!from.length) return note(back ? 'Nada para desfazer' : 'Nada para refazer');
  to.push(h.base);
  restoring = true;
  try {
    applySnap(sc, from.pop());
    map.clearMulti();
    HidroVision.explore(sc);
    map.setScene(sc);
    fillConfig(); renderScenes();
    if (typeof mtRenderLights === 'function') mtRenderLights();
    save();
    if (sc.id === table.activeScene) pushActive();
    syncSound();
  } finally { restoring = false; }
  h.base = snapOf(sc);
  note(back ? `Desfeito · ${h.undo.length} ${h.undo.length === 1 ? 'passo' : 'passos'} para trás` : 'Refeito');
}
const undo = () => stepHistory(true);
const redo = () => stepHistory(false);

/* ================= Seleção múltipla, copiar e colar ================= */
// Ferramenta Selecionar: arraste no vazio para pegar vários (objetos, paredes, portas, desenhos, moldes,
// luzes, sons). Shift soma. Arrastar a seleção move tudo. Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D / Del / setas.
let clipboard = null;
let mouseAt = null; // último ponto do mouse sobre o mapa (para colar ali)
$('#map').addEventListener('pointermove', (e) => { mouseAt = { x: e.clientX, y: e.clientY }; });
const MKIND_NAMES = { objects: ['objeto', 'objetos'], walls: ['parede/porta', 'paredes/portas'], drawings: ['desenho', 'desenhos'], templates: ['molde', 'moldes'], lights: ['luz', 'luzes'], sounds: ['som', 'sons'] };
function renderMultiBar(sum) {
  const bar = $('#msel-bar');
  if (!sum) { bar.hidden = true; return; }
  const total = Object.values(sum).reduce((a, b) => a + b, 0);
  bar.innerHTML = `<b>${total} selecionado${total === 1 ? '' : 's'}</b>`
    + Object.entries(sum).filter(([, n]) => n).map(([k, n]) => `<button class="chip" data-drop="${k}" data-tip="Tirar da seleção">${n} ${MKIND_NAMES[k][n === 1 ? 0 : 1]} ×</button>`).join('')
    + `<span class="sep"></span><button data-m="dup" data-tip="Ctrl+D">Duplicar</button><button data-m="copy" data-tip="Ctrl+C (cola com Ctrl+V, até em outra cena)">Copiar</button><button data-m="del" class="danger" data-tip="Delete">Apagar</button><button data-m="none" class="x" data-tip="Esc">✕</button>`;
  bar.hidden = false;
  bar.querySelectorAll('[data-drop]').forEach((b) => (b.onclick = () => map.dropFromMulti(b.dataset.drop)));
  bar.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => multiCmd(b.dataset.m)));
}
function afterMultiEdit() {
  sceneChanged();
  fillConfig();
  if (typeof mtRenderLights === 'function') mtRenderLights();
}
function currentCopy() {
  const multi = map.copyMulti();
  if (multi) return multi;
  const sc = scene();
  const o = sc && map.selectedObject && sc.objects.find((x) => x.id === map.selectedObject);
  return o ? { objects: [JSON.parse(JSON.stringify(o))] } : null;
}
const countItems = (items) => Object.values(items || {}).reduce((n, l) => n + (l ? l.length : 0), 0);
function multiCmd(cmd) {
  const sc = scene();
  if (!sc) return;
  histBreak();
  if (cmd === 'none') return map.clearMulti();
  if (cmd === 'copy' || cmd === 'cut') {
    const items = currentCopy();
    if (!items) return;
    clipboard = items;
    if (cmd === 'cut') { if (map.multiCount) map.deleteMulti(); else deleteSelectedObject(); afterMultiEdit(); }
    return note(`${countItems(items)} ${cmd === 'cut' ? 'recortado(s)' : 'copiado(s)'} · Ctrl+V cola onde está o mouse`);
  }
  if (cmd === 'paste') {
    if (!clipboard) return note('Nada copiado ainda');
    if (tool !== 'select') setTool('select');
    const at = mouseAt ? map.worldAt(mouseAt.x, mouseAt.y) : map.viewCenter();
    map.selectObject(null);
    const n = map.pasteItems(clipboard, { at });
    afterMultiEdit();
    return note(`${n} colado(s)`);
  }
  if (cmd === 'dup') {
    const items = currentCopy();
    if (!items) return;
    map.selectObject(null);
    const n = map.pasteItems(items, { delta: { x: sc.cell, y: sc.cell } });
    afterMultiEdit();
    return note(`${n} duplicado(s)`);
  }
  if (cmd === 'del') {
    const n = map.deleteMulti();
    afterMultiEdit();
    return note(`${n} apagado(s) · Ctrl+Z desfaz`);
  }
}
function deleteSelectedObject() {
  const sc = scene();
  const o = sc && sc.objects.find((x) => x.id === map.selectedObject);
  if (!o) return;
  sc.objects.splice(sc.objects.indexOf(o), 1);
  map.selectObject(null); map.refresh();
}
// antes dos outros atalhos (captura): desfazer/refazer em qualquer ferramenta; seleção na Selecionar
document.addEventListener('keydown', (e) => {
  if (!table || escOpen() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.stopImmediatePropagation(); return e.shiftKey ? redo() : undo(); }
  if (mod && k === 'y') { e.preventDefault(); e.stopImmediatePropagation(); return redo(); }
  if (!scene()) return;
  if (mod && k === 'v') { e.preventDefault(); e.stopImmediatePropagation(); return multiCmd('paste'); }
  if (map.tool !== 'select') return;
  const has = map.multiCount > 0;
  if (mod && k === 'a') { e.preventDefault(); e.stopImmediatePropagation(); map.selectObject(null); return map.selectAll(); }
  if (mod && (k === 'c' || k === 'x') && (has || map.selectedObject)) { e.preventDefault(); e.stopImmediatePropagation(); return multiCmd(k === 'c' ? 'copy' : 'cut'); }
  if (mod && k === 'd' && (has || map.selectedObject)) { e.preventDefault(); e.stopImmediatePropagation(); return multiCmd('dup'); }
  if (!has) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); return multiCmd('del'); }
  const c = scene().cell, step = e.shiftKey ? 1 : c / 2;
  const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (mv) { e.preventDefault(); e.stopImmediatePropagation(); map.nudgeMulti(mv[0], mv[1]); afterMultiEdit(); }
}, true);

// cor do token: a do jogador dono, se estiver na mesa
function ownerColor(t) {
  const p = t.owner && players.find((q) => HidroIdentity.ownerOf(q) === t.owner);
  return p ? p.color : null;
}

/* ================= Áreas de gatilho ================= */
// Mesa aberta e cena ao vivo: o servidor move o token e dispara os gatilhos (e devolve a cena com 'gm:scene').
// Mesa fechada (ou outra cena): os gatilhos disparam aqui mesmo, e o resultado aparece para o mestre.
function tokenMoved(t, from) {
  const sc = scene();
  if (socket && socket.connected && isOnline() && sc && sc.id === table.activeScene) {
    socket.emit('token:move', { id: t.id, x: t.x, y: t.y }, (res) => { if (res && !res.ok && res.error) note(res.error); });
    syncSound();
    return;
  }
  const fired = HidroTriggers.onMove(sc, t, from, t, { gm: true });
  for (const trig of fired) runTriggerHere(trig, t);
  sceneChanged();
}
function runTriggerHere(trig, token) {
  const sc = scene();
  const res = HidroTriggers.run(sc, trig, { actor: { gm: true }, token });
  showEffects(res.effects, trig.name);
  map.refresh();
  if (typeof mtRenderTriggers === 'function') mtRenderTriggers();
  note(`Gatilho "${trig.name}" disparou`);
  return res;
}
function showEffects(effects, from) {
  for (const e of effects) {
    if (e.type === 'chat') addMessage({ system: true, text: e.text });
    else HidroReveal.show({ ...e, from }, { asset: (f) => assetUrl(f), viewer: 'Mestre', gm: true, onError: (m) => note('Cartão: ' + m) });
  }
}

/* ================= Portas e sons ================= */
function toggleDoor(w) {
  w.open = !w.open;
  HidroVision.explore(scene());
  map.refresh();
  sceneChanged();
  if (typeof mtRenderDoors === 'function') { mtRenderDoors(); mtRenderWallProps(); }
}
function toggleSound(snd) {
  snd.playing = !snd.playing;
  if (snd.playing) snd.at = Date.now();
  map.refresh();
  sceneChanged();
  mtRenderSounds();
  note(`${snd.name}: ${snd.playing ? 'tocando' : 'parado'}`);
}
// o mestre ouve os sons da cena ao vivo (a que os jogadores estão vendo)
const sound = HidroSound.create({ url: (f) => assetUrl(f) });
try { sound.setMuted(localStorage.getItem('hidro.gmMuted') === '1'); } catch {}
function syncSound() {
  if (!table) return;
  sound.update(table.scenes.find((s) => s.id === table.activeScene) || null, null);
}
const isOnline = () => status.running && status.world && status.world.id === campaignId;

/* ================= Salvar ================= */
let saveTimer;
let dirty = false;
let saving = null;
function save() {
  recordEdit();
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => flushSave().catch((e) => note('Não consegui salvar: ' + clean(e))), 350);
}
async function flushSave() {
  clearTimeout(saveTimer);
  if (saving) { await saving; if (dirty) return flushSave(); return; }
  if (!dirty || !table) return;
  dirty = false;
  saving = api.table.save(campaignId, { scenes: table.scenes, activeScene: table.activeScene, startScene: table.startScene, hotbar: table.hotbar });
  try { await saving; }
  catch (e) { dirty = true; throw e; }
  finally { saving = null; }
  if (dirty) return flushSave();
}
async function leaveTable(url) {
  try { await flushSave(); location.href = url; }
  catch (e) { note('Não consegui salvar. A mesa continua aberta: ' + clean(e)); }
}
if (api.beforeClose) api.beforeClose(flushSave);
function pushActive() {
  if (!socket || !socket.connected) return;
  const sc = table.scenes.find((s) => s.id === table.activeScene);
  socket.emit('scene:set', sc || null);
}

/* ================= Ferramentas: ícones redondos + barra de subferramentas ================= */
const LAYERS = {
  select: [
    { tool: 'select', tip: 'Selecionar (S) · arraste no vazio para selecionar vários · Shift soma', icon: 'select' },
    { tool: 'pan', tip: 'Mover o mapa (M) · ou segure Espaço', icon: 'pan' },
  ],
  // Medição: régua + moldes de área
  measure: [{ tool: 'ruler', tip: 'Régua (R) · segurando o clique, Ctrl fixa o trecho e começa outro · Shift = livre', icon: 'ruler' }, ...HidroAnnotUI.templateItems()],
  // Anotação: marcar + desenhar e escrever
  annot: [{ tool: 'ping', tip: 'Marcar no mapa (P) · ou Alt + clique', icon: 'ping' }, ...HidroAnnotUI.drawItems(true)],
  view: [
    { act: 'zin', tip: 'Aproximar (+)', icon: 'zin' }, { act: 'zout', tip: 'Afastar (−)', icon: 'zout' },
    { act: 'fit', tip: 'Centralizar a cena (F)', icon: 'fit' }, { act: 'grid', tip: 'Mostrar/ocultar grade (G)', icon: 'grid' },
  ],
};
const TOOL_LAYER = { select: 'select', pan: 'select', ruler: 'measure', ping: 'annot', ...HidroAnnotUI.TOOL_LAYER };
let tool = 'select';
let flyLayer = null; // categoria com a barra aberta

function renderFlyout() {
  const fly = $('#flyout');
  if (!flyLayer) { fly.hidden = true; return; }
  fly.innerHTML = LAYERS[flyLayer].map((it) => it.html ? it.html() : it.tool
    ? `<button class="sub${tool === it.tool ? ' active' : ''}" data-tool="${it.tool}" data-tip="${esc(it.tip)}">${ICON[it.icon]}</button>`
    : `<button class="sub${it.act === 'grid' && scene() && scene().grid ? ' toggle-on' : ''}" data-act="${it.act}" data-tip="${esc(it.tip)}">${ICON[it.icon]}</button>`).join('')
    + (flyLayer === 'view' ? '<span class="vsep"></span><span class="zoom-read" id="zoom-read"></span>' : '');
  HidroAnnotUI.wire(fly, map, () => renderFlyout());
  if ($('#zoom-read')) $('#zoom-read').textContent = Math.round(map.zoom * 100) + '%';
  $$('#flyout [data-tool]').forEach((b) => (b.onclick = () => { setTool(b.dataset.tool); }));
  $$('#flyout [data-act]').forEach((b) => (b.onclick = () => doAct(b.dataset.act)));
  // alinha a barra com o ícone que abriu
  const cat = $(`#layers [data-layer="${flyLayer}"]`);
  const box = $('.tools').getBoundingClientRect();
  const r = cat.getBoundingClientRect();
  fly.hidden = false;
  fly.style.top = r.top - box.top + r.height / 2 - fly.offsetHeight / 2 + 'px';
}
function renderCats() {
  $$('#layers [data-layer]').forEach((b) => b.classList.toggle('active', b.dataset.layer === TOOL_LAYER[tool] || b.dataset.layer === flyLayer));
}
function openFly(l) {
  flyLayer = flyLayer === l ? null : l;
  // ferramentas de um ícone só: um clique já escolhe a ferramenta
  const tools = LAYERS[l].filter((it) => it.tool);
  if (tools.length && TOOL_LAYER[tool] !== l) { tool = HidroAnnotUI.lastTool(l) || tools[0].tool; map.setTool(HidroAnnotUI.apply(tool, map)); }
  renderCats(); renderFlyout();
}
function setTool(t) {
  tool = t;
  HidroAnnotUI.remember(TOOL_LAYER[t], t);
  map.setTool(HidroAnnotUI.apply(t, map));
  renderCats(); renderFlyout();
}
function doAct(a) {
  if (a === 'undo') return undo();
  if (a === 'redo') return redo();
  if (a === 'tpl-clear' || a === 'draw-clear') {
    histBreak();
    const sc = scene();
    const key = a === 'tpl-clear' ? 'templates' : 'drawings';
    if (!sc || !(sc[key] || []).length) return note(a === 'tpl-clear' ? 'Não há moldes nesta cena' : 'Não há desenhos nesta cena');
    sc[key] = [];
    map.refresh(); sceneChanged();
    return note(`${a === 'tpl-clear' ? 'Moldes' : 'Desenhos'} apagados · Ctrl+Z desfaz`);
  }
  if (a === 'zin') map.zoomBy(1.2);
  if (a === 'zout') map.zoomBy(1 / 1.2);
  if (a === 'fit') map.fit();
  if (a === 'grid') {
    const sc = scene();
    if (!sc) return;
    sc.grid = !sc.grid;
    map.setScene(sc); save();
    if (sc.id === table.activeScene) pushActive();
    fillConfig(); renderFlyout();
  }
}
$$('#layers [data-layer]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); openFly(b.dataset.layer); }));
document.addEventListener('mousedown', (e) => {
  if (flyLayer && !e.target.closest('.tools')) { flyLayer = null; renderCats(); renderFlyout(); }
});

/* ================= Guias de cena (topo) ================= */
let tabDrag = null;
function renderScenes() {
  $('#tabs').innerHTML = table.scenes.map((s) => {
    const live = s.id === table.activeScene;
    return `<div class="tab${s.id === viewId ? ' on' : ''}" data-id="${esc(s.id)}" draggable="true">
      ${live ? `<span class="live" data-tip="Ao vivo: os jogadores veem esta cena">${ICON.live}</span>` : `<span class="sw" style="background:${esc(s.bg)}"></span>`}
      <span class="nm">${esc(s.name)}</span>${s.id === table.startScene ? '<span class="star" data-tip="Cena inicial">★</span>' : ''}<span class="dims">${s.cols}×${s.rows}</span>
      ${live ? '' : `<span class="eye" data-tip="Mostrar aos jogadores">${ICON.eye}</span>`}
    </div>`;
  }).join('');
  $$('#tabs .tab').forEach((p) => {
    p.onclick = (e) => {
      if (e.target.closest('.eye')) return activate(p.dataset.id);
      if (p.dataset.id !== viewId) openScene(p.dataset.id);
    };
    p.ondblclick = (e) => { if (!e.target.closest('.eye')) renameTab(p); };
    p.oncontextmenu = (e) => { e.preventDefault(); openCtx(p.dataset.id, e.clientX, e.clientY); };
    // arrastar para reordenar as guias
    p.ondragstart = (e) => { if (p.querySelector('input')) return e.preventDefault(); tabDrag = p.dataset.id; p.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', tabDrag); };
    p.ondragend = () => { tabDrag = null; $$('#tabs .tab').forEach((t) => t.classList.remove('dragging', 'drop-l', 'drop-r')); };
    p.ondragover = (e) => {
      if (!tabDrag || tabDrag === p.dataset.id) return;
      e.preventDefault();
      const r = p.getBoundingClientRect(); const right = e.clientX > r.left + r.width / 2;
      p.classList.toggle('drop-r', right); p.classList.toggle('drop-l', !right);
    };
    p.ondragleave = () => p.classList.remove('drop-l', 'drop-r');
    p.ondrop = (e) => {
      e.preventDefault();
      if (!tabDrag || tabDrag === p.dataset.id) return;
      const right = p.classList.contains('drop-r');
      const from = table.scenes.findIndex((x) => x.id === tabDrag);
      const [moved] = table.scenes.splice(from, 1);
      let to = table.scenes.findIndex((x) => x.id === p.dataset.id) + (right ? 1 : 0);
      table.scenes.splice(to, 0, moved);
      tabDrag = null; save(); renderScenes();
    };
  });
  const empty = !table.scenes.length;
  $('#scenebar').classList.toggle('empty', empty);
  $('#scene-add').dataset.tip = empty ? 'Criar a primeira cena' : 'Nova cena';
  $('#empty-scene').hidden = !empty;
  const on = $('#tabs .tab.on');
  if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (typeof renderSceneList === 'function') renderSceneList();
}
function renameTab(tabEl) {
  const sc = table.scenes.find((s) => s.id === tabEl.dataset.id);
  const nm = tabEl.querySelector('.nm');
  const input = document.createElement('input');
  input.value = sc.name; input.maxLength = 40;
  nm.replaceWith(input);
  input.focus(); input.select();
  let done = false;
  const finish = (ok) => {
    if (done) return; done = true;
    if (ok && input.value.trim()) { sc.name = input.value.trim(); save(); if (sc.id === table.activeScene) pushActive(); }
    renderScenes(); fillConfig();
  };
  input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); };
  input.onblur = () => finish(true);
  input.onclick = (e) => e.stopPropagation();
}
function openScene(id) {
  if (viewId !== id && typeof mtSel !== 'undefined') { mtSel = null; map.select(null); }
  viewId = id;
  renderScenes();
  map.setScene(scene() || null);
  if (scene()) histOf(id).base = snapOf(scene());
  fillConfig();
  renderFlyout();
}
function newSceneId() {
  let n = table.scenes.length + 1;
  while (table.scenes.some((s) => s.id === `cena-${n}`)) n++;
  return n;
}
function addScene() {
  const n = newSceneId();
  const base = scene() || {};
  table.scenes.push({ id: `cena-${n}`, name: `Cena ${n}`, cols: 30, rows: 20, cell: 70, bg: '#6b6e74', grid: true, gridColor: base.gridColor || '#000000', gridOpacity: base.gridOpacity ?? 0.25, gridOffX: 0, gridOffY: 0, gridDist: base.gridDist ?? 1.5, gridUnit: base.gridUnit ?? 'm', layers: [], tokens: [], walls: [], objects: [], sounds: [], fog: { enabled: false, mode: 'radius', explored: '', dims: '30x20@4' } });
  if (!table.activeScene) table.activeScene = `cena-${n}`;
  save(); openScene(`cena-${n}`);
  pushActive();
  note(`Cena ${n} criada`);
}
function activate(id) {
  table.activeScene = id;
  save(); renderScenes(); fillConfig(); pushActive(); syncSound();
  note(`Os jogadores agora veem "${table.scenes.find((s) => s.id === id).name}"`);
}
function duplicate(id) {
  const src = table.scenes.find((s) => s.id === id);
  const n = newSceneId();
  table.scenes.push({ ...JSON.parse(JSON.stringify(src)), id: `cena-${n}`, name: `${src.name} (cópia)`.slice(0, 40) });
  save(); openScene(`cena-${n}`);
}
function removeScene(id) {
  const sc = table.scenes.find((s) => s.id === id);
  if (!confirm(`Excluir a cena "${sc.name}"?`)) return;
  const i = table.scenes.indexOf(sc);
  table.scenes.splice(i, 1);
  if (table.activeScene === sc.id) { table.activeScene = table.scenes.length ? table.scenes[0].id : null; pushActive(); }
  if (table.startScene === sc.id) table.startScene = null;
  save();
  openScene(viewId === id ? (table.scenes[Math.max(0, i - 1)] || {}).id || null : viewId);
}
$('#scene-add').onclick = addScene;
$('#scene-add2').onclick = addScene;
$('#scene-first').onclick = addScene;

// menu do botão direito nas guias
let ctxId = null;
function openCtx(id, x, y) {
  ctxId = id;
  const m = $('#ctx');
  m.querySelector('[data-cmd="activate"]').disabled = id === table.activeScene;
  m.hidden = false;
  m.style.left = Math.min(innerWidth - m.offsetWidth - 8, x) + 'px';
  m.style.top = Math.min(innerHeight - m.offsetHeight - 8, y) + 'px';
}
const closeCtx = () => { $('#ctx').hidden = true; ctxId = null; };
$$('#ctx [data-cmd]').forEach((b) => (b.onclick = () => {
  const id = ctxId; closeCtx();
  const cmd = b.dataset.cmd;
  if (cmd === 'activate') activate(id);
  if (cmd === 'rename') { if (id !== viewId) openScene(id); renameTab($(`#tabs .tab[data-id="${id}"]`)); }
  if (cmd === 'config') { if (id !== viewId) openScene(id); openTab('maptools', true); mtShow('scenes'); }
  if (cmd === 'dup') duplicate(id);
  if (cmd === 'delete') removeScene(id);
}));
document.addEventListener('mousedown', (e) => { if (!$('#ctx').hidden && !e.target.closest('#ctx')) closeCtx(); });

/* ================= Direita: chat fixo + painel de ferramentas que recolhe ================= */
// O chat nunca some. Os ícones à esquerda abrem um painel ao lado dele; "Recolher" fecha só o painel.
// tab = 'chat' (só o chat) ou o nome do painel aberto ('maptools').
let tab = 'chat';
const sbOpen = () => tab !== 'chat';
function setSidebar(open) { openTab(open ? 'maptools' : 'chat', true); }
function openTab(name, keep) {
  // clicar no ícone do painel que já está aberto recolhe o painel
  if (!keep && name === tab) name = 'chat';
  const mid = () => { const i = mapInsets(); return (i.left + innerWidth - i.right) / 2; };
  const before = mid();
  tab = name;
  $$('.rail-btn[data-tab]').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $('#toolpanel').hidden = name === 'chat';
  $$('#toolpanel [data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== name));
  if (name === 'sheets' && typeof fjOpen === 'function') fjOpen();
  document.body.classList.toggle('tp-open', name !== 'chat');
  $('#sb-toggle').hidden = name === 'chat';
  // o mapa desliza junto, para o que estava no centro continuar no centro da área livre
  const delta = mid() - before;
  if (delta) map.panBy(delta);
  mtSync();
  requestAnimationFrame(() => { if (typeof renderFlyout === 'function') renderFlyout(); });
}
$$('.rail-btn[data-tab]').forEach((t) => (t.onclick = () => openTab(t.dataset.tab)));
$('#sb-toggle').onclick = () => openTab('chat', true);

/* ================= Chat: público, privado e só mestre (shared/chatui.js) ================= */
// histórico do chat: abre e fecha pelo botão nas ferramentas da esquerda (fica como o mestre deixou)
let chatLogOpen = false;
try { chatLogOpen = localStorage.getItem('hidro.chatLog') === '1'; } catch {}
function setChatLog(on) {
  chatLogOpen = on;
  document.body.classList.toggle('chat-log-open', on);
  const b = $('#chat-hist');
  if (b) { b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); b.classList.remove('unread'); }
  try { localStorage.setItem('hidro.chatLog', on ? '1' : '0'); } catch {}
  if (on) { const log = $('#log'); log.scrollTop = log.scrollHeight; }
}
setChatLog(chatLogOpen);
$('#chat-hist').onclick = (e) => { e.stopPropagation(); setChatLog(!chatLogOpen); if (chatLogOpen) chat.clearUnread(); };
const chatOpen = () => chatLogOpen;
const chat = HidroChatUI.create({
  gmColor: GM_COLOR,
  isVisible: chatOpen,
  onUnread: (n) => { const b = $('#chat-hist'); if (b) b.classList.toggle('unread', n > 0 && !chatLogOpen); },
  online: () => !!(socket && socket.connected),
  myId: () => socket && socket.id,
  players: () => players,
  emit: (payload) => socket.emit('chat', payload),
  local: () => ({ from: 'Mestre', color: GM_COLOR }),
  assetUrl: (f) => assetUrl(f),
  onAdd: (m) => HidroSheet.onChat(m),
  note,
});
const addMessage = chat.add;

/* ================= Atalhos (1..9, 0) + lixeira (shared/hotbar.js) ================= */
const hotbar = HidroHotbar.create({
  get: () => table.hotbar,
  save,
  note,
  run: (text, h, key) => {
    chat.post(text);
    if (!chatOpen()) note(`${h.name || 'Atalho ' + key} enviado ao chat`);
  },
});

/* ================= Teclado ================= */
// Esc: primeiro fecha o que estiver aberto; se não houver nada, abre/fecha o menu
function closeSomething() {
  let closed = false;
  if (hotbar.closeAll()) closed = true;
  if (!$('#asset-pop').hidden) { $('#asset-pop').hidden = true; closed = true; }
  if (!$('#tok-pop').hidden) { closeTokenMenu(); closed = true; }
  if (!$('#rot-pop').hidden) { closeRotate(); closed = true; }
  if (!closed && mtEscape()) closed = true;
  if (!$('#ctx').hidden) { closeCtx(); closed = true; }
  if (!$('#power-pop').hidden) { $('#power-pop').hidden = true; closed = true; }
  if (flyLayer) { flyLayer = null; renderCats(); renderFlyout(); closed = true; }
  if (!closed && map.multiCount) { map.clearMulti(); closed = true; }
  return closed;
}
const escOpen = () => !$('#esc-menu').hidden;
function toggleEsc(open) {
  $('#esc-menu').hidden = !open;
  $('#tip').hidden = true;
  if (open) $('#esc-settings').focus();
}
$('#esc-menu').addEventListener('mousedown', (e) => { if (e.target.id === 'esc-menu') toggleEsc(false); });
$('#esc-settings').onclick = () => leaveTable('../settings/index.html?back=' + encodeURIComponent(`../table/index.html?id=${campaignId}`));
$('#esc-exit').onclick = () => leaveTable(`../campaigns/index.html?id=${encodeURIComponent(campaignId)}`);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('#lightbox').hidden) { $('#lightbox').hidden = true; return; }
    if (escOpen()) return toggleEsc(false);
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) { e.target.blur(); return; }
    if (!closeSomething()) toggleEsc(true);
    return;
  }
  if (escOpen()) return;
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const i = hotbar.key(e.key);
  if (i >= 0) { e.preventDefault(); return hotbar.run(i); }
  const t = { s: 'select', m: 'pan', r: 'ruler', p: 'ping' }[e.key.toLowerCase()];
  if (t) return setTool(t);
  if (e.key === 'f' || e.key === 'F') map.fit();
  if (e.key === 'g' || e.key === 'G') doAct('grid');
  if (e.key === '+' || e.key === '=') map.zoomBy(1.2);
  if (e.key === '-') map.zoomBy(1 / 1.2);
});

/* ================= Jogadores + ms/fps ================= */
function renderPlayers() {
  const online = isOnline() && socket && socket.connected;
  const list = online ? players : [{ name: 'Você', role: 'Mestre', color: GM_COLOR }];
  $('#players-count').textContent = online ? list.length : '';
  if (chat.mode === 'private') chat.refreshRecipients();
  if (table) map.refresh();
  $('#players').innerHTML = list.map((p) => HidroChatUI.playerItem(p, socket && socket.id)).join('')
    + (online ? '' : '<li class="off">Mesa fechada para jogadores</li>');
}
$('#pl-toggle').onclick = () => $('#players-box').classList.toggle('closed');

// fps: quadros desenhados por segundo
let frames = 0, fpsT = performance.now();
(function tick(now) {
  frames++;
  if (now - fpsT >= 1000) {
    const fps = Math.round((frames * 1000) / (now - fpsT));
    const el = $('#fps');
    el.textContent = fps + ' fps';
    el.className = fps >= 50 ? 'good' : fps >= 30 ? 'mid' : 'bad';
    frames = 0; fpsT = now;
  }
  requestAnimationFrame(tick);
})(performance.now());

// ms: ida e volta até o servidor (só com a mesa aberta)
function measureLatency() {
  const el = $('#ms');
  if (!socket || !socket.connected) { el.textContent = '— ms'; el.className = ''; return; }
  const t = Date.now();
  let answered = false;
  socket.emit('latency', t, () => {
    answered = true;
    const ms = Date.now() - t;
    el.textContent = ms + ' ms';
    el.className = ms < 80 ? 'good' : ms < 200 ? 'mid' : 'bad';
  });
  setTimeout(() => { if (!answered && socket && socket.connected) { el.textContent = '> 2s'; el.className = 'bad'; } }, 2000);
}
setInterval(measureLatency, 2000);

/* ================= Botão de energia: abrir/fechar para jogadores ================= */
async function refreshStatus() {
  const was = isOnline();
  status = await api.host.status();
  const on = isOnline();
  $('#power').classList.toggle('on', on);
  $('#power').dataset.tip = on ? 'Mesa aberta · clique para convidar ou fechar' : status.running ? 'Outra mesa está aberta' : 'Abrir para jogadores';
  if (on && !socket) connect();
  if (!on && socket) { socket.close(); socket = null; players = []; measureLatency(); }
  if (was !== on) renderPlayers();
  if (!$('#power-pop').hidden) renderPower();
}
function connect() {
  if (typeof io === 'undefined') return; // sem o cliente (só no navegador de teste)
  socket = io(`http://localhost:${status.port}`, { transports: ['websocket'] });
  socket.on('connect', () => {
    setTimeout(() => HidroSheet.setOnline());
    socket.emit('player:join', { gmKey: status.gmKey }, (res) => {
      if (!res.ok) return note(res.error);
      // Recupera os movimentos feitos enquanto a janela do mestre estava fechada.
      if (res.scene) {
        const index = table.scenes.findIndex((s) => s.id === res.scene.id);
        if (index >= 0) table.scenes[index] = res.scene;
        else table.scenes.push(res.scene);
        table.activeScene = res.scene.id;
      } else table.activeScene = null;
      openScene(table.activeScene);
      measureLatency();
    });
  });
  socket.on('players', (list) => { players = list; renderPlayers(); refreshStatus(); if (typeof fjOpen === 'function') fjOpen(); });
  // um jogador mudou a ficha dele
  socket.on('gm:character', (c) => fjFromServer(c));
  socket.on('chat', addMessage);
  socket.on('server:error', (data) => note(data.text));
  socket.on('ping', (p) => map.showPing(p.x, p.y, p.color, p.name));
  // um jogador moveu o próprio token (vale para a cena ao vivo)
  socket.on('token', ({ id, x, y }) => {
    const sc = table.scenes.find((s) => s.id === table.activeScene);
    const t = sc && (sc.tokens || []).find((k) => k.id === id);
    if (!t || (t.x === x && t.y === y)) return;
    if (viewId === sc.id) map.moveToken(id, x, y);
    else { t.x = x; t.y = y; HidroVision.explore(sc); }
    save();
  });
  // gatilhos dispararam no servidor: a cena volta já atualizada (portas, luzes, sons, névoa, posições)
  socket.on('gm:scene', (sc) => {
    const i = table.scenes.findIndex((s) => s.id === sc.id);
    if (i < 0) return;
    table.scenes[i] = sc;
    histOf(sc.id).base = snapOf(sc); // mudança de fora (jogador/gatilho): não entra no desfazer
    if (viewId === sc.id) { map.setScene(sc); fillConfig(); }
    syncSound();
  });
  socket.on('trigger', ({ name, by }) => note(`${by} ativou "${name}"`));
  socket.on('reveal', (e) => HidroReveal.show(e, { asset: (f) => assetUrl(f), viewer: 'Mestre', gm: true, onError: (m) => note('Cartão: ' + m) }));
  // um jogador abriu ou fechou uma porta
  socket.on('door', ({ id, open, by }) => {
    const sc = table.scenes.find((s) => s.id === table.activeScene);
    const w = sc && (sc.walls || []).find((k) => k.id === id);
    if (!w || w.open === open) return;
    w.open = open;
    HidroVision.explore(sc);
    if (viewId === sc.id) map.refresh();
    if (typeof mtRenderDoors === 'function') { mtRenderDoors(); mtRenderWallProps(); }
    save();
    note(`${by} ${open ? 'abriu' : 'fechou'} ${w.name || 'uma porta'}`);
  });
  socket.on('disconnect', () => { players = []; renderPlayers(); measureLatency(); HidroSheet.setOnline(); });
}
async function renderPower() {
  const other = status.running && !isOnline();
  $('#pw-off').hidden = status.running;
  $('#pw-other').hidden = !other;
  $('#pw-on').hidden = !isOnline();
  if (other) $('#other-name').textContent = status.world.name;
  if (!status.running) {
    const cfg = api.config ? await api.config.get().catch(() => ({})) : {};
    if (!$('#h-port').value) $('#h-port').value = cfg.port || 30000;
    if (!$('#h-pass').value && cfg.password) $('#h-pass').value = cfg.password;
  }
  if (isOnline()) {
    const n = Math.max(0, players.length - 1); // sem contar o mestre
    $('#pw-count').textContent = `· ${n} ${n === 1 ? 'jogador' : 'jogadores'}`;
    $('#h-addr').innerHTML = status.addresses.length
      ? status.addresses.map((a) => `<li><span class="k">${esc(a.kind)}</span><code>${esc(a.ip)}:${status.port}</code><button class="mini" data-copy="${esc(a.ip)}:${status.port}">Copiar</button></li>`).join('')
      : '<li>Nenhuma rede encontrada. Ligue o Radmin VPN ou o Hamachi.</li>';
    $$('[data-copy]').forEach((b) => (b.onclick = () => { api.copy(b.dataset.copy); note('Endereço copiado'); }));
  }
  placePower();
}
function placePower() {
  const pop = $('#power-pop');
  const r = $('#power').getBoundingClientRect();
  pop.style.left = Math.min(innerWidth - pop.offsetWidth - 12, Math.max(12, r.left + r.width / 2 - 40)) + 'px';
  pop.style.top = r.top - pop.offsetHeight - 12 + 'px';
}
$('#power').onclick = async () => {
  const pop = $('#power-pop');
  if (!pop.hidden) return (pop.hidden = true);
  pop.hidden = false;
  await renderPower();
};
document.addEventListener('mousedown', (e) => {
  if (!$('#power-pop').hidden && !e.target.closest('#power-pop, #power')) $('#power-pop').hidden = true;
});
$('#h-start').onclick = async () => {
  const btn = $('#h-start');
  btn.disabled = true; $('#h-error').hidden = true;
  try {
    await flushSave();
    await api.host.start({ worldId: campaignId, port: Number($('#h-port').value), password: $('#h-pass').value });
    await refreshStatus(); await renderPower();
    note('Mesa aberta para os jogadores');
  } catch (e) { $('#h-error').textContent = clean(e); $('#h-error').hidden = false; placePower(); }
  btn.disabled = false;
};
$('#h-stop').onclick = async () => { await api.host.stop(); await refreshStatus(); $('#power-pop').hidden = true; note('Mesa fechada para os jogadores'); };
$('#h-stop-other').onclick = async () => { await api.host.stop(); await refreshStatus(); await renderPower(); };

/* ================= Token: botão direito abre a configuração ================= */
let tokMenu = null; // token sendo configurado
function openTokenMenu(t, x, y) {
  tokMenu = t;
  const pop = $('#tok-pop');
  $('#tk-title').textContent = t.name;
  $('#tk-dot').style.background = t.color || ownerColor(t) || '#8b97ab';
  $('#tk-name').value = t.name;
  $('#tk-color').value = t.color || ownerColor(t) || '#8b97ab';
  $('#tk-size').value = String(Math.round(t.size || 1));
  // dono: NPC, ou um jogador/personagem que está na mesa agora (ou o dono atual)
  const opts = [['', 'Ninguém (NPC, só o mestre move)']];
  (table.characters || []).forEach((c) => opts.push([c.id, `Personagem: ${c.name}`]));
  players.filter((p) => p.role !== 'Mestre').forEach((p) => { const o = HidroIdentity.ownerOf(p); if (o && !opts.some((x) => x[0] === o)) opts.push([o, `Jogador: ${p.player || p.name}`]); });
  if (t.owner && !opts.some((x) => x[0] === t.owner)) opts.push([t.owner, 'Dono atual (fora da mesa)']);
  $('#tk-owner').innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  $('#tk-owner').value = t.owner || '';
  $('#tk-vision').checked = !!t.vision;
  $('#tk-sight').value = $('#tk-sight-r').value = t.sight || 0;
  $('#tk-dark').value = $('#tk-dark-r').value = t.darkvision || 0;
  $('#tk-light').value = (t.light && t.light.preset) || (t.light ? 'tocha' : '');
  sightLabel();
  $('#tk-sheet').hidden = !fjTokenSheet(t);
  pop.hidden = false;
  pop.style.left = Math.min(innerWidth - pop.offsetWidth - 12, Math.max(12, x + 12)) + 'px';
  pop.style.top = Math.min(innerHeight - pop.offsetHeight - 12, Math.max(12, y - 20)) + 'px';
}
function closeTokenMenu() { $('#tok-pop').hidden = true; tokMenu = null; }
function sightLabel() {
  const v = Number($('#tk-sight').value) || 0;
  const sc = scene();
  $('#v-sight').textContent = sc && sc.fog && sc.fog.mode === 'dynamic' ? 'ignorado na iluminação dinâmica'
    : v ? `${v} ${v === 1 ? 'quadrado' : 'quadrados'}${sc && sc.gridDist ? ` · ${String(Math.round(v * sc.gridDist * 10) / 10).replace('.', ',')} ${sc.gridUnit || ''}` : ''}` : 'sem limite';
  $('#tk-sight').disabled = $('#tk-sight-r').disabled = !$('#tk-vision').checked;
  const d = Number($('#tk-dark').value) || 0;
  const period = sc ? HidroVision.periodOf(sc) : 'day';
  const base = sc ? HidroVision.baseRange(sc) : 0;
  $('#v-dark').textContent = d ? `${d} ${d === 1 ? 'quadrado' : 'quadrados'} ao redor${period !== 'day' && d <= base ? ' (≤ alcance base do período)' : ''}` : 'nenhuma';
  $('#tk-dark').disabled = $('#tk-dark-r').disabled = !$('#tk-vision').checked;
}
function tokEdit(fn) {
  if (!tokMenu) return;
  fn(tokMenu);
  HidroVision.explore(scene());
  map.refresh(); sceneChanged();
  $('#tk-title').textContent = tokMenu.name;
  $('#tk-dot').style.background = tokMenu.color || ownerColor(tokMenu) || '#8b97ab';
}
$('#tk-name').oninput = (e) => tokEdit((t) => (t.name = e.target.value.trim().slice(0, 30) || 'Token'));
$('#tk-color').oninput = (e) => tokEdit((t) => (t.color = e.target.value));
$('#tk-size').onchange = (e) => tokEdit((t) => (t.size = Number(e.target.value) || 1));
$('#tk-owner').onchange = (e) => tokEdit((t) => (t.owner = e.target.value));
$('#tk-vision').onchange = (e) => { tokEdit((t) => (t.vision = e.target.checked)); sightLabel(); };
$('#tk-sight-r').oninput = (e) => { $('#tk-sight').value = e.target.value; sightLabel(); tokEdit((t) => (t.sight = Number(e.target.value) || 0)); };
$('#tk-sight').onchange = (e) => { const v = Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0))); e.target.value = v; $('#tk-sight-r').value = v; sightLabel(); tokEdit((t) => (t.sight = v)); };
$('#tk-dark-r').oninput = (e) => { $('#tk-dark').value = e.target.value; sightLabel(); tokEdit((t) => (t.darkvision = Number(e.target.value) || 0)); };
$('#tk-dark').onchange = (e) => { const v = Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0))); e.target.value = v; $('#tk-dark-r').value = v; sightLabel(); tokEdit((t) => (t.darkvision = v)); };
$('#tk-light').onchange = (e) => tokEdit((t) => {
  const p = HidroVision.LIGHT_PRESETS[e.target.value];
  t.light = p ? { preset: e.target.value, bright: p.bright, dim: p.dim, color: p.color, intensity: p.intensity, anim: p.anim, period: p.period, amp: p.amp, off: p.off } : null;
});
$('#tk-ok').onclick = closeTokenMenu;
$('#tk-sheet').onclick = () => { const id = tokMenu && fjTokenSheet(tokMenu); closeTokenMenu(); if (id) fjOpenSheet(id); };
$('#tk-del').onclick = () => {
  const sc = scene(), t = tokMenu;
  if (!sc || !t) return;
  sc.tokens.splice(sc.tokens.indexOf(t), 1);
  closeTokenMenu();
  map.refresh(); sceneChanged();
  note(`${t.name} removido`);
};
// clicar fora fecha (o mesmo clique direito que abriu o menu, num token, não conta)
document.addEventListener('mousedown', (e) => { if (!$('#tok-pop').hidden && !e.target.closest('#tok-pop, .hm-tok')) closeTokenMenu(); });

/* ================= DEMO (remover depois): token de teste ================= */
// Coloca um token com visão no centro da tela, para ver paredes, portas e névoa funcionando.
const DEMO_COLORS = ['#4c7df0', '#e24b4b', '#4cc76a', '#9b6cf0', '#f08a24', '#2fb5c9'];
$('#demo-token').onclick = () => {
  const sc = scene();
  if (!sc) return note('Crie uma cena primeiro');
  sc.tokens = sc.tokens || [];
  let n = 1;
  while (sc.tokens.some((t) => t.id === `demo-${n}`)) n++;
  const c = sc.cell, ox = sc.gridOffX || 0, oy = sc.gridOffY || 0;
  const p = map.viewCenter();
  const clampTo = (v, max) => Math.min(max - c / 2, Math.max(c / 2, v));
  const x = clampTo(Math.floor((p.x - ox) / c) * c + c / 2 + ox, sc.cols * c);
  const y = clampTo(Math.floor((p.y - oy) / c) * c + c / 2 + oy, sc.rows * c);
  sc.tokens.push({ id: `demo-${n}`, owner: '', name: `Demo ${n}`, color: DEMO_COLORS[(n - 1) % DEMO_COLORS.length], x, y, size: 1, vision: true, sight: 8 });
  HidroVision.explore(sc);
  map.refresh(); sceneChanged();
  if (tool !== 'select') setTool('select');
  note(`Token "Demo ${n}" adicionado · arraste para mover, botão direito para configurar`);
};

/* ================= Início ================= */
// espera o maptools.js (carregado depois deste arquivo)
document.addEventListener('DOMContentLoaded', async () => {
  try { table = await api.table.load(campaignId); }
  catch (e) { document.body.innerHTML = `<p style="padding:40px">Não consegui abrir a campanha: ${esc(clean(e))}</p>`; return; }
  try { localStorage.setItem('hidro.lastCampaign', campaignId); } catch {}
  document.title = `${table.name} · Mesa do Mestre`;
  if (window.HidroCatalogBase) HidroCatalogBase.set(!window.HidroSystems || HidroSystems.completo(table.system) ? table.base : null); // lista Padrão (Open5e e/ou dnd-data)
  hotbar.render();
  table.scenes.forEach((s) => {
    s.layers = s.layers || []; s.tokens = s.tokens || []; s.walls = s.walls || []; s.objects = s.objects || []; s.sounds = s.sounds || [];
    s.fog = s.fog || { enabled: false, mode: 'radius', explored: '', dims: `${s.cols}x${s.rows}@4` };
  });
  table.characters = table.characters || [];
  // cena inicial: é a que abre e a que os jogadores veem quando a mesa começa
  if (table.startScene && table.scenes.some((s) => s.id === table.startScene)) table.activeScene = table.startScene;
  viewId = table.activeScene;
  renderCats();
  openScene(table.activeScene);
  renderPlayers();
  syncSound();
  addMessage({ system: true, text: 'Mesa fechada: só você vê. Use /r 1d20+5 para rolar dados.' });
  // ao entrar: zoom normal e mapa no centro, depois que o layout assentou (painéis abertos mudam a área livre)
  requestAnimationFrame(() => map.home());
  setTimeout(() => map.home(), 250);
  await refreshStatus();
  setInterval(refreshStatus, 3000);
});

/* ================= API de mentira (navegador, sem o app) ================= */
function createMockApi() {
  let t = {
    id: 'teste', name: "A Queda de Vel'Amar", system: 'Tormenta20',
    scenes: [{ id: 'cena-1', name: 'Taverna do Javali', cols: 30, rows: 20, cell: 70, bg: '#6b6e74', grid: true, gridColor: '#000000', gridOpacity: 0.25 },
      { id: 'cena-2', name: 'Estrada', cols: 40, rows: 15, cell: 70, bg: '#5d6a5a', grid: true, gridColor: '#000000', gridOpacity: 0.2 }],
    activeScene: 'cena-1',
    characters: [{ id: 'c1', name: 'Kael', subtitle: 'Paladino', kind: 'pc', color: '#e8b84a', players: ['00000000-0000-4000-8000-000000000001'], attrs: { for: 16, des: 12 }, res: { pv: { cur: 18, max: 22 } }, fields: { classe: 'Paladino', nivel: 3 }, items: [], abilities: [], notes: '' },
      { id: 'c2', name: 'Mira', subtitle: 'Druida', kind: 'pc', color: '#3ddc84', players: [], attrs: {}, res: {}, fields: {}, items: [], abilities: [], notes: '' },
      { id: 'npc-1', name: 'Taverneiro Bruno', subtitle: 'Dono do Javali', kind: 'npc', color: '#b48cff', players: [], attrs: {}, res: {}, fields: {}, items: [], abilities: [], notes: '', gmNotes: 'Sabe do túnel.' }],
    items: [{ id: 'item-1', name: 'Espada longa', tag: 'Arma', details: '1d8 corte', desc: 'Lâmina de aço.', weight: '1,5 kg', value: '15 PO' }, { id: 'item-2', name: 'Poção de cura', tag: 'Consumível', details: 'Cura 2d4+2', desc: '' }],
    abilities: [{ id: 'hab-1', name: 'Golpe divino', tag: 'Classe', cost: '2 PM', details: '+2d8 radiante', desc: 'Ao acertar um ataque corpo a corpo.' }],
    sheet: null,
    races: [{ id: 'raca-1', name: 'Humano', tag: 'Comum', details: '+1 em todos os atributos', icon: '', shared: true }, { id: 'raca-2', name: 'Elfo', tag: 'Comum', details: 'Visão no escuro, transe', icon: '', shared: true }, { id: 'raca-3', name: 'Anão', tag: 'Comum', details: 'Resiliência anã', icon: '', shared: true }],
    backgrounds: [{ id: 'antec-1', name: 'Acólito', details: 'Abrigo dos fiéis', icon: '', shared: true }, { id: 'antec-2', name: 'Soldado', details: 'Patente militar', icon: '', shared: true }],
    classes: [{ id: 'classe-1', name: 'Paladino', details: 'Guerreiro sagrado', hitDie: 'd10', icon: '', shared: true }, { id: 'classe-2', name: 'Mago', details: 'Conjurador arcano', hitDie: 'd6', icon: '', shared: true }, { id: 'classe-3', name: 'Bruxo', details: 'Pacto com um patrono', hitDie: 'd8', icon: '', shared: true }],
    languages: ['Comum', 'Élfico', 'Anão', 'Dracônico', 'Infernal'].map((name, i) => ({ id: 'lingua-' + (i + 1), name, icon: '', shared: true })),
    proficiencies: [['Armaduras leves', 'Armadura'], ['Armaduras médias', 'Armadura'], ['Escudos', 'Armadura'], ['Armas simples', 'Arma'], ['Armas marciais', 'Arma'], ['Ferramentas de ferreiro', 'Ferramenta'], ['Kit de herbalismo', 'Ferramenta']].map(([name, tag], i) => ({ id: 'prof-' + (i + 1), name, tag, icon: '', shared: true })),
    origins: [{ id: 'origem-1', name: 'Alerta', tag: 'Talento de origem', details: '+ proficiência em iniciativa', icon: '', shared: true }],
    hotbar: [{ name: 'Ataque', command: '/r 1d20+5' }, { name: 'Dano', command: '/r 1d8+3' }, null, null, null, null, null, null, null, { name: 'Iniciativa', command: 'Rolem iniciativa!' }],
  };
  let st = { running: false };
  let assets = [];
  return {
    table: { load: async () => JSON.parse(JSON.stringify(t)), save: async (id, d) => (t = { ...t, ...d }) },
    // fichas (sem o app: guarda na memória desta página)
    comp: {
      save: async (id, kind, obj) => {
        const key = { character: 'characters', item: 'items', ability: 'abilities' }[kind] || HidroSheetDefault.TRAITS[kind].list;
        t[key] = t[key] || [];
        const c = JSON.parse(JSON.stringify(obj));
        const i = t[key].findIndex((x) => x.id === c.id);
        if (kind === 'character') c.rev = (i >= 0 ? t[key][i].rev || 0 : 0) + 1;
        if (i >= 0) t[key][i] = c; else t[key].push(c);
        return c;
      },
      remove: async (id, kind, objId) => { const key = { character: 'characters', item: 'items', ability: 'abilities' }[kind] || HidroSheetDefault.TRAITS[kind].list; t[key] = (t[key] || []).filter((x) => x.id !== objId); return true; },
      saveSheet: async (id, sh) => (t.sheet = sh),
      players: async () => (t._players = t._players || [{ id: '00000000-0000-4000-8000-000000000001', name: 'Alice', claimed: true }, { id: '00000000-0000-4000-8000-000000000002', name: 'Bruno', claimed: true }]).slice(),
      addPlayer: async (id, name) => { t._players = t._players || []; const p = { id: `00000000-0000-4000-8000-${String(t._players.length + 10).padStart(12, '0')}`, name, claimed: false }; t._players.push(p); return p; },
      removePlayer: async (id, acc) => { t._players = (t._players || []).filter((p) => p.id !== acc); return true; },
    },
    host: {
      status: async () => st,
      start: async (o) => (st = { running: true, port: o.port, world: { id: 'teste', name: t.name }, players: [], addresses: [{ ip: '26.14.200.3', kind: 'Radmin VPN' }, { ip: '192.168.0.12', kind: 'Rede local' }] }),
      stop: async () => (st = { running: false }),
    },
    config: { get: async () => ({ port: 30000, password: '' }) },
    copy: async () => {},
    // demonstração: baixa direto do navegador (no app, quem baixa e guarda é o processo principal)
    catalog: (() => {
      let base = { sources: {}, lists: {} }; const subs = [];
      const LABEL = { open5e: 'Open5e', dnd5eapi: 'D&D 5e API (português)', 'dnd-data': 'D&D (dnd-data)' };
      let n = 0;
      // imita o storage.saveBaseSource: troca só as entradas daquela fonte
      const put = (fonte, data) => {
        const lists = {};
        for (const k of new Set([...Object.keys(base.lists), ...Object.keys(data.lists)])) lists[k] = [...(base.lists[k] || []).filter((e) => e.fonte !== fonte), ...(data.lists[k] || []).map((e) => ({ ...e, id: 'srd-' + k.slice(0, 2) + '-' + (++n).toString(36), fonte, builtin: true, shared: true }))];
        const sources = { ...base.sources, [fonte]: { label: LABEL[fonte], fetchedAt: data.fetchedAt, count: Object.values(lists).reduce((a, l) => a + l.filter((e) => e.fonte === fonte).length, 0) } };
        return (base = { sources, lists });
      };
      const prog = (p) => subs.forEach((f) => f(p));
      return {
        sync: async (fonte) => (fonte === 'dnd5eapi' ? put('dnd5eapi', await HidroDnd5eApi.baixar(window.__mockFetch || window.fetch.bind(window), prog)) : put('open5e', await HidroOpen5e.baixar(window.__mockFetch || window.fetch.bind(window), prog))),
        // na demonstração não há escolha de pasta: usa window.__mockDndData ({ items: [...], spells: [...] })
        importFolder: async () => { if (!window.__mockDndData) throw new Error('Abra pelo app para escolher a pasta.'); return put('dnd-data', HidroDndData.converter(window.__mockDndData)); },
        remove: async (fonte) => { const lists = {}; for (const [k, l] of Object.entries(base.lists)) lists[k] = l.filter((e) => e.fonte !== fonte); const sources = { ...base.sources }; delete sources[fonte]; return (base = { sources, lists }); },
        base: async () => base,
        onProgress: (fn) => { subs.push(fn); return () => subs.splice(subs.indexOf(fn), 1); },
      };
    })(),
    assets: {
      list: async () => assets.slice(),
      add: async (id, { name, data }) => {
        const type = /^data:([^;]+);/.exec(data)[1];
        const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mp4': 'm4a' }[type];
        if (!ext) throw new Error('Formato não aceito.');
        const file = String(name).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.' + ext;
        const a = { file, size: Math.round(data.length * 0.75), added: new Date().toISOString(), kind: type.startsWith('audio') ? 'audio' : 'image' };
        assets.unshift(a); return a;
      },
      remove: async (id, file) => {
        if (t.scenes.some((sc) => [...(sc.layers || []), ...(sc.objects || []), ...(sc.sounds || [])].some((l) => l.asset === file))) throw new Error('Esse arquivo está em uso.');
        assets = assets.filter((a) => a.file !== file); return true;
      },
    },
  };
}
