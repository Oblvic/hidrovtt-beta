// Fichas de jogador e NPCs (mesa do mestre): galeria de cartões com o retrato de cada ficha.
// Clique escolhe o cartão (detalhes ao lado) e duplo clique abre a ficha. Tokens se põem na mesa pela aba
// Tokens (tokens.js), arrastando de lá; o soltar no mapa (fim deste arquivo) vale para ela.
const CH_DND = 'application/x-hidro-char';
const CH = {
  pc: { title: 'Fichas de jogador', one: 'ficha', newName: 'Nova ficha', st: { q: '', sort: 'name', dir: 1, sel: null, f: '' } },
  npc: { title: 'NPCs', one: 'NPC', newName: 'Novo NPC', st: { q: '', sort: 'name', dir: 1, sel: null, f: '' } },
};
const chPortrait = (c, cls) => `<span class="ch-por ${cls || ''}" style="--c:${esc(c.color || '#5ab4ff')}">${c.portrait ? `<img src="${esc(assetUrl(c.portrait))}" alt="" draggable="false" />` : esc(fjInitials(c.name))}</span>`;
const chAcc = (id) => (fjAccounts.find((a) => a.id === id) || {}).name;
const CH_ICO = {
  token: '<svg viewBox="0 0 24 24"><circle cx="12" cy="10" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/><circle cx="12" cy="12" r="10"/></svg>',
  dup: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M7 7h12l-3-3M17 17H5l3 3"/></svg>',
  open: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
};
// o que a ficha mostra no cartão: vida (primeiro recurso), classe, nível e CA quando o modelo tem esses campos
function chInfo(c) {
  const t = fjSheet();
  const f = (key) => (t.fields.some((x) => x.key === key) ? String((c.fields || {})[key] ?? '').trim() : '');
  const r = t.res[0], v = r && (c.res || {})[r.key];
  const tokens = ((scene() || {}).tokens || []).filter((k) => k.char === c.id).length;
  return { r, v, pct: v && v.max > 0 ? Math.max(0, Math.min(100, (v.cur / v.max) * 100)) : 0, classe: f('classe'), nivel: f('nivel'), ca: f('defesa'), players: (c.players || []).map(chAcc).filter(Boolean), tokens };
}
// filtros do topo (segmentado, como Padrão | Custom nas listas)
const CH_FILTERS = {
  pc: [['', 'Todas'], ['with', 'Com jogador'], ['free', 'Sem jogador']],
  npc: [['', 'Todos'], ['scene', 'Na cena'], ['off', 'Fora da cena']],
};
const CH_SORTS = [['name', 'Nome'], ['nivel', 'Nível'], ['hp', 'Vida'], ['classe', 'Classe']];
function chMatchF(kind, c) {
  const f = CH[kind].st.f;
  if (!f) return true;
  const i = chInfo(c);
  if (f === 'with') return i.players.length > 0;
  if (f === 'free') return !i.players.length;
  if (f === 'scene') return i.tokens > 0;
  if (f === 'off') return !i.tokens;
  return true;
}

function fjCharsOpen(kind) {
  const C = CH[kind];
  const W = Math.min(1180, innerWidth - 100), H = Math.min(720, innerHeight - 70);
  const fresh = !HidroWin.get('fj-' + kind);
  const w = HidroWin.open({ id: 'fj-' + kind, title: C.title, icon: FJ_TABS[kind].icon, width: W, height: H, x: Math.max(20, (innerWidth - W) / 2 - 40), onClose: fjLauncher });
  if (fresh) {
    w.el.classList.add('ct-win', 'ch-win');
    w.body.classList.add('ct-body');
    w.body.innerHTML = `<div class="ct-bar">
        <div class="ct-src" role="tablist" aria-label="Filtro">${CH_FILTERS[kind].map(([k, t]) => `<button role="tab" data-chf="${k}"><i></i>${t}<em></em></button>`).join('')}</div>
        <label class="ct-find">${CH_ICO.search}<input type="search" class="ct-search" placeholder="Buscar por nome, classe…" aria-label="Buscar" /></label>
        <label class="ch-sortl"><span>Ordenar</span><select class="ch-sort" aria-label="Ordenar">${CH_SORTS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
        <span class="ct-grow"></span>
        <button class="btn primary ct-new">${FJ_ICON.plus}<span>${C.newName}</span></button>
      </div>
      <div class="ct-orn" aria-hidden="true"><span></span></div>
      <div class="ct-main"><div class="ct-scroll ch-scroll"><div class="ch-grid" role="listbox" aria-label="${esc(C.title)}"></div><div class="ct-empty" hidden></div></div><aside class="ct-detail ch-detail"></aside></div>
      <div class="ch-foot">Duplo clique abre a ficha · para pôr na mesa, use a aba <b>Tokens</b></div>`;
    const q = w.body.querySelector('.ct-search');
    q.value = C.st.q;
    q.addEventListener('keydown', (e) => e.stopPropagation());
    q.oninput = () => { C.st.q = q.value; chTable(kind); };
    const so = w.body.querySelector('.ch-sort');
    so.value = C.st.sort;
    so.onchange = () => { C.st.sort = so.value; C.st.dir = so.value === 'name' || so.value === 'classe' ? 1 : -1; chTable(kind); };
    w.body.querySelectorAll('[data-chf]').forEach((b) => (b.onclick = () => { C.st.f = b.dataset.chf; chTable(kind); }));
    w.body.querySelector('.ct-new').onclick = async () => {
      const c = fjNewCharacter(kind);
      if (await fjSave('character', c)) { C.st.sel = c.id; fjRender(); fjOpenSheet(c.id); }
    };
    w.body.tabIndex = 0;
    w.body.addEventListener('keydown', (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Enter' && C.st.sel) fjOpenSheet(C.st.sel);
      if (e.key === 'Delete' && C.st.sel) { const c = fjList('character').find((x) => x.id === C.st.sel); if (c) fjSheetAction('delete', c); }
      if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key) && C.st.sel) {
        e.preventDefault();
        const grid = w.body.querySelector('.ch-grid');
        const cols = Math.max(1, Math.round(grid.clientWidth / ((grid.firstElementChild || {}).offsetWidth || 200)));
        const step = { ArrowDown: cols, ArrowUp: -cols, ArrowLeft: -1, ArrowRight: 1 }[e.key];
        const ids = chRows(kind).map((x) => x.id), i = ids.indexOf(C.st.sel);
        const n = ids[Math.max(0, Math.min(ids.length - 1, i + step))];
        if (n) { C.st.sel = n; chTable(kind); chDetail(kind); w.body.querySelector(`[data-row="${CSS.escape(n)}"]`)?.scrollIntoView({ block: 'nearest' }); }
      }
    });
  }
  fjCharsRender(kind);
}
function fjCharsRender(kind) { if (HidroWin.get('fj-' + kind)) { chTable(kind); chDetail(kind); } }

function chRows(kind) {
  const st = CH[kind].st;
  const key = {
    name: (c) => c.name.toLocaleLowerCase('pt-BR'),
    nivel: (c) => Number(chInfo(c).nivel) || 0,
    hp: (c) => chInfo(c).pct,
    classe: (c) => chInfo(c).classe.toLocaleLowerCase('pt-BR') || '￿',
  }[st.sort] || ((c) => c.name.toLocaleLowerCase('pt-BR'));
  return fjList('character').filter((c) => (c.kind === 'npc') === (kind === 'npc') && chMatchF(kind, c) && fjMatch(st.q, c.name, c.subtitle, chInfo(c).classe))
    .sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * st.dir || a.name.localeCompare(b.name, 'pt-BR'); });
}
// cartão: retrato grande com anel na cor da ficha, nome, descrição, vida e etiquetas
function chCard(kind, c, sel) {
  const i = chInfo(c);
  const tags = [c.cat === 'monstro' ? 'Monstro' : '', i.classe, i.nivel ? `Nível ${i.nivel}` : '', i.ca ? `CA ${i.ca}` : ''].filter(Boolean);
  const who = kind === 'pc'
    ? (i.players.length ? `<span class="ch-who on">${esc(i.players.join(', '))}</span>` : '<span class="ch-who">sem jogador</span>')
    : (i.tokens ? `<span class="ch-who on">na cena${i.tokens > 1 ? ` ×${i.tokens}` : ''}</span>` : '<span class="ch-who">fora da cena</span>');
  return `<div class="ch-card${sel ? ' sel' : ''}${HidroSheet.get(c.id) ? ' open' : ''}" data-row="${esc(c.id)}" role="option" aria-selected="${sel}" tabindex="-1" style="--c:${esc(c.color || '#5ab4ff')}">
      <div class="ch-cpor">${chPortrait(c, 'card')}${HidroSheet.get(c.id) ? '<i class="ch-live" title="Ficha aberta"></i>' : ''}</div>
      <b class="ch-cname">${esc(c.name)}</b>
      <small class="ch-csub">${esc(c.subtitle || (kind === 'npc' ? 'NPC' : 'Personagem'))}</small>
      ${i.v ? `<div class="ch-hp" title="${esc(i.r.name)}: ${i.v.cur}/${i.v.max}"><span style="--c:${esc(i.r.color)}"><i style="width:${i.pct}%"></i></span><em>${i.v.cur}<s>/${i.v.max}</s></em></div>` : ''}
      ${tags.length ? `<div class="ch-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${who}
    </div>`;
}
function chTable(kind) {
  const w = HidroWin.get('fj-' + kind);
  if (!w) return;
  const C = CH[kind], st = C.st;
  const all = fjList('character').filter((c) => (c.kind === 'npc') === (kind === 'npc'));
  const rows = chRows(kind);
  w.body.querySelectorAll('[data-chf]').forEach((b) => {
    const on = b.dataset.chf === st.f;
    b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
    const keep = st.f; st.f = b.dataset.chf; b.querySelector('em').textContent = all.filter((c) => chMatchF(kind, c)).length; st.f = keep;
  });
  w.body.querySelector('.ch-grid').innerHTML = rows.map((c) => chCard(kind, c, st.sel === c.id)).join('');
  const empty = w.body.querySelector('.ct-empty');
  empty.hidden = rows.length > 0;
  empty.innerHTML = all.length ? 'Nada encontrado com esse filtro.' : kind === 'pc' ? `Nenhuma ficha de jogador ainda.<br>Clique em <b>${C.newName}</b>.` : `Nenhum NPC ainda.<br>Clique em <b>${C.newName}</b>: monstros, aliados, comerciantes…`;
  w.body.querySelectorAll('.ch-card[data-row]').forEach((el) => {
    el.onclick = () => { st.sel = el.dataset.row; chTable(kind); chDetail(kind); w.body.focus({ preventScroll: true }); };
    el.ondblclick = () => fjOpenSheet(el.dataset.row);
  });
}
function chDetail(kind) {
  const w = HidroWin.get('fj-' + kind);
  if (!w) return;
  const box = w.body.querySelector('.ct-detail');
  const c = fjList('character').find((x) => x.id === CH[kind].st.sel);
  if (!c) { box.innerHTML = `<div class="ch-dnone"><span class="ch-dnone-ico">${FJ_TABS[kind].icon}</span><b>Escolha ${kind === 'pc' ? 'uma ficha' : 'um NPC'}</b><small>Duplo clique abre a ficha.<br>Para pôr na mesa, use a aba Tokens.</small></div>`; return; }
  const t = fjSheet(), i = chInfo(c);
  const stat = (label, val) => (val ? `<div class="ch-stat"><b>${esc(val)}</b><small>${label}</small></div>` : '');
  const facts = t.fields.filter((f) => f.type !== 'long' && !['classe', 'nivel', 'defesa', 'xp'].includes(f.key) && String((c.fields || {})[f.key] ?? '').trim()).slice(0, 6);
  box.innerHTML = `<div class="ch-hero" style="--c:${esc(c.color || '#5ab4ff')}">
      <button class="ch-dpor" data-por title="Trocar retrato">${chPortrait(c, 'hero')}<span>Trocar retrato</span></button>
      <h3>${esc(c.name)}</h3>
      <small>${esc(c.subtitle || (kind === 'npc' ? 'NPC' : 'Ficha de jogador'))}</small>
    </div>
    ${i.v ? `<div class="ch-dhp"><div class="ch-dhp-t"><span>${esc(i.r.name)}</span><b>${i.v.cur} <s>/ ${i.v.max}</s></b></div><span class="ch-dhp-bar" style="--c:${esc(i.r.color)}"><i style="width:${i.pct}%"></i></span></div>` : ''}
    <div class="ch-stats">${stat('Classe', i.classe)}${stat('Nível', i.nivel)}${stat('CA', i.ca)}${stat('Itens', String((c.items || []).length))}${stat('Habilidades', String((c.abilities || []).length))}</div>
    <dl class="ch-facts">
      ${facts.map((f) => `<dt>${esc(f.name)}</dt><dd>${esc(c.fields[f.key])}</dd>`).join('')}
      ${kind === 'pc' ? `<dt>Jogadores</dt><dd>${i.players.length ? esc(i.players.join(', ')) : '<span class="ch-muted">ninguém (libere em Jogadores)</span>'}</dd>` : ''}
      <dt>Na cena</dt><dd>${i.tokens ? `${i.tokens} token${i.tokens > 1 ? 's' : ''}` : '<span class="ch-muted">nenhum token</span>'}</dd>
    </dl>
    <button class="btn primary ch-openbtn" data-a="open">${CH_ICO.open}<span>Abrir ficha</span></button>
    <div class="ch-iacts">
      <button class="ch-ib" data-a="tokens" title="Abrir na aba Tokens">${CH_ICO.token}<span>Tokens</span></button>
      <button class="ch-ib" data-a="duplicate" title="Duplicar">${CH_ICO.dup}<span>Duplicar</span></button>
      <button class="ch-ib" data-a="kind" title="${kind === 'npc' ? 'Virar ficha de jogador' : 'Virar NPC'}">${CH_ICO.swap}<span>${kind === 'npc' ? 'Virar PC' : 'Virar NPC'}</span></button>
      <button class="ch-ib danger" data-a="delete" title="Apagar">${FJ_ICON.trash}<span>Apagar</span></button>
    </div>`;
  box.querySelector('[data-por]').onclick = () => fjPickPortrait(async (file) => {
    const saved = await fjSave('character', { ...c, portrait: file || '' });
    if (saved) { fjSyncTokens(saved); const sw = HidroSheet.get(c.id); if (sw) sw.update(saved); fjRender(); }
  }, c.portrait);
  box.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => {
    const a = b.dataset.a;
    if (a === 'open') return fjOpenSheet(c.id);
    if (a === 'tokens') return fjTokensFocus(c);
    if (a === 'kind') { const saved = await fjSave('character', { ...c, kind: c.kind === 'npc' ? 'pc' : 'npc' }); if (saved) { note(saved.kind === 'npc' ? `${c.name} agora é NPC` : `${c.name} agora é ficha de jogador`); CH[saved.kind].st.sel = saved.id; fjRender(); } return; }
    await fjSheetAction(a, c);
    fjRender();
  }));
}

// soltar uma ficha no mapa: token onde soltou
(function () {
  const mapEl = document.getElementById('map');
  if (!mapEl) return;
  mapEl.addEventListener('dragover', (e) => { if (scene() && [...e.dataTransfer.types].includes(CH_DND)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  mapEl.addEventListener('drop', (e) => {
    const id = e.dataTransfer.getData(CH_DND);
    if (!id) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const c = fjList('character').find((x) => x.id === id);
    document.body.classList.remove('ch-dragging');
    if (c) { fjPlaceToken(c, map.worldAt(e.clientX, e.clientY)); fjRender(); }
  }, true);
})();
