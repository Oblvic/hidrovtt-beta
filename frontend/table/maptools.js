// Ferramentas de mapa da mesa do mestre: Cenas (mapa base, grade, camadas, gatilhos),
// Ativos (objetos PNG, sons e interativos como portas), Névoa de guerra e Paredes.
// "Criar mapa" e a iluminação ainda virão.
// Carregado antes de table.js; usa as variáveis dele (table, map, scene(), save()...) só
// dentro das funções, quando tudo já existe.

let mtSection = 'scenes';  // seção aberta
let mtSel = null;          // camada selecionada
let mtDrawing = false;     // desenhando a área de um gatilho
let mtAssets = [];         // [{ file, size, added, kind: 'image' | 'audio' }]
const mtMock = {};         // navegador de teste: arquivo -> dataURL
let mtAsKind = 'objects';  // aba dos Ativos: objects | sounds | inter
let mtPlace = null;        // Ativos › Interativos: colocando 'door' | 'window'
let mtWallTool = 'wall';   // Paredes: wallsel | wall | translucent | temp | window | door
let mtFogTool = null;      // Névoa: fogshow | foghide | light | null
let mtLightPreset = 'tocha'; // luz que o clique no mapa coloca
const isAudio = (f) => /\.(mp3|ogg|wav|m4a)$/.test(f);

/* ================= Endereço das imagens ================= */
function assetUrl(file) {
  if (!file) return '';
  if (window.hidro && window.hidro.assets) return `hidro-asset://${campaignId}/${encodeURIComponent(file)}`;
  return mtMock[file] || '';
}

/* ================= Modo de edição ================= */
// O painel aberto decide a ferramenta do mapa: Cenas edita camadas, Paredes desenha paredes,
// Ativos › Interativos desenha portas, Névoa revela/esconde áreas.
const mtOpen = () => typeof tab !== 'undefined' && tab === 'maptools' && sbOpen() && !!scene();
function mtMode() {
  if (!mtOpen()) return null;
  if (mtSection === 'scenes') return mtDrawing ? 'trigger' : 'layer';
  if (mtSection === 'walls') return mtWallTool;
  if (mtSection === 'assets' && mtAsKind === 'inter' && mtPlace) return mtPlace;
  if (mtSection === 'light' && mtFogTool) return mtFogTool;
  return null;
}
const mtEditing = () => ['layer', 'trigger'].includes(mtMode());
const MT_BANNER = {
  layer: () => `Editando: ${scene().name}`,
  trigger: () => 'Arraste no mapa para desenhar a área do gatilho',
  wall: () => 'Paredes: arraste para desenhar · as pontas encaixam na grade (Shift = livre)',
  translucent: () => 'Parede translúcida: arraste para desenhar · dá para ver através, mas não passar',
  temp: () => 'Parede temporária: arraste para desenhar · some quando um token a enxergar pela primeira vez',
  window: () => 'Janela: clique num quadrado · R gira 45° (segure = devagar)',
  door: () => 'Porta: clique num quadrado · R gira 45° (segure = devagar)',
  trigarea: () => 'Área de gatilho: arraste no mapa (encaixa nos quadrados; Shift = livre)',
  pickpoint: () => 'Clique no mapa para escolher o destino do teletransporte',
  wallsel: () => 'Editar: clique para selecionar · Del apaga · porta/janela: R gira (segure = devagar)',
  fogshow: () => 'Arraste um retângulo para revelar a área aos jogadores',
  light: () => `Clique no mapa para colocar: ${presetOf(mtLightPreset).name} · Shift = posição livre · Esc termina`,
  foghide: () => 'Arraste um retângulo para esconder a área de novo',
};
function mtSync() {
  document.body.classList.toggle('mt-open', typeof tab !== 'undefined' && tab === 'maptools');
  if (!mtOpen() || mtSection !== 'scenes') mtDrawing = false;
  if (!mtOpen() || mtSection !== 'assets' || mtAsKind !== 'inter') mtPlace = null;
  if (!mtOpen() || mtSection !== 'light') mtFogTool = null;
  const mode = mtMode();
  map.setTool(mode || HidroAnnotUI.apply(tool, map));
  map.showWalls(mtOpen() && (mtSection === 'walls' || (mtSection === 'assets' && mtAsKind === 'inter')));
  map.showAreas(mtOpen() && mtSection === 'assets' && mtAsKind === 'inter');
  if (mtPlace !== 'pickpoint') mtPickAction = null;
  map.previewGrid(mode === 'layer' && $('#grp-grid').open);
  $('#edit-banner').hidden = !mode;
  if (mode) $('#edit-banner-text').textContent = MT_BANNER[mode]();
  $('#tr-draw span').textContent = mtDrawing ? 'Cancelar desenho' : (mtLayer() && mtLayer().trigger ? 'Redesenhar área' : 'Desenhar área no mapa');
  $('#tr-draw').classList.toggle('primary', mtDrawing);
  $$('[data-place]').forEach((b) => {
    const on = mtPlace === b.dataset.place;
    b.classList.toggle('active', on);
    b.querySelector('span').textContent = on ? 'Clique no mapa… (Esc termina)' : b.dataset.place === 'door' ? 'Colocar porta' : 'Colocar janela';
  });
  $$('#wall-tools [data-wt]').forEach((b) => b.classList.toggle('active', b.dataset.wt === mtWallTool));
  $$('[data-fog]').forEach((b) => b.classList.toggle('active', b.dataset.fog === mtFogTool));
  $('#wall-hint').innerHTML = {
    wallsel: 'Clique numa linha (ou no ícone da porta) para selecionar. Arraste a linha ou as pontas para ajustar. <kbd>Del</kbd> apaga. Porta/janela selecionada: <kbd>R</kbd> gira 45°; segure <kbd>R</kbd> para girar devagar.',
    wall: 'Arraste no mapa para desenhar. Comece na ponta de outra parede para emendar.',
    translucent: 'Arraste no mapa para desenhar. Translúcida: os jogadores veem o que tem do outro lado, mas não passam (vidro, grade, campo de força).',
    temp: 'Arraste no mapa para desenhar. Temporária: bloqueia a visão e o caminho até um token com visão enxergá-la pela primeira vez; aí some de vez (ilusão, parede falsa). Para os jogadores, parece parede comum.',
    window: 'Clique num quadrado: a janela ocupa o quadrado, a parede de dentro some e as paredes em volta se ligam nela. <kbd>R</kbd> gira 45° (segure para girar devagar). Dá para ver através, mas não passar.',
    door: 'Clique num quadrado: a porta ocupa o quadrado, a parede de dentro some e as paredes em volta se ligam nela. <kbd>R</kbd> gira 45° (segure para girar devagar). Clique no ícone para abrir e fechar.',
  }[mtWallTool];
}
// Esc: sai do desenho atual ou do modo de edição. Devolve true se fez algo.
function mtEscape() {
  if (mtDrawing) { mtDrawing = false; mtSync(); return true; }
  if (mtPlace) { mtPlace = null; mtTrigRedraw = false; mtSync(); mtRenderTriggers(); return true; }
  if (mtFogTool) { mtFogTool = null; mtSync(); return true; }
  if (map.selectedWall && mtMode() === 'wallsel') { map.selectWall(null); mtOnWallSelect(null); return true; }
  if (mtMode()) { openTab('chat', true); return true; }
  return false;
}

/* ================= Seções ================= */
function mtShow(sec) {
  mtSection = sec;
  $$('#mt-tabs .mt-tab').forEach((b) => b.classList.toggle('active', b.dataset.sec === sec));
  $$('.mt .mt-sec').forEach((s) => (s.hidden = s.dataset.sec !== sec));
  if (sec === 'assets') mtLoadAssets();
  if (sec === 'walls') { mtRenderWalls(); }
  if (sec === 'light') mtRenderFog();
  mtSync();
}
$$('#mt-tabs .mt-tab').forEach((b) => (b.onclick = () => mtShow(b.dataset.sec)));
$('#grp-grid').addEventListener('toggle', mtSync);

/* ================= Lista de cenas ================= */
function renderSceneList() {
  const empty = !table.scenes.length;
  $('#sl-empty').hidden = !empty;
  $('#cfg').hidden = empty;
  $('#scene-list').innerHTML = table.scenes.map((s) => {
    const base = (s.layers || [])[0];
    const thumb = base ? `background-image:url('${esc(assetUrl(base.asset))}');background-size:cover;background-position:center` : '';
    return `<li class="${s.id === viewId ? 'on' : ''}" data-id="${esc(s.id)}">
      <span class="thumb" style="background-color:${esc(s.bg)};${thumb}"></span>
      <span class="sl-text"><b>${esc(s.name)}</b><small>${s.cols} × ${s.rows} · ${(s.layers || []).length} ${(s.layers || []).length === 1 ? 'camada' : 'camadas'}</small></span>
      ${s.id === table.startScene ? '<span class="tag-start" data-tip="Cena inicial">★</span>' : ''}
      ${s.id === table.activeScene ? '<span class="tag-live">AO VIVO</span>' : ''}
    </li>`;
  }).join('');
  $$('#scene-list li').forEach((li) => (li.onclick = () => openScene(li.dataset.id)));
}

/* ================= Configurar a cena aberta ================= */
const sceneLive = () => scene() && scene().id === table.activeScene;
// aplica uma mudança na cena: redesenha, salva e (se ao vivo) manda para os jogadores
function touchScene(redrawTabs) {
  const sc = scene();
  map.setScene(sc);
  if (redrawTabs) renderScenes();
  save();
  if (sceneLive()) pushActive();
}
function fillConfig() {
  renderSceneList();
  const sc = scene();
  if (!sc) { mtRenderAssetsScene(); mtRenderWalls(); mtRenderFog(); mtSync(); return; }
  $('#cfg-name').textContent = sc.name;
  $('#cur-sw').style.background = sc.bg;
  const live = sceneLive();
  $('#sc-activate').disabled = live;
  $('#sc-activate').classList.toggle('is-live', live);
  $('#sc-activate span').textContent = live ? 'Ao vivo' : 'Mostrar aos jogadores';
  const start = table.startScene === sc.id;
  $('#sc-start').classList.toggle('on', start);
  $('#sc-start span').textContent = start ? 'Cena inicial' : 'Definir como inicial';
  $('#sc-name').value = sc.name;
  $('#sc-bg').value = sc.bg;
  $('#sc-cols').value = sc.cols;
  $('#sc-rows').value = sc.rows;
  $('#size-px').textContent = `${sc.cols * sc.cell} × ${sc.rows * sc.cell} px`;
  $('#sc-fitbase').disabled = !(sc.layers || []).length;
  $('#sc-grid').checked = sc.grid;
  $('#sc-cell').value = $('#sc-cell-r').value = sc.cell;
  $('#v-cell').textContent = sc.cell + ' px';
  $('#sc-offx').max = $('#sc-offy').max = sc.cell - 1;
  $('#sc-offx').value = sc.gridOffX || 0; $('#v-offx').textContent = (sc.gridOffX || 0) + ' px';
  $('#sc-offy').value = sc.gridOffY || 0; $('#v-offy').textContent = (sc.gridOffY || 0) + ' px';
  $('#sc-gridcolor').value = sc.gridColor;
  $('#sc-gridop').value = sc.gridOpacity;
  $('#sc-dist').value = sc.gridDist ?? 1.5;
  $('#sc-unit').value = sc.gridUnit ?? 'm';
  if (mtSel && !mtLayer()) mtSel = null;
  renderLayerList();
  mtRenderAssetsScene();
  mtRenderWalls();
  mtRenderFog();
  mtSync();
}

// campos simples da cena
const MT_FIELDS = [
  ['#sc-name', 'name', 'text'], ['#sc-bg', 'bg', 'color'], ['#sc-cols', 'cols', 'int', 5, 200], ['#sc-rows', 'rows', 'int', 5, 200],
  ['#sc-grid', 'grid', 'bool'], ['#sc-cell', 'cell', 'int', 20, 300], ['#sc-cell-r', 'cell', 'int', 20, 300],
  ['#sc-offx', 'gridOffX', 'int', 0, 299], ['#sc-offy', 'gridOffY', 'int', 0, 299],
  ['#sc-gridcolor', 'gridColor', 'color'], ['#sc-gridop', 'gridOpacity', 'num', 0, 1],
  ['#sc-dist', 'gridDist', 'num', 0.01, 1000], ['#sc-unit', 'gridUnit', 'text'],
];
for (const [sel, key, type, min, max] of MT_FIELDS) {
  const el = $(sel);
  const live = type === 'color' || type === 'bool' || el.type === 'range';
  el.addEventListener(live ? 'input' : 'change', () => {
    const sc = scene();
    if (!sc) return;
    let v = type === 'bool' ? el.checked : type === 'int' ? Math.round(Number(el.value)) : type === 'num' ? Number(el.value) : el.value;
    if (type === 'int' || type === 'num') v = Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));
    if (type === 'text') v = key === 'gridUnit' ? v.trim().slice(0, 8) : v.trim() || sc.name;
    sc[key] = v;
    if (key === 'cell') { sc.gridOffX = Math.min(sc.gridOffX || 0, v - 1); sc.gridOffY = Math.min(sc.gridOffY || 0, v - 1); }
    touchScene(['name', 'bg', 'cols', 'rows'].includes(key));
    fillConfig();
    if (key === 'grid') renderFlyout();
  });
}
$('#sc-activate').onclick = () => activate(viewId);
$('#sc-dup').onclick = () => duplicate(viewId);
$('#sc-del').onclick = () => removeScene(viewId);
$('#sc-start').onclick = () => {
  table.startScene = table.startScene === viewId ? null : viewId;
  save(); renderScenes(); fillConfig();
  note(table.startScene ? `"${scene().name}" é a cena inicial` : 'Sem cena inicial: abre a última que estava ao vivo');
};
$('#sc-fitbase').onclick = () => {
  const sc = scene();
  const base = (sc.layers || [])[0];
  if (!base) return;
  sc.cols = Math.min(200, Math.max(5, Math.round(base.w / sc.cell)));
  sc.rows = Math.min(200, Math.max(5, Math.round(base.h / sc.cell)));
  base.x = Math.round((sc.cols * sc.cell) / 2);
  base.y = Math.round((sc.rows * sc.cell) / 2);
  touchScene(true); fillConfig(); map.fit();
  note(`Cena ajustada: ${sc.cols} × ${sc.rows} quadrados`);
};

/* ================= Camadas ================= */
const mtLayer = () => { const sc = scene(); return sc && mtSel ? (sc.layers || []).find((l) => l.id === mtSel) : null; };
const ICO = {
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/></svg>',
  gm: '<svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  unlock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  trig: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 3"/></svg>',
};
function renderLayerList() {
  const sc = scene();
  const list = (sc && sc.layers) || [];
  $('#layers-count').textContent = list.length ? `(${list.length})` : '';
  // de cima para baixo, como num editor de imagem
  $('#layer-list').innerHTML = list.length ? [...list].reverse().map((l, ri) => {
    const i = list.length - 1 - ri;
    const tag = i === 0 ? '<em class="lt base">base</em>' : '';
    return `<li class="${l.id === mtSel ? 'sel' : ''}${l.hidden ? ' is-hidden' : ''}" data-id="${esc(l.id)}">
      <span class="lthumb" style="background-image:url('${esc(assetUrl(l.asset))}')"></span>
      <span class="lname"><b>${esc(l.name)}</b>${tag}${l.trigger ? `<em class="lt ${l.trigger.active ? 'on' : ''}">${ICO.trig}gatilho</em>` : ''}${l.gmOnly ? '<em class="lt gm">mestre</em>' : ''}</span>
      <span class="lbtns">
        <button data-act="up" data-tip="Subir" ${i === list.length - 1 ? 'disabled' : ''}>${ICO.up}</button>
        <button data-act="down" data-tip="Descer" ${i === 0 ? 'disabled' : ''}>${ICO.down}</button>
        <button data-act="gm" class="${l.gmOnly ? 'on' : ''}" data-tip="${l.gmOnly ? 'Só o mestre vê (clique para mostrar a todos)' : 'Todos veem (clique para deixar só o mestre)'}">${ICO.gm}</button>
        <button data-act="lock" class="${l.locked ? 'on' : ''}" data-tip="${l.locked ? 'Travada' : 'Travar no lugar'}">${l.locked ? ICO.lock : ICO.unlock}</button>
        <button data-act="hide" data-tip="${l.hidden ? 'Mostrar' : 'Esconder'}">${l.hidden ? ICO.eyeOff : ICO.eye}</button>
      </span>
    </li>`;
  }).join('') : '<li class="empty">Nenhuma camada. Adicione o mapa base.</li>';
  $$('#layer-list li[data-id]').forEach((li) => {
    const l = list.find((x) => x.id === li.dataset.id);
    li.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return mtSelect(l.id);
      const i = list.indexOf(l);
      const act = b.dataset.act;
      if (act === 'up' && i < list.length - 1) [list[i], list[i + 1]] = [list[i + 1], list[i]];
      if (act === 'down' && i > 0) [list[i], list[i - 1]] = [list[i - 1], list[i]];
      if (act === 'gm') l.gmOnly = !l.gmOnly;
      if (act === 'lock') l.locked = !l.locked;
      if (act === 'hide') l.hidden = !l.hidden;
      touchScene(false); renderLayerList();
    };
    li.ondblclick = (e) => { if (!e.target.closest('[data-act]')) renameLayer(li, l); };
  });
  renderLayerProps();
}
function renameLayer(li, l) {
  const b = li.querySelector('.lname b');
  const input = document.createElement('input');
  input.value = l.name; input.maxLength = 40; input.className = 'lrename';
  b.replaceWith(input); input.focus(); input.select();
  let done = false;
  const finish = (ok) => { if (done) return; done = true; if (ok && input.value.trim()) { l.name = input.value.trim(); touchScene(false); } renderLayerList(); };
  input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); };
  input.onblur = () => finish(true);
  input.onclick = (e) => e.stopPropagation();
}
function mtSelect(id) {
  mtSel = id;
  map.select(id);
  renderLayerList();
}
// propriedades da camada selecionada
function renderLayerProps() {
  const l = mtLayer();
  $('#layer-props').hidden = !l;
  if (!l) { mtSync(); return; }
  $('#lp-name').textContent = l.name;
  $('#lp-x').value = Math.round(l.x); $('#lp-y').value = Math.round(l.y);
  $('#lp-w').value = Math.round(l.w); $('#lp-h').value = Math.round(l.h);
  const scale = Math.round((l.w / (l.nw || l.w)) * 100);
  $('#lp-scale').value = scale; $('#v-scale').textContent = scale + '%';
  $('#lp-rot').value = l.rot; $('#v-rot').textContent = Math.round(l.rot) + '°';
  $('#lp-op').value = l.opacity; $('#v-op').textContent = Math.round(l.opacity * 100) + '%';
  const t = l.trigger;
  $('#trig-none').hidden = !!t;
  $('#trig-on').hidden = !t;
  if (t) {
    $('#tr-active').checked = t.active;
    $('#tr-clip').checked = t.clip;
    // quem está dentro da área agora
    const inside = (scene().tokens || []).filter((k) => k.x >= t.x && k.x <= t.x + t.w && k.y >= t.y && k.y <= t.y + t.h).map((k) => k.name);
    $('#trig-who').textContent = !t.active ? 'Desligado: ninguém vê esta camada.' : inside.length ? `Dentro da área agora: ${inside.join(', ')}` : 'Nenhum token dentro da área agora.';
  }
  mtSync();
}
// o mapa avisou que a camada mudou (arrastando no mapa)
function mtOnLayerChange(l, final) {
  if (l.id === mtSel) {
    $('#lp-x').value = Math.round(l.x); $('#lp-y').value = Math.round(l.y);
    $('#lp-w').value = Math.round(l.w); $('#lp-h').value = Math.round(l.h);
    const scale = Math.round((l.w / (l.nw || l.w)) * 100);
    $('#lp-scale').value = scale; $('#v-scale').textContent = scale + '%';
    $('#lp-rot').value = l.rot; $('#v-rot').textContent = Math.round(l.rot) + '°';
  }
  if (final) { save(); if (sceneLive()) pushActive(); }
}
function mtOnLayerSelect(id) { mtSel = id; renderLayerList(); }

// campos numéricos da camada
function layerEdit(fn) {
  const l = mtLayer();
  if (!l) return;
  fn(l);
  l.x = Math.round(l.x); l.y = Math.round(l.y); l.w = Math.max(8, Math.round(l.w)); l.h = Math.max(8, Math.round(l.h));
  touchScene(false);
  renderLayerProps();
}
$('#lp-x').onchange = (e) => layerEdit((l) => (l.x = Number(e.target.value) || 0));
$('#lp-y').onchange = (e) => layerEdit((l) => (l.y = Number(e.target.value) || 0));
$('#lp-w').onchange = (e) => layerEdit((l) => { const w = Number(e.target.value) || l.w; if ($('#lp-ratio').checked) l.h *= w / l.w; l.w = w; });
$('#lp-h').onchange = (e) => layerEdit((l) => { const h = Number(e.target.value) || l.h; if ($('#lp-ratio').checked) l.w *= h / l.h; l.h = h; });
$('#lp-scale').oninput = (e) => layerEdit((l) => { const k = Number(e.target.value) / 100; const r = l.h / l.w; l.w = (l.nw || l.w) * k; l.h = $('#lp-ratio').checked ? (l.nh ? l.nh * k : l.w * r) : l.h; });
$('#lp-rot').oninput = (e) => layerEdit((l) => (l.rot = Number(e.target.value)));
$('#lp-op').oninput = (e) => layerEdit((l) => (l.opacity = Number(e.target.value)));
$('#lp-natural').onclick = () => layerEdit((l) => { l.w = l.nw || l.w; l.h = l.nh || l.h; });
$('#lp-fill').onclick = () => layerEdit((l) => { const sc = scene(); l.w = sc.cols * sc.cell; l.h = sc.rows * sc.cell; l.x = l.w / 2; l.y = l.h / 2; l.rot = 0; });
$('#lp-center').onclick = () => layerEdit((l) => { const sc = scene(); l.x = (sc.cols * sc.cell) / 2; l.y = (sc.rows * sc.cell) / 2; });
$('#lp-flip').onclick = () => layerEdit((l) => (l.flipX = !l.flipX));
$('#lp-rot90').onclick = () => layerEdit((l) => (l.rot = ((l.rot + 90 + 540) % 360) - 180));
$('#lp-dup').onclick = () => {
  const sc = scene(), l = mtLayer();
  if (!l) return;
  const copy = { ...JSON.parse(JSON.stringify(l)), id: newLayerId(sc), name: `${l.name} (cópia)`.slice(0, 40), x: l.x + sc.cell, y: l.y + sc.cell };
  sc.layers.splice(sc.layers.indexOf(l) + 1, 0, copy);
  touchScene(false); mtSelect(copy.id);
};
$('#lp-del').onclick = () => {
  const sc = scene(), l = mtLayer();
  if (!l || !confirm(`Excluir a camada "${l.name}"? (a imagem continua nos Ativos)`)) return;
  sc.layers.splice(sc.layers.indexOf(l), 1);
  mtSel = null; map.select(null);
  touchScene(true); fillConfig();
};

/* ----- gatilho de área ----- */
$('#tr-draw').onclick = () => {
  if (!mtLayer()) return;
  mtDrawing = !mtDrawing;
  mtSync();
};
function mtOnTriggerDraw(r) {
  const l = mtLayer();
  if (!l || !mtDrawing) return;
  l.trigger = { ...r, active: l.trigger ? l.trigger.active : true, clip: l.trigger ? l.trigger.clip : false };
  mtDrawing = false;
  touchScene(false); renderLayerList();
  note('Área definida. Ligue o gatilho: cada jogador verá a camada quando o token dele entrar na área.');
}
function mtOnTriggerClick(id) {
  const l = (scene().layers || []).find((x) => x.id === id);
  if (!l || !l.trigger) return;
  l.trigger.active = !l.trigger.active;
  touchScene(false); renderLayerList();
  note(`${l.name}: gatilho ${l.trigger.active ? 'ligado' : 'desligado'}`);
}
$('#tr-active').onchange = (e) => layerEdit((l) => (l.trigger.active = e.target.checked));
$('#tr-clip').onchange = (e) => layerEdit((l) => (l.trigger.clip = e.target.checked));
$('#tr-del').onclick = () => layerEdit((l) => (l.trigger = null));
$('#tr-goto').onclick = () => { const t = mtLayer() && mtLayer().trigger; if (t) map.centerOn(t.x + t.w / 2, t.y + t.h / 2); };

/* ----- adicionar imagem como camada ----- */
function newLayerId(sc) {
  let n = (sc.layers || []).length + 1;
  while ((sc.layers || []).some((l) => l.id === `camada-${n}`)) n++;
  return `camada-${n}`;
}
const naturalSize = (url) => new Promise((resolve) => {
  const img = new Image();
  img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
  img.onerror = () => resolve({ w: 1000, h: 1000 });
  img.src = url;
});
async function addLayerFromAsset(file) {
  const sc = scene();
  if (!sc) return note('Crie uma cena primeiro');
  sc.layers = sc.layers || [];
  const { w, h } = await naturalSize(assetUrl(file));
  const first = !sc.layers.length;
  if (first) {
    // primeira imagem = mapa base: a cena passa a ter o tamanho dela
    sc.cols = Math.min(200, Math.max(5, Math.round(w / sc.cell)));
    sc.rows = Math.min(200, Math.max(5, Math.round(h / sc.cell)));
  }
  const W = sc.cols * sc.cell, H = sc.rows * sc.cell;
  const layer = {
    id: newLayerId(sc), name: (first ? 'Mapa base' : file.replace(/\.\w+$/, '').replace(/-/g, ' ')).slice(0, 40),
    asset: file, x: Math.round(W / 2), y: Math.round(H / 2), w, h, nw: w, nh: h,
    rot: 0, opacity: 1, flipX: false, hidden: false, gmOnly: false, locked: false, trigger: null,
  };
  sc.layers.push(layer);
  $('#asset-pop').hidden = true;
  touchScene(true);
  mtSel = layer.id; map.select(layer.id);
  fillConfig();
  if (first) { map.fit(); note(`Mapa base adicionado · cena ajustada para ${sc.cols} × ${sc.rows} quadrados`); }
  else note(`"${layer.name}" adicionada`);
}
$('#layer-add').onclick = async () => {
  await mtLoadAssets();
  const pop = $('#asset-pop');
  const imgs = mtAssets.filter((a) => !isAudio(a.file));
  $('#asset-pick').innerHTML = imgs.length ? imgs.map((a) => `<button class="asset" data-file="${esc(a.file)}" title="${esc(a.file)}"><span style="background-image:url('${esc(assetUrl(a.file))}')"></span><small>${esc(a.file)}</small></button>`).join('')
    : '<p class="sl-empty">Nenhuma imagem nos Ativos ainda.</p>';
  $$('#asset-pick .asset').forEach((b) => (b.onclick = () => addLayerFromAsset(b.dataset.file)));
  pop.hidden = false;
  const r = $('#layer-add').getBoundingClientRect();
  pop.style.left = Math.max(12, r.left - pop.offsetWidth - 12) + 'px';
  pop.style.top = Math.min(innerHeight - pop.offsetHeight - 12, Math.max(12, r.top - 80)) + 'px';
};
$('#asset-pop-close').onclick = () => ($('#asset-pop').hidden = true);
$('#asset-pop-up').onclick = () => { mtPickForLayer = true; $('#asset-file').click(); };
let mtPickForLayer = false;


/* ================= Ativos: biblioteca da campanha ================= */
const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const prettyName = (file) => file.replace(/\.\w+$/, '').replace(/-/g, ' ').slice(0, 40);
const ICO2 = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  target: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  front: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
  loop: '<svg viewBox="0 0 24 24"><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></svg>',
  rot: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/></svg>',
  secret: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/></svg>',
};
async function mtLoadAssets() {
  try { mtAssets = await api.assets.list(campaignId); } catch (e) { mtAssets = []; note(clean(e)); }
  renderAssets();
  return mtAssets;
}
function renderAssets() {
  renderObjLib();
  renderSoundLib();
}
function mtRenderAssetsScene() {
  mtRenderObjects();
  mtRenderSounds();
  mtRenderDoors();
  mtRenderTriggers();
}
// abas Objetos / Sons / Interativos
$$('#as-kinds [data-kind]').forEach((b) => (b.onclick = () => {
  mtAsKind = b.dataset.kind;
  $$('#as-kinds [data-kind]').forEach((x) => x.classList.toggle('active', x === b));
  $$('.as-pane').forEach((p) => (p.hidden = p.dataset.kind !== mtAsKind));
  mtRenderAssetsScene();
  mtSync();
}));

/* ----- Objetos (imagens soltas na mesa) ----- */
function renderObjLib() {
  const q = $('#obj-q').value.trim().toLowerCase();
  const all = mtAssets.filter((a) => !isAudio(a.file));
  const list = all.filter((a) => !q || a.file.includes(q));
  $('#obj-empty').hidden = !!all.length;
  $('#obj-grid').innerHTML = list.map((a) => `
    <div class="asset" data-file="${esc(a.file)}" draggable="true" data-tip="Clique para colocar · arraste até o mapa">
      <span style="background-image:url('${esc(assetUrl(a.file))}')"></span>
      <small>${esc(a.file)}</small><i>${kb(a.size)}</i>
      <div class="asset-acts">
        <button data-act="add" data-tip="Colocar no centro da tela">${ICO2.plus}</button>
        <button data-act="del" class="danger" data-tip="Excluir da biblioteca (vai para a Lixeira)">${ICO2.trash}</button>
      </div>
    </div>`).join('');
  $$('#obj-grid .asset').forEach((el) => {
    el.onclick = (e) => { if (!e.target.closest('[data-act="del"]')) placeObject(el.dataset.file); };
    el.querySelector('[data-act="del"]').onclick = (e) => { e.stopPropagation(); removeAsset(el.dataset.file); };
    el.ondragstart = (e) => { e.dataTransfer.setData('application/x-hidro-asset', el.dataset.file); e.dataTransfer.effectAllowed = 'copy'; };
  });
}
$('#obj-q').oninput = renderObjLib;
async function removeAsset(file) {
  if (!confirm(`Excluir "${file}" da biblioteca?`)) return;
  try { await api.assets.remove(campaignId, file); await mtLoadAssets(); note('Arquivo movido para a Lixeira'); }
  catch (e) { note(clean(e)); }
}
function newId(prefix, list) {
  let n = list.length + 1;
  while (list.some((x) => x.id === `${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}
// coloca um objeto: no ponto indicado ou no centro da tela; o lado maior ocupa 1 quadrado
async function placeObject(file, at) {
  const sc = scene();
  if (!sc) return note('Crie uma cena primeiro');
  const { w, h } = await naturalSize(assetUrl(file));
  const k = sc.cell / Math.max(w, h);
  const p = at || map.viewCenter();
  const c = sc.cell, ox = sc.gridOffX || 0, oy = sc.gridOffY || 0;
  const o = {
    id: newId('objeto', sc.objects), name: prettyName(file), asset: file,
    x: Math.floor((p.x - ox) / c) * c + c / 2 + ox, y: Math.floor((p.y - oy) / c) * c + c / 2 + oy,
    w: Math.round(w * k), h: Math.round(h * k), nw: w, nh: h, rot: 0, opacity: 1, gmOnly: false, locked: false,
  };
  sc.objects.push(o);
  if (map.tool !== 'select' && !mtMode()) setTool('select');
  map.selectObject(o.id);
  sceneChanged(); mtRenderObjects();
  note(`"${o.name}" colocado · arraste no mapa com a ferramenta Selecionar`);
}
function mtRenderObjects() {
  const sc = scene();
  const list = (sc && sc.objects) || [];
  $('#obj-count').textContent = list.length ? `(${list.length})` : '';
  $('#obj-list').innerHTML = list.length ? [...list].reverse().map((o) => `
    <li class="${o.id === map.selectedObject ? 'sel' : ''}" data-id="${esc(o.id)}">
      <span class="lthumb contain" style="background-image:url('${esc(assetUrl(o.asset))}')"></span>
      <span class="lname"><b>${esc(o.name)}</b>${o.gmOnly ? '<em class="lt gm">mestre</em>' : ''}</span>
      <span class="lbtns">
        <button data-act="front" data-tip="Trazer para a frente">${ICO2.front}</button>
        <button data-act="back" data-tip="Mandar para trás">${ICO2.back}</button>
        <button data-act="gm" class="${o.gmOnly ? 'on' : ''}" data-tip="${o.gmOnly ? 'Só o mestre vê (clique para mostrar a todos)' : 'Todos veem (clique para deixar só o mestre)'}">${ICO.gm}</button>
        <button data-act="lock" class="${o.locked ? 'on' : ''}" data-tip="${o.locked ? 'Travado' : 'Travar no lugar'}">${o.locked ? ICO.lock : ICO.unlock}</button>
        <button data-act="del" data-tip="Tirar da cena">${ICO2.trash}</button>
      </span>
    </li>`).join('') : '<li class="empty">Nenhum objeto nesta cena.</li>';
  $$('#obj-list li[data-id]').forEach((li) => {
    const o = list.find((x) => x.id === li.dataset.id);
    li.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) { if (map.tool !== 'select' && !mtMode()) setTool('select'); map.selectObject(o.id); map.centerOn(o.x, o.y); mtRenderObjects(); return; }
      const i = list.indexOf(o);
      const act = b.dataset.act;
      if (act === 'front' && i < list.length - 1) [list[i], list[i + 1]] = [list[i + 1], list[i]];
      if (act === 'back' && i > 0) [list[i], list[i - 1]] = [list[i - 1], list[i]];
      if (act === 'gm') o.gmOnly = !o.gmOnly;
      if (act === 'lock') o.locked = !o.locked;
      if (act === 'del') { list.splice(i, 1); if (map.selectedObject === o.id) map.selectObject(null); }
      map.refresh(); sceneChanged(); mtRenderObjects();
    };
    li.ondblclick = (e) => {
      if (e.target.closest('[data-act]')) return;
      const b = li.querySelector('.lname b');
      const input = document.createElement('input');
      input.value = o.name; input.maxLength = 40; input.className = 'lrename';
      b.replaceWith(input); input.focus(); input.select();
      let done = false;
      const finish = (ok) => { if (done) return; done = true; if (ok && input.value.trim()) { o.name = input.value.trim(); sceneChanged(); } mtRenderObjects(); };
      input.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') finish(true); if (ev.key === 'Escape') finish(false); };
      input.onblur = () => finish(true);
      input.onclick = (ev) => ev.stopPropagation();
    };
  });
}
function mtOnObjectSelect() { if (mtSection === 'assets' && mtAsKind === 'objects') mtRenderObjects(); }

/* ----- Sons ----- */
function renderSoundLib() {
  const list = mtAssets.filter((a) => isAudio(a.file));
  $('#snd-empty').hidden = !!list.length;
  const now = sound.previewing();
  $('#snd-lib').innerHTML = list.map((a) => `
    <li data-file="${esc(a.file)}">
      <button class="play${now === a.file ? ' on' : ''}" data-act="preview" data-tip="Ouvir (só você)">${now === a.file ? ICO2.stop : ICO2.play}</button>
      <span class="lname"><b>${esc(prettyName(a.file))}</b><small>${esc(a.file.split('.').pop().toUpperCase())} · ${kb(a.size)}</small></span>
      <span class="lbtns">
        <button data-act="add" class="txt" data-tip="Colocar no centro da tela">${ICO2.plus}Colocar</button>
        <button data-act="del" data-tip="Excluir da biblioteca">${ICO2.trash}</button>
      </span>
    </li>`).join('');
  $$('#snd-lib li').forEach((li) => {
    li.querySelector('[data-act="preview"]').onclick = () => { sound.previewFile(li.dataset.file); renderSoundLib(); setTimeout(renderSoundLib, 300); };
    li.querySelector('[data-act="add"]').onclick = () => placeSound(li.dataset.file);
    li.querySelector('[data-act="del"]').onclick = () => removeAsset(li.dataset.file);
  });
}
function placeSound(file, at) {
  const sc = scene();
  if (!sc) return note('Crie uma cena primeiro');
  const p = at || map.viewCenter();
  const c = sc.cell, ox = sc.gridOffX || 0, oy = sc.gridOffY || 0;
  const snd = {
    id: newId('som', sc.sounds), name: prettyName(file), asset: file,
    x: Math.floor((p.x - ox) / c) * c + c / 2 + ox, y: Math.floor((p.y - oy) / c) * c + c / 2 + oy,
    radius: 6, volume: 0.8, loop: true, playing: false, at: 0,
  };
  sc.sounds.push(snd);
  if (map.tool !== 'select' && !mtMode()) setTool('select');
  map.refresh(); sceneChanged(); mtRenderSounds();
  note(`Som "${snd.name}" colocado · clique no ícone no mapa para tocar`);
}
function mtRenderSounds() {
  const sc = scene();
  const list = (sc && sc.sounds) || [];
  $('#snd-count').textContent = list.length ? `(${list.length})` : '';
  $('#snd-mute').textContent = sound.muted ? 'Ouvir' : 'Silenciar';
  $('#snd-mute').classList.toggle('on', sound.muted);
  const live = sc && sc.id === table.activeScene;
  $('#snd-list').innerHTML = list.length ? list.map((x) => `
    <li class="snd" data-id="${esc(x.id)}">
      <div class="snd-top">
        <button class="play${x.playing ? ' on' : ''}" data-act="toggle" data-tip="${x.playing ? 'Parar' : 'Tocar'}${live ? '' : ' (a cena não está ao vivo: ninguém ouve)'}">${x.playing ? ICO2.stop : ICO2.play}</button>
        <span class="lname"><b>${esc(x.name)}</b><small>${x.playing ? 'tocando' : 'parado'}${x.radius > 0 ? ` · raio ${x.radius} q` : ' · cena toda'}</small></span>
        <span class="lbtns">
          <button data-act="loop" class="${x.loop ? 'on' : ''}" data-tip="${x.loop ? 'Repetindo' : 'Toca uma vez'}">${ICO2.loop}</button>
          <button data-act="find" data-tip="Mostrar no mapa">${ICO2.target}</button>
          <button data-act="del" data-tip="Tirar da cena">${ICO2.trash}</button>
        </span>
      </div>
      <div class="snd-row">
        <label>Volume<input type="range" data-f="volume" min="0" max="1" step="0.05" value="${x.volume}" /></label>
        <label>Raio<input type="number" data-f="radius" min="0" max="200" value="${x.radius}" title="Em quadrados · 0 = a cena toda ouve" /></label>
      </div>
    </li>`).join('') : '<li class="empty">Nenhum som nesta cena.</li>';
  $$('#snd-list li[data-id]').forEach((li) => {
    const x = list.find((k) => k.id === li.dataset.id);
    li.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => {
      const act = b.dataset.act;
      if (act === 'toggle') return toggleSound(x);
      if (act === 'loop') x.loop = !x.loop;
      if (act === 'find') return map.centerOn(x.x, x.y);
      if (act === 'del') list.splice(list.indexOf(x), 1);
      map.refresh(); sceneChanged(); mtRenderSounds();
    }));
    li.querySelector('[data-f="volume"]').oninput = (e) => { x.volume = Number(e.target.value); sceneChanged(); };
    li.querySelector('[data-f="radius"]').onchange = (e) => { x.radius = Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0))); map.refresh(); sceneChanged(); mtRenderSounds(); };
  });
}
$('#snd-mute').onclick = () => {
  sound.setMuted(!sound.muted);
  try { localStorage.setItem('hidro.gmMuted', sound.muted ? '1' : '0'); } catch {}
  syncSound(); mtRenderSounds();
};

/* ----- Interativos: portas ----- */
$('#di-closed').innerHTML = HidroDoorIcons.closed;
$('#di-open').innerHTML = HidroDoorIcons.open;
$('#di-window').innerHTML = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1.5" fill="currentColor" fill-opacity=".18"/><path d="M12 4v16M4 12h16"/><path d="M7 9l2-2" stroke-opacity=".8"/></svg>';
$$('[data-place]').forEach((b) => (b.onclick = () => { mtPlace = mtPlace === b.dataset.place ? null : b.dataset.place; mtSync(); }));
// o mapa avisou: porta/janela colocada num lado de quadrado
function mtOnOpeningPlace(w, joined) {
  sceneChanged(); mtRenderWalls(); mtRenderDoors();
  const what = w.kind === 'door' ? 'Porta' : 'Janela';
  note(joined ? `${what} colocada · ligada nas paredes` : `${what} colocada`);
}
// tirar porta/janela: se estava numa parede, a parede se fecha
function removeOpening(w) {
  const sc = scene();
  const res = HidroVision.removeOpening(sc, w, (prefix) => newId(prefix, sc.walls));
  if (map.selectedWall === w.id) map.selectWall(null);
  HidroVision.explore(sc);
  map.refresh(); sceneChanged(); mtRenderWalls(); mtRenderDoors();
  note(res === 'restored' ? `${w.kind === 'door' ? 'Porta' : 'Janela'} removida · a parede voltou` : 'Removida');
}
function mtRenderDoors() {
  const sc = scene();
  const doors = ((sc && sc.walls) || []).filter((w) => w.kind === 'door');
  $('#door-count').textContent = doors.length ? `(${doors.length})` : '';
  $('#door-list').innerHTML = doors.length ? doors.map((w, i) => `
    <li class="${w.id === map.selectedWall ? 'sel' : ''}" data-id="${esc(w.id)}">
      <button class="door-st${w.open ? ' open' : ''}" data-act="toggle" data-tip="${w.open ? 'Aberta · clique para fechar' : 'Fechada · clique para abrir'}">${w.open ? HidroDoorIcons.open : HidroDoorIcons.closed}</button>
      <span class="lname"><b>${esc(w.name || `Porta ${i + 1}`)}</b>${w.locked ? '<em class="lt lock">trancada</em>' : ''}${w.secret ? '<em class="lt secret">secreta</em>' : ''}</span>
      <span class="lbtns">
        <button data-act="rot" data-tip="Girar · ${HidroVision.rotOf(w)}° (com ela selecionada: R gira 45°, segure para girar devagar)">${ICO2.rot}</button>
        <button data-act="lock" class="${w.locked ? 'on' : ''}" data-tip="${w.locked ? 'Trancada: jogadores não abrem' : 'Destrancada'}">${w.locked ? ICO.lock : ICO.unlock}</button>
        <button data-act="secret" class="${w.secret ? 'on' : ''}" data-tip="${w.secret ? 'Secreta: parece parede para os jogadores' : 'Porta comum'}">${ICO2.secret}</button>
        <button data-act="find" data-tip="Mostrar no mapa">${ICO2.target}</button>
        <button data-act="del" data-tip="Apagar porta">${ICO2.trash}</button>
      </span>
    </li>`).join('') : '<li class="empty">Nenhuma porta nesta cena.</li>';
  $$('#door-list li[data-id]').forEach((li) => {
    const w = sc.walls.find((x) => x.id === li.dataset.id);
    li.onclick = (e) => { if (!e.target.closest('[data-act]')) { map.selectWall(w.id); mtRenderDoors(); mtRenderWallProps(); } };
    li.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => {
      const act = b.dataset.act;
      if (act === 'rot') { map.selectWall(w.id); mtRenderDoors(); return openRotate(); }
      if (act === 'toggle') return toggleDoor(w);
      if (act === 'find') return map.centerOn((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2);
      if (act === 'lock') w.locked = !w.locked;
      if (act === 'secret') w.secret = !w.secret;
      if (act === 'del') return removeOpening(w);
      HidroVision.explore(sc);
      map.refresh(); sceneChanged(); mtRenderDoors(); mtRenderWalls();
    }));
  });
}

/* ================= Paredes ================= */
$$('#wall-tools [data-wt]').forEach((b) => (b.onclick = () => { mtWallTool = b.dataset.wt; if (mtWallTool !== 'wallsel') { map.selectWall(null); mtRenderWallProps(); } mtSync(); }));
function mtRenderWalls() {
  const sc = scene();
  const walls = (sc && sc.walls) || [];
  const n = (k) => walls.filter((w) => w.kind === k).length;
  const plural = (v, a, b) => `${v} ${v === 1 ? a : b}`;
  const extra = [n('translucent') && plural(n('translucent'), 'translúcida', 'translúcidas'), n('temp') && plural(n('temp'), 'temporária', 'temporárias')].filter(Boolean);
  $('#wall-stats').textContent = walls.length ? [plural(n('wall'), 'parede', 'paredes'), ...extra, plural(n('door'), 'porta', 'portas'), plural(n('window'), 'janela', 'janelas')].join(' · ') : 'Nenhuma parede nesta cena ainda.';
  $('#walls-clear').disabled = !walls.length;
  mtRenderWallProps();
}
function mtRenderWallProps() {
  const sc = scene();
  const w = sc && map.selectedWall && (sc.walls || []).find((x) => x.id === map.selectedWall);
  $('#wall-props').hidden = !w;
  if (!w) return;
  const opening = HidroVision.isOpening(w);
  $('#wp-title').textContent = { wall: 'Parede', translucent: 'Parede translúcida', temp: 'Parede temporária', window: 'Janela', door: w.name || 'Porta' }[w.kind];
  // porta ↔ janela; parede ↔ translúcida ↔ temporária (parede não vira porta: porta ocupa só um quadrado)
  $('#wp-kind').hidden = !opening;
  $('#wp-wkind').hidden = opening;
  $('#wp-del-hint').hidden = !opening;
  $$('#wp-kind [data-k], #wp-wkind [data-k]').forEach((b) => b.classList.toggle('active', b.dataset.k === w.kind));
  $('#wp-temp').hidden = w.kind !== 'temp';
  $('#wp-rot').hidden = !opening;
  if (opening) $('#wp-rot-v').textContent = `${HidroVision.rotOf(w)}°`;
  if (w.kind === 'temp') {
    $('#wp-temp-st').textContent = w.seen ? 'Já foi vista: sumiu para os jogadores (você ainda a vê apagada).' : 'Ainda não foi vista: bloqueia a visão e o caminho.';
    $('#wp-temp-reset').disabled = !w.seen;
  }
  $('#wp-door').hidden = w.kind !== 'door';
  if (w.kind === 'door') {
    $('#wp-name').value = w.name || '';
    $('#wp-open').checked = !!w.open;
    $('#wp-locked').checked = !!w.locked;
    $('#wp-secret').checked = !!w.secret;
  }
}
function wallEdit(fn) {
  const sc = scene();
  const w = sc && (sc.walls || []).find((x) => x.id === map.selectedWall);
  if (!w) return;
  fn(w, sc);
  HidroVision.explore(sc);
  map.refresh(); sceneChanged(); mtRenderWalls(); mtRenderDoors();
}
$$('#wp-wkind [data-k]').forEach((b) => (b.onclick = () => wallEdit((w) => {
  w.kind = b.dataset.k;
  if (w.kind === 'temp') w.seen = false; else delete w.seen;
})));
$('#wp-temp-reset').onclick = () => wallEdit((w) => { w.seen = false; });
$$('#wp-kind [data-k]').forEach((b) => (b.onclick = () => wallEdit((w) => {
  w.kind = b.dataset.k;
  if (w.kind === 'door') { w.name = w.name || ''; w.open = !!w.open; w.locked = !!w.locked; w.secret = !!w.secret; }
  else { delete w.name; delete w.open; delete w.locked; delete w.secret; }
})));
$('#wp-name').onchange = (e) => wallEdit((w) => (w.name = e.target.value.trim().slice(0, 30)));
$('#wp-open').onchange = (e) => wallEdit((w) => (w.open = e.target.checked));
$('#wp-locked').onchange = (e) => wallEdit((w) => (w.locked = e.target.checked));
$('#wp-secret').onchange = (e) => wallEdit((w) => (w.secret = e.target.checked));
$('#wp-del').onclick = () => {
  const sc = scene();
  const w = sc && (sc.walls || []).find((x) => x.id === map.selectedWall);
  if (!w) return;
  if (HidroVision.isOpening(w)) return removeOpening(w);
  wallEdit((x) => { sc.walls.splice(sc.walls.indexOf(x), 1); map.selectWall(null); });
};
$('#walls-clear').onclick = () => {
  const sc = scene();
  if (!sc || !sc.walls.length || !confirm(`Apagar as ${sc.walls.length} paredes, portas e janelas de "${sc.name}"?`)) return;
  sc.walls.length = 0;
  map.selectWall(null);
  map.refresh(); sceneChanged(); mtRenderWalls(); mtRenderDoors();
};
// o mapa avisou: parede desenhada ou movida
function mtOnWallsChange(w) {
  sceneChanged(); mtRenderWalls(); mtRenderDoors();
  if (w && w.kind === 'temp' && w.seen) note('Essa parede temporária já está à vista de um token, então sumiu. Selecione e use "Restaurar" se quiser.');
}
function mtOnWallSelect() { mtRenderWallProps(); mtRenderDoors(); }

/* ================= Névoa de guerra ================= */
function mtRenderFog() {
  const sc = scene();
  const on = !!(sc && sc.fog && sc.fog.enabled);
  $('#fog-on').checked = on;
  $('#fog-hint').textContent = on
    ? `Ligada. ${(sc.tokens || []).some((t) => t.vision) ? 'Os jogadores enxergam pelos tokens com visão.' : 'Nenhum token com visão nesta cena ainda: os jogadores não veem nada fora do que for revelado.'}`
    : 'Os jogadores só enxergam o que os tokens com visão alcançam, e as paredes bloqueiam. O que já foi visto fica escurecido.';
  const mode = (sc && sc.fog && sc.fog.mode) || 'radius';
  const period = sc ? HidroVision.periodOf(sc) : 'day';
  const dark = period !== 'day';
  // no entardecer e na noite o modo por alcance é obrigatório
  $$('#fog-mode [data-m]').forEach((b) => { b.classList.toggle('active', dark ? b.dataset.m === 'radius' : b.dataset.m === mode); b.disabled = !on || dark; });
  $('#fog-mode-hint').textContent = dark
    ? `${period === 'night' ? 'Noite' : 'Entardecer'}: o modo por alcance é obrigatório.`
    : mode === 'dynamic'
      ? 'Dinâmica: cada token enxerga tudo o que está em linha de visão, até onde as paredes bloqueiam (o alcance do token é ignorado).'
      : 'Por alcance: cada token enxerga até o alcance dele (botão direito no token); as paredes bloqueiam dentro desse limite.';
  $$('#fog-time [data-t]').forEach((b) => b.classList.toggle('active', b.dataset.t === period));
  const f = (sc && sc.fog) || {};
  $('#fog-night').value = f.nightBase ?? 1;
  $('#fog-dusk').value = f.duskBase ?? 6;
  const RULES = {
    day: ['Cores normais.', 'Vale o modo escolhido acima: por alcance ou dinâmica.', 'Pontos de luz só dão um brilho leve; não mudam o que se vê.'],
    dusk: ['Mapa parcialmente cinza, com tom quente.', `Alcance obrigatório: todo token enxerga ${f.duskBase ?? 6} quadrados ao redor (ou a visão no escuro dele, se for maior).`, 'Áreas iluminadas em linha de visão aparecem de longe.'],
    night: ['Mapa todo em cinza; só a luz devolve a cor.', `Alcance obrigatório: todo token enxerga ${f.nightBase ?? 1} ${(f.nightBase ?? 1) === 1 ? 'quadrado' : 'quadrados'} ao redor (ou a visão no escuro dele, se for maior).`, 'Áreas iluminadas em linha de visão aparecem de longe; tochas e lanternas fazem diferença.', 'O que já foi explorado fica mais escuro.'],
  };
  $('#fog-rules').innerHTML = `<b>${{ day: 'Dia', dusk: 'Entardecer', night: 'Noite' }[period]}</b><ul>${RULES[period].map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`;
  $('#fog-bases').classList.toggle('dim', !dark);
  mtRenderLights();
  $$('[data-fog]').forEach((b) => (b.disabled = !on));
  if (!on && mtFogTool && mtFogTool !== 'light') mtFogTool = null;
  $('#fog-all').disabled = $('#fog-reset').disabled = !on;
}
$('#fog-on').onchange = (e) => {
  const sc = scene();
  if (!sc) return;
  sc.fog = { ...(sc.fog || {}), enabled: e.target.checked };
  HidroVision.explore(sc);
  map.refresh(); sceneChanged(); mtRenderFog();
  if (!e.target.checked && mtFogTool !== 'light') { mtFogTool = null; mtSync(); }
  note(e.target.checked ? 'Névoa de guerra ligada nesta cena' : 'Névoa de guerra desligada');
};
$('#fog-preview').onchange = (e) => map.setFogPreview(e.target.checked);
// período: entardecer e noite ligam a névoa (sem ela, a visão não teria limite)
$$('#fog-time [data-t]').forEach((b) => (b.onclick = () => {
  const sc = scene();
  if (!sc) return;
  const turnedOn = b.dataset.t !== 'day' && !(sc.fog && sc.fog.enabled);
  sc.fog = { ...(sc.fog || {}), time: b.dataset.t, enabled: (sc.fog && sc.fog.enabled) || b.dataset.t !== 'day' };
  HidroVision.explore(sc);
  map.refresh(); sceneChanged(); mtRenderFog();
  note(({ day: 'Dia', dusk: 'Entardecer', night: 'Noite' })[b.dataset.t] + (turnedOn ? ' · névoa de guerra ligada' : ''));
}));
for (const [sel, key, def] of [['#fog-night', 'nightBase', 1], ['#fog-dusk', 'duskBase', 6]]) {
  $(sel).onchange = (e) => {
    const sc = scene();
    if (!sc) return;
    const v = Math.max(0, Math.min(50, Math.round(Number(e.target.value)))); e.target.value = Number.isFinite(v) ? v : def;
    sc.fog = { ...(sc.fog || {}), [key]: Number.isFinite(v) ? v : def };
    HidroVision.explore(sc);
    map.refresh(); sceneChanged(); mtRenderFog();
  };
}

/* ----- pontos de luz ----- */
const LIGHT_ICON = '<svg viewBox="0 0 24 24"><path d="M12 3c2.5 3 5 5.6 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.5 1.2 2.5 2 2.5-.8-2.3 0-5 1-7z" fill="currentColor" fill-opacity=".3"/></svg>';
const CUSTOM_ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity=".15"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.3 6.3l2.1 2.1M15.6 15.6l2.1 2.1M6.3 17.7l2.1-2.1M15.6 8.4l2.1-2.1"/></svg>';
const LIGHT_SWATCHES = ['#ffb35c', '#ff7a2e', '#ffd88a', '#fff4dc', '#8ec5ff', '#7dffb0', '#c49bff', '#ff5c7a'];
const ANIM_NAMES = { none: 'Fixa', flicker: 'Tremular', pulse: 'Pulsar', blink: 'Piscar' };
// a luz personalizada que o clique no mapa coloca (guardada neste computador)
let mtCustom = { name: 'Personalizada', bright: 3, dim: 6, color: '#ffd27a', intensity: 0.8, anim: 'none', period: 2, amp: 0.5, off: 0.25 };
try { mtCustom = { ...mtCustom, ...JSON.parse(localStorage.getItem('hidro.customLight') || '{}') }; } catch {}
let mtLightOpen = null; // luz da lista com o editor aberto
const presetOf = (k) => (k === 'custom' ? mtCustom : HidroVision.LIGHT_PRESETS[k]);
const fmtS = (v) => `${String(Math.round(v * 100) / 100).replace('.', ',')} s`;
const hexToRgb = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v) || 0)).toString(16).padStart(2, '0')).join('');

// Editor de luz (cor, raios, intensidade, animação). onChange(campo, final) a cada mudança.
function lightEditorHtml(l) {
  const blink = l.anim === 'blink', none = l.anim === 'none';
  return `
    <div class="le-row"><span>Cor</span><input type="color" class="dot" data-f="color" value="${esc(l.color)}" />
      <span class="le-sw">${LIGHT_SWATCHES.map((c) => `<button data-sw="${c}" style="--c:${c}" class="${c === l.color ? 'on' : ''}"></button>`).join('')}</span></div>
    <div class="le-rgb">${['R', 'G', 'B'].map((ch, i) => `
      <label class="ch ch-${ch.toLowerCase()}"><b>${ch}</b><input type="range" data-rgb="${i}" min="0" max="255" step="1" value="${hexToRgb(l.color)[i]}" /><input type="number" data-rgbn="${i}" min="0" max="255" step="1" value="${hexToRgb(l.color)[i]}" /></label>`).join('')}
      <label class="hex"><b>#</b><input type="text" data-hex maxlength="7" spellcheck="false" value="${esc(l.color.slice(1).toUpperCase())}" /></label>
    </div>
    <div class="le-grid">
      <label>Claro <small>quadrados</small><input type="number" data-f="bright" min="0" max="100" step="0.5" value="${l.bright}" /></label>
      <label>Penumbra <small>quadrados</small><input type="number" data-f="dim" min="0.5" max="100" step="0.5" value="${l.dim}" /></label>
    </div>
    <label class="le-sl">Intensidade <b>${Math.round((l.intensity ?? 0.8) * 100)}%</b><input type="range" data-f="intensity" min="0.1" max="1" step="0.05" value="${l.intensity ?? 0.8}" /></label>
    <div class="le-row"><span>Animação</span><div class="seg small le-anim">${Object.entries(ANIM_NAMES).map(([k, n]) => `<button data-anim="${k}" class="${l.anim === k ? 'active' : ''}">${n}</button>`).join('')}</div></div>
    <div ${none ? 'hidden' : ''}>
      <label class="le-sl">${blink ? 'Intervalo entre piscadas' : 'Velocidade'} <b>${blink ? fmtS(l.period) : `1 ciclo a cada ${fmtS(l.period)}`}</b><input type="range" data-f="period" min="0.2" max="10" step="0.1" value="${l.period}" /></label>
      <label class="le-sl">${blink ? 'Quanto apaga' : 'Força'} <b>${Math.round((l.amp ?? 0.5) * 100)}%</b><input type="range" data-f="amp" min="0.05" max="1" step="0.05" value="${l.amp ?? 0.5}" /></label>
      <label class="le-sl" ${blink ? '' : 'hidden'}>Duração da piscada <b>${fmtS(l.off)}</b><input type="range" data-f="off" min="0.05" max="3" step="0.05" value="${Math.min(l.off, 3)}" /></label>
    </div>`;
}
function wireLightEditor(box, l, onChange) {
  const refresh = () => { box.innerHTML = lightEditorHtml(l); wireLightEditor(box, l, onChange); };
  box.querySelectorAll('[data-f]').forEach((inp) => {
    const f = inp.dataset.f;
    const set = (final) => {
      if (f === 'color') l.color = inp.value;
      else l[f] = Number(inp.value);
      if (f === 'dim') l.dim = Math.max(0.5, Math.min(100, l.dim || 0.5));
      if (f === 'bright') l.bright = Math.max(0, Math.min(100, l.bright || 0));
      if (l.bright > l.dim) l.bright = l.dim;
      if (f === 'off' && l.off >= l.period) l.period = Math.round((l.off + 0.1) * 10) / 10;
      const b = inp.closest('label') && inp.closest('label').querySelector('b');
      if (b) b.textContent = f === 'intensity' || f === 'amp' ? `${Math.round(l[f] * 100)}%` : f === 'period' ? (l.anim === 'blink' ? fmtS(l.period) : `1 ciclo a cada ${fmtS(l.period)}`) : f === 'off' ? fmtS(l.off) : '';
      onChange(f, final);
    };
    inp.addEventListener('input', () => set(false));
    inp.addEventListener('change', () => { set(true); if (f === 'bright' || f === 'dim' || f === 'off') refresh(); });
  });
  box.querySelectorAll('[data-sw]').forEach((b) => (b.onclick = () => { l.color = b.dataset.sw; onChange('color', true); refresh(); }));
  // RGB: barras, números e hex sempre iguais à cor; as barras mostram o degradê de cada canal
  const paintRgb = () => {
    const [r, g, b] = hexToRgb(l.color);
    box.querySelectorAll('[data-rgb]').forEach((inp) => {
      const i = Number(inp.dataset.rgb);
      const lo = [r, g, b], hi = [r, g, b];
      lo[i] = 0; hi[i] = 255;
      inp.style.background = `linear-gradient(90deg, ${rgbToHex(...lo)}, ${rgbToHex(...hi)})`;
    });
  };
  const setRgb = (i, v, final, from) => {
    const c = hexToRgb(l.color);
    c[i] = Math.max(0, Math.min(255, Math.round(Number(v)) || 0));
    l.color = rgbToHex(...c);
    box.querySelectorAll(`[data-rgb="${i}"], [data-rgbn="${i}"]`).forEach((x) => { if (x !== from) x.value = c[i]; });
    syncColor(from);
    onChange('color', final);
  };
  const syncColor = (from) => {
    const pick = box.querySelector('[data-f="color"]'); if (pick && pick !== from) pick.value = l.color;
    const hex = box.querySelector('[data-hex]'); if (hex && hex !== from) hex.value = l.color.slice(1).toUpperCase();
    box.querySelectorAll('[data-sw]').forEach((b) => b.classList.toggle('on', b.dataset.sw === l.color));
    if (from && from.dataset.f === 'color') { const c = hexToRgb(l.color); box.querySelectorAll('[data-rgb], [data-rgbn]').forEach((x) => (x.value = c[Number(x.dataset.rgb ?? x.dataset.rgbn)])); }
    paintRgb();
  };
  box.querySelectorAll('[data-rgb]').forEach((inp) => {
    inp.addEventListener('input', () => setRgb(Number(inp.dataset.rgb), inp.value, false, inp));
    inp.addEventListener('change', () => setRgb(Number(inp.dataset.rgb), inp.value, true, inp));
  });
  box.querySelectorAll('[data-rgbn]').forEach((inp) => inp.addEventListener('change', () => setRgb(Number(inp.dataset.rgbn), inp.value, true, inp)));
  const hexIn = box.querySelector('[data-hex]');
  if (hexIn) {
    hexIn.addEventListener('keydown', (e) => e.stopPropagation());
    hexIn.addEventListener('input', () => {
      const v = hexIn.value.replace(/[^0-9a-f]/gi, '').slice(0, 6);
      if (v.length === 6) { l.color = '#' + v.toLowerCase(); const c = hexToRgb(l.color); box.querySelectorAll('[data-rgb], [data-rgbn]').forEach((x) => (x.value = c[Number(x.dataset.rgb ?? x.dataset.rgbn)])); syncColor(hexIn); onChange('color', false); }
    });
    hexIn.addEventListener('change', () => { hexIn.value = l.color.slice(1).toUpperCase(); onChange('color', true); });
  }
  const pickIn = box.querySelector('[data-f="color"]');
  if (pickIn) pickIn.addEventListener('input', () => syncColor(pickIn));
  paintRgb();
  box.querySelectorAll('[data-anim]').forEach((b) => (b.onclick = () => {
    l.anim = b.dataset.anim;
    // cada animação começa com valores que fazem sentido
    if (l.anim === 'blink') { l.period = l.period > 0.3 ? l.period : 1.5; l.amp = 1; l.off = Math.min(l.off || 0.25, l.period * 0.6); }
    else if (l.anim !== 'none' && l.amp >= 1) l.amp = 0.5;
    onChange('anim', true); refresh();
  }));
}

$('#light-presets').innerHTML = Object.entries(HidroVision.LIGHT_PRESETS).map(([k, p]) => `
  <button class="lp" data-preset="${k}" style="--lc:${p.color}" data-tip="${p.name}: claro ${p.bright} q, penumbra ${p.dim} q · ${ANIM_NAMES[p.anim].toLowerCase()}">${LIGHT_ICON}<span>${p.name}</span></button>`).join('')
  + `<button class="lp custom" data-preset="custom" data-tip="Personalizada: escolha cor, raios, intensidade e animação">${CUSTOM_ICON}<span>Personalizada</span></button>`;
$$('#light-presets [data-preset]').forEach((b) => (b.onclick = () => {
  const same = mtFogTool === 'light' && mtLightPreset === b.dataset.preset;
  mtLightPreset = b.dataset.preset;
  mtFogTool = same ? null : 'light';
  mtSync(); mtRenderLights();
}));
function renderCustomEditor() {
  const box = $('#light-custom');
  const show = mtLightPreset === 'custom' && mtFogTool === 'light';
  box.hidden = !show;
  $('[data-preset="custom"]').style.setProperty('--lc', mtCustom.color);
  if (!show) return;
  box.innerHTML = `<div class="le-head">${CUSTOM_ICON}<b>Luz personalizada</b><small>clique no mapa para colocar</small></div><div class="le-body"></div>`;
  const body = box.querySelector('.le-body');
  body.innerHTML = lightEditorHtml(mtCustom);
  wireLightEditor(body, mtCustom, () => {
    try { localStorage.setItem('hidro.customLight', JSON.stringify(mtCustom)); } catch {}
    $('[data-preset="custom"]').style.setProperty('--lc', mtCustom.color);
  });
}
function mtLightPreview() { return presetOf(mtLightPreset); }
function mtOnLightPlace(x, y) {
  const sc = scene();
  if (!sc) return;
  sc.lights = sc.lights || [];
  const p = presetOf(mtLightPreset);
  const n = sc.lights.filter((l) => l.preset === mtLightPreset).length + 1;
  const { name, ...spec } = p;
  sc.lights.push({ id: newId('luz', sc.lights), name: `${name} ${n}`, x, y, preset: mtLightPreset, ...HidroVision.LIGHT_DEFAULTS, ...spec, on: true });
  HidroVision.explore(sc);
  map.refresh(); sceneChanged(); mtRenderLights();
  if (HidroVision.periodOf(sc) === 'day') note('Luz colocada · de dia ela só brilha; mude o período para Entardecer ou Noite para ela iluminar');
}
function mtToggleLight(l) {
  l.on = l.on === false;
  HidroVision.explore(scene());
  map.refresh(); sceneChanged(); mtRenderLights();
  note(`${l.name}: ${l.on ? 'acesa' : 'apagada'}`);
}
function mtRenderLights() {
  const sc = scene();
  const list = (sc && sc.lights) || [];
  $$('#light-presets [data-preset]').forEach((b) => b.classList.toggle('active', mtFogTool === 'light' && b.dataset.preset === mtLightPreset));
  renderCustomEditor();
  $('#light-count').textContent = list.length ? `(${list.length})` : '';
  $('#light-allon').disabled = $('#light-alloff').disabled = !list.length;
  const GEAR = '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>';
  $('#light-list').innerHTML = list.length ? list.map((l) => `
    <li class="lgt${l.on === false ? ' off' : ''}${mtLightOpen === l.id ? ' open' : ''}" data-id="${esc(l.id)}">
      <div class="snd-top">
        <button class="lsw" data-act="toggle" style="--lc:${esc(l.color)}" data-tip="${l.on === false ? 'Acender' : 'Apagar'}">${LIGHT_ICON}</button>
        <span class="lname"><b>${esc(l.name)}</b><small>${l.on === false ? 'apagada' : 'acesa'} · ${l.bright}/${l.dim} q · ${ANIM_NAMES[l.anim || 'none'].toLowerCase()}</small></span>
        <span class="lbtns">
          <button data-act="edit" class="${mtLightOpen === l.id ? 'on' : ''}" data-tip="Ajustar cor, raios e animação">${GEAR}</button>
          <button data-act="find" data-tip="Mostrar no mapa">${ICO2.target}</button>
          <button data-act="del" data-tip="Apagar luz">${ICO2.trash}</button>
        </span>
      </div>
      ${mtLightOpen === l.id ? '<div class="le-body"></div>' : ''}
    </li>`).join('') : '<li class="empty">Nenhuma luz nesta cena.</li>';
  $$('#light-list li[data-id]').forEach((li) => {
    const l = list.find((x) => x.id === li.dataset.id);
    li.querySelectorAll('.snd-top [data-act]').forEach((b) => (b.onclick = () => {
      const act = b.dataset.act;
      if (act === 'toggle') return mtToggleLight(l);
      if (act === 'edit') { mtLightOpen = mtLightOpen === l.id ? null : l.id; return mtRenderLights(); }
      if (act === 'find') return map.centerOn(l.x, l.y);
      if (act === 'del') { list.splice(list.indexOf(l), 1); HidroVision.explore(sc); map.refresh(); sceneChanged(); mtRenderLights(); }
    }));
    const body = li.querySelector('.le-body');
    if (body) {
      Object.keys(HidroVision.LIGHT_DEFAULTS).forEach((k) => { if (l[k] === undefined) l[k] = HidroVision.LIGHT_DEFAULTS[k]; });
      body.innerHTML = lightEditorHtml(l);
      wireLightEditor(body, l, (f, final) => {
        if (f === 'bright' || f === 'dim') HidroVision.explore(sc);
        map.refresh();
        if (final) { sceneChanged(); const small = li.querySelector('.lname small'); if (small) small.textContent = `${l.on === false ? 'apagada' : 'acesa'} · ${l.bright}/${l.dim} q · ${ANIM_NAMES[l.anim || 'none'].toLowerCase()}`; }
        else save();
      });
    }
  });
}
$('#light-allon').onclick = () => { const sc = scene(); (sc.lights || []).forEach((l) => (l.on = true)); HidroVision.explore(sc); map.refresh(); sceneChanged(); mtRenderLights(); };
$('#light-alloff').onclick = () => { const sc = scene(); (sc.lights || []).forEach((l) => (l.on = false)); map.refresh(); sceneChanged(); mtRenderLights(); };
$$('#fog-mode [data-m]').forEach((b) => (b.onclick = () => {
  const sc = scene();
  if (!sc || !sc.fog || !sc.fog.enabled) return;
  sc.fog.mode = b.dataset.m;
  HidroVision.explore(sc);
  map.refresh(); sceneChanged(); mtRenderFog();
  note(b.dataset.m === 'dynamic' ? 'Iluminação dinâmica: visão até as paredes' : 'Iluminação por alcance: visão até o limite de cada token');
}));
$$('[data-fog]').forEach((b) => (b.onclick = () => { mtFogTool = mtFogTool === b.dataset.fog ? null : b.dataset.fog; mtSync(); }));
function mtOnFogRect(r, show) {
  const sc = scene();
  if (!sc) return;
  HidroVision.paint(sc, r, show);
  map.refresh(); sceneChanged();
}
$('#fog-all').onclick = () => { const sc = scene(); if (!sc) return; HidroVision.paint(sc, null, true); map.refresh(); sceneChanged(); note('Cena toda revelada'); };
$('#fog-reset').onclick = () => {
  const sc = scene();
  if (!sc || !confirm('Esconder tudo de novo? O que os jogadores já exploraram volta a ficar preto.')) return;
  HidroVision.paint(sc, null, false);
  HidroVision.explore(sc); // o que os tokens veem agora continua visível
  map.refresh(); sceneChanged();
};

/* ================= Enviar arquivos (botões, soltar no painel ou no mapa) ================= */
let mtUploadKind = 'image';
$('#obj-up').onclick = () => { mtPickForLayer = false; mtUploadKind = 'image'; $('#asset-file').click(); };
$('#snd-up').onclick = () => { mtPickForLayer = false; mtUploadKind = 'audio'; $('#asset-file').click(); };
const okImage = (t) => /^image\/(png|jpeg|webp|gif)$/.test(t);
const okAudio = (f) => /^audio\/(mpeg|mp3|ogg|wav|x-wav|wave|mp4|x-m4a)$/.test(f.type) || /\.(mp3|ogg|wav|m4a)$/i.test(f.name);
async function uploadFiles(files) {
  const added = [];
  for (const f of files) {
    if (!okImage(f.type) && !okAudio(f)) { note(`${f.name}: use PNG, JPG, WEBP, GIF, MP3, OGG, WAV ou M4A`); continue; }
    note(`Enviando ${f.name}…`);
    let data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
    // alguns sistemas não informam o tipo do áudio: deduz pela extensão
    if (/^data:(application\/octet-stream)?;/.test(data)) {
      const ext = f.name.split('.').pop().toLowerCase();
      data = data.replace(/^data:[^;]*;/, `data:${{ mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4' }[ext]};`);
    }
    try { const a = await api.assets.add(campaignId, { name: f.name, data }); if (!window.hidro) mtMock[a.file] = data; added.push(a); }
    catch (e) { note(`${f.name}: ${clean(e)}`); }
  }
  await mtLoadAssets();
  const last = added[added.length - 1];
  if (last && mtPickForLayer && !isAudio(last.file)) addLayerFromAsset(last.file);
  mtPickForLayer = false;
  return added;
}
$('#asset-file').onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  const added = await uploadFiles(files);
  if (added.some((a) => isAudio(a.file)) && mtUploadKind === 'audio') renderSoundLib();
};
const mtDrop = $('.mt .mt-sec[data-sec="assets"]');
mtDrop.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); mtDrop.classList.add('dragover'); } });
mtDrop.addEventListener('dragleave', (e) => { if (!mtDrop.contains(e.relatedTarget)) mtDrop.classList.remove('dragover'); });
mtDrop.addEventListener('drop', (e) => { e.preventDefault(); mtDrop.classList.remove('dragover'); uploadFiles([...e.dataTransfer.files]); });
// arrastar da biblioteca (ou do computador) direto para o mapa
const mapEl = $('#map');
mapEl.addEventListener('dragover', (e) => {
  const t = [...e.dataTransfer.types];
  if (scene() && (t.includes('application/x-hidro-asset') || t.includes('Files'))) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
});
mapEl.addEventListener('drop', async (e) => {
  if (!scene()) return;
  e.preventDefault();
  const at = map.worldAt(e.clientX, e.clientY);
  const file = e.dataTransfer.getData('application/x-hidro-asset');
  if (file) return isAudio(file) ? placeSound(file, at) : placeObject(file, at);
  const added = await uploadFiles([...e.dataTransfer.files]);
  for (const a of added) { if (isAudio(a.file)) placeSound(a.file, at); else await placeObject(a.file, at); }
});

/* ================= Teclado ================= */
document.addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || !scene()) return;
  if (e.key !== 'Delete' && e.key !== 'Backspace') return;
  // parede selecionada (Paredes › Editar)
  if (map.tool === 'wallsel' && map.selectedWall) { e.preventDefault(); $('#wp-del').click(); return; }
  // objeto selecionado (ferramenta Selecionar)
  if (map.tool === 'select' && map.selectedObject) {
    e.preventDefault();
    const sc = scene();
    const o = sc.objects.find((x) => x.id === map.selectedObject);
    if (o) { sc.objects.splice(sc.objects.indexOf(o), 1); map.selectObject(null); map.refresh(); sceneChanged(); mtRenderObjects(); note(`"${o.name}" tirado da cena`); }
  }
});
// camadas: setas movem, Del apaga, Ctrl+D duplica
document.addEventListener('keydown', (e) => {
  if (!mtEditing() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const l = mtLayer();
  if (!l) return;
  const step = e.shiftKey ? 10 : 1;
  const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (mv && !l.locked) { e.preventDefault(); e.stopImmediatePropagation(); layerEdit((x) => { x.x += mv[0]; x.y += mv[1]; }); }
  if (e.key === 'Delete') { e.preventDefault(); $('#lp-del').click(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); $('#lp-dup').click(); }
}, true);

/* ================= Girar porta/janela (tecla R com ela selecionada) ================= */
let rotId = null; // porta/janela sendo girada
const selOpening = () => {
  const sc = scene();
  const w = sc && map.selectedWall && (sc.walls || []).find((x) => x.id === map.selectedWall);
  return w && HidroVision.isOpening(w) ? w : null;
};
function openRotate() {
  const w = selOpening();
  if (!w) return;
  rotId = w.id;
  const pop = $('#rot-pop');
  $('#rot-title').textContent = `Girar ${w.kind === 'door' ? (w.name || 'porta') : 'janela'}`;
  showRot(HidroVision.rotOf(w));
  pop.hidden = false;
  // perto da porta, sem cobrir o quadrado dela
  const p = map.screenAt((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2);
  const left = p.x + 40 + pop.offsetWidth < innerWidth - 12 ? p.x + 40 : p.x - 40 - pop.offsetWidth;
  pop.style.left = Math.max(12, left) + 'px';
  pop.style.top = Math.min(innerHeight - pop.offsetHeight - 12, Math.max(12, p.y - pop.offsetHeight / 2)) + 'px';
  $('#rot-n').focus(); $('#rot-n').select();
}
function closeRotate() { $('#rot-pop').hidden = true; if (!rHold) rotId = null; }
function showRot(deg) {
  $('#rot-r').value = deg; $('#rot-n').value = deg;
  $('#v-rot2').textContent = `${deg}°`;
  $('#rot-needle').style.transform = `rotate(${deg}deg)`;
  $$('#rot-quick [data-deg]').forEach((b) => b.classList.toggle('on', Number(b.dataset.deg) % 360 === deg % 360 && (deg !== 0 || b.dataset.deg === '0')));
}
// aplica o ângulo; final = soltou o controle (salva e manda para os jogadores).
// spinning = girando com o R segurado: não marca a névoa como explorada no meio do giro.
function applyRot(deg, final, spinning) {
  const sc = scene();
  const w = sc && (sc.walls || []).find((x) => x.id === rotId);
  if (!w) { closeRotate(); return null; }
  deg = Math.max(0, Math.min(360, Math.round(Number(deg) || 0)));
  showRot(deg);
  if (HidroVision.rotOf(w) !== deg % 360) {
    HidroVision.rotateOpening(sc, w, deg, (prefix) => newId(prefix, sc.walls));
    map.selectWall(rotId);
    if (!spinning) HidroVision.explore(sc);
    map.refresh();
    if (!final && !spinning) save();
  }
  if (final) { HidroVision.explore(sc); map.refresh(); sceneChanged(); mtRenderWalls(); mtRenderDoors(); }
  return (sc.walls || []).find((x) => x.id === rotId) || null;
}
$('#rot-r').oninput = (e) => applyRot(e.target.value, false);
$('#rot-r').onchange = (e) => applyRot(e.target.value, true);
$('#rot-n').onchange = (e) => applyRot(e.target.value, true);
$('#rot-n').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { applyRot(e.target.value, true); closeRotate(); } if (e.key === 'Escape') closeRotate(); };
$$('#rot-quick [data-deg]').forEach((b) => (b.onclick = () => applyRot(b.dataset.deg, true)));
$('#rot-ok').onclick = closeRotate;
$('#wp-rot').onclick = openRotate;
document.addEventListener('mousedown', (e) => { if (!$('#rot-pop').hidden && !e.target.closest('#rot-pop, #wp-rot, #door-list')) closeRotate(); });
// R com uma porta/janela selecionada: toque = próximo ângulo de 45 em 45° (inclui as diagonais);
// segurar = gira devagar e sem parar (uma volta em 4 s) até soltar. Com a janelinha aberta, [ e ] giram de 15 em 15°.
const SPIN_DEG_PER_S = 90;
let rHold = null; // { deg, timer, raf, last, holding }
function rotBadge(w, deg) {
  const el = $('#rot-badge');
  const p = map.screenAt((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2);
  el.textContent = `${deg}°`;
  el.hidden = false;
  el.style.left = p.x + 'px'; el.style.top = p.y - 34 + 'px';
  clearTimeout(rotBadge.t);
  rotBadge.t = setTimeout(() => { if (!rHold) el.hidden = true; }, 900);
}
function spin(now) {
  if (!rHold || !rHold.holding) return;
  const dt = Math.min(0.1, (now - rHold.last) / 1000);
  rHold.last = now;
  rHold.deg = (rHold.deg + SPIN_DEG_PER_S * dt) % 360;
  const w = applyRot(Math.floor(rHold.deg) % 360, false, true);
  if (w) rotBadge(w, Math.floor(rHold.deg) % 360);
  rHold.raf = requestAnimationFrame(spin);
}
function endHold(commit) {
  if (!rHold) return;
  clearTimeout(rHold.timer); cancelAnimationFrame(rHold.raf);
  const h = rHold;
  rHold = null;
  if (!commit) return;
  const deg = h.holding ? Math.floor(h.deg) % 360 : (Math.floor(h.deg / 45) + 1) * 45 % 360;
  const w = applyRot(deg, true);
  if (w) rotBadge(w, deg);
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const inRot = !!(e.target.closest && e.target.closest('#rot-pop'));
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !inRot;
  if (typing) return;
  const k = e.key.toLowerCase();
  if (k === 'r' && map.tool !== 'door' && map.tool !== 'window' && e.target.id !== 'rot-n' && selOpening()) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat || rHold) return;
    const w = selOpening();
    rotId = w.id;
    rHold = { deg: HidroVision.rotOf(w), holding: false };
    rHold.timer = setTimeout(() => { if (!rHold) return; rHold.holding = true; rHold.last = performance.now(); rHold.raf = requestAnimationFrame(spin); }, 220);
    return;
  }
  if (!$('#rot-pop').hidden && (e.key === '[' || e.key === ']' || e.key === '{' || e.key === '}')) {
    e.preventDefault(); e.stopImmediatePropagation();
    const step = e.shiftKey ? 1 : 15;
    const cur = Number($('#rot-n').value) || 0;
    applyRot((((cur + (e.key === ']' || e.key === '}' ? step : -step)) % 360) + 360) % 360, true);
  }
}, true);
document.addEventListener('keyup', (e) => {
  if (e.key.toLowerCase() !== 'r' || !rHold) return;
  e.preventDefault(); e.stopImmediatePropagation();
  endHold(true);
}, true);
window.addEventListener('blur', () => endHold(true)); // soltou o R fora da janela

/* ================= Áreas de gatilho (Ativos › Interativos) ================= */
let mtTrigSel = null;     // área selecionada
let mtTrigRedraw = false; // redesenhando a área da selecionada
let mtPickAction = null;  // { trig, i } ação esperando um ponto no mapa (teletransporte)
const WHEN_NAMES = { enter: 'Ao passar por cima', leave: 'Ao sair', click: 'Ao clicar', both: 'Clique ou passar por cima' };
const REPEAT_NAMES = { once: 'Uma vez', perPlayer: 'Uma vez por jogador', always: 'Sempre' };
const ACTION_NAMES = { door: 'Porta', sound: 'Som da cena', sfx: 'Efeito sonoro', light: 'Luz', image: 'Mostrar imagem', html: 'Cartão HTML/CSS', chat: 'Mensagem no chat', reveal: 'Revelar a área na névoa', teleport: 'Teletransportar o token' };
const ICON_NAMES = { alert: 'Exclamação', question: 'Interrogação', hand: 'Mão', eye: 'Olho', scroll: 'Pergaminho', star: 'Estrela', door: 'Porta', none: 'Sem ícone' };
const areaIcon = (k) => `<svg viewBox="0 0 24 24">${(window.HidroAreaIcons || {})[k] || ''}</svg>`;
const mtTrig = () => { const sc = scene(); return sc && mtTrigSel ? (sc.triggers || []).find((t) => t.id === mtTrigSel) : null; };

$('#trig-new').onclick = () => { mtTrigRedraw = false; mtPlace = mtPlace === 'trigarea' ? null : 'trigarea'; mtSync(); };
function mtOnAreaDraw(r) {
  const sc = scene();
  if (!sc) return;
  sc.triggers = sc.triggers || [];
  if (mtTrigRedraw && mtTrig()) {
    Object.assign(mtTrig(), r);
    note('Área redesenhada');
  } else {
    const t = { id: newId('gatilho', sc.triggers), name: `Gatilho ${sc.triggers.length + 1}`, ...r, on: true, when: 'enter', who: 'players', repeat: 'once', audience: 'self', near: true, visible: false, icon: 'alert', label: '', used: false, usedBy: [], actions: [] };
    sc.triggers.push(t);
    mtTrigSel = t.id;
    note('Área criada · agora escolha quando ela dispara e as ações');
  }
  mtTrigRedraw = false; mtPlace = null;
  map.selectArea(mtTrigSel);
  sceneChanged(); mtSync(); mtRenderTriggers();
}
function mtOnAreaSelect(id) {
  mtTrigSel = id;
  // abre o painel na aba certa, se estiver fechado
  if (!(tab === 'maptools' && mtSection === 'assets' && mtAsKind === 'inter')) {
    openTab('maptools', true); mtShow('assets');
    $('#as-kinds [data-kind="inter"]').click();
  }
  mtRenderTriggers();
  const ed = $('#trig-edit'); if (!ed.hidden) ed.scrollIntoView({ block: 'nearest' });
}
function mtOnPickPoint(x, y) {
  if (!mtPickAction) return;
  const a = mtPickAction.trig.actions[mtPickAction.i];
  if (a) { a.x = x; a.y = y; }
  mtPickAction = null; mtPlace = null;
  sceneChanged(); mtSync(); mtRenderTriggers();
  note('Destino do teletransporte escolhido');
}

function mtRenderTriggers() {
  const sc = scene();
  const list = (sc && sc.triggers) || [];
  if (mtTrigSel && !mtTrig()) mtTrigSel = null;
  $('#trig-count').textContent = list.length ? `(${list.length})` : '';
  $('#trig-new').textContent = mtPlace === 'trigarea' && !mtTrigRedraw ? 'Desenhe no mapa…' : '+ Nova área';
  $('#trig-new').classList.toggle('on', mtPlace === 'trigarea' && !mtTrigRedraw);
  $('#trig-list').innerHTML = list.length ? list.map((t) => {
    const used = t.repeat === 'once' && t.used;
    return `<li class="${t.id === mtTrigSel ? 'sel' : ''}${t.on === false || used ? ' is-hidden' : ''}" data-id="${esc(t.id)}">
      <span class="trig-ic w-${t.when}">${areaIcon(t.when === 'click' || t.when === 'both' ? 'hand' : t.when === 'leave' ? 'door' : 'star')}</span>
      <span class="lname"><b>${esc(t.name)}</b><small>${WHEN_NAMES[t.when]} · ${(t.actions || []).length} ${(t.actions || []).length === 1 ? 'ação' : 'ações'} · ${REPEAT_NAMES[t.repeat].toLowerCase()}${used ? ' · já disparou' : ''}${t.visible ? ' · visível' : ''}</small></span>
      <span class="lbtns">
        <button data-act="on" class="${t.on === false ? '' : 'on'}" data-tip="${t.on === false ? 'Desligado (clique para ligar)' : 'Ligado (clique para desligar)'}">${t.on === false ? ICO.eyeOff : ICO.eye}</button>
        <button data-act="find" data-tip="Mostrar no mapa">${ICO2.target}</button>
        <button data-act="del" data-tip="Apagar área">${ICO2.trash}</button>
      </span></li>`;
  }).join('') : '<li class="empty">Nenhuma área de gatilho nesta cena.</li>';
  $$('#trig-list li[data-id]').forEach((li) => {
    const t = list.find((x) => x.id === li.dataset.id);
    li.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) { mtTrigSel = mtTrigSel === t.id ? null : t.id; map.selectArea(mtTrigSel); return mtRenderTriggers(); }
      if (b.dataset.act === 'on') t.on = t.on === false;
      if (b.dataset.act === 'find') return map.centerOn(t.x + t.w / 2, t.y + t.h / 2);
      if (b.dataset.act === 'del') { if (!confirm(`Apagar a área "${t.name}"?`)) return; list.splice(list.indexOf(t), 1); if (mtTrigSel === t.id) mtTrigSel = null; }
      map.refresh(); sceneChanged(); mtRenderTriggers();
    };
  });
  map.selectArea(mtTrigSel);
  renderTrigEditor();
}

function optList(items, cur, empty) {
  if (!items.length) return `<option value="">${esc(empty)}</option>`;
  return items.map(([v, n]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
}
function actionHtml(a, i, n) {
  const sc = scene();
  const doors = (sc.walls || []).filter((w) => w.kind === 'door').map((w, k) => [w.id, w.name || `Porta ${k + 1}`]);
  const lights = (sc.lights || []).map((l) => [l.id, l.name]);
  const sounds = (sc.sounds || []).map((s) => [s.id, s.name]);
  const imgs = mtAssets.filter((x) => !isAudio(x.file)).map((x) => [x.file, x.file]);
  const auds = mtAssets.filter((x) => isAudio(x.file)).map((x) => [x.file, x.file]);
  let body = '';
  if (a.type === 'door') body = `<div class="af2"><select data-af="target">${optList(doors, a.target, 'Nenhuma porta na cena')}</select><select data-af="op">${optList([['open', 'Abrir'], ['close', 'Fechar'], ['toggle', 'Alternar']], a.op)}</select></div>`;
  if (a.type === 'light') body = `<div class="af2"><select data-af="target">${optList(lights, a.target, 'Nenhuma luz na cena')}</select><select data-af="op">${optList([['on', 'Acender'], ['off', 'Apagar'], ['toggle', 'Alternar']], a.op)}</select></div>`;
  if (a.type === 'sound') body = `<div class="af2"><select data-af="target">${optList(sounds, a.target, 'Nenhum som na cena')}</select><select data-af="op">${optList([['play', 'Tocar'], ['stop', 'Parar']], a.op)}</select></div>`;
  if (a.type === 'sfx') body = `<select data-af="asset">${optList(auds, a.asset, 'Envie um som nos Ativos › Sons')}</select><label class="le-sl">Volume <b>${Math.round((a.volume ?? 0.8) * 100)}%</b><input type="range" data-af="volume" min="0" max="1" step="0.05" value="${a.volume ?? 0.8}" /></label><p class="hint">Toca uma vez para quem vê o resultado (não precisa colocar no mapa).</p>`;
  if (a.type === 'image') body = `<select data-af="asset">${optList(imgs, a.asset, 'Envie uma imagem nos Ativos › Objetos')}</select><input type="text" data-af="title" maxlength="80" placeholder="Título (opcional)" value="${esc(a.title)}" /><textarea data-af="caption" rows="2" maxlength="300" placeholder="Legenda (opcional)">${esc(a.caption)}</textarea>`;
  if (a.type === 'html') body = `
    <input type="text" data-af="title" maxlength="80" placeholder="Título da janela" value="${esc(a.title)}" />
    <label class="code-l">HTML<textarea class="code" data-af="html" rows="7" spellcheck="false">${esc(a.html)}</textarea></label>
    <label class="code-l">CSS<textarea class="code" data-af="css" rows="5" spellcheck="false">${esc(a.css)}</textarea></label>
    <label class="code-l">JavaScript<textarea class="code" data-af="js" rows="6" spellcheck="false" placeholder="// opcional. Ex.: document.querySelector('button').onclick = () => hidro.close();">${esc(a.js)}</textarea></label>
    <div class="af2"><label class="inl">Largura<input type="number" data-af="width" min="240" max="1000" step="10" value="${a.width || 520}" /> px</label><label class="inl" data-tip="Vazio = automática (segue o conteúdo)">Altura<input type="number" data-af="height" min="0" max="1200" step="10" placeholder="auto" value="${a.height || ''}" /> px</label></div>
    <div class="af2"><button class="btn" data-aact="preview">Pré-visualizar</button></div>
    <details class="hint js-help"><summary>Como funciona o cartão</summary>
      <p>Escreva um trecho de HTML ou cole uma <b>página completa</b> (<code>&lt;!DOCTYPE html&gt;…</code>); o CSS e o JavaScript dos outros campos entram nela. Vale tudo: scripts e bibliotecas de qualquer endereço, <code>fetch</code>, WebSocket, canvas, áudio, workers, iframes, formulários, <code>alert</code>/<code>prompt</code>, tela cheia, <code>localStorage</code> (guardado por cartão no app de quem vê). Até 300 mil caracteres por campo.</p>
      <p><code>{{img:arquivo.png}}</code> no HTML ou no CSS põe uma imagem dos Ativos. No JavaScript: <code>hidro.asset('arquivo.png')</code> dá o endereço de uma imagem ou som; <code>hidro.close()</code> fecha a janela; <code>hidro.info.viewer</code> é o nome de quem vê, <code>hidro.info.gm</code> diz se é o mestre e <code>hidro.info.trigger</code> é o nome da área.</p>
      <p>Esc fecha a janela, a não ser que seu script use a tecla (<code>preventDefault</code>). Layout todo em <code>100vh</code> ou <code>position: fixed</code>: escolha uma altura fixa. Erros, <code>console.error</code> e arquivos que não carregaram aparecem para você num aviso.</p>
      <p>A única coisa que o cartão não faz é mexer na página da mesa em volta dele (o login do jogador e o app), para um cartão não conseguir agir no lugar de quem está vendo.</p></details>`;
  if (a.type === 'chat') body = `<textarea data-af="text" rows="2" maxlength="500" placeholder="Ex.: Um rangido ecoa pelo corredor…">${esc(a.text)}</textarea><select data-af="to">${optList([['all', 'Para todos'], ['self', 'Só para quem ativou (e o mestre)'], ['gm', 'Só para o mestre']], a.to)}</select>`;
  if (a.type === 'reveal') body = `<p class="hint">Revela na névoa de guerra a área inteira deste gatilho.</p>`;
  if (a.type === 'teleport') body = `<div class="af2"><span class="tp">${Number.isFinite(a.x) ? `Destino: coluna ${Math.floor(a.x / sc.cell) + 1}, linha ${Math.floor(a.y / sc.cell) + 1}` : 'Sem destino'}</span><button class="btn" data-aact="pick">${mtPickAction && mtPickAction.i === i ? 'Clique no mapa…' : 'Escolher no mapa'}</button></div><p class="hint">Move o token que ativou para o ponto escolhido (atravessa paredes).</p>`;
  return `<div class="act" data-i="${i}">
    <div class="act-h"><b>${i + 1}. ${ACTION_NAMES[a.type]}</b><span class="lbtns">
      <button data-aact="up" data-tip="Subir" ${i === 0 ? 'disabled' : ''}>${ICO.up}</button>
      <button data-aact="down" data-tip="Descer" ${i === n - 1 ? 'disabled' : ''}>${ICO.down}</button>
      <button data-aact="del" data-tip="Tirar ação">${ICO2.trash}</button></span></div>
    <div class="act-b">${body}</div></div>`;
}
function defaultAction(type) {
  const sc = scene();
  const first = (arr) => (arr[0] ? arr[0].id : '');
  switch (type) {
    case 'door': return { type, target: first((sc.walls || []).filter((w) => w.kind === 'door')), op: 'open' };
    case 'light': return { type, target: first(sc.lights || []), op: 'toggle' };
    case 'sound': return { type, target: first(sc.sounds || []), op: 'play' };
    case 'sfx': return { type, asset: (mtAssets.find((x) => isAudio(x.file)) || {}).file || '', volume: 0.8 };
    case 'image': return { type, asset: (mtAssets.find((x) => !isAudio(x.file)) || {}).file || '', title: '', caption: '' };
    case 'html': return { type, title: '', html: '', css: '', js: '', width: 520, height: 0 };
    case 'chat': return { type, text: '', to: 'all' };
    case 'teleport': return { type, x: NaN, y: NaN };
    default: return { type };
  }
}
function renderTrigEditor() {
  const ed = $('#trig-edit');
  const t = mtTrig();
  ed.hidden = !t;
  if (!t) { ed.innerHTML = ''; return; }
  const seg = (k, opts) => `<div class="seg small" data-tseg="${k}">${opts.map(([v, n]) => `<button data-v="${v}" class="${t[k] === v ? 'active' : ''}">${n}</button>`).join('')}</div>`;
  const used = (t.repeat === 'once' && t.used) || (t.repeat === 'perPlayer' && (t.usedBy || []).length);
  ed.innerHTML = `
    <div class="te-head"><input type="text" class="te-name" data-tk="name" maxlength="40" value="${esc(t.name)}" /><label class="switch" data-tip="Ligado"><input type="checkbox" data-tk="on" ${t.on !== false ? 'checked' : ''} /><i></i></label></div>
    <div class="te-sec"><span class="te-l">Tipo</span>${seg('when', [['enter', 'Passar por cima'], ['click', 'Clique'], ['both', 'Os dois'], ['leave', 'Sair']])}</div>
    <p class="hint te-when">${{ enter: 'Dispara quando um token entra na área.', click: 'Dispara quando o jogador clica na área.', both: 'Dispara quando um token entra na área ou quando o jogador clica nela.', leave: 'Dispara quando um token sai da área.' }[t.when]}</p>
    <div class="te-grid">
      <label>Quem ativa<select data-tk="who">${optList([['players', 'Tokens de jogadores'], ['any', 'Qualquer token (inclui NPC)']], t.who)}</select></label>
      <label>Quantas vezes<select data-tk="repeat">${optList(Object.entries(REPEAT_NAMES), t.repeat)}</select></label>
    </div>
    <div class="te-sec"><span class="te-l">Quem vê o resultado</span>${seg('audience', [['self', 'Quem ativou'], ['all', 'Todos']])}</div>
    ${t.when === 'click' || t.when === 'both' ? `<label class="check"><input type="checkbox" data-tk="near" ${t.near !== false ? 'checked' : ''} /> Precisa ter um token na área (ou a 1 quadrado) para clicar</label>` : ''}
    <div class="te-vis">
      <div class="fld-row"><span>Visível para os jogadores</span><label class="switch"><input type="checkbox" data-tk="visible" ${t.visible ? 'checked' : ''} /><i></i></label></div>
      ${t.visible ? `<div class="te-grid"><label>Ícone<select data-tk="icon">${optList(Object.entries(ICON_NAMES), t.icon)}</select></label><label>Rótulo<input type="text" data-tk="label" maxlength="40" placeholder="Ex.: Examinar" value="${esc(t.label)}" /></label></div>`
        : '<p class="hint">Escondida: os jogadores só descobrem quando dispara.</p>'}
    </div>
    <div class="te-acts-h"><span class="te-l">Ações <small>(em ordem)</small></span>
      <select id="te-add"><option value="">+ Adicionar ação…</option>${Object.entries(ACTION_NAMES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
    <div class="te-acts">${(t.actions || []).length ? t.actions.map((a, i) => actionHtml(a, i, t.actions.length)).join('') : '<p class="hint center">Nenhuma ação ainda.</p>'}</div>
    <div class="btn-grid">
      <button class="btn" id="te-test" data-tip="Mostra para você o que os jogadores veriam (imagens, cartões, sons, mensagens), sem mudar a cena">Testar</button>
      <button class="btn" id="te-redraw">${mtPlace === 'trigarea' && mtTrigRedraw ? 'Desenhe…' : 'Redesenhar área'}</button>
      <button class="btn" id="te-rearm" ${used ? '' : 'disabled'} data-tip="Faz o gatilho poder disparar de novo">Rearmar</button>
    </div>`;
  // campos do gatilho
  const touch = (rerender) => { map.refresh(); save(); if (sceneLive()) pushActive(); if (rerender) mtRenderTriggers(); else { const li = $(`#trig-list li[data-id="${CSS.escape(t.id)}"] .lname b`); if (li) li.textContent = t.name; } };
  ed.querySelectorAll('[data-tk]').forEach((inp) => {
    const k = inp.dataset.tk;
    const ev = inp.type === 'text' ? 'input' : 'change';
    inp.addEventListener(ev, () => {
      t[k] = inp.type === 'checkbox' ? inp.checked : inp.value;
      if (k === 'name') t.name = inp.value.slice(0, 40) || 'Gatilho';
      touch(inp.type !== 'text');
    });
    if (inp.type === 'text') inp.addEventListener('keydown', (e) => e.stopPropagation());
  });
  ed.querySelectorAll('[data-tseg] [data-v]').forEach((b) => (b.onclick = () => { t[b.closest('[data-tseg]').dataset.tseg] = b.dataset.v; touch(true); }));
  // ações
  $('#te-add').onchange = (e) => {
    if (!e.target.value) return;
    t.actions = t.actions || [];
    t.actions.push(defaultAction(e.target.value));
    touch(true);
  };
  ed.querySelectorAll('.act').forEach((card) => {
    const i = Number(card.dataset.i);
    const a = t.actions[i];
    card.querySelectorAll('[data-af]').forEach((inp) => {
      const f = inp.dataset.af;
      const live = inp.tagName === 'TEXTAREA' || inp.type === 'text' || inp.type === 'range';
      inp.addEventListener(live ? 'input' : 'change', () => {
        a[f] = inp.type === 'number' || inp.type === 'range' ? Number(inp.value) : inp.value;
        if (f === 'volume') { const b = inp.closest('label').querySelector('b'); if (b) b.textContent = `${Math.round(a.volume * 100)}%`; }
        touch(!live);
      });
      if (inp.tagName === 'TEXTAREA' || inp.type === 'text') inp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        // Tab escreve espaços no código em vez de sair do campo
        if (e.key === 'Tab' && inp.classList.contains('code')) { e.preventDefault(); const p = inp.selectionStart; inp.setRangeText('  ', p, inp.selectionEnd, 'end'); inp.dispatchEvent(new Event('input')); }
      });
    });
    card.querySelectorAll('[data-aact]').forEach((b) => {
      const act = b.dataset.aact;
      const go = () => {
        if (act === 'up' && i > 0) [t.actions[i - 1], t.actions[i]] = [t.actions[i], t.actions[i - 1]];
        if (act === 'down' && i < t.actions.length - 1) [t.actions[i + 1], t.actions[i]] = [t.actions[i], t.actions[i + 1]];
        if (act === 'del') t.actions.splice(i, 1);
        if (act === 'preview') return HidroReveal.show({ type: 'html', title: a.title, html: a.html, css: a.css, js: a.js, width: a.width, height: a.height, from: t.name }, { asset: (f) => assetUrl(f), viewer: 'Mestre', gm: true, onError: (m) => note('Cartão: ' + m) });
        if (act === 'pick') { mtPickAction = mtPickAction && mtPickAction.i === i ? null : { trig: t, i }; mtPlace = mtPickAction ? 'pickpoint' : null; mtSync(); return renderTrigEditor(); }
        touch(true);
      };
      if (b.tagName === 'SELECT') b.onchange = go; else b.onclick = go;
    });
  });
  $('#te-test').onclick = () => {
    // só mostra: roda numa cópia, sem mudar nada da cena
    const copy = JSON.parse(JSON.stringify(scene()));
    const res = HidroTriggers.run(copy, copy.triggers.find((x) => x.id === t.id), { actor: { gm: true } });
    if (!res.effects.length) note('Este gatilho não mostra nada (só muda a cena: portas, luzes, sons...)');
    showEffects(res.effects, t.name);
  };
  $('#te-redraw').onclick = () => { mtTrigRedraw = !(mtPlace === 'trigarea' && mtTrigRedraw); mtPlace = mtTrigRedraw ? 'trigarea' : null; mtSync(); renderTrigEditor(); };
  $('#te-rearm').onclick = () => { t.used = false; t.usedBy = []; touch(true); note(`"${t.name}" pode disparar de novo`); };
}
