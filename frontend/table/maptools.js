// Ferramentas de mapa da mesa do mestre: Cenas (mapa base, grade, camadas, gatilhos),
// Ativos (imagens da campanha) e as seções que ainda virão (Criar mapa, Luz e fog, Paredes).
// Carregado antes de table.js; usa as variáveis dele (table, map, scene(), save()...) só
// dentro das funções, quando tudo já existe.

let mtSection = 'scenes';  // seção aberta
let mtSel = null;          // camada selecionada
let mtDrawing = false;     // desenhando a área de um gatilho
let mtAssets = [];         // [{ file, size, added }]
const mtMock = {};         // navegador de teste: arquivo -> dataURL

/* ================= Endereço das imagens ================= */
function assetUrl(file) {
  if (!file) return '';
  if (window.hidro && window.hidro.assets) return `hidro-asset://${campaignId}/${encodeURIComponent(file)}`;
  return mtMock[file] || '';
}

/* ================= Modo de edição ================= */
// Com "Ferramentas de mapa › Cenas" aberto, o mapa entra no modo de editar camadas.
const mtEditing = () => typeof tab !== 'undefined' && tab === 'maptools' && sbOpen() && mtSection === 'scenes' && !!scene();
function mtSync() {
  document.body.classList.toggle('mt-open', typeof tab !== 'undefined' && tab === 'maptools');
  const edit = mtEditing();
  if (edit) map.setTool(mtDrawing ? 'trigger' : 'layer');
  else { mtDrawing = false; map.setTool(tool); }
  map.previewGrid(edit && $('#grp-grid').open);
  $('#edit-banner').hidden = !edit;
  if (edit) $('#edit-banner-text').textContent = mtDrawing ? 'Arraste no mapa para desenhar a área do gatilho' : `Editando: ${scene().name}`;
  $('#tr-draw span').textContent = mtDrawing ? 'Cancelar desenho' : (mtLayer() && mtLayer().trigger ? 'Redesenhar área' : 'Desenhar área no mapa');
  $('#tr-draw').classList.toggle('primary', mtDrawing);
}
// Esc: sai do desenho de gatilho ou do modo de edição. Devolve true se fez algo.
function mtEscape() {
  if (mtDrawing) { mtDrawing = false; mtSync(); return true; }
  if (mtEditing()) { openTab('chat', true); return true; }
  return false;
}

/* ================= Seções ================= */
function mtShow(sec) {
  mtSection = sec;
  $$('#mt-tabs .mt-tab').forEach((b) => b.classList.toggle('active', b.dataset.sec === sec));
  $$('.mt .mt-sec').forEach((s) => (s.hidden = s.dataset.sec !== sec));
  if (sec === 'assets') mtLoadAssets();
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
  if (!sc) { mtSync(); return; }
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
  renderTokenList();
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
  $('#asset-pick').innerHTML = mtAssets.length ? mtAssets.map((a) => `<button class="asset" data-file="${esc(a.file)}" title="${esc(a.file)}"><span style="background-image:url('${esc(assetUrl(a.file))}')"></span><small>${esc(a.file)}</small></button>`).join('')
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

/* ================= Tokens ================= */
// dono do token: id do personagem, "p:<jogador>" ou vazio (NPC)
function ownerOf(p) { return p.characterId || `p:${p.player}`; }
function ownerPlayer(owner) { return (players || []).find((p) => p.role !== 'Mestre' && owner && ownerOf(p) === owner); }
function tokenColor(t) { const p = ownerPlayer(t.owner); return p ? p.color : t.color || null; }
function ownerLabel(t) {
  if (!t.owner) return 'NPC';
  const p = ownerPlayer(t.owner);
  if (p) return p.player && p.player !== p.name ? p.player : 'jogador';
  const ch = (table.characters || []).find((c) => c.id === t.owner);
  if (ch) return 'personagem · offline';
  return t.owner.startsWith('p:') ? `${t.owner.slice(2)} · offline` : 'offline';
}
function renderTokenList() {
  const sc = scene();
  if (!sc) return;
  const list = sc.tokens || [];
  $('#tokens-count').textContent = list.length ? `(${list.length})` : '';
  $('#tok-list').innerHTML = list.length ? list.map((t) => `
    <li data-id="${esc(t.id)}">
      <span class="orb" style="--c:${esc(tokenColor(t) || '#8b97ab')}"></span>
      <span class="tk-name"><b>${esc(t.name)}</b><small>${esc(ownerLabel(t))}</small></span>
      <select data-act="size" data-tip="Tamanho em quadrados">${[0.5, 1, 2, 3, 4].map((n) => `<option value="${n}" ${t.size === n ? 'selected' : ''}>${String(n).replace('.', ',')}×</option>`).join('')}</select>
      <button data-act="go" data-tip="Ver no mapa"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>
      <button data-act="del" class="danger" data-tip="Tirar do mapa"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </li>`).join('') : '<li class="empty">Nenhum token nesta cena.</li>';
  $$('#tok-list li[data-id]').forEach((li) => {
    const t = list.find((k) => k.id === li.dataset.id);
    li.querySelector('[data-act="go"]').onclick = () => map.centerOn(t.x, t.y);
    li.querySelector('[data-act="del"]').onclick = () => { sc.tokens.splice(sc.tokens.indexOf(t), 1); touchScene(false); renderTokenList(); };
    li.querySelector('[data-act="size"]').onchange = (e) => { t.size = Number(e.target.value); touchScene(false); };
  });
  // quem dá para colocar: jogadores conectados, personagens da campanha e NPC
  const used = new Set(list.map((t) => t.owner).filter(Boolean));
  const opts = [];
  (players || []).filter((p) => p.role !== 'Mestre' && !p.pending).forEach((p) => {
    const o = ownerOf(p);
    if (!used.has(o)) opts.push({ v: o, label: p.player && p.player !== p.name ? `${p.name} [${p.player}]` : p.name });
  });
  (table.characters || []).forEach((c) => { if (!used.has(c.id) && !opts.some((x) => x.v === c.id)) opts.push({ v: c.id, label: `${c.name} (personagem)` }); });
  const prev = $('#tok-who').value;
  $('#tok-who').innerHTML = opts.map((o) => `<option value="${esc(o.v)}">${esc(o.label)}</option>`).join('') + '<option value="">NPC / token livre</option>';
  if ([...$('#tok-who').options].some((o) => o.value === prev)) $('#tok-who').value = prev;
  $('#tok-name').hidden = $('#tok-who').value !== '';
}
$('#tok-who').onchange = () => ($('#tok-name').hidden = $('#tok-who').value !== '');
$('#tok-place').onclick = () => {
  const sc = scene();
  if (!sc) return;
  sc.tokens = sc.tokens || [];
  const owner = $('#tok-who').value;
  const label = $('#tok-who').selectedOptions[0].textContent.replace(/ \[.*$| \(personagem\)$/, '');
  const name = owner ? label : $('#tok-name').value.trim() || 'NPC';
  let n = sc.tokens.length + 1;
  while (sc.tokens.some((t) => t.id === `token-${n}`)) n++;
  // no centro do quadrado do meio da cena
  const c = sc.cell;
  let x = Math.floor(sc.cols / 2) * c + c / 2 + (sc.gridOffX || 0);
  const y = Math.floor(sc.rows / 2) * c + c / 2 + (sc.gridOffY || 0);
  while (sc.tokens.some((t) => Math.abs(t.x - x) < c / 2 && Math.abs(t.y - y) < c / 2)) x += c; // não empilha
  sc.tokens.push({ id: `token-${n}`, owner, name: name.slice(0, 30), color: owner ? null : '#8b97ab', x, y, size: 1 });
  $('#tok-name').value = '';
  touchScene(false); renderTokenList(); renderLayerProps();
  note(`${name} colocado no mapa`);
};
function mtOnTokenMove(t) {
  save();
  renderTokenList(); renderLayerProps();
  // cena ao vivo: o servidor repassa e decide quem vê as camadas de gatilho
  if (sceneLive() && socket && socket.connected) socket.emit('token:move', { id: t.id, x: t.x, y: t.y });
}

/* ================= Ativos ================= */
async function mtLoadAssets() {
  try { mtAssets = await api.assets.list(campaignId); } catch (e) { mtAssets = []; note(clean(e)); }
  renderAssets();
  return mtAssets;
}
function renderAssets() {
  const q = $('#asset-q').value.trim().toLowerCase();
  const list = mtAssets.filter((a) => !q || a.file.includes(q));
  const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.round(n / 1024) + ' KB');
  $('#asset-empty').hidden = !!mtAssets.length;
  $('#asset-grid').innerHTML = list.map((a) => `
    <div class="asset" data-file="${esc(a.file)}">
      <span style="background-image:url('${esc(assetUrl(a.file))}')"></span>
      <small>${esc(a.file)}</small><i>${kb(a.size)}</i>
      <div class="asset-acts">
        <button data-act="add" data-tip="Adicionar à cena aberta"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
        <button data-act="del" class="danger" data-tip="Excluir (vai para a Lixeira)"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      </div>
    </div>`).join('');
  $$('#asset-grid .asset').forEach((el) => {
    el.querySelector('[data-act="add"]').onclick = () => addLayerFromAsset(el.dataset.file);
    el.querySelector('[data-act="del"]').onclick = async () => {
      if (!confirm(`Excluir "${el.dataset.file}"?`)) return;
      try { await api.assets.remove(campaignId, el.dataset.file); await mtLoadAssets(); note('Imagem movida para a Lixeira'); }
      catch (e) { note(clean(e)); }
    };
  });
}
$('#asset-q').oninput = renderAssets;
$('#asset-up').onclick = () => { mtPickForLayer = false; $('#asset-file').click(); };
async function uploadFiles(files) {
  let last = null;
  for (const f of files) {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { note(`${f.name}: use PNG, JPG, WEBP ou GIF`); continue; }
    note(`Enviando ${f.name}…`);
    const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
    try { last = await api.assets.add(campaignId, { name: f.name, data }); if (!window.hidro) mtMock[last.file] = data; }
    catch (e) { note(`${f.name}: ${clean(e)}`); }
  }
  await mtLoadAssets();
  if (last && mtPickForLayer) addLayerFromAsset(last.file);
  mtPickForLayer = false;
}
$('#asset-file').onchange = (e) => { uploadFiles([...e.target.files]); e.target.value = ''; };
const mtDrop = $('.mt .mt-sec[data-sec="assets"]');
mtDrop.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); mtDrop.classList.add('dragover'); } });
mtDrop.addEventListener('dragleave', (e) => { if (!mtDrop.contains(e.relatedTarget)) mtDrop.classList.remove('dragover'); });
mtDrop.addEventListener('drop', (e) => { e.preventDefault(); mtDrop.classList.remove('dragover'); uploadFiles([...e.dataTransfer.files]); });

/* ================= Teclado no modo de edição ================= */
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
