// Catálogo de itens e de habilidades da campanha (mesa do mestre): uma caixa grande em forma de tabela.
// À esquerda a tabela (ordenar pelo cabeçalho, buscar, filtrar por categoria; arraste uma linha para uma ficha
// aberta), à direita os detalhes da linha escolhida para editar. Cada entrada é gravada sozinha (fjSave).
const CAT = {
  item: { title: 'Itens da campanha', one: 'item', newName: 'Novo item', prefix: 'item', st: { q: '', cat: '', sort: 'name', dir: 1, sel: null } },
  ability: { title: 'Habilidades da campanha', one: 'habilidade', newName: 'Nova habilidade', prefix: 'hab', st: { q: '', cat: '', sort: 'name', dir: 1, sel: null } },
};
const CAT_ATTR = (key) => (fjSheet().attrs.find((a) => a.key === key) || null);
const catAbbr = (key) => { const a = CAT_ATTR(key); return a ? (a.abbr || a.name.slice(0, 3)).toUpperCase() : ''; };
const catSigned = (n) => (n ? (n > 0 ? '+' : '−') + Math.abs(n) : '');
const catIcon = (e, kind) => HidroEntryIcons.html(e.icon, kind, (f) => assetUrl(f));
// colunas: [chave, título, valor de exibição, valor para ordenar, classe]
function catCols(kind) {
  const base = [
    ['icon', '', (e) => `<span class="ct-ico">${catIcon(e, kind)}</span>`, null, 'c-ico'],
    ['name', 'Nome', (e) => `<b>${esc(e.name)}</b>`, (e) => e.name.toLocaleLowerCase('pt-BR'), 'c-name'],
    ['tag', 'Categoria', (e) => esc(e.tag), (e) => (e.tag || '').toLocaleLowerCase('pt-BR'), 'c-tag'],
  ];
  const roll = [
    ['dice', 'Dados', (e) => (e.dice ? `<code>${esc(e.dice)}</code>` : ''), (e) => e.dice || '', 'c-dice'],
    ['attr', 'Atributo', (e) => esc(catAbbr(e.attr)), (e) => e.attr || '', 'c-sm'],
    ['mod', 'Mod.', (e) => catSigned(e.mod), (e) => e.mod || 0, 'c-sm c-num'],
    ['range', 'Alcance', (e) => esc(e.range), (e) => e.range || '', 'c-md'],
  ];
  if (kind === 'item') return [...base, ...roll, ['weight', 'Peso', (e) => esc(e.weight), (e) => parseFloat(e.weight) || 0, 'c-sm c-num'], ['value', 'Preço', (e) => esc(e.value), (e) => e.value || '', 'c-md'], ['details', 'Efeito', (e) => esc(e.details), (e) => e.details || '', 'c-fx']];
  return [...base, ['cost', 'Custo', (e) => esc(e.cost), (e) => e.cost || '', 'c-md'], ...roll, ['details', 'Efeito', (e) => esc(e.details), (e) => e.details || '', 'c-fx']];
}

function fjCatalogOpen(kind) {
  const C = CAT[kind];
  const W = Math.min(1240, innerWidth - 100), H = Math.min(740, innerHeight - 70);
  const fresh = !HidroWin.get('fj-' + kind);
  const w = HidroWin.open({ id: 'fj-' + kind, title: C.title, icon: FJ_TABS[kind].icon, width: W, height: H, x: Math.max(20, (innerWidth - W) / 2), onClose: fjLauncher });
  if (fresh) {
    w.el.classList.add('ct-win');
    w.body.classList.add('ct-body');
    w.body.innerHTML = `<div class="ct-bar">
        <input type="search" class="ct-search" placeholder="Buscar por nome, categoria ou efeito…" />
        <select class="ct-cat"></select>
        <span class="ct-count"></span>
        <span class="ct-grow"></span>
        <span class="ct-tip">Arraste uma linha para uma ficha aberta</span>
        <button class="btn primary ct-new">${FJ_ICON.plus}<span>${C.newName}</span></button>
      </div>
      <div class="ct-main"><div class="ct-scroll"><table class="ct-table"><thead></thead><tbody></tbody></table><div class="ct-empty" hidden></div></div><aside class="ct-detail"></aside></div>`;
    const q = w.body.querySelector('.ct-search');
    q.value = C.st.q;
    q.addEventListener('keydown', (e) => e.stopPropagation());
    q.oninput = () => { C.st.q = q.value; catTable(kind); };
    w.body.querySelector('.ct-cat').onchange = (e) => { C.st.cat = e.target.value; catTable(kind); };
    w.body.querySelector('.ct-new').onclick = () => catNew(kind);
    w.body.tabIndex = 0;
    w.body.addEventListener('keydown', (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Delete' && C.st.sel) { e.preventDefault(); catDelete(kind, C.st.sel); }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && C.st.sel) {
        e.preventDefault();
        const ids = catRows(kind).map((x) => x.id), i = ids.indexOf(C.st.sel);
        const n = ids[Math.max(0, Math.min(ids.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (n) { C.st.sel = n; catTable(kind); catDetail(kind); }
      }
    });
  }
  fjCatalogRender(kind);
}
function fjCatalogRender(kind) { if (HidroWin.get('fj-' + kind)) { catTable(kind); catDetail(kind); } }

function catRows(kind) {
  const C = CAT[kind], st = C.st;
  const col = catCols(kind).find((c) => c[0] === st.sort) || catCols(kind)[1];
  return fjList(kind)
    .filter((e) => (!st.cat || (e.tag || '') === st.cat) && fjMatch(st.q, e.name, e.tag, e.details, e.desc))
    .sort((a, b) => { const x = col[3](a), y = col[3](b); return (x > y ? 1 : x < y ? -1 : 0) * st.dir || a.name.localeCompare(b.name, 'pt-BR'); });
}
function catTable(kind) {
  const w = HidroWin.get('fj-' + kind);
  if (!w) return;
  const C = CAT[kind], st = C.st, cols = catCols(kind), all = fjList(kind);
  // categorias existentes
  const cats = [...new Set(all.map((e) => e.tag).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (st.cat && !cats.includes(st.cat)) st.cat = '';
  w.body.querySelector('.ct-cat').innerHTML = `<option value="">Todas as categorias</option>${cats.map((c) => `<option${c === st.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}`;
  const rows = catRows(kind);
  w.body.querySelector('.ct-count').textContent = rows.length === all.length ? `${all.length} no total` : `${rows.length} de ${all.length}`;
  w.body.querySelector('thead').innerHTML = `<tr>${cols.map(([k, t, , s, cls]) => `<th class="${cls}${s ? ' sortable' : ''}${st.sort === k ? ' sorted' : ''}" ${s ? `data-sort="${k}"` : ''}>${t}${st.sort === k ? `<i>${st.dir > 0 ? '▲' : '▼'}</i>` : ''}</th>`).join('')}</tr>`;
  w.body.querySelector('tbody').innerHTML = rows.map((e) => `<tr data-row="${esc(e.id)}" draggable="true" class="${st.sel === e.id ? 'sel' : ''}">${cols.map(([, , v, , cls]) => `<td class="${cls}">${v(e)}</td>`).join('')}</tr>`).join('');
  const empty = w.body.querySelector('.ct-empty');
  empty.hidden = rows.length > 0;
  empty.innerHTML = all.length ? 'Nada encontrado com esse filtro.' : `Nenhum${kind === 'item' ? ' item' : 'a habilidade'} no catálogo ainda. Clique em <b>${C.newName}</b>.`;
  w.body.querySelectorAll('[data-sort]').forEach((th) => (th.onclick = () => { if (st.sort === th.dataset.sort) st.dir *= -1; else { st.sort = th.dataset.sort; st.dir = 1; } catTable(kind); }));
  w.body.querySelectorAll('tr[data-row]').forEach((tr) => {
    tr.onclick = () => { st.sel = tr.dataset.row; catTable(kind); catDetail(kind); w.body.focus({ preventScroll: true }); };
    tr.ondblclick = () => { const n = w.body.querySelector('.ct-detail [data-cf="name"]'); if (n) { n.focus(); n.select(); } };
    tr.addEventListener('dragstart', (ev) => {
      const e = fjList(kind).find((x) => x.id === tr.dataset.row);
      ev.dataTransfer.setData(HidroSheet.DND, JSON.stringify({ kind, entry: e }));
      ev.dataTransfer.effectAllowed = 'copy';
      tr.classList.add('dragging');
    });
    tr.addEventListener('dragend', () => tr.classList.remove('dragging'));
  });
}
function catDetail(kind) {
  const w = HidroWin.get('fj-' + kind);
  if (!w) return;
  const C = CAT[kind], box = w.body.querySelector('.ct-detail');
  const e = fjList(kind).find((x) => x.id === C.st.sel);
  if (!e) { box.innerHTML = `<div class="ct-none">Escolha ${kind === 'item' ? 'um item' : 'uma habilidade'} na tabela para ver e editar.</div>`; return; }
  const attrs = fjSheet().attrs;
  const cats = [...new Set(fjList(kind).map((x) => x.tag).filter(Boolean))];
  const f = (label, inner, cls) => `<label class="ct-f ${cls || ''}"><span>${label}</span>${inner}</label>`;
  const inp = (k, ph, max) => `<input type="text" data-cf="${k}" maxlength="${max}" value="${esc(e[k])}" placeholder="${ph || ''}" />`;
  const opens = HidroSheet.openIds.map((id) => fjList('character').find((x) => x.id === id)).filter(Boolean);
  box.innerHTML = `<div class="ct-dhead">
      <button class="ct-bigico" data-iconpick title="Trocar ícone">${catIcon(e, kind)}</button>
      <div class="ct-dname">${f('Nome', inp('name', '', 60))}</div>
    </div>
    <div class="ct-icons" hidden><button class="ct-up" data-icup title="Enviar uma imagem do computador">+ Imagem</button>${HidroEntryIcons.KEYS.map((k) => `<button data-ic="${k}" class="${e.icon === k ? 'on' : ''}" title="${esc(HidroEntryIcons.NAMES[k])}">${HidroEntryIcons.svg(k)}</button>`).join('')}
      ${(typeof mtAssets !== 'undefined' ? mtAssets : []).filter((a) => a.kind === 'image').slice(0, 60).map((a) => `<button data-ic="img:${esc(a.file)}" class="img${e.icon === 'img:' + a.file ? ' on' : ''}" title="${esc(a.file)}"><img src="${esc(assetUrl(a.file))}" alt="" /></button>`).join('')}</div>
    <div class="ct-grid">
      ${f('Categoria', `${inp('tag', kind === 'item' ? 'Arma, armadura, consumível…' : 'Magia, talento, classe…', 30)}`, 'span2')}
      ${kind === 'ability' ? f('Custo', inp('cost', '2 PM, 1 ação…', 30)) : f('Peso', inp('weight', '1 kg', 20))}
      ${kind === 'ability' ? f('Alcance', inp('range', '9 m, toque…', 30)) : f('Preço', inp('value', '15 PO', 30))}
      ${f('Dados', inp('dice', '1d8, 2d6…', 40))}
      ${f('Atributo', `<select data-cf="attr"><option value="">Nenhum</option>${attrs.map((a) => `<option value="${esc(a.key)}"${e.attr === a.key ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`)}
      ${f('Modificador', `<input type="number" data-cf="mod" value="${e.mod || 0}" />`)}
      ${kind === 'item' ? f('Alcance', inp('range', 'corpo a corpo, 24 m…', 30)) : '<span></span>'}
      ${f('Efeito', inp('details', kind === 'item' ? 'Cortante, duas mãos…' : 'Resumo curto', 120), 'span2')}
      ${f('Descrição', `<textarea data-cf="desc" rows="6">${esc(e.desc)}</textarea>`, 'span2')}
    </div>
    <div class="ct-roll">${catRollText(e)}</div>
    <datalist id="ct-cats-${kind}">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="ct-acts">
      ${opens.length ? `<select data-give><option value="">Pôr na ficha aberta…</option>${opens.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>` : ''}
      <button class="btn" data-dup>Duplicar</button>
      <button class="btn danger" data-del>${FJ_ICON.trash}<span>Apagar</span></button>
    </div>`;
  box.querySelector('[data-cf="tag"]').setAttribute('list', `ct-cats-${kind}`);
  let t = null;
  box.querySelectorAll('[data-cf]').forEach((el) => {
    el.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') el.blur(); });
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const k = el.dataset.cf;
      if (k === 'name' && !el.value.trim()) return;
      if (k === 'dice' && !/^[0-9dD+\- ]*$/.test(el.value)) { el.classList.add('bad'); return; }
      el.classList.remove('bad');
      e[k] = k === 'mod' ? Math.round(Number(el.value) || 0) : el.value;
      box.querySelector('.ct-roll').innerHTML = catRollText(e);
      catTable(kind);
      clearTimeout(t); t = setTimeout(() => fjSave(kind, e), 450);
    });
  });
  box.querySelector('[data-iconpick]').onclick = () => { const g = box.querySelector('.ct-icons'); g.hidden = !g.hidden; };
  box.querySelectorAll('[data-ic]').forEach((b) => (b.onclick = async () => { e.icon = b.dataset.ic; await fjSave(kind, e); catTable(kind); catDetail(kind); }));
  box.querySelector('[data-icup]').onclick = async () => { const f = await fjUploadImage(); if (f) { e.icon = 'img:' + f; await fjSave(kind, e); catTable(kind); catDetail(kind); } };
  box.querySelector('[data-del]').onclick = () => catDelete(kind, e.id);
  box.querySelector('[data-dup]').onclick = async () => {
    const copy = { ...JSON.parse(JSON.stringify(e)), id: fjNewId(C.prefix, fjList(kind)), name: `${e.name} (cópia)`.slice(0, 60) };
    if (await fjSave(kind, copy)) { C.st.sel = copy.id; fjCatalogRender(kind); fjLauncher(); }
  };
  const give = box.querySelector('[data-give]');
  if (give) give.onchange = () => { const sw = HidroSheet.get(give.value); if (sw) { sw.addEntry(kind, e); sw.focus(); note(`${e.name} → ${sw.character.name}`); } give.value = ''; };
}
function catRollText(e) {
  const spec = HidroEntryIcons.rollSpec(e);
  if (!spec) return '<span>Sem dados: não rola pela ficha.</span>';
  const parts = [`<code>${esc(e.dice)}</code>`];
  if (e.attr) parts.push(`mod. de ${esc((CAT_ATTR(e.attr) || {}).name || e.attr)}`);
  if (e.mod) parts.push(catSigned(e.mod));
  return `<span>Na ficha, clicar rola</span> ${parts.join(' + ')}`;
}
async function catNew(kind) {
  const C = CAT[kind], list = fjList(kind);
  const e = { id: fjNewId(C.prefix, list), name: C.newName, tag: C.st.cat || '', details: '', desc: '', icon: '', dice: '', attr: '', mod: 0, range: '', ...(kind === 'item' ? { weight: '', value: '' } : { cost: '' }) };
  if (!(await fjSave(kind, e))) return;
  C.st.sel = e.id; C.st.q = '';
  const w = HidroWin.get('fj-' + kind);
  if (w) w.body.querySelector('.ct-search').value = '';
  fjCatalogRender(kind); fjLauncher();
  const n = w && w.body.querySelector('.ct-detail [data-cf="name"]');
  if (n) { n.focus(); n.select(); }
}
async function catDelete(kind, id) {
  const C = CAT[kind], e = fjList(kind).find((x) => x.id === id);
  if (!e || !confirm(`Apagar "${e.name}" do catálogo? As fichas que já têm uma cópia continuam com ela.`)) return;
  const ids = catRows(kind).map((x) => x.id), i = ids.indexOf(id);
  if (await fjDelete(kind, id)) { C.st.sel = ids[i + 1] || ids[i - 1] || null; fjCatalogRender(kind); fjLauncher(); }
}
