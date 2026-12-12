// Fichas de jogador e NPCs (mesa do mestre): caixa grande em forma de tabela, com o retrato de cada ficha.
// Clique escolhe a linha (detalhes ao lado), duplo clique abre a ficha, e arrastar a linha para o mapa
// coloca o token da ficha onde soltar (com o retrato como imagem do token).
const CH_DND = 'application/x-hidro-char';
const CH = {
  pc: { title: 'Fichas de jogador', newName: 'Nova ficha', st: { q: '', sort: 'name', dir: 1, sel: null } },
  npc: { title: 'NPCs', newName: 'Novo NPC', st: { q: '', sort: 'name', dir: 1, sel: null } },
};
const chPortrait = (c, cls) => `<span class="ch-por ${cls || ''}" style="--c:${esc(c.color || '#5ab4ff')}">${c.portrait ? `<img src="${esc(assetUrl(c.portrait))}" alt="" draggable="false" />` : esc(fjInitials(c.name))}</span>`;
const chAcc = (id) => (fjAccounts.find((a) => a.id === id) || {}).name;
// colunas que dependem do modelo: classe, nível, CA (se existirem) e o primeiro recurso
function chCols(kind) {
  const t = fjSheet();
  const fld = (key) => t.fields.find((f) => f.key === key);
  const cols = [
    ['por', '', (c) => chPortrait(c), null, 'c-por'],
    ['name', 'Nome', (c) => `<b>${esc(c.name)}</b>`, (c) => c.name.toLocaleLowerCase('pt-BR'), 'c-name'],
    ['subtitle', 'Descrição', (c) => esc(c.subtitle), (c) => (c.subtitle || '').toLocaleLowerCase('pt-BR'), 'c-sub'],
  ];
  for (const [key, cls] of [['classe', 'c-md'], ['nivel', 'c-sm c-num'], ['defesa', 'c-sm c-num']]) {
    const f = fld(key);
    if (f) cols.push([key, key === 'defesa' ? 'CA' : f.name, (c) => esc((c.fields || {})[key] ?? ''), (c) => (c.fields || {})[key] ?? '', cls]);
  }
  const r = t.res[0];
  if (r) cols.push(['res', r.key.toUpperCase(), (c) => { const v = (c.res || {})[r.key]; if (!v) return ''; const pct = v.max > 0 ? Math.max(0, Math.min(100, (v.cur / v.max) * 100)) : 0; return `<span class="ch-bar" style="--c:${esc(r.color)}"><i style="width:${pct}%"></i></span><span class="ch-barn">${v.cur}/${v.max}</span>`; }, (c) => ((c.res || {})[r.key] || {}).cur || 0, 'c-res']);
  if (kind === 'pc') cols.push(['players', 'Jogadores', (c) => { const n = (c.players || []).map(chAcc).filter(Boolean); return n.length ? esc(n.join(', ')) : '<span class="ch-muted">ninguém</span>'; }, (c) => (c.players || []).length, 'c-md']);
  return cols;
}

function fjCharsOpen(kind) {
  const C = CH[kind];
  const W = Math.min(1100, innerWidth - 120), H = Math.min(680, innerHeight - 80);
  const fresh = !HidroWin.get('fj-' + kind);
  const w = HidroWin.open({ id: 'fj-' + kind, title: C.title, icon: FJ_TABS[kind].icon, width: W, height: H, x: Math.max(20, (innerWidth - W) / 2 - 60), onClose: fjLauncher });
  if (fresh) {
    w.el.classList.add('ct-win');
    w.body.classList.add('ct-body');
    w.body.innerHTML = `<div class="ct-bar">
        <input type="search" class="ct-search" placeholder="Buscar por nome ou descrição…" />
        <span class="ct-count"></span><span class="ct-grow"></span>
        <span class="ct-tip">Arraste uma linha para o mapa para colocar o token · duplo clique abre a ficha</span>
        <button class="btn primary ct-new">${FJ_ICON.plus}<span>${C.newName}</span></button>
      </div>
      <div class="ct-main"><div class="ct-scroll"><table class="ct-table ch-table"><thead></thead><tbody></tbody></table><div class="ct-empty" hidden></div></div><aside class="ct-detail"></aside></div>`;
    const q = w.body.querySelector('.ct-search');
    q.value = C.st.q;
    q.addEventListener('keydown', (e) => e.stopPropagation());
    q.oninput = () => { C.st.q = q.value; chTable(kind); };
    w.body.querySelector('.ct-new').onclick = async () => {
      const c = fjNewCharacter(kind);
      if (await fjSave('character', c)) { C.st.sel = c.id; fjRender(); fjOpenSheet(c.id); }
    };
    w.body.tabIndex = 0;
    w.body.addEventListener('keydown', (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Enter' && C.st.sel) fjOpenSheet(C.st.sel);
      if (e.key === 'Delete' && C.st.sel) { const c = fjList('character').find((x) => x.id === C.st.sel); if (c) fjSheetAction('delete', c); }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && C.st.sel) {
        e.preventDefault();
        const ids = chRows(kind).map((x) => x.id), i = ids.indexOf(C.st.sel);
        const n = ids[Math.max(0, Math.min(ids.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (n) { C.st.sel = n; chTable(kind); chDetail(kind); }
      }
    });
  }
  fjCharsRender(kind);
}
function fjCharsRender(kind) { if (HidroWin.get('fj-' + kind)) { chTable(kind); chDetail(kind); } }

function chRows(kind) {
  const st = CH[kind].st, cols = chCols(kind);
  const col = cols.find((c) => c[0] === st.sort && c[3]) || cols[1];
  return fjList('character').filter((c) => (c.kind === 'npc') === (kind === 'npc') && fjMatch(st.q, c.name, c.subtitle))
    .sort((a, b) => { const x = col[3](a), y = col[3](b); return (x > y ? 1 : x < y ? -1 : 0) * st.dir || a.name.localeCompare(b.name, 'pt-BR'); });
}
function chTable(kind) {
  const w = HidroWin.get('fj-' + kind);
  if (!w) return;
  const C = CH[kind], st = C.st, cols = chCols(kind);
  const all = fjList('character').filter((c) => (c.kind === 'npc') === (kind === 'npc'));
  const rows = chRows(kind);
  w.body.querySelector('.ct-count').textContent = rows.length === all.length ? `${all.length} no total` : `${rows.length} de ${all.length}`;
  w.body.querySelector('thead').innerHTML = `<tr>${cols.map(([k, t, , s, cls]) => `<th class="${cls}${s ? ' sortable' : ''}${st.sort === k ? ' sorted' : ''}" ${s ? `data-sort="${k}"` : ''}>${t}${st.sort === k ? `<i>${st.dir > 0 ? '▲' : '▼'}</i>` : ''}</th>`).join('')}<th class="c-open"></th></tr>`;
  w.body.querySelector('tbody').innerHTML = rows.map((c) => `<tr data-row="${esc(c.id)}" draggable="true" class="${st.sel === c.id ? 'sel' : ''}">${cols.map(([, , v, , cls]) => `<td class="${cls}">${v(c)}</td>`).join('')}<td class="c-open">${HidroSheet.get(c.id) ? '<span class="ch-on" title="Ficha aberta">●</span>' : ''}</td></tr>`).join('');
  const empty = w.body.querySelector('.ct-empty');
  empty.hidden = rows.length > 0;
  empty.innerHTML = all.length ? 'Nada encontrado.' : kind === 'pc' ? `Nenhuma ficha de jogador ainda. Clique em <b>${C.newName}</b>.` : `Nenhum NPC ainda. Clique em <b>${C.newName}</b>: monstros, aliados, comerciantes…`;
  w.body.querySelectorAll('[data-sort]').forEach((th) => (th.onclick = () => { if (st.sort === th.dataset.sort) st.dir *= -1; else { st.sort = th.dataset.sort; st.dir = 1; } chTable(kind); }));
  w.body.querySelectorAll('tr[data-row]').forEach((tr) => {
    tr.onclick = () => { st.sel = tr.dataset.row; chTable(kind); chDetail(kind); w.body.focus({ preventScroll: true }); };
    tr.ondblclick = () => fjOpenSheet(tr.dataset.row);
    tr.addEventListener('dragstart', (ev) => {
      ev.dataTransfer.setData(CH_DND, tr.dataset.row);
      ev.dataTransfer.effectAllowed = 'copy';
      const c = fjList('character').find((x) => x.id === tr.dataset.row);
      // imagem de arrasto: o retrato redondo
      const ghost = document.createElement('div');
      ghost.className = 'ch-ghost';
      ghost.innerHTML = c ? chPortrait(c, 'big') : '';
      document.body.appendChild(ghost);
      ev.dataTransfer.setDragImage(ghost, 28, 28);
      setTimeout(() => ghost.remove(), 0);
      tr.classList.add('dragging');
      setTimeout(() => document.body.classList.add('ch-dragging'), 0);
    });
    tr.addEventListener('dragend', () => { tr.classList.remove('dragging'); document.body.classList.remove('ch-dragging'); });
  });
}
function chDetail(kind) {
  const w = HidroWin.get('fj-' + kind);
  if (!w) return;
  const box = w.body.querySelector('.ct-detail');
  const c = fjList('character').find((x) => x.id === CH[kind].st.sel);
  if (!c) { box.innerHTML = `<div class="ct-none">Escolha ${kind === 'pc' ? 'uma ficha' : 'um NPC'} na tabela.<br><br>Duplo clique abre a ficha. Arraste a linha para o mapa para colocar o token.</div>`; return; }
  const t = fjSheet();
  const r = t.res[0], v = r && (c.res || {})[r.key];
  const tokens = ((scene() || {}).tokens || []).filter((k) => k.char === c.id).length;
  box.innerHTML = `<div class="ch-dtop">
      <button class="ch-dpor" data-por title="Trocar retrato">${chPortrait(c, 'big')}<span>Trocar retrato</span></button>
      <div class="ch-dname"><b>${esc(c.name)}</b><small>${esc(c.subtitle || (kind === 'npc' ? 'NPC' : 'Ficha de jogador'))}</small></div>
    </div>
    <dl class="ch-facts">
      ${t.fields.filter((f) => f.type !== 'long').slice(0, 5).map((f) => `<dt>${esc(f.name)}</dt><dd>${esc((c.fields || {})[f.key] ?? '—') || '—'}</dd>`).join('')}
      ${v ? `<dt>${esc(r.name)}</dt><dd>${v.cur} / ${v.max}</dd>` : ''}
      <dt>Itens</dt><dd>${(c.items || []).length}</dd><dt>Habilidades</dt><dd>${(c.abilities || []).length}</dd>
      ${kind === 'pc' ? `<dt>Jogadores</dt><dd>${esc((c.players || []).map(chAcc).filter(Boolean).join(', ')) || '<span class="ch-muted">ninguém (libere em Jogadores)</span>'}</dd>` : ''}
      <dt>Na cena</dt><dd>${tokens ? `${tokens} token${tokens > 1 ? 's' : ''}` : '<span class="ch-muted">nenhum token</span>'}</dd>
    </dl>
    <div class="ch-acts">
      <button class="btn primary" data-a="open">Abrir ficha</button>
      <button class="btn" data-a="token">Colocar token no centro</button>
      <button class="btn" data-a="duplicate">Duplicar</button>
      <button class="btn" data-a="kind">${kind === 'npc' ? 'Virar ficha de jogador' : 'Virar NPC'}</button>
      <button class="btn danger" data-a="delete">${FJ_ICON.trash}<span>Apagar</span></button>
    </div>
    <p class="ch-hint">Dica: arraste a linha da tabela até o mapa para soltar o token exatamente onde quiser.</p>`;
  box.querySelector('[data-por]').onclick = () => fjPickPortrait(async (file) => {
    const saved = await fjSave('character', { ...c, portrait: file || '' });
    if (saved) { fjSyncTokens(saved); const sw = HidroSheet.get(c.id); if (sw) sw.update(saved); fjRender(); }
  }, c.portrait);
  box.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => {
    const a = b.dataset.a;
    if (a === 'open') return fjOpenSheet(c.id);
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
    if (c) { fjPlaceToken(c, map.worldAt(e.clientX, e.clientY)); fjRender(); }
  }, true);
})();
