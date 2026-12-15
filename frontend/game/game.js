// Mesa do jogador: roda no navegador de cada jogador.
// Mesmo visual da mesa do mestre (usa /ui/table.css), sem as ferramentas de edição.
const PP = window.HidroPlayerPage;
const ASSETS = '/assets/base';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = PP.PLAYER_COLORS;

const landing = $('#landing');
const socket = io({ autoConnect: false });
let campaign = null;      // dados públicos da campanha
let me = null;            // você, como o servidor te vê
let players = [];
let characters = [];
let sessionToken = null;
let assetToken = null;
let joinData = null;
let joined = false;
let joining = false;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const key = (k) => `hidro.${k}.${campaign ? campaign.id || campaign.name : ''}`;

/* ================= Entrada ================= */
function preload(src) {
  return new Promise((resolve) => { const img = new Image(); img.onload = img.onerror = () => resolve(); img.src = src; });
}
async function boot() {
  const ld = PP.loading(landing, ASSETS);
  const started = Date.now();
  ld.set(0.08, 'Conectando à mesa…');
  let status;
  try { status = await fetch('/api/status').then((r) => r.json()); }
  catch { ld.set(0.1, 'Não foi possível falar com o servidor.'); return; }
  if (!status.campaign) { ld.set(0.1, 'Nenhuma campanha aberta neste servidor.'); return; }
  ld.set(0.3, 'Carregando campanha…');

  const c = (campaign = status.campaign);
  const rememberedSession = store.get(key('session'), null);
  sessionToken = typeof rememberedSession === 'string' && /^[a-f0-9]{64}$/.test(rememberedSession) ? rememberedSession : null;
  characters = c.characters || [];
  const coverUrl = c.hasCover ? '/campaign/cover' : null;
  const backgroundUrl = c.hasBackground ? '/campaign/background' : null;
  if (c.hasFont) await PP.loadCustomFont('/campaign/font').catch(() => {});
  const images = [`${ASSETS}/main-menu-logo.png`, backgroundUrl || `${ASSETS}/fire-dungeon-background.jpg`, coverUrl, ...(c.blocks || []).filter((b) => b.type === 'image').map((b) => b.src)].filter(Boolean);
  let loaded = 0;
  await Promise.all(images.map((src) => preload(src).then(() => ld.set(0.3 + (++loaded / images.length) * 0.5))));

  socket.connect();
  await new Promise((resolve) => (socket.connected ? resolve() : socket.once('connect', resolve)));
  ld.set(0.95, 'Pronto');
  const wait = 1300 - (Date.now() - started); // tempo mínimo para a animação não piscar
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));

  document.title = `${c.name} · Hidro VTT`;
  PP.render(landing, {
    assetBase: ASSETS, campaign: c, coverUrl, backgroundUrl,
    theme: c.playerPage.theme, layout: c.playerPage.layout, show: c.playerPage.show,
    characters: c.characters, hasPassword: status.hasPassword,
  });
  landing.appendChild(ld.el); // a tela de carregamento fica por cima até sumir
  await ld.done();
  wireJoin();
}

function wireJoin() {
  const err = $('.pp-error', landing);
  const name = $('.pp-name', landing);
  name.value = store.get('hidro.playerName', '');
  setTimeout(() => (name.value ? ($('.pp-pass', landing) || name) : name).focus(), 50);
  const enter = () => {
    const pass = $('.pp-pass', landing);
    err.hidden = true;
    if (!name.value.trim()) { err.textContent = 'Digite o seu nome.'; err.hidden = false; name.focus(); return; }
    if (!socket.connected) { err.textContent = 'Aguardando conexão com a mesa…'; err.hidden = false; return; }
    // personagem e cor da última vez nesta campanha (se houver)
    const saved = store.get(key('setup'), null);
    joinData = { password: pass ? pass.value : '', name: name.value.trim(), character: saved ? saved.character : undefined, color: saved ? saved.color : undefined };
    joinTable(false);
  };
  $('.pp-enter', landing).onclick = enter;
  landing.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') enter(); });
}

function joinTable(reconnecting) {
  if (joining || !joinData || !socket.connected) return;
  joining = true;
  const connectionId = socket.id;
  socket.timeout(8000).emit('player:join', { ...joinData, resume: reconnecting, ...(sessionToken ? { sessionToken } : {}) }, (error, res) => {
    if (connectionId !== socket.id) return;
    joining = false;
    if (error || !res || !res.ok) {
      if (res && res.resetCredential) { sessionToken = null; store.set(key('session'), null); }
      joined = false;
      me = null;
      assetToken = null;
      players = [];
      renderPlayers();
      setScene(null);
      $('#table').hidden = true;
      $('#setup').hidden = true;
      landing.hidden = false;
      const err = $('.pp-error', landing);
      err.textContent = (res && res.error) || 'Não foi possível entrar. Tente novamente.';
      err.hidden = false;
      return;
    }
    joined = true;
    assetToken = res.assetToken;
    if (res.sessionToken) { sessionToken = res.sessionToken; store.set(key('session'), sessionToken); }
    store.set('hidro.playerName', res.you.player || joinData.name);
    if (res.characters) characters = res.characters;
    enterTable(res);
    if (res.you.pending) openSetup(true, res.setupError);
    if (reconnecting) chat.add({ system: true, text: 'Conexão restabelecida.' });
  });
}
socket.on('connect', () => {
  if (joined) joinTable(true);
  HidroSheet.setOnline();
  // ficha aberta durante a queda: pega o estado atual (pode ter mudado enquanto estava fora)
  setTimeout(() => {
    if (!mySheet || !joined) return;
    ask('sheet:mine', null).then((res) => {
      const w = HidroSheet.get(HidroSheet.openIds[0]);
      if (!res || !res.ok || !w) return;
      if (!res.character) { w.close(); return; }
      mySheet = { synced: res.character, tpl: res.sheet };
      w.update(res.character, res.sheet);
    });
  }, 900);
});

/* ================= Dicas e avisos ================= */
function note(msg) {
  const n = document.createElement('div');
  n.className = 'note'; n.textContent = msg;
  $('#notes').appendChild(n);
  setTimeout(() => n.remove(), 2700);
}
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest('#table [data-tip], .setup [data-tip]');
  const tip = $('#tip');
  if (!el || hotbar.isDragging()) return (tip.hidden = true);
  tip.textContent = el.dataset.tip;
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const t = tip.getBoundingClientRect();
  const side = el.closest('.tools');
  const left = side ? r.right + 10 : Math.min(innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2));
  let top = side ? r.top + r.height / 2 - t.height / 2 : r.bottom + 8;
  if (top + t.height > innerHeight - 8) top = r.top - t.height - 8;
  tip.style.left = left + 'px'; tip.style.top = top + 'px';
});
document.addEventListener('mousedown', () => ($('#tip').hidden = true));

/* ================= Mapa ================= */
const assetSrc = (f) => `/campaign/asset/${encodeURIComponent(f)}?session=${encodeURIComponent(assetToken || '')}`;
const owns = (t) => !!me && HidroIdentity.ownsToken(me, t);
const map = HidroMap.create($('#map'), {
  pingColor: () => (me ? me.color : '#5ab4ff'),
  assetUrl: assetSrc,
  // tokens: cada jogador arrasta os seus; paredes e portas fechadas bloqueiam
  canMoveToken: owns,
  tokenColor: (t) => { const p = t.owner && players.find((q) => HidroIdentity.ownerOf(q) === t.owner); return t.color || (p && p.color); },
  viewer: () => ({ owns }),
  onTokenMove: (t) => {
    socket.emit('token:move', { id: t.id, x: t.x, y: t.y }, (res) => {
      if (res && !res.ok) { note(res.error); if (Number.isFinite(res.x)) map.moveToken(t.id, res.x, res.y); }
    });
    syncSound();
  },
  onBlocked: () => note('Uma parede bloqueia o caminho'),
  // portas: clique abre/fecha (se não estiver trancada)
  onDoorClick: (w) => {
    if (w.locked) return note('A porta está trancada');
    socket.emit('door:toggle', { id: w.id }, (res) => { if (res && !res.ok) note(res.error); });
  },
  onPing: (x, y) => socket.emit('ping', { x, y }),
  // clique no mapa: o servidor vê se há uma área de gatilho de clique ali
  onMapClick: (x, y) => { if (joined) socket.emit('area:click', { x, y }, (res) => { if (res && res.error) note(res.error); }); },
  onZoom: (z) => { const r = $('#zoom-read'); if (r) r.textContent = Math.round(z * 100) + '%'; },
  // moldes de área e desenhos: cada jogador cria e apaga os seus (o servidor guarda)
  canEditAnnot: (it) => !!me && !!it.owner && it.owner === `u:${me.playerId}`,
  onAnnotAdd: (kind, item) => {
    if (!joined) return;
    socket.emit('annot:add', { kind, item }, (res) => { if (res && !res.ok) note(res.error || 'Não deu para colocar'); });
  },
  onAnnotDelete: (kind, id) => socket.emit('annot:del', { kind, id }, (res) => { if (res && !res.ok && res.error) note(res.error); }),
  insets: () => {
    const side = Math.max($('#layers').getBoundingClientRect().right, innerWidth - $('#sb-rail').getBoundingClientRect().left) + 12;
    return { left: side, right: side, top: 14, bottom: innerHeight - $('#hotbar').getBoundingClientRect().top + 12 };
  },
});
let current = null;
function setScene(sc) { current = sc || null; map.setScene(current); syncSound(); } // o jogador não vê o nome da cena

/* ================= Sons da cena ================= */
// Quem tem token ouve a partir dele; quem não tem, ouve a cena toda.
const sound = HidroSound.create({ url: assetSrc });
function syncSound() {
  if (!current) return sound.update(null, null);
  const mine = (current.tokens || []).filter(owns);
  sound.update(current, mine.length ? mine : null);
}

/* ================= Ferramentas (mesmo jeito da mesa do mestre) ================= */
const ICON = {
  select: '<svg viewBox="0 0 24 24"><path d="M5 3l14 8-6 2-3 6z"/></svg>',
  pan: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>',
  ruler: '<svg viewBox="0 0 24 24"><path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/></svg>',
  ping: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" opacity=".6"/></svg>',
  zin: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M11 8v6M8 11h6"/></svg>',
  zout: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M8 11h6"/></svg>',
  fit: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  ...window.HidroAnnotIcons,
};
const LAYERS = {
  select: [{ tool: 'select', tip: 'Selecionar (S)', icon: 'select' }],
  move: [{ tool: 'pan', tip: 'Mover o mapa (M) · ou segure Espaço', icon: 'pan' }],
  measure: [{ tool: 'ruler', tip: 'Régua (R) · segurando o clique, Ctrl fixa o trecho e começa outro · Shift = livre', icon: 'ruler' }, ...HidroAnnotUI.templateItems(false)],
  annot: [{ tool: 'ping', tip: 'Marcar no mapa (P) · ou Alt + clique', icon: 'ping' }, ...HidroAnnotUI.drawItems(false)],
  view: [{ act: 'zin', tip: 'Aproximar (+)', icon: 'zin' }, { act: 'zout', tip: 'Afastar (−)', icon: 'zout' }, { act: 'fit', tip: 'Centralizar (F)', icon: 'fit' }],
};
const TOOL_LAYER = { select: 'select', pan: 'move', ruler: 'measure', ping: 'annot', ...HidroAnnotUI.TOOL_LAYER };
let tool = 'select';
let flyLayer = null;
function renderCats() { $$('#layers [data-layer]').forEach((b) => b.classList.toggle('active', b.dataset.layer === TOOL_LAYER[tool] || b.dataset.layer === flyLayer)); }
function renderFlyout() {
  const fly = $('#flyout');
  if (!flyLayer) { fly.hidden = true; return; }
  fly.innerHTML = LAYERS[flyLayer].map((it) => it.html ? it.html() : it.tool
    ? `<button class="sub${tool === it.tool ? ' active' : ''}" data-tool="${it.tool}" data-tip="${esc(it.tip)}">${ICON[it.icon]}</button>`
    : `<button class="sub" data-act="${it.act}" data-tip="${esc(it.tip)}">${ICON[it.icon]}</button>`).join('')
    + (flyLayer === 'view' ? '<span class="vsep"></span><span class="zoom-read" id="zoom-read"></span>' : '');
  if ($('#zoom-read')) $('#zoom-read').textContent = Math.round(map.zoom * 100) + '%';
  HidroAnnotUI.wire(fly, map, () => renderFlyout());
  $$('#flyout [data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
  $$('#flyout [data-act]').forEach((b) => (b.onclick = () => doAct(b.dataset.act)));
  const r = $(`#layers [data-layer="${flyLayer}"]`).getBoundingClientRect();
  const box = $('.tools').getBoundingClientRect();
  fly.hidden = false;
  fly.style.top = r.top - box.top + r.height / 2 - fly.offsetHeight / 2 + 'px';
}
function setTool(t) { tool = t; HidroAnnotUI.remember(TOOL_LAYER[t], t); map.setTool(HidroAnnotUI.apply(t, map)); renderCats(); renderFlyout(); }
function doAct(a) {
  if (a === 'tpl-clear' || a === 'draw-clear') {
    const kind = a === 'tpl-clear' ? 'template' : 'drawing';
    return socket.emit('annot:del', { kind, all: true }, (res) => note(res && res.ok ? (kind === 'template' ? 'Seus moldes foram apagados' : 'Seus desenhos foram apagados') : (res && res.error) || 'Nada para apagar'));
  }
  if (a === 'zin') map.zoomBy(1.2);
  if (a === 'zout') map.zoomBy(1 / 1.2);
  if (a === 'fit') map.fit();
}
$$('#layers [data-layer]').forEach((b) => (b.onclick = () => {
  const l = b.dataset.layer;
  flyLayer = flyLayer === l ? null : l;
  const first = LAYERS[l].find((it) => it.tool);
  if (first && TOOL_LAYER[tool] !== l) { tool = HidroAnnotUI.lastTool(l) || first.tool; map.setTool(HidroAnnotUI.apply(tool, map)); }
  renderCats(); renderFlyout();
}));
document.addEventListener('mousedown', (e) => { if (flyLayer && !e.target.closest('.tools')) { flyLayer = null; renderCats(); renderFlyout(); } });

/* ================= Chat (sempre visível) ================= */
const sbOpen = () => true;
const chat = HidroChatUI.create({
  isVisible: sbOpen,
  onUnread: () => {},
  online: () => socket.connected && joined && !!me,
  allowLocal: false,
  myId: () => socket.id,
  players: () => players,
  emit: (payload) => socket.emit('chat', payload),
  local: () => ({ from: me ? me.name : 'Você', color: me ? me.color : '#5ab4ff' }),
  assetUrl: (f) => assetSrc(f),
  onAdd: (m) => HidroSheet.onChat(m),
  note,
});
socket.on('chat', chat.add);

/* ================= Atalhos (guardados neste navegador) ================= */
let myHotbar = Array(10).fill(null);
const hotbar = HidroHotbar.create({
  get: () => myHotbar,
  save: () => store.set(key('hotbar'), myHotbar),
  note,
  run: (text, h, k) => { chat.post(text); if (!sbOpen()) note(`${h.name || 'Atalho ' + k} enviado ao chat`); },
});

/* ================= Jogadores, ms e fps ================= */
function renderPlayers() {
  $('#players-count').textContent = players.length;
  $('#players').innerHTML = players.map((p) => HidroChatUI.playerItem(p, socket.id)).join('');
  if (chat.mode === 'private') chat.refreshRecipients();
  if (me && !$('#setup').hidden) renderChars();
}
$('#pl-toggle').onclick = () => $('#players-box').classList.toggle('closed');
socket.on('players', (list) => {
  players = list;
  const mine = list.find((p) => p.id === socket.id);
  if (mine) me = mine;
  renderPlayers();
  map.refresh();
  syncSound();
});
let frames = 0, fpsT = performance.now();
(function tick(now) {
  frames++;
  if (now - fpsT >= 1000) {
    const fps = Math.round((frames * 1000) / (now - fpsT));
    $('#fps').textContent = fps + ' fps';
    $('#fps').className = fps >= 50 ? 'good' : fps >= 30 ? 'mid' : 'bad';
    frames = 0; fpsT = now;
  }
  requestAnimationFrame(tick);
})(performance.now());
setInterval(() => {
  const el = $('#ms');
  if (!socket.connected) { el.textContent = '— ms'; el.className = 'bad'; return; }
  const t = Date.now();
  socket.emit('latency', t, () => {
    const ms = Date.now() - t;
    el.textContent = ms + ' ms';
    el.className = ms < 80 ? 'good' : ms < 200 ? 'mid' : 'bad';
  });
}, 2000);

/* ================= Janelinha: personagem e cor ================= */
let pick = { character: undefined, color: null };
let firstSetup = false;
function openSetup(first, error) {
  firstSetup = first;
  const saved = store.get(key('setup'), null);
  pick = { character: me.pending ? (saved ? saved.character : undefined) : me.characterId || '', color: me.color };
  $('#setup-sub').innerHTML = first
    ? `Bem-vindo, <b>${esc(me.player)}</b>! Escolha quem você vai jogar e a sua cor.`
    : `Troque o personagem ou a cor quando quiser, <b>${esc(me.player)}</b>.`;
  $('#setup-cancel').hidden = first;
  $('#setup-error').hidden = !error;
  $('#setup-error').textContent = error || '';
  renderChars(); renderColors();
  $('#setup').hidden = false;
}
function renderChars() {
  const taken = new Map(players.filter((p) => p.characterId && p.id !== socket.id).map((p) => [p.characterId, p]));
  if (pick.character && taken.has(pick.character)) pick.character = undefined;
  const item = (id, name, sub, holder) => `
    <button class="char${pick.character === id ? ' sel' : ''}${holder ? ' taken' : ''}" data-id="${esc(id)}" ${holder ? 'disabled' : ''}>
      <span class="char-av">${id ? esc((name[0] || '?').toUpperCase()) : '👁'}</span>
      <span class="char-txt"><b>${esc(name)}</b><small>${holder ? `com ${esc(holder.player || holder.name)}` : esc(sub || '')}</small></span>
      <span class="char-check"></span>
    </button>`;
  $('#char-list').innerHTML = (characters.length ? characters.map((c) => item(c.id, c.name, c.subtitle, taken.get(c.id))).join('') : '<p class="char-empty">O mestre ainda não liberou nenhuma ficha para você.</p>')
    + '<div class="char-sep"></div>' + item('', 'Espectador', 'só assistir');
  $$('#char-list .char:not([disabled])').forEach((b) => (b.onclick = () => { pick.character = b.dataset.id; $('#setup-error').hidden = true; renderChars(); }));
  renderPreview();
}
function renderColors() {
  $('#color-grid').innerHTML = COLORS.map((c) => `<button class="swatch${pick.color === c ? ' sel' : ''}" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('');
  $$('#color-grid .swatch').forEach((b) => (b.onclick = () => { pick.color = b.dataset.c; renderColors(); }));
  $('#color-custom').value = pick.color || '#5ab4ff';
  $('.color-custom').classList.toggle('sel', !!pick.color && !COLORS.includes(pick.color));
  renderPreview();
}
$('#color-custom').addEventListener('input', (e) => { pick.color = e.target.value; renderColors(); });
function renderPreview() {
  const ch = characters.find((c) => c.id === pick.character);
  const p = { name: ch ? ch.name : me.player, player: ch ? me.player : null, color: pick.color, role: pick.character === '' ? 'Espectador' : 'Jogador', pending: pick.character === undefined };
  $('#preview-row').innerHTML = `<ul>${HidroChatUI.playerItem(p)}</ul>`;
}
$('#setup-ok').onclick = () => {
  if (pick.character === undefined) { $('#setup-error').textContent = 'Escolha um personagem (ou Espectador).'; $('#setup-error').hidden = false; return; }
  socket.emit('player:setup', { character: pick.character, color: pick.color }, (res) => {
    if (!res.ok) { $('#setup-error').textContent = res.error; $('#setup-error').hidden = false; return; }
    const changed = (me && me.characterId) !== res.you.characterId;
    me = res.you;
    if (changed) { HidroSheet.closeAll(); if (me.characterId) openMySheet(); }
    store.set(key('setup'), { character: pick.character, color: pick.color });
    if (joinData) { joinData.character = pick.character; joinData.color = pick.color; }
    $('#setup').hidden = true;
  });
};
$('#setup-cancel').onclick = () => ($('#setup').hidden = true);

/* ================= Minha ficha ================= */
// O jogador vê e edita a ficha que está usando; o mestre vê as mudanças na hora.
// pedido ao servidor com prazo (se a conexão cair, a ficha recebe um erro claro em vez de ficar esperando)
const ask = (event, data) => new Promise((resolve) => {
  if (!socket.connected) return resolve({ ok: false, error: { code: 'conexao', message: 'Sem conexão com a mesa.' } });
  socket.timeout(10000).emit(event, data, (err, res) => resolve(err ? { ok: false, error: { code: 'tempo_esgotado', message: 'A mesa não respondeu a tempo.' } } : res || { ok: false, error: { code: 'desconhecido', message: 'Sem resposta.' } }));
});
let mySheet = null; // { synced: última versão confirmada pelo servidor, tpl }
// quem executa os pedidos da ficha do jogador: sempre o servidor, que confere se a ficha é dele
const playerHost = {
  role: 'jogador',
  get viewer() { return me ? { role: 'player', id: me.playerId, name: me.player } : null; },
  online: () => socket.connected && joined,
  ops: async (ops, meta) => {
    const r = await ask('sheet:ops', { id: mySheet && mySheet.synced.id, ops, mode: meta && meta.mode });
    if (r.ok && mySheet) mySheet.synced = r.character;
    return r;
  },
  roll: (spec, options) => ask('sheet:roll', { spec, options }),
  catalog: async () => {
    const r = await ask('sheet:catalog', { characterId: mySheet && mySheet.synced.id });
    if (!r.ok) return { item: [], ability: [] };
    const out = { item: r.items, ability: r.abilities };
    for (const [kind, T] of Object.entries(HidroSheetDefault.TRAITS)) out[kind] = r[T.list] || [];
    return out;
  },
};
function openMySheet(toggle) {
  if (!joined) return;
  if (toggle && HidroSheet.openIds.length) return HidroSheet.closeAll();
  socket.emit('sheet:mine', null, (res) => {
    if (!res || !res.ok) return;
    if (!res.character) return note('Escolha uma ficha para jogar (Esc → Personagem e cor).');
    mySheet = { synced: res.character, tpl: res.sheet };
    HidroSheet.open({
      character: res.character, template: res.sheet, gm: false, editable: true,
      assetUrl: assetSrc,
      host: playerHost,
      onError: (m) => note('Ficha: ' + m),
      // a ficha nativa manda só o que mudou (o servidor aplica na versão mais nova; nada de sobrescrever tudo)
      onChange: async (c) => {
        if (!mySheet) return;
        const ops = HidroCharCore.diff(mySheet.synced, c, mySheet.tpl);
        if (!ops.length) return;
        const r = await playerHost.ops(ops);
        if (!r.ok) note('Ficha: ' + r.error.message);
      },
      onClose: () => { $('#my-sheet').classList.remove('active'); mySheet = null; },
    });
    $('#my-sheet').classList.add('active');
  });
}
$('#my-sheet').onclick = () => openMySheet(true);
// a ficha mudou fora daqui (mestre, outra aba, modelo novo) ou o mestre tirou a ficha de você
socket.on('sheet', ({ sheet, character }) => {
  const open = HidroSheet.openIds[0];
  const w = open && HidroSheet.get(open);
  if (!w) return;
  if (!character || character.id !== open) { w.close(); if (!character) note('O mestre tirou essa ficha de você'); return; }
  if (mySheet) mySheet = { synced: character, tpl: sheet || mySheet.tpl };
  w.update(character, sheet);
});
// fichas liberadas para você mudaram
socket.on('characters', (list) => { characters = list; if (!$('#setup').hidden) renderChars(); });

/* ================= Esc ================= */
const escOpen = () => !$('#esc-menu').hidden;
function toggleEsc(open) { $('#esc-menu').hidden = !open; $('#tip').hidden = true; if (open) $('#esc-setup').focus(); }
$('#esc-menu').addEventListener('mousedown', (e) => { if (e.target.id === 'esc-menu') toggleEsc(false); });
$('#esc-setup').onclick = () => { toggleEsc(false); openSetup(false); };
$('#esc-exit').onclick = () => {
  if (window.hidro && window.hidro.backToMenu) return window.hidro.backToMenu(); // dentro do app de PC
  socket.disconnect();
  location.reload();
};
document.addEventListener('keydown', (e) => {
  if ($('#table').hidden) return;
  if (e.key === 'Escape') {
    if (!$('#lightbox').hidden) { $('#lightbox').hidden = true; return; }
    if (!$('#setup').hidden) { if (!firstSetup) $('#setup').hidden = true; return; }
    if (escOpen()) return toggleEsc(false);
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) { e.target.blur(); return; }
    let closed = hotbar.closeAll();
    if (flyLayer) { flyLayer = null; renderCats(); renderFlyout(); closed = true; }
    if (!closed) toggleEsc(true);
    return;
  }
  if (escOpen() || !$('#setup').hidden || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const i = hotbar.key(e.key);
  if (i >= 0) { e.preventDefault(); return hotbar.run(i); }
  const t = { s: 'select', m: 'pan', r: 'ruler', p: 'ping' }[e.key.toLowerCase()];
  if (t) return setTool(t);
  if (e.key === 'f' || e.key === 'F') map.fit();
  if (e.key === '+' || e.key === '=') map.zoomBy(1.2);
  if (e.key === '-') map.zoomBy(1 / 1.2);
});

/* ================= Entrar na mesa ================= */
function enterTable(res) {
  me = res.you;
  landing.hidden = true;
  $('#table').hidden = false;
  myHotbar = store.get(key('hotbar'), Array(10).fill(null));
  hotbar.render();
  setTool('select');
  setScene(res.scene);
  // ao entrar: zoom normal e mapa no centro
  requestAnimationFrame(() => map.home());
  setTimeout(() => map.home(), 250);
}
socket.on('scene', setScene);
// o que um gatilho revelou para você (imagem, cartão do mestre ou efeito sonoro)
socket.on('reveal', (e) => HidroReveal.show(e, { asset: assetSrc, viewer: me ? me.name : '' }));
socket.on('ping', (p) => map.showPing(p.x, p.y, p.color, p.name));
socket.on('token', ({ id, x, y }) => { map.moveToken(id, x, y); syncSound(); });
socket.on('server:closing', () => { sound.stopAll(); chat.add({ system: true, text: 'O mestre fechou a mesa.' }); });
socket.on('server:error', (data) => note(data.text));
socket.on('disconnect', (reason) => {
  HidroSheet.setOnline();
  joining = false;
  $('#setup').hidden = true;
  me = null;
  players = [];
  renderPlayers();
  map.refresh();
  if (reason === 'io server disconnect') {
    joined = false;
    $('#table').hidden = true;
    landing.hidden = false;
    const err = $('.pp-error', landing);
    if (err) { err.textContent = 'Sua sessão foi aberta em outra conexão. Feche a outra aba e tente entrar novamente.'; err.hidden = false; }
    return;
  }
  if (!$('#table').hidden) chat.add({ system: true, text: 'Conexão perdida. Aguardando reconexão…' });
});

boot();
