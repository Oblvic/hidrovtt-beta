// Catálogo de itens e de habilidades da campanha (mesa do mestre): uma caixa grande em forma de tabela.
// À esquerda a tabela (ordenar pelo cabeçalho, buscar, filtrar por categoria; arraste uma linha para uma ficha
// aberta), à direita os detalhes da linha escolhida para editar. Cada entrada é gravada sozinha (fjSave).
const CAT = {
  item: { title: 'Itens', one: 'item', newName: 'Novo item', prefix: 'item', st: { q: '', cat: '', book: '', lvl: '', sort: 'name', dir: 1, sel: null, src: null } },
  ability: { title: 'Habilidades', one: 'habilidade', newName: 'Nova habilidade', prefix: 'hab', fem: true, st: { q: '', cat: '', book: '', lvl: '', sort: 'name', dir: 1, sel: null, src: null } },
};
// catálogos de características (aba Personagem): raças, antecedentes, classes, línguas, proficiências, origens
for (const [k, T] of Object.entries(HidroSheetDefault.TRAITS)) {
  const fem = ['race', 'language', 'proficiency', 'origin', 'class'].includes(k);
  CAT[k] = { title: T.many, one: T.one.toLowerCase(), newName: (fem ? 'Nova ' : 'Novo ') + T.one.toLowerCase(), prefix: T.prefix, trait: true, fem, hint: T.hint, st: { q: '', cat: '', book: '', sort: 'name', dir: 1, sel: null, src: null } };
}
// filtro "Padrão" (o que já vem no jogo, só leitura) ou "Custom" (o que o mestre criou)
const catBase = (kind) => (window.HidroCatalogBase && HidroCatalogBase.BASE[kind]) || [];
// lista Padrão (e as fontes Open5e / D&D 5e API / dnd-data) só em campanhas de D&D 5e e de sistema próprio
const catBaseOk = () => !window.HidroSystems || HidroSystems.completo(table && table.system);
const catSrc = (kind) => { const st = CAT[kind].st; if (!catBaseOk()) return (st.src = 'custom'); if (!st.src) st.src = fjList(kind).length ? 'custom' : 'base'; return st.src; };
const catSource = (kind) => (catSrc(kind) === 'base' ? catBase(kind) : fjList(kind));
// nível de cada entrada: nível da magia (0 = truque) ou raridade do item (0 = mundano)
const CT_RARITY = ['comum', 'incomum', 'raro', 'muito raro', 'lendário', 'artefato'];
function catLevel(kind, e) {
  if (kind === 'ability') { if (e.meta && Number.isInteger(e.meta.level)) return e.meta.level; const t = String(e.tag || ''); if (/^truque/i.test(t)) return 0; const m = /(\d)º\s*círculo|n[ií]vel\s*(\d)/i.exec(t); return m ? Number(m[1] || m[2]) : -1; }
  if (kind === 'item') { if (e.meta && Number.isInteger(e.meta.rarity)) return e.meta.rarity; const r = String(e.details || '').split(' · ')[0].toLowerCase(); const i = CT_RARITY.indexOf(r); return i >= 0 ? i + 1 : 0; }
  return -1;
}
const catLevelName = (kind, n) => (kind === 'ability' ? (n === 0 ? 'Truque' : `Nível ${n}`) : n === 0 ? 'Mundano (não mágico)' : CT_RARITY[n - 1].replace(/^./, (c) => c.toUpperCase()));
// filtros avançados (lista Padrão): [chave, rótulo, valor(es) da entrada, rótulos de sim/não]
const yes = (v) => (v ? 'Sim' : 'Não');
const CT_ADV = {
  ability: [['school', 'Escola', (e) => e.meta && e.meta.school], ['classes', 'Classe', (e) => (e.meta && e.meta.classes) || []], ['conc', 'Concentração', (e) => e.meta && yes(e.meta.conc)], ['ritual', 'Ritual', (e) => e.meta && yes(e.meta.ritual)]],
  item: [['magic', 'Mágico', (e) => e.meta && yes(e.meta.magic)], ['attune', 'Sintonização', (e) => e.meta && yes(e.meta.attune)]],
  class: [['sub', 'Tipo', (e) => (e.meta && e.meta.sub ? 'Subclasses' : 'Classes')], ['parent', 'Subclasse de', (e) => e.meta && e.meta.parent], ['caster', 'Conjurador', (e) => (e.meta && e.meta.caster) || (e.meta ? 'Não conjura' : '')]],
  race: [['sub', 'Tipo', (e) => (e.meta && e.meta.sub ? 'Sub-raças' : 'Raças')], ['parent', 'Sub-raça de', (e) => e.meta && e.meta.parent]],
  origin: [],
};
const catAdvVals = (f, e) => { const v = f[2](e); return (Array.isArray(v) ? v : [v]).filter((x) => x != null && x !== ''); };
function catAdvMatch(kind, e) {
  const st = CAT[kind].st;
  for (const f of CT_ADV[kind] || []) { const want = (st.adv || {})[f[0]]; if (want && !catAdvVals(f, e).includes(want)) return false; }
  return true;
}
const CT_MAX = 300; // linhas desenhadas de uma vez (a lista Padrão pode ter dezenas de milhares)
// texto da descrição: parágrafos, **negrito**, listas com "- " e tabelas simples em markdown
function catRich(t) {
  const inl = (x) => esc(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  return String(t || '').replace(/\r/g, '').split(/\n{2,}/).map((p) => {
    const lines = p.split('\n');
    if (lines.length > 1 && lines.every((l) => /^\s*\|/.test(l))) {
      const rows = lines.filter((l) => !/^\s*\|[\s:|-]+\|\s*$/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      return `<table class="ct-mdt">${rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${inl(c)}</td>` : `<th>${inl(c)}</th>`)).join('')}</tr>`).join('')}</table>`;
    }
    if (lines.every((l) => /^\s*[-*] /.test(l))) return `<ul>${lines.map((l) => `<li>${inl(l.replace(/^\s*[-*] /, ''))}</li>`).join('')}</ul>`;
    return `<p>${lines.map(inl).join('<br>')}</p>`;
  }).join('');
}
const catFind = (kind, id) => fjList(kind).find((x) => x.id === id) || catBase(kind).find((x) => x.id === id) || null;
const catA = (kind) => (CAT[kind].fem ? `uma ${CAT[kind].one}` : `um ${CAT[kind].one}`);
const catTagHint = { race: 'Comum, exótica…', background: 'Origem social…', class: 'Marcial, conjuradora…', language: 'Comum, exótica…', proficiency: 'Armadura, Arma, Ferramenta, Perícia…', origin: 'Talento de origem, linhagem…' };
const CAT_ATTR = (key) => (fjSheet().attrs.find((a) => a.key === key) || null);
const catAbbr = (key) => { const a = CAT_ATTR(key); return a ? (a.abbr || a.name.slice(0, 3)).toUpperCase() : ''; };
const catSigned = (n) => (n ? (n > 0 ? '+' : '−') + Math.abs(n) : '');
const catIcon = (e, kind) => (CAT[kind] && CAT[kind].trait && !e.icon ? `<span class="ct-tico">${FJ_TABS[kind].icon}</span>` : HidroEntryIcons.html(e.icon, kind === 'ability' ? 'ability' : 'item', (f) => assetUrl(f)));
// colunas (poucas, para a tabela respirar): [chave, título, valor de exibição, valor para ordenar, classe]
// peso, preço, alcance e o resto aparecem no painel da direita
function catCols(kind) {
  const name = ['name', 'Nome', (e) => `<span class="ct-nm"><b>${esc(e.name)}</b>${e.tag || e.book ? `<small>${esc(e.tag || '')}${e.book ? `${e.tag ? ' · ' : ''}<span class="ct-bk">${esc(e.book)}</span>` : ''}</small>` : ''}</span>${!e.builtin && e.shared ? '<i class="ct-shared" title="Jogadores podem ver e pegar"></i>' : ''}`, (e) => e.name.toLocaleLowerCase('pt-BR'), 'c-name'];
  const icon = ['icon', '', (e) => `<span class="ct-ico">${catIcon(e, kind)}</span>`, null, 'c-ico'];
  const fx = (title) => ['details', title, (e) => esc(e.details), (e) => e.details || '', 'c-fx'];
  if (CAT[kind] && CAT[kind].trait) {
    const cols = [icon, name];
    if (kind === 'class') cols.push(['hitDie', 'Dado de vida', (e) => (e.hitDie ? `<code>${esc(e.hitDie)}</code>` : ''), (e) => parseInt(String(e.hitDie || '').slice(1)) || 0, 'c-sm c-mid']);
    cols.push(fx('Resumo'));
    return cols;
  }
  const dice = ['dice', 'Dados', (e) => (e.dice ? `<code>${esc(e.dice)}</code>${e.attr ? ` <small class="ct-at">${esc(catAbbr(e.attr))}${e.mod ? ' ' + catSigned(e.mod) : ''}</small>` : ''}` : ''), (e) => e.dice || '', 'c-dice'];
  const lvl = (title) => ['lvl', title, (e) => { const n = catLevel(kind, e); return n < 0 || (kind === 'item' && n === 0) ? '' : `<span class="ct-lv ct-lv${kind === 'item' ? 'r' : 'c'}${n}" title="${esc(catLevelName(kind, n))}">${kind === 'ability' ? (n === 0 ? 'T' : n) : esc(catLevelName(kind, n).split(' ')[0])}</span>`; }, (e) => catLevel(kind, e), 'c-lv'];
  // itens: a raridade já tem coluna, então sai do começo do efeito
  const fxItem = ['details', 'Efeito', (e) => esc(catLevel(kind, e) > 0 ? String(e.details || '').split(' · ').slice(1).join(' · ') : e.details), (e) => e.details || '', 'c-fx'];
  if (kind === 'item') return [icon, name, lvl('Raridade'), dice, fxItem];
  return [icon, name, lvl('Nível'), dice, ['cost', 'Custo', (e) => esc(e.cost), (e) => e.cost || '', 'c-md'], fx('Efeito')];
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
        <div class="ct-src" role="tablist" aria-label="Origem da lista">
          <button role="tab" data-src="base" title="Lista que você trouxe (Open5e, D&D 5e API, dnd-data). Só leitura: duplique para mudar."><i></i>Padrão<em></em></button>
          <button role="tab" data-src="custom" title="O que você criou para a campanha"><i></i>Custom<em></em></button>
        </div>
        <label class="ct-find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" class="ct-search" placeholder="Buscar…" aria-label="Buscar" /></label>
        <select class="ct-cat" aria-label="Categoria"></select>
        <select class="ct-lvl" aria-label="Nível" hidden></select>
        <select class="ct-book" aria-label="Livro" hidden></select>
        <button class="btn ct-advbtn" hidden aria-expanded="false" title="Mais filtros"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg><span>Filtros</span><em></em></button>
        <span class="ct-count"></span>
        <span class="ct-grow"></span>
        <button class="btn primary ct-new">${FJ_ICON.plus}<span>${C.newName}</span></button>
      </div>
      <div class="ct-orn" aria-hidden="true"><span></span></div>
      <div class="ct-adv" hidden></div>
      <div class="ct-sync" hidden></div>
      <div class="ct-main"><div class="ct-scroll"><table class="ct-table"><thead></thead><tbody></tbody></table><div class="ct-empty" hidden></div></div><aside class="ct-detail"></aside></div>`;
    const q = w.body.querySelector('.ct-search');
    q.value = C.st.q;
    q.addEventListener('keydown', (e) => e.stopPropagation());
    let qt = 0;
    q.oninput = () => { clearTimeout(qt); qt = setTimeout(() => { C.st.q = q.value; catTable(kind); }, catSrc(kind) === 'base' ? 180 : 0); };
    w.body.querySelector('.ct-book').onchange = (e) => { C.st.book = e.target.value; catTable(kind); };
    w.body.querySelector('.ct-lvl').onchange = (e) => { C.st.lvl = e.target.value; catTable(kind); };
    w.body.querySelector('.ct-advbtn').onclick = () => { C.st.advOpen = !C.st.advOpen; catTable(kind); };
    w.body.querySelector('.ct-cat').onchange = (e) => { C.st.cat = e.target.value; catTable(kind); };
    w.body.querySelector('.ct-new').onclick = () => catNew(kind);
    w.body.querySelectorAll('[data-src]').forEach((b) => (b.onclick = () => { C.st.src = b.dataset.src; C.st.sel = null; C.st.cat = ''; C.st.book = ''; C.st.lvl = ''; C.st.adv = {}; fjCatalogRender(kind); }));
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
  const base = catSrc(kind) === 'base';
  const book = base ? st.book : '';
  return catSource(kind)
    .filter((e) => (!st.cat || (e.tag || '') === st.cat) && (st.lvl === '' || st.lvl == null || catLevel(kind, e) === Number(st.lvl)) && (!base || catAdvMatch(kind, e)) && (!book || (book[0] === '@' ? (e.fonte || 'legado') === book.slice(1) : e.book === book)) && (base ? fjMatch(st.q, e.name, e.tag, e.details, e.book) : fjMatch(st.q, e.name, e.tag, e.details, e.desc)))
    .sort((a, b) => { const x = col[3](a), y = col[3](b); return (x > y ? 1 : x < y ? -1 : 0) * st.dir || a.name.localeCompare(b.name, 'pt-BR'); });
}
function catTable(kind) {
  const w = HidroWin.get('fj-' + kind);
  if (!w) return;
  const C = CAT[kind], st = C.st, cols = catCols(kind), all = catSource(kind), src = catSrc(kind);
  const okBase = catBaseOk();
  w.body.querySelectorAll('[data-src="base"]').forEach((b) => { b.disabled = !okBase; b.classList.toggle('off', !okBase); b.title = okBase ? 'Lista que você trouxe (Open5e, D&D 5e API, dnd-data). Só leitura: duplique para mudar.' : `A lista Padrão (Open5e, D&D 5e API, dnd-data) é só para campanhas de D&D 5e ou de sistema próprio. Em ${table.system} cadastre tudo em Custom.`; });
  w.body.querySelectorAll('[data-src]').forEach((b) => { const on = b.dataset.src === src; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.querySelector('em').textContent = (b.dataset.src === 'base' ? catBase(kind) : fjList(kind)).length; });
  w.el.classList.toggle('ct-is-base', src === 'base');
  catSyncBar(kind, w);
  // categorias existentes
  const cats = [...new Set(all.map((e) => e.tag).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (st.cat && !cats.includes(st.cat)) st.cat = '';
  w.body.querySelector('.ct-cat').innerHTML = `<option value="">Todas as categorias</option>${cats.map((c) => `<option${c === st.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}`;
  // livros (só na lista Padrão), agrupados por fonte
  const bookSel = w.body.querySelector('.ct-book');
  const groups = src === 'base' ? HidroCatalogBase.books(kind) : [];
  bookSel.hidden = !groups.length;
  if (st.book && !groups.some((g) => '@' + g.fonte === st.book || g.books.some((b) => b.name === st.book))) st.book = '';
  bookSel.innerHTML = `<option value="">Todos os livros</option>${groups.map((g) => `<optgroup label="${esc(g.label)}"><option value="@${esc(g.fonte)}"${st.book === '@' + g.fonte ? ' selected' : ''}>Tudo de ${esc(g.label)}</option>${g.books.map((b) => `<option value="${esc(b.name)}"${st.book === b.name ? ' selected' : ''}>${esc(b.name)} (${b.n})</option>`).join('')}</optgroup>`).join('')}`;
  // nível (habilidades) ou raridade (itens), só os que existem na lista
  const lvlSel = w.body.querySelector('.ct-lvl');
  const lvls = kind === 'ability' || kind === 'item' ? [...new Set(all.map((e) => catLevel(kind, e)).filter((n) => n >= 0))].sort((a, b) => a - b) : [];
  lvlSel.hidden = lvls.length < 2;
  if (st.lvl !== '' && st.lvl != null && !lvls.includes(Number(st.lvl))) st.lvl = '';
  lvlSel.innerHTML = `<option value="">${kind === 'item' ? 'Toda raridade' : 'Todos os níveis'}</option>${lvls.map((n) => `<option value="${n}"${String(st.lvl) === String(n) ? ' selected' : ''}>${esc(catLevelName(kind, n))}</option>`).join('')}`;
  catAdvBar(kind, w, all, src === 'base');
  const found = catRows(kind);
  const rows = found.slice(0, CT_MAX);
  w.body.querySelector('.ct-count').title = found.length > CT_MAX ? 'A lista mostra as primeiras 300. Busque ou escolha um livro para achar o resto.' : '';
  w.body.querySelector('.ct-count').textContent = found.length > CT_MAX ? `${CT_MAX} de ${found.length.toLocaleString('pt-BR')}` : found.length === all.length ? '' : `${found.length} de ${all.length}`;
  w.body.querySelector('thead').innerHTML = `<tr>${cols.map(([k, t, , s, cls]) => `<th class="${cls}${s ? ' sortable' : ''}${st.sort === k ? ' sorted' : ''}" ${s ? `data-sort="${k}"` : ''}>${t}${st.sort === k ? `<i>${st.dir > 0 ? '▲' : '▼'}</i>` : ''}</th>`).join('')}</tr>`;
  w.body.querySelector('tbody').innerHTML = rows.map((e) => `<tr data-row="${esc(e.id)}" draggable="true" class="${st.sel === e.id ? 'sel' : ''}">${cols.map(([, , v, , cls]) => `<td class="${cls}">${v(e)}</td>`).join('')}</tr>`).join('');
  const empty = w.body.querySelector('.ct-empty');
  empty.hidden = rows.length > 0;
  empty.innerHTML = all.length ? 'Nada encontrado com esse filtro.' : src === 'base' ? (Object.keys(HidroCatalogBase.META.sources || {}).length ? 'As fontes carregadas não têm nada nesta lista.' : 'A lista padrão não vem no jogo. Use <b>Baixar da Open5e</b> (internet) ou <b>Carregar base de dados</b> (arquivos do dnd-data no seu computador), aqui em cima.') : `Você ainda não criou nenhum${C.fem ? 'a' : ''} ${esc(C.one)}. Clique em <b>${C.newName}</b> ou duplique um${C.fem ? 'a' : ''} da lista <b>Padrão</b>.`;
  w.body.querySelectorAll('[data-sort]').forEach((th) => (th.onclick = () => { if (st.sort === th.dataset.sort) st.dir *= -1; else { st.sort = th.dataset.sort; st.dir = 1; } catTable(kind); }));
  w.body.querySelectorAll('tr[data-row]').forEach((tr) => {
    tr.onclick = () => { st.sel = tr.dataset.row; catTable(kind); catDetail(kind); w.body.focus({ preventScroll: true }); };
    tr.ondblclick = () => { const n = w.body.querySelector('.ct-detail [data-cf="name"]'); if (n) { n.focus(); n.select(); } };
    tr.addEventListener('dragstart', (ev) => {
      const e = catFind(kind, tr.dataset.row);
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
  const base = catBase(kind).find((x) => x.id === C.st.sel);
  if (base) return catBaseDetail(kind, base, box);
  const e = fjList(kind).find((x) => x.id === C.st.sel);
  if (!e) { box.innerHTML = `<div class="ct-none">Escolha ${C.trait ? catA(kind) : kind === 'item' ? 'um item' : 'uma habilidade'} na tabela para ver e editar.</div>`; return; }
  const attrs = fjSheet().attrs;
  const cats = [...new Set(fjList(kind).map((x) => x.tag).filter(Boolean))];
  const f = (label, inner, cls) => `<label class="ct-f ${cls || ''}"><span>${label}</span>${inner}</label>`;
  const inp = (k, ph, max) => `<input type="text" data-cf="${k}" maxlength="${max}" value="${esc(e[k])}" placeholder="${ph || ''}" />`;
  const opens = HidroSheet.openIds.map((id) => fjList('character').find((x) => x.id === id)).filter(Boolean);
  if (C.trait) return catTraitDetail(kind, e, box, f, inp, cats);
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
      ${kind === 'item' ? `${f('Cargas máx.', `<input type="number" min="0" data-cf="chargesMax" value="${e.chargesMax || 0}" />`)}
        <label class="ct-check"><input type="checkbox" data-cf="consumable" ${e.consumable ? 'checked' : ''} /> Consumível <small>usar gasta 1</small></label>`
      : `${f('Usos máx.', `<input type="number" min="0" data-cf="usesMax" value="${e.usesMax || 0}" />`)}
        ${f('Recarga', inp('recharge', 'descanso curto, por dia…', 40))}
        ${f('Gasta recurso', `<select data-cf="resource"><option value="">Nada</option>${fjSheet().res.map((r) => `<option value="${esc(r.key)}"${e.resource === r.key ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select>`)}
        ${f('Quanto', `<input type="number" min="0" data-cf="resourceCost" value="${e.resourceCost || 0}" />`)}`}
      ${f('Descrição', `<textarea data-cf="desc" rows="6">${esc(e.desc)}</textarea>`, 'span2')}
      <label class="ct-check span2 ct-share"><input type="checkbox" data-cf="shared" ${e.shared ? 'checked' : ''} /> Jogadores podem ver e pegar <small>aparece no catálogo das fichas dos jogadores</small></label>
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
    el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', () => {
      const k = el.dataset.cf;
      if (k === 'name' && !el.value.trim()) return;
      if (k === 'dice' && !/^[0-9dD+\- ]*$/.test(el.value)) { el.classList.add('bad'); return; }
      el.classList.remove('bad');
      e[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.max(el.min === '0' ? 0 : -999, Math.round(Number(el.value) || 0)) : el.value;
      if (k === 'chargesMax') e.charges = e.chargesMax;
      if (k === 'usesMax') e.uses = e.usesMax;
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
// barra da lista Padrão: fontes carregadas (Open5e, dnd-data) e os botões para baixar/carregar/remover
let catSyncing = null;
const CAT_SOURCES = [
  { key: 'open5e', label: 'Open5e', how: 'internet', go: 'Baixar da Open5e', again: 'Atualizar da Open5e', title: 'Baixa da Open5e (api.open5e.com) os livros abertos: SRD 5.1, SRD 5.2, Kobold Press, Advanced 5th Edition…' },
  { key: 'dnd5eapi', label: 'D&D 5e API (português)', how: 'internet', go: 'Baixar em português', again: 'Atualizar português', title: 'Baixa da D&D 5e API (dnd5eapi.co) o que ela tem traduzido para o português: raças, línguas, o antecedente Acólito e o talento Imobilizador.' },
  { key: 'dnd-data', label: 'D&D (dnd-data)', how: 'pasta', go: 'Carregar base de dados', again: 'Recarregar base de dados', title: 'Lê a pasta do dnd-data (github.com/nick-aschenbach/dnd-data) que você baixou no computador. O jogo não traz esse conteúdo.' },
];
function catSyncBar(kind, w) {
  const bar = w.body.querySelector('.ct-sync');
  if (!bar) return;
  bar.hidden = catSrc(kind) !== 'base';
  if (bar.hidden) return;
  const S = HidroCatalogBase.META.sources || {}, cat = api.catalog || {};
  const when = (d) => (d ? new Date(d).toLocaleDateString('pt-BR') : '');
  const chips = Object.entries(S).map(([k, v]) => `<span class="ct-srcchip" title="${esc(v.label)} · ${v.count} entradas · ${esc(when(v.fetchedAt))}"><span class="ct-sync-dot ok"></span>${esc(v.label)} <em>${(v.count || 0).toLocaleString('pt-BR')}</em>${cat.remove ? `<button data-rmsrc="${esc(k)}" title="Tirar ${esc(v.label)} da lista Padrão" aria-label="Remover ${esc(v.label)}">×</button>` : ''}</span>`).join('');
  const btn = (src) => {
    const can = src.key === 'dnd-data' ? !!cat.importFolder : !!cat.sync;
    if (!can) return '';
    return `<button class="btn ct-sync-go" data-sync="${src.key}" title="${esc(src.title)}"${catSyncing ? ' disabled' : ''}>${esc(S[src.key] ? src.again : src.go)}</button>`;
  };
  bar.innerHTML = `${chips || '<span class="ct-sync-dot"></span><span class="ct-sync-t">Lista padrão vazia</span>'}
    <span class="ct-grow"></span>
    ${catSyncing ? `<span class="ct-sync-t ct-busy">${esc(catSyncing)}</span>` : ''}
    ${cat.sync || cat.importFolder ? CAT_SOURCES.map(btn).join('') : '<span class="ct-sync-t">Abra pelo app para baixar</span>'}`;
  bar.querySelectorAll('[data-sync]').forEach((b) => (b.onclick = () => (b.dataset.sync === 'dnd-data' ? catDndDataPopup() : catSync(b.dataset.sync))));
  bar.querySelectorAll('[data-rmsrc]').forEach((b) => (b.onclick = () => catRemoveSource(b.dataset.rmsrc)));
}
// pop-up do "Carregar base de dados": recomenda o dnd-data para D&D e explica como usar
const DND_DATA_URL = 'https://github.com/nick-aschenbach/dnd-data';
function catDndDataPopup() {
  document.querySelector('.ct-pop')?.remove();
  const pop = document.createElement('div');
  pop.className = 'ct-pop';
  pop.innerHTML = `<div class="ct-pop-box" role="dialog" aria-modal="true" aria-labelledby="ct-pop-t">
      <button class="ct-pop-x" data-x aria-label="Fechar">×</button>
      <div class="ct-pop-kicker">Recomendado para D&amp;D 5e</div>
      <h3 id="ct-pop-t">Carregar base de dados</h3>
      <a class="ct-pop-repo" href="${DND_DATA_URL}" target="_blank" rel="noopener">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.35 1.09 2.92.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/></svg>
        <span><b>nick-aschenbach / dnd-data</b><small>${DND_DATA_URL.replace('https://', '')}</small></span>
      </a>
      <ol class="ct-pop-steps">
        <li>Abra o link e baixe em <b>Code › Download ZIP</b>.</li>
        <li>Descompacte num lugar do seu computador.</li>
        <li>Clique em <b>Escolher pasta</b> e aponte para a pasta descompactada.</li>
      </ol>
      <p class="ct-pop-note">Itens, magias, classes, raças e antecedentes (em inglês), cada um com o livro de onde veio. Fica guardado no computador e vale para todas as campanhas. O HidroVTT não traz esse conteúdo: ele lê os arquivos que você baixou.</p>
      <div class="ct-pop-acts"><button class="btn" data-x>Cancelar</button><button class="btn primary" data-go>Escolher pasta…</button></div>
    </div>`;
  const close = () => { pop.remove(); document.removeEventListener('keydown', esc_, true); };
  const esc_ = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', esc_, true);
  pop.addEventListener('mousedown', (e) => { if (e.target === pop) close(); });
  pop.querySelectorAll('[data-x]').forEach((b) => (b.onclick = close));
  pop.querySelector('[data-go]').onclick = () => { close(); catSync('dnd-data'); };
  document.body.appendChild(pop);
  pop.querySelector('[data-go]').focus();
}
// linha de filtros avançados (só na lista Padrão; mostra só os filtros que têm opções)
function catAdvBar(kind, w, all, base) {
  const C = CAT[kind], st = C.st;
  st.adv = st.adv || {};
  const btn = w.body.querySelector('.ct-advbtn'), row = w.body.querySelector('.ct-adv');
  const defs = base ? (CT_ADV[kind] || []).map((f) => {
    const n = new Map();
    for (const e of all) for (const v of catAdvVals(f, e)) n.set(v, (n.get(v) || 0) + 1);
    return { f, opts: [...n.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'pt-BR')) };
  }).filter((d) => d.opts.length > 1 || st.adv[d.f[0]]) : [];
  for (const k of Object.keys(st.adv)) if (!defs.some((d) => d.f[0] === k)) delete st.adv[k];
  const on = Object.values(st.adv).filter(Boolean).length;
  btn.hidden = !defs.length;
  btn.classList.toggle('on', !!st.advOpen || on > 0);
  btn.setAttribute('aria-expanded', String(!!st.advOpen));
  btn.querySelector('em').textContent = on ? String(on) : '';
  row.hidden = !defs.length || !st.advOpen;
  if (row.hidden) return;
  row.innerHTML = defs.map(({ f, opts }) => `<label class="ct-advf"><span>${esc(f[1])}</span><select data-adv="${f[0]}"><option value="">Todos</option>${opts.map(([v, c]) => `<option value="${esc(v)}"${st.adv[f[0]] === v ? ' selected' : ''}>${esc(v)} (${c.toLocaleString('pt-BR')})</option>`).join('')}</select></label>`).join('')
    + (on ? '<button class="btn ct-advclear">Limpar filtros</button>' : '');
  row.querySelectorAll('[data-adv]').forEach((sel) => (sel.onchange = () => { st.adv[sel.dataset.adv] = sel.value; catTable(kind); }));
  const clr = row.querySelector('.ct-advclear');
  if (clr) clr.onclick = () => { st.adv = {}; catTable(kind); };
}
const catRedrawBars = () => Object.keys(CAT).forEach((k) => { const w = HidroWin.get('fj-' + k); if (w) catSyncBar(k, w); });
function catBaseLoaded(data) {
  HidroCatalogBase.set(data); table.base = data;
  Object.keys(CAT).forEach((k) => fjCatalogRender(k));
  fjLauncher();
}
async function catSync(which) {
  if (catSyncing) return;
  const src = CAT_SOURCES.find((x) => x.key === which) || CAT_SOURCES[0];
  catSyncing = which === 'dnd-data' ? 'Escolha a pasta do dnd-data…' : `Conectando à ${src.label}…`; catRedrawBars();
  const off = api.catalog.onProgress ? api.catalog.onProgress((p) => { catSyncing = `${p.etapa}… ${p.feitos}/${p.total}`; catRedrawBars(); }) : null;
  try {
    const data = which === 'dnd-data' ? await api.catalog.importFolder() : await api.catalog.sync(which);
    catSyncing = null;
    if (!data) return; // pasta não escolhida
    const n = ((data.sources || {})[which] || {}).count || 0;
    catBaseLoaded(data);
    note(`${src.label}: ${n.toLocaleString('pt-BR')} entradas na lista Padrão.`);
  } catch (e) {
    note(`Não deu para ${which === 'dnd-data' ? 'carregar a base de dados' : 'baixar da ' + src.label}: ` + clean(e));
  } finally {
    catSyncing = null;
    if (off) off();
    catRedrawBars();
  }
}
async function catRemoveSource(key) {
  const S = HidroCatalogBase.META.sources || {};
  if (!S[key] || !confirmTwice(`rm-${key}`)) return note(`Clique no × de novo para tirar ${(S[key] || {}).label || key} da lista Padrão.`);
  try { catBaseLoaded(await api.catalog.remove(key)); note(`${S[key].label} saiu da lista Padrão.`); } catch (e) { note('Não deu para remover: ' + clean(e)); }
}
// confirmação de dois cliques (o segundo em até 3 s)
const catConfirm = {};
function confirmTwice(id) { const now = Date.now(); if (catConfirm[id] && now - catConfirm[id] < 3000) { delete catConfirm[id]; return true; } catConfirm[id] = now; return false; }
// entrada padrão (vem no jogo): só mostra; "Duplicar para Custom" cria uma cópia editável
function catBaseDetail(kind, e, box) {
  const C = CAT[kind];
  const row = (k, v) => (v ? `<div class="ct-kv"><span>${k}</span><b>${v}</b></div>` : '');
  box.innerHTML = `<div class="ct-dhead ro"><span class="ct-bigico">${catIcon(e, kind)}</span><div class="ct-dname"><small>${esc(e.tag || C.one)}</small><h3>${esc(e.name)}</h3></div></div>
    <div class="ct-kvs">
      ${row('Dados', e.dice ? `<code>${esc(e.dice)}</code>${e.attr ? ' + ' + esc(catAbbr(e.attr)) : ''}` : '')}
      ${row('Dado de vida', e.hitDie ? `<code>${esc(e.hitDie)}</code>` : '')}
      ${row('Custo', esc(e.cost || ''))}
      ${row('Alcance', esc(e.range || ''))}
      ${row('Recarga', e.usesMax ? `${e.usesMax}× por ${esc(e.recharge || 'descanso')}` : '')}
      ${row('Peso', esc(e.weight || ''))}
      ${row('Preço', esc(e.value || ''))}
      ${row('Cargas', e.chargesMax ? String(e.chargesMax) : '')}
      ${row('Escola', esc((e.meta && e.meta.school) || ''))}
      ${row('Classes', esc(((e.meta && e.meta.classes) || []).join(', ')))}
      ${row(kind === 'race' ? 'Sub-raça de' : 'Subclasse de', esc((e.meta && e.meta.parent) || ''))}
    </div>
    ${e.details ? `<p class="ct-desc">${esc(e.details)}</p>` : ''}
    ${e.desc ? `<div class="ct-rich">${catRich(e.desc)}</div>` : ''}
    <div class="ct-badge">${e.book ? `${esc(e.book)} · ` : ''}${esc(((HidroCatalogBase.META.sources || {})[e.fonte] || {}).label || 'Padrão')} · todos podem ver e escolher</div>
    <div class="ct-acts"><button class="btn primary" data-dup>${FJ_ICON.plus}<span>Duplicar para Custom</span></button></div>
    <p class="ct-src-note">Para mudar, duplique: a cópia fica na lista Custom e você edita à vontade.</p>`;
  box.querySelector('[data-dup]').onclick = async () => {
    const { builtin, ...rest } = JSON.parse(JSON.stringify(e));
    const copy = { ...rest, id: fjNewId(C.prefix, fjList(kind)), shared: true };
    if (await fjSave(kind, copy)) { C.st.src = 'custom'; C.st.sel = copy.id; fjCatalogRender(kind); fjLauncher(); }
  };
}
// formulário das características: nome, ícone, categoria, (dado de vida), resumo, descrição, compartilhar
function catTraitDetail(kind, e, box, f, inp, cats) {
  const C = CAT[kind];
  box.innerHTML = `<div class="ct-dhead">
      <button class="ct-bigico" data-iconpick title="Trocar ícone">${catIcon(e, kind)}</button>
      <div class="ct-dname">${f('Nome', inp('name', '', 60))}</div>
    </div>
    <div class="ct-icons" hidden><button class="ct-up" data-icup title="Enviar uma imagem do computador">+ Imagem</button><button data-ic="" class="${!e.icon ? 'on' : ''}" title="Ícone padrão">${FJ_TABS[kind].icon}</button>${HidroEntryIcons.KEYS.map((k) => `<button data-ic="${k}" class="${e.icon === k ? 'on' : ''}" title="${esc(HidroEntryIcons.NAMES[k])}">${HidroEntryIcons.svg(k)}</button>`).join('')}
      ${(typeof mtAssets !== 'undefined' ? mtAssets : []).filter((a) => a.kind === 'image').slice(0, 60).map((a) => `<button data-ic="img:${esc(a.file)}" class="img${e.icon === 'img:' + a.file ? ' on' : ''}" title="${esc(a.file)}"><img src="${esc(assetUrl(a.file))}" alt="" /></button>`).join('')}</div>
    <div class="ct-grid">
      ${f('Categoria', inp('tag', catTagHint[kind] || '', 30), kind === 'class' ? '' : 'span2')}
      ${kind === 'class' ? f('Dado de vida', `<select data-cf="hitDie"><option value="">—</option>${['d6', 'd8', 'd10', 'd12'].map((d) => `<option${e.hitDie === d ? ' selected' : ''}>${d}</option>`).join('')}</select>`) : ''}
      ${f('Resumo', inp('details', 'Aparece na lista da ficha', 160), 'span2')}
      ${f('Descrição', `<textarea data-cf="desc" rows="8">${esc(e.desc)}</textarea>`, 'span2')}
      <label class="ct-check span2 ct-share"><input type="checkbox" data-cf="shared" ${e.shared !== false ? 'checked' : ''} /> Jogadores podem ver e escolher <small>aparece na lista das fichas dos jogadores</small></label>
    </div>
    <div class="ct-roll"><span>Na ficha, clique na caixa de ${esc(HidroSheetDefault.TRAITS[kind].one.toLowerCase())} para escolher desta lista.</span></div>
    <datalist id="ct-cats-${kind}">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="ct-acts">
      <button class="btn" data-dup>Duplicar</button>
      <button class="btn danger" data-del>${FJ_ICON.trash}<span>Apagar</span></button>
    </div>`;
  box.querySelector('[data-cf="tag"]').setAttribute('list', `ct-cats-${kind}`);
  let t = null;
  box.querySelectorAll('[data-cf]').forEach((el) => {
    el.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape') el.blur(); });
    el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', () => {
      const k = el.dataset.cf;
      if (k === 'name' && !el.value.trim()) return;
      e[k] = el.type === 'checkbox' ? el.checked : el.value;
      catTable(kind);
      clearTimeout(t); t = setTimeout(() => fjSave(kind, e), 450);
    });
  });
  box.querySelector('[data-iconpick]').onclick = () => { const g = box.querySelector('.ct-icons'); g.hidden = !g.hidden; };
  box.querySelectorAll('[data-ic]').forEach((b) => (b.onclick = async () => { e.icon = b.dataset.ic; await fjSave(kind, e); catTable(kind); catDetail(kind); }));
  box.querySelector('[data-icup]').onclick = async () => { const fl = await fjUploadImage(); if (fl) { e.icon = 'img:' + fl; await fjSave(kind, e); catTable(kind); catDetail(kind); } };
  box.querySelector('[data-del]').onclick = () => catDelete(kind, e.id);
  box.querySelector('[data-dup]').onclick = async () => {
    const copy = { ...JSON.parse(JSON.stringify(e)), id: fjNewId(C.prefix, fjList(kind)), name: `${e.name} (cópia)`.slice(0, 60) };
    if (await fjSave(kind, copy)) { C.st.sel = copy.id; fjCatalogRender(kind); fjLauncher(); }
  };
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
  const e = C.trait ? { id: fjNewId(C.prefix, list), name: C.newName, tag: C.st.cat || '', details: '', desc: '', icon: '', shared: true, ...(kind === 'class' ? { hitDie: '' } : {}) }
    : { id: fjNewId(C.prefix, list), name: C.newName, tag: C.st.cat || '', details: '', desc: '', icon: '', dice: '', attr: '', mod: 0, range: '', ...(kind === 'item' ? { weight: '', value: '' } : { cost: '' }) };
  if (!(await fjSave(kind, e))) return;
  C.st.sel = e.id; C.st.q = ''; C.st.src = 'custom'; C.st.cat = '';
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
