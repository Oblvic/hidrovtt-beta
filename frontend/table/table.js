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
function mapInsets() {
  const sb = innerWidth - $('#sb-rail').getBoundingClientRect().left;
  const side = Math.max($('#layers').getBoundingClientRect().right, sb) + 12;
  return {
    left: side, right: side,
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
  // tokens: o mestre move todos
  canMoveToken: () => true,
  onTokenMove: (t) => mtOnTokenMove(t),
  tokenColor: (t) => tokenColor(t),
});
const scene = () => table.scenes.find((s) => s.id === viewId);
const isOnline = () => status.running && status.world && status.world.id === campaignId;

/* ================= Salvar ================= */
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    // não troca os objetos locais pelos que voltam (o mapa está editando estes mesmos)
    try { await api.table.save(campaignId, { scenes: table.scenes, activeScene: table.activeScene, startScene: table.startScene, hotbar: table.hotbar }); }
    catch (e) { note('Não consegui salvar: ' + clean(e)); }
  }, 350);
}
function pushActive() {
  if (!socket || !socket.connected) return;
  const sc = table.scenes.find((s) => s.id === table.activeScene);
  if (sc) socket.emit('scene:set', sc);
}

/* ================= Ferramentas: ícones redondos + barra de subferramentas ================= */
const LAYERS = {
  select: [{ tool: 'select', tip: 'Selecionar (S)', icon: 'select' }, { tool: 'pan', tip: 'Mover o mapa (M) · ou segure Espaço', icon: 'pan' }],
  measure: [{ tool: 'ruler', tip: 'Régua: conta quadrados (R)', icon: 'ruler' }],
  ping: [{ tool: 'ping', tip: 'Marcar no mapa (P) · ou Alt + clique', icon: 'ping' }],
  view: [
    { act: 'zin', tip: 'Aproximar (+)', icon: 'zin' }, { act: 'zout', tip: 'Afastar (−)', icon: 'zout' },
    { act: 'fit', tip: 'Centralizar a cena (F)', icon: 'fit' }, { act: 'grid', tip: 'Mostrar/ocultar grade (G)', icon: 'grid' },
  ],
};
const TOOL_LAYER = { select: 'select', pan: 'select', ruler: 'measure', ping: 'ping' };
let tool = 'select';
let flyLayer = null; // categoria com a barra aberta

function renderFlyout() {
  const fly = $('#flyout');
  if (!flyLayer) { fly.hidden = true; return; }
  fly.innerHTML = LAYERS[flyLayer].map((it) => it.tool
    ? `<button class="sub${tool === it.tool ? ' active' : ''}" data-tool="${it.tool}" data-tip="${esc(it.tip)}">${ICON[it.icon]}</button>`
    : `<button class="sub${it.act === 'grid' && scene() && scene().grid ? ' toggle-on' : ''}" data-act="${it.act}" data-tip="${esc(it.tip)}">${ICON[it.icon]}</button>`).join('')
    + (flyLayer === 'view' ? '<span class="vsep"></span><span class="zoom-read" id="zoom-read"></span>' : '');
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
  if (tools.length && TOOL_LAYER[tool] !== l) { tool = tools[0].tool; map.setTool(tool); }
  renderCats(); renderFlyout();
}
function setTool(t) {
  tool = t;
  map.setTool(t);
  renderCats(); renderFlyout();
}
function doAct(a) {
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
  table.scenes.push({ id: `cena-${n}`, name: `Cena ${n}`, cols: 30, rows: 20, cell: 70, bg: '#6b6e74', grid: true, gridColor: base.gridColor || '#000000', gridOpacity: base.gridOpacity ?? 0.25, gridOffX: 0, gridOffY: 0, gridDist: base.gridDist ?? 1.5, gridUnit: base.gridUnit ?? 'm', layers: [], tokens: [] });
  save(); openScene(`cena-${n}`);
  note(`Cena ${n} criada`);
}
function activate(id) {
  table.activeScene = id;
  save(); renderScenes(); fillConfig(); pushActive();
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

/* ================= Barra lateral (retrátil) + ícones à esquerda ================= */
let tab = 'chat';
const sbOpen = () => !document.body.classList.contains('sb-closed');
function setSidebar(open) {
  document.body.classList.toggle('sb-closed', !open);
  $('#sb-toggle').dataset.tip = open ? 'Recolher' : 'Abrir barra lateral';
  if (open && tab === 'chat') { chat.clearUnread(); chat.scrollEnd(); }
  mtSync();
}
function openTab(name, keep) {
  // clicar no ícone da aba que já está aberta recolhe a barra
  if (!keep && name === tab && sbOpen()) return setSidebar(false);
  tab = name;
  $$('.rail-btn[data-tab]').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $$('#sidebar [data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== name));
  setSidebar(true);
}
$$('.rail-btn[data-tab]').forEach((t) => (t.onclick = () => openTab(t.dataset.tab)));
$('#sb-toggle').onclick = () => setSidebar(!sbOpen());

/* ================= Chat: público, privado e só mestre (shared/chatui.js) ================= */
const chatOpen = () => tab === 'chat' && sbOpen();
function updateBadge(n) {
  $('#chat-badge').hidden = !n;
  $('#chat-badge').textContent = n > 9 ? '9+' : n;
}
const chat = HidroChatUI.create({
  gmColor: GM_COLOR,
  isVisible: chatOpen,
  onUnread: updateBadge,
  online: () => !!(socket && socket.connected),
  myId: () => socket && socket.id,
  players: () => players,
  emit: (payload) => socket.emit('chat', payload),
  local: () => ({ from: 'Mestre', color: GM_COLOR }),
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
  if (!closed && mtEscape()) closed = true;
  if (!$('#ctx').hidden) { closeCtx(); closed = true; }
  if (!$('#power-pop').hidden) { $('#power-pop').hidden = true; closed = true; }
  if (flyLayer) { flyLayer = null; renderCats(); renderFlyout(); closed = true; }
  return closed;
}
const escOpen = () => !$('#esc-menu').hidden;
function toggleEsc(open) {
  $('#esc-menu').hidden = !open;
  $('#tip').hidden = true;
  if (open) $('#esc-settings').focus();
}
$('#esc-menu').addEventListener('mousedown', (e) => { if (e.target.id === 'esc-menu') toggleEsc(false); });
$('#esc-settings').onclick = () => (location.href = '../settings/index.html?back=' + encodeURIComponent(`../table/index.html?id=${campaignId}`));
$('#esc-exit').onclick = () => (location.href = `../campaigns/index.html?id=${encodeURIComponent(campaignId)}`);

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
  if (typeof renderTokenList === 'function' && table) { renderTokenList(); map.refresh(); }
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
    socket.emit('player:join', {}, (res) => {
      if (!res.ok) return note(res.error);
      pushActive(); // o mestre manda a cena que os jogadores devem ver
      measureLatency();
    });
  });
  socket.on('players', (list) => { players = list; renderPlayers(); refreshStatus(); });
  socket.on('chat', addMessage);
  socket.on('ping', (p) => map.showPing(p.x, p.y, p.color, p.name));
  // um jogador moveu o próprio token (vale para a cena ao vivo)
  socket.on('token', ({ id, x, y }) => {
    const sc = table.scenes.find((s) => s.id === table.activeScene);
    const t = sc && (sc.tokens || []).find((k) => k.id === id);
    if (!t || (t.x === x && t.y === y)) return;
    t.x = x; t.y = y;
    if (viewId === sc.id) { map.moveToken(id, x, y); renderTokenList(); }
    save();
  });
  socket.on('disconnect', () => { players = []; renderPlayers(); measureLatency(); });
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
    await api.host.start({ worldId: campaignId, port: Number($('#h-port').value), password: $('#h-pass').value });
    await refreshStatus(); await renderPower();
    note('Mesa aberta para os jogadores');
  } catch (e) { $('#h-error').textContent = clean(e); $('#h-error').hidden = false; placePower(); }
  btn.disabled = false;
};
$('#h-stop').onclick = async () => { await api.host.stop(); await refreshStatus(); $('#power-pop').hidden = true; note('Mesa fechada para os jogadores'); };
$('#h-stop-other').onclick = async () => { await api.host.stop(); await refreshStatus(); await renderPower(); };

/* ================= Início ================= */
// espera o maptools.js (carregado depois deste arquivo)
document.addEventListener('DOMContentLoaded', async () => {
  try { table = await api.table.load(campaignId); }
  catch (e) { document.body.innerHTML = `<p style="padding:40px">Não consegui abrir a campanha: ${esc(clean(e))}</p>`; return; }
  try { localStorage.setItem('hidro.lastCampaign', campaignId); } catch {}
  document.title = `${table.name} · Mesa do Mestre`;
  hotbar.render();
  table.scenes.forEach((s) => { s.layers = s.layers || []; s.tokens = s.tokens || []; });
  table.characters = table.characters || [];
  // cena inicial: é a que abre e a que os jogadores veem quando a mesa começa
  if (table.startScene && table.scenes.some((s) => s.id === table.startScene)) table.activeScene = table.startScene;
  viewId = table.activeScene;
  renderCats();
  openScene(table.activeScene);
  renderPlayers();
  addMessage({ system: true, text: 'Mesa fechada: só você vê. Use /r 1d20+5 para rolar dados.' });
  // centraliza depois que o layout assentou
  requestAnimationFrame(() => map.fit());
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
    characters: [{ id: 'c1', name: 'Kael', subtitle: 'Paladino' }, { id: 'c2', name: 'Mira', subtitle: 'Druida' }],
    hotbar: [{ name: 'Ataque', command: '/r 1d20+5' }, { name: 'Dano', command: '/r 1d8+3' }, null, null, null, null, null, null, null, { name: 'Iniciativa', command: 'Rolem iniciativa!' }],
  };
  let st = { running: false };
  let assets = [];
  return {
    table: { load: async () => JSON.parse(JSON.stringify(t)), save: async (id, d) => (t = { ...t, ...d }) },
    host: {
      status: async () => st,
      start: async (o) => (st = { running: true, port: o.port, world: { id: 'teste', name: t.name }, players: [], addresses: [{ ip: '26.14.200.3', kind: 'Radmin VPN' }, { ip: '192.168.0.12', kind: 'Rede local' }] }),
      stop: async () => (st = { running: false }),
    },
    config: { get: async () => ({ port: 30000, password: '' }) },
    copy: async () => {},
    assets: {
      list: async () => assets.slice(),
      add: async (id, { name, data }) => {
        let file = String(name).toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.' + (/image\/(\w+)/.exec(data)[1].replace('jpeg', 'jpg'));
        const a = { file, size: Math.round(data.length * 0.75), added: new Date().toISOString() };
        assets.unshift(a); return a;
      },
      remove: async (id, file) => {
        if (t.scenes.some((sc) => (sc.layers || []).some((l) => l.asset === file))) throw new Error('Essa imagem está em uso.');
        assets = assets.filter((a) => a.file !== file); return true;
      },
    },
  };
}
