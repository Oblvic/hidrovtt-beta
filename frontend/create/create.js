// Página "Criar Campanha": abas de informações e página do jogador com prévia.
const api = window.hidro || createMockApi();
// ?edit=<id> abre o mesmo editor para alterar uma campanha existente
const EDIT_ID = new URLSearchParams(location.search).get('edit');
const PP = window.HidroPlayerPage;
const ASSETS = '../../assets/base';
const $ = (s) => document.querySelector(s);
const MAX_BYTES = 15 * 1024 * 1024;

const SYSTEMS = window.HidroSystems.SYSTEMS; // lista em shared/systems.js
const CUSTOM = '__custom__';
const FONTS = ['Palatino Linotype', 'Georgia', 'Garamond', 'Book Antiqua', 'Cambria', 'Constantia', 'Times New Roman',
  'Segoe UI', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Candara', 'Franklin Gothic Medium', 'Impact', 'Consolas', 'Courier New'];

const MAX_FONT_BYTES = 10 * 1024 * 1024;
const PRESETS = [
  { name: 'Gelo', accent: '#3fa9f5', panel: '#08101e', titleColor: '#ffffff', infoColor: '#e6eefb', joinColor: '#eef4ff' },
  { name: 'Brasa', accent: '#ff7a1a', panel: '#1a0c06', titleColor: '#ffe2c2', infoColor: '#f6e6d8', joinColor: '#fff1e2' },
  { name: 'Floresta', accent: '#2fcf8a', panel: '#06150f', titleColor: '#e9fff3', infoColor: '#d9efe3', joinColor: '#eafff4' },
  { name: 'Arcano', accent: '#a77bff', panel: '#120a20', titleColor: '#f1e8ff', infoColor: '#e4dcf3', joinColor: '#f3ecff' },
  { name: 'Ouro', accent: '#e8b84a', panel: '#16110a', titleColor: '#ffe7a8', infoColor: '#efe4cc', joinColor: '#fff6e0' },
  { name: 'Sangue', accent: '#e0404a', panel: '#1a0608', titleColor: '#ffd6d6', infoColor: '#f1dede', joinColor: '#ffecec' },
];
const PRESET_KEYS = ['accent', 'panel', 'titleColor', 'infoColor', 'joinColor'];

const state = {
  cover: null,       // dataURL
  background: null,  // dataURL
  font: null,        // { name, data: dataURL } fonte própria
  theme: { ...PP.DEFAULT_THEME },
  layout: JSON.parse(JSON.stringify(PP.DEFAULT_LAYOUT)),
  show: { ...PP.DEFAULT_SHOW },
  blocks: [{ type: 'text', text: '' }], // descrição: { type: 'heading'|'text', text } | { type: 'image', data, caption }
  listOpen: false,
  grid: false,
  selected: null,    // componente selecionado na prévia
};

/* ---------------- Prévia: tela virtual reduzida ---------------- */
const frame = document.createElement('div');
frame.id = 'preview-frame';
$('#preview').appendChild(frame);
// a prévia começa com o tamanho da tela de quem está criando (dá para simular outras)
const myScreen = [screen.width || 1600, screen.height || 900];
$('#res-screen').textContent = `Minha tela (${myScreen[0]} × ${myScreen[1]})`;
let screenSize = myScreen;
function fitPreview() {
  const [w, h] = screenSize;
  const box = $('#preview');
  box.style.aspectRatio = `${w} / ${h}`;
  const scale = Math.min(box.clientWidth / w, box.clientHeight / h) || 1;
  frame.style.width = w + 'px';
  frame.style.height = h + 'px';
  frame.style.transform = `scale(${scale})`;
  frame.style.setProperty('--ps', scale);
}
new ResizeObserver(fitPreview).observe($('#preview'));
$('#res').onchange = (e) => { screenSize = e.target.value === 'screen' ? myScreen : e.target.value.split('x').map(Number); fitPreview(); };
// Ampliar: a prévia ocupa a janela inteira para ver os textos no tamanho de verdade
const stageHome = document.createComment('stage');
function setFull(on) {
  // a prévia vai para o <body> enquanto está ampliada (os painéis em volta usam desfoque,
  // que prenderia o "position: fixed" dentro deles)
  const stage = $('.stage');
  if (on && !stage.parentNode.isSameNode(document.body)) { stage.replaceWith(stageHome); document.body.appendChild(stage); }
  if (!on && stageHome.parentNode) stageHome.replaceWith(stage);
  document.body.classList.toggle('preview-full', on);
  $('#toggle-full').setAttribute('aria-pressed', String(on));
  $('#toggle-full').textContent = on ? 'Reduzir' : 'Ampliar';
  requestAnimationFrame(fitPreview);
}
$('#toggle-full').onclick = () => setFull(!document.body.classList.contains('preview-full'));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('preview-full')) setFull(false); });
fitPreview();

/* ---------------- Abas ---------------- */
let tab = 0;
const LAST = 1;
function goTab(n) {
  tab = n;
  document.querySelectorAll('.tab').forEach((t, i) => {
    t.classList.toggle('active', i === n);
    t.classList.toggle('done', i < n);
  });
  document.querySelectorAll('.page').forEach((p) => (p.hidden = Number(p.dataset.page) !== n));
  $('#prev').hidden = n === 0;
  $('#next').hidden = n === LAST;
  $('#create').hidden = n !== LAST;
  if (n === 1) { fitPreview(); renderPreview(); }
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => goTab(Number(t.dataset.tab))));
$('#prev').onclick = () => goTab(tab - 1);
$('#next').onclick = () => goTab(tab + 1);
$('#back').onclick = () => (location.href = EDIT_ID ? `../campaigns/index.html?id=${encodeURIComponent(EDIT_ID)}` : '../menu/index.html');

/* ---------------- Aba 1 ---------------- */
$('#system').innerHTML =
  '<option value="">Escolha um sistema…</option>' +
  // sistemas sem suporte completo: alerta vermelho na própria lista
  SYSTEMS.map(([g, list]) => `<optgroup label="${g}">${list.map((s) => (window.HidroSystems.completo(s) ? `<option value="${s}" class="sys-ok">✓ ${s}</option>` : `<option value="${s}" class="sys-partial" title="Sem suporte completo ainda">⚠ ${s} — suporte parcial</option>`)).join('')}</optgroup>`).join('') +
  `<option value="${CUSTOM}" class="sys-ok">✓ Sistema próprio</option>`;
// só D&D 5e e o sistema próprio têm suporte completo (ficha padrão, listas e APIs); nos outros, um aviso
const fullSupport = (v) => !v || v === CUSTOM || window.HidroSystems.completo(v);
function systemWarn() { const ok = fullSupport($('#system').value); $('#system-warn').hidden = ok; $('#system').classList.toggle('sys-bad', !ok); }
$('#system').onchange = () => {
  const custom = $('#system').value === CUSTOM;
  $('#custom-wrap').hidden = !custom;
  systemWarn();
  if (custom) $('#system-custom').focus();
};

function systemValue() {
  const v = $('#system').value;
  return v === CUSTOM ? $('#system-custom').value.trim() || 'Sistema próprio' : v;
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return reject(new Error('Use imagens PNG, JPG, WEBP ou GIF.'));
    if (file.size > MAX_BYTES) return reject(new Error('Imagem muito grande (máximo 15 MB).'));
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Não consegui ler a imagem.'));
    r.readAsDataURL(file);
  });
}

function showCover() {
  $('#cover-img').src = state.cover || '';
  $('#cover-img').hidden = !state.cover;
  $('.drop-empty').hidden = !!state.cover;
  $('#cover-clear').hidden = !state.cover;
}
async function setCover(file) {
  try {
    state.cover = await readImage(file);
    $('#cover-img').src = state.cover || '';
    $('#cover-img').hidden = !state.cover;
    $('.drop-empty').hidden = !!state.cover;
    $('#cover-clear').hidden = !state.cover;
    hideError();
  } catch (e) { showError(e.message); }
}
$('#cover').onchange = (e) => setCover(e.target.files[0]);
$('#cover-clear').onclick = () => { $('#cover').value = ''; setCover(null); };
const drop = $('#cover-drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); setCover(e.dataTransfer.files[0]); });

/* ---------------- Descrição em blocos ---------------- */
const BLOCK_NAMES = { heading: 'Subtítulo', text: 'Texto', image: 'Imagem' };
function renderBlocksEditor() {
  const box = $('#blocks');
  box.innerHTML = state.blocks.map((b, i) => `
    <div class="block" data-i="${i}">
      <div class="block-head">
        <span class="block-type">${BLOCK_NAMES[b.type]}</span>
        <button class="bb" data-act="up" title="Subir" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="bb" data-act="down" title="Descer" ${i === state.blocks.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="bb danger" data-act="del" title="Remover">✕</button>
      </div>
      ${b.type === 'heading' ? `<input type="text" class="b-input" maxlength="120" placeholder="Ex.: O que aconteceu até aqui" value="${escapeHtml(b.text)}" />` : ''}
      ${b.type === 'text' ? `<textarea class="b-input" rows="4" maxlength="4000" placeholder="Escreva um parágrafo…">${escapeHtml(b.text)}</textarea>` : ''}
      ${b.type === 'image' ? `<div class="b-image"><img src="${b.data}" alt="" /><input type="text" class="b-caption" maxlength="200" placeholder="Legenda (opcional)" value="${escapeHtml(b.caption || '')}" /></div>` : ''}
    </div>`).join('') || '<p class="blocks-empty">Nenhum bloco. Adicione um texto ou uma imagem.</p>';

  box.querySelectorAll('.block').forEach((el) => {
    const i = Number(el.dataset.i);
    const input = el.querySelector('.b-input');
    if (input) input.addEventListener('input', () => (state.blocks[i].text = input.value));
    const cap = el.querySelector('.b-caption');
    if (cap) cap.addEventListener('input', () => (state.blocks[i].caption = cap.value));
    el.querySelectorAll('[data-act]').forEach((btn) => btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'del') state.blocks.splice(i, 1);
      else {
        const j = act === 'up' ? i - 1 : i + 1;
        [state.blocks[i], state.blocks[j]] = [state.blocks[j], state.blocks[i]];
      }
      renderBlocksEditor();
    }));
  });
}
document.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => {
  state.blocks.push({ type: b.dataset.add, text: '' });
  renderBlocksEditor();
  const inputs = $('#blocks').querySelectorAll('.b-input');
  if (inputs.length) inputs[inputs.length - 1].focus();
}));
$('#add-image').onchange = async (e) => {
  try {
    const data = await readImage(e.target.files[0]);
    if (data) { state.blocks.push({ type: 'image', data, caption: '' }); renderBlocksEditor(); }
    hideError();
  } catch (err) { showError(err.message); }
  e.target.value = '';
};
function blocksForPreview() {
  return state.blocks.map((b) => (b.type === 'image' ? { type: 'image', src: b.data, caption: b.caption } : b));
}

/* ---------------- Aba 2 ---------------- */
// Temas prontos
$('#presets').innerHTML = PRESETS.map((p, i) => `
  <button class="preset" data-i="${i}">
    <span class="dots"><i style="background:${p.accent}"></i><i style="background:${p.panel}"></i><i style="background:${p.titleColor}"></i></span>
    <span>${p.name}</span>
  </button>`).join('');
document.querySelectorAll('.preset').forEach((b) => b.addEventListener('click', () => {
  const p = PRESETS[b.dataset.i];
  for (const k of PRESET_KEYS) state.theme[k] = p[k];
  syncControls();
  renderPreview();
}));

// Fontes
function fillFontSelects() {
  const custom = state.font ? `<optgroup label="Sua fonte"><option value="${PP.CUSTOM_FONT}">${escapeHtml(state.font.name)}</option></optgroup>` : '';
  const html = custom + `<optgroup label="Fontes do sistema">${FONTS.map((f) => `<option style="font-family:'${f}'">${f}</option>`).join('')}</optgroup>`;
  for (const sel of ['#f-title', '#f-text']) $(sel).innerHTML = html;
}
$('#font-file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error('Use uma fonte .ttf, .otf, .woff ou .woff2.');
    if (file.size > MAX_FONT_BYTES) throw new Error('Fonte muito grande (máximo 10 MB).');
    const data = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(new Error('Não consegui ler o arquivo.'));
      r.readAsDataURL(file);
    });
    await PP.loadCustomFont(data).catch(() => { throw new Error('Esse arquivo não parece ser uma fonte válida.'); });
    state.font = { name: file.name, data };
    // a fonte enviada vai só para o título; os textos continuam numa fonte de leitura
    state.theme.titleFont = PP.CUSTOM_FONT;
    if (state.theme.font === PP.CUSTOM_FONT) state.theme.font = PP.DEFAULT_THEME.font;
    fillFontSelects();
    syncControls();
    renderPreview();
    hideError();
  } catch (err) { showError(err.message); }
};
$('#font-remove').onclick = () => {
  state.font = null;
  PP.loadCustomFont(null);
  for (const k of ['font', 'titleFont']) if (state.theme[k] === PP.CUSTOM_FONT) state.theme[k] = PP.DEFAULT_THEME[k];
  fillFontSelects();
  syncControls();
  renderPreview();
};

// Fundo
function updateBgThumb() {
  $('#bg-thumb').style.backgroundImage = `url("${state.background || ASSETS + '/fire-dungeon-background.jpg'}")`;
  $('#bg-reset').hidden = !state.background;
}
$('#bg-file').onchange = async (e) => {
  try { state.background = await readImage(e.target.files[0]); updateBgThumb(); renderPreview(); hideError(); }
  catch (err) { showError(err.message); }
  e.target.value = '';
};
$('#bg-reset').onclick = () => { state.background = null; updateBgThumb(); renderPreview(); };

// Controles ligados ao tema (cores, fontes, sliders) e ao que aparece
const fmt = { panelOpacity: (v) => Math.round(v * 100) + '%', bgDim: (v) => Math.round(v * 100) + '%', infoMax: (v) => Math.round(v * 1.1 * 11.5) + ' px' };
document.querySelectorAll('[data-theme]').forEach((el) => {
  el.addEventListener('input', () => {
    state.theme[el.dataset.theme] = el.type === 'range' ? Number(el.value) : el.value;
    syncControls();
    renderPreview();
  });
});
document.querySelectorAll('[data-show]').forEach((el) => {
  el.addEventListener('change', () => { state.show[el.dataset.show] = el.checked; renderPreview(); });
});

function syncControls() {
  document.querySelectorAll('[data-theme]').forEach((el) => {
    const v = state.theme[el.dataset.theme];
    if (el.value !== String(v)) el.value = v;
    const out = el.closest('.slider') && el.closest('.slider').querySelector('output');
    if (out) out.textContent = (fmt[el.dataset.theme] || ((x) => Number(x).toFixed(1)))(v);
  });
  document.querySelectorAll('[data-show]').forEach((el) => (el.checked = state.show[el.dataset.show]));
  document.querySelectorAll('.preset').forEach((b) => {
    const p = PRESETS[b.dataset.i];
    b.classList.toggle('on', PRESET_KEYS.every((k) => p[k] === state.theme[k]));
  });
  $('#font-name').textContent = state.font ? state.font.name : '.ttf, .otf, .woff ou .woff2';
  $('#font-name').classList.toggle('set', !!state.font);
  $('#font-remove').hidden = !state.font;
}

// Ferramentas da prévia
$('#toggle-list').onclick = () => {
  state.listOpen = !state.listOpen;
  $('#toggle-list').setAttribute('aria-pressed', String(state.listOpen));
  renderPreview();
};
$('#toggle-grid').onclick = () => {
  state.grid = !state.grid;
  $('#toggle-grid').setAttribute('aria-pressed', String(state.grid));
  renderPreview();
};
$('#layout-reset').onclick = () => { state.layout = JSON.parse(JSON.stringify(PP.DEFAULT_LAYOUT)); renderPreview(); };

/* ---------------- Alinhamento ---------------- */
const MARGIN = 3; // distância da borda da tela, em %
function selectComp(key) {
  state.selected = key;
  updateAlignBar();
}
function updateAlignBar() {
  const key = state.selected && state.show[state.selected] === false ? null : state.selected;
  $('#align-bar').classList.toggle('active', !!key);
  $('#sel-name').textContent = key ? PP.LABELS[key] : 'Clique num componente da prévia';
  $('#pos-x').disabled = $('#pos-y').disabled = !key;
  document.querySelectorAll('[data-align]').forEach((b) => (b.disabled = !key));
  if (key) {
    $('#pos-x').value = state.layout[key].x;
    $('#pos-y').value = state.layout[key].y;
  } else {
    $('#pos-x').value = $('#pos-y').value = '';
  }
}
// move o componente selecionado sem deixar sair da tela
function moveSelected(x, y) {
  const key = state.selected;
  const m = PP.measure(frame)[key];
  if (!m) return;
  const r = (n) => Math.round(n * 10) / 10;
  state.layout[key] = {
    x: r(Math.min(100 - m.hw, Math.max(m.hw, x))),
    y: r(Math.min(100 - m.hh, Math.max(m.hh, y))),
  };
  renderPreview();
}
document.querySelectorAll('[data-align]').forEach((b) => b.addEventListener('click', () => {
  const key = state.selected;
  const m = PP.measure(frame)[key];
  if (!m) return;
  const p = state.layout[key];
  const pos = {
    left: [MARGIN + m.hw, p.y], hcenter: [50, p.y], right: [100 - MARGIN - m.hw, p.y],
    top: [p.x, MARGIN + m.hh], vcenter: [p.x, 50], bottom: [p.x, 100 - MARGIN - m.hh],
  }[b.dataset.align];
  moveSelected(pos[0], pos[1]);
}));
$('#pos-x').addEventListener('change', (e) => moveSelected(Number(e.target.value), state.layout[state.selected].y));
$('#pos-y').addEventListener('change', (e) => moveSelected(state.layout[state.selected].x, Number(e.target.value)));
// clicar no fundo da prévia tira a seleção
$('#preview').addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.pp-comp') && state.selected) { selectComp(null); renderPreview(); }
});
document.addEventListener('keydown', (e) => {
  if (tab !== 1 || !state.selected || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const step = e.shiftKey ? 2 : 0.5;
  const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (e.key === 'Escape') { selectComp(null); renderPreview(); return; }
  if (!d) return;
  e.preventDefault();
  const p = state.layout[state.selected];
  moveSelected(p.x + d[0], p.y + d[1]);
});
$('#loading-test').onclick = () => {
  const ld = PP.loading(frame, ASSETS);
  let p = 0;
  const t = setInterval(() => {
    p += 0.04 + Math.random() * 0.06;
    ld.set(p);
    if (p >= 1) { clearInterval(t); ld.done(); }
  }, 120);
};

function renderPreview() {
  PP.render(frame, {
    assetBase: ASSETS,
    campaign: { name: $('#name').value.trim(), system: systemValue(), blocks: blocksForPreview() },
    coverUrl: state.cover,
    backgroundUrl: state.background,
    theme: state.theme,
    layout: state.layout,
    show: state.show,
    editable: true,
    listOpen: state.listOpen,
    grid: state.grid,
    selected: state.selected,
    onSelect: selectComp,
    onLayoutChange: (layout) => { state.layout = layout; updateAlignBar(); },
  });
  updateAlignBar();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------------- Criar ---------------- */
function showError(msg) { $('#error').textContent = msg; $('#error').hidden = false; }
function hideError() { $('#error').hidden = true; }

$('#create').onclick = async () => {
  hideError();
  const name = $('#name').value.trim();
  if (!name) { goTab(0); $('#name').focus(); return showError('Dê um nome para a campanha.'); }
  if ($('#system').value === CUSTOM && !$('#system-custom').value.trim()) {
    goTab(0); $('#system-custom').focus(); return showError('Dê um nome para o seu sistema próprio.');
  }
  const btn = $('#create');
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = EDIT_ID ? 'Salvando…' : 'Criando…';
  const payload = {
    name,
    system: systemValue(),
    blocks: state.blocks,
    cover: state.cover,
    background: state.background,
    font: state.font,
    playerPage: { theme: state.theme, layout: state.layout, show: state.show },
  };
  try {
    if (EDIT_ID) {
      await api.worlds.update(EDIT_ID, payload);
      location.href = `../campaigns/index.html?id=${encodeURIComponent(EDIT_ID)}&saved=1`;
    } else {
      const w = await api.worlds.create(payload);
      try { localStorage.setItem('hidro.lastCampaign', w.id); } catch {}
      location.href = `../campaigns/index.html?id=${encodeURIComponent(w.id)}&created=1`;
    }
  } catch (e) {
    showError(String(e.message || e).replace(/^.*?Error: /, ''));
    btn.disabled = false; btn.textContent = label;
  }
};

/* ---------------- Modo edição ---------------- */
async function loadForEdit(id) {
  document.title = 'Editar Campanha · Hidro Virtual Tabletop';
  $('.side-title').textContent = 'Editar Campanha';
  $('#create').textContent = 'Salvar alterações';
  $('#back').textContent = '← Voltar às campanhas';
  let d;
  try { d = await api.worlds.get(id); }
  catch (e) { return showError(String(e.message || e).replace(/^.*?Error: /, '')); }

  $('#name').value = d.name;
  const known = SYSTEMS.some(([, list]) => list.includes(d.system));
  $('#system').value = known ? d.system : d.system ? CUSTOM : '';
  $('#custom-wrap').hidden = $('#system').value !== CUSTOM;
  systemWarn();
  $('#system-custom').value = known ? '' : d.system;

  state.blocks = d.blocks.length ? d.blocks.map((b) => ({ ...b })) : [{ type: 'text', text: '' }];
  state.cover = d.cover;
  state.background = d.background;
  state.theme = { ...PP.DEFAULT_THEME, ...d.playerPage.theme };
  state.layout = { ...JSON.parse(JSON.stringify(PP.DEFAULT_LAYOUT)), ...d.playerPage.layout };
  state.show = { ...PP.DEFAULT_SHOW, ...d.playerPage.show };
  state.font = d.font;
  if (d.font) await PP.loadCustomFont(d.font.data).catch(() => {});

  showCover();
  renderBlocksEditor();
  fillFontSelects();
  syncControls();
  updateBgThumb();
  if (tab === 1) renderPreview();
}

renderBlocksEditor();
fillFontSelects();
syncControls();
updateBgThumb();
goTab(0);
if (EDIT_ID) loadForEdit(EDIT_ID);
setTimeout(() => $('#name').focus(), 50);

/* API de mentira para abrir no navegador sem o app */
function createMockApi() {
  return {
    worlds: {
      create: async (d) => { console.log('criar campanha', d); return { id: 'teste', ...d }; },
      update: async (id, d) => { console.log('salvar campanha', id, d); return d; },
      get: async (id) => ({ id, name: 'Campanha de Teste', system: 'Futalover', blocks: [{ type: 'heading', text: 'Prólogo' }, { type: 'text', text: 'Texto já salvo.' }],
        cover: null, background: null, font: null, playerPage: { theme: { accent: '#ff7a1a' }, layout: {}, show: {} } }),
    },
  };
}
