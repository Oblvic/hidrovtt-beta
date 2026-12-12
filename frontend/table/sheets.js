// Painel "Fichas e Jogadores" da mesa do mestre.
//   Jogadores: contas que já entraram na mesa; o mestre libera quais fichas cada um pode escolher no login.
//   Fichas / NPCs: lista, criar, abrir (janela solta, shared/sheet.js), duplicar, apagar, token na cena.
//   Itens / Habilidades: catálogo da campanha; arraste uma entrada para uma ficha aberta.
//   Modelo da ficha: atributos, recursos e campos que todas as fichas usam.
// Cada ficha/entrada é gravada sozinha (api.comp), para não sobrescrever o que um jogador mudou em outra.
let fjAccounts = [];        // contas cadastradas [{ id, name }]
const fjSearch = { pc: '', npc: '', item: '', ability: '' };
const FJ_ICON = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  grip: '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.3" fill="currentColor"/><circle cx="15" cy="6" r="1.3" fill="currentColor"/><circle cx="9" cy="12" r="1.3" fill="currentColor"/><circle cx="15" cy="12" r="1.3" fill="currentColor"/><circle cx="9" cy="18" r="1.3" fill="currentColor"/><circle cx="15" cy="18" r="1.3" fill="currentColor"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  dot: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="currentColor"/></svg>',
};
const fjList = (kind) => (kind === 'item' ? (table.items = table.items || []) : kind === 'ability' ? (table.abilities = table.abilities || []) : (table.characters = table.characters || []));
const fjSheet = () => (table.sheet && table.sheet.layout ? table.sheet : HidroSheet.DEFAULT);
const fjInitials = (n) => (String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('') || '?').toUpperCase();
function fjNewId(prefix, list) { let n = list.length + 1; while (list.some((x) => x.id === `${prefix}-${n}`)) n++; return `${prefix}-${n}`; }
const fjMatch = (q, ...texts) => !q || texts.join(' ').toLocaleLowerCase('pt-BR').includes(q.toLocaleLowerCase('pt-BR'));

async function fjSave(kind, obj) {
  try {
    const saved = await api.comp.save(campaignId, kind, obj);
    const list = fjList(kind);
    const i = list.findIndex((x) => x.id === saved.id);
    if (i >= 0) list[i] = saved; else list.push(saved);
    return saved;
  } catch (e) { note('Não consegui salvar: ' + clean(e)); return null; }
}
async function fjDelete(kind, id) {
  try { await api.comp.remove(campaignId, kind, id); } catch (e) { note('Não consegui apagar: ' + clean(e)); return false; }
  const list = fjList(kind);
  const i = list.findIndex((x) => x.id === id);
  if (i >= 0) list.splice(i, 1);
  return true;
}

/* ---------- caixas: cada aba abre a sua ---------- */
const FJ_TABS = {
  players: { title: 'Jogadores', w: 400, h: 520, icon: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/></svg>' },
  pc: { title: 'Fichas', w: 400, h: 540, icon: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="9" r="2.6"/><path d="M8 16.5a4 4 0 0 1 8 0M8 19.5h8"/></svg>' },
  npc: { title: 'NPCs', w: 400, h: 540, icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/><path d="M9 7.5h.01M15 7.5h.01" stroke-width="2.6"/></svg>' },
  item: { title: 'Itens da campanha', w: 420, h: 540, icon: '<svg viewBox="0 0 24 24"><path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/></svg>' },
  ability: { title: 'Habilidades da campanha', w: 420, h: 540, icon: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>' },
};
async function fjOpen() {
  try { fjAccounts = await api.comp.players(campaignId); } catch { fjAccounts = []; }
  fjRender();
}
// abre (ou traz para frente) a caixa da aba
function fjShow(tab) {
  const t = FJ_TABS[tab];
  if (!t) return;
  if (tab === 'item' || tab === 'ability') { fjCatalogOpen(tab); return fjLauncher(); }
  if (tab === 'pc' || tab === 'npc') { fjCharsOpen(tab); return fjLauncher(); }
  const fresh = !HidroWin.get('fj-' + tab);
  HidroWin.open({ id: 'fj-' + tab, title: t.title, icon: t.icon, width: t.w, height: t.h, onClose: fjLauncher });
  if (fresh) fjRenderTab(tab);
  fjLauncher();
}
function fjRender() {
  if (!table) return;
  for (const tab of Object.keys(FJ_TABS)) if (HidroWin.get('fj-' + tab)) (tab === 'item' || tab === 'ability' ? fjCatalogRender(tab) : tab === 'pc' || tab === 'npc' ? fjCharsRender(tab) : fjRenderTab(tab));
  if (fjPickFor) fjPickRender();
  fjLauncher();
}
function fjRenderTab(tab) {
  const w = HidroWin.get('fj-' + tab);
  if (!w) return;
  const sec = w.body;
  const keep = sec.scrollTop;
  if (tab === 'players') sec.innerHTML = fjPlayersHtml();
  sec.scrollTop = keep;
  fjWire(sec, tab);
}
// painel da direita: só o atalho para cada caixa, em grupos
function fjLauncher() {
  const host = $('#fj-launcher');
  if (!host || !table) return;
  const chars = fjList('character');
  const counts = { players: fjAccounts.length, pc: chars.filter((c) => c.kind !== 'npc').length, npc: chars.filter((c) => c.kind === 'npc').length, item: fjList('item').length, ability: fjList('ability').length };
  const row = (k, title, sub, icon, count) => `<button class="fjl-row${HidroWin.get('fj-' + k) ? ' on' : ''}" data-fjopen="${k}">
      <span class="fjl-ico">${icon}</span><span class="fjl-t"><b>${title}</b><small>${sub}</small></span>${count != null ? `<span class="fjl-n">${count}</span>` : ''}<span class="fjl-go">${FJ_ICON.right}</span></button>`;
  const T = FJ_TABS;
  host.innerHTML = `<div class="fjl-group"><h3>Mesa</h3>
      ${row('players', 'Jogadores', 'Cadastro e fichas liberadas', T.players.icon, counts.players)}
      ${row('pc', 'Fichas', 'Personagens dos jogadores', T.pc.icon, counts.pc)}
      ${row('npc', 'NPCs', 'Só o mestre vê', T.npc.icon, counts.npc)}</div>
    <div class="fjl-group"><h3>Catálogo</h3>
      ${row('item', 'Itens', 'Armas, armaduras, consumíveis…', T.item.icon, counts.item)}
      ${row('ability', 'Habilidades', 'Magias, talentos, poderes…', T.ability.icon, counts.ability)}</div>
    <div class="fjl-group"><h3>Sistema</h3>
      ${row('template', 'Modelo da ficha', 'Layout, regras e rolagens', FJ_ICON.gear, null)}</div>`;
  host.querySelectorAll('[data-fjopen]').forEach((b) => (b.onclick = () => (b.dataset.fjopen === 'template' ? fjEditTemplate() : fjShow(b.dataset.fjopen))));
}
/* ---------- Jogadores ---------- */
function fjPlayersHtml() {
  const pcs = fjList('character');
  const online = (typeof players !== 'undefined' ? players : []).filter((p) => p.role !== 'Mestre');
  const rows = fjAccounts.map((a) => {
    const on = online.find((p) => p.playerId === a.id);
    const mine = pcs.filter((c) => (c.players || []).includes(a.id));
    const state = on ? (on.character ? `Jogando com ${esc(on.character)}` : 'Na mesa, sem ficha') : a.claimed === false ? 'Aguardando o primeiro acesso' : 'Fora da mesa';
    return `<div class="fjp" data-acc="${esc(a.id)}">
      <div class="fjp-h">
        <span class="fjp-dot${on ? ' on' : ''}"></span>
        <span class="fjp-n"><b>${esc(a.name)}</b><small>${state}</small></span>
        <button class="fjp-x" data-rmplayer="${esc(a.id)}" title="Remover jogador">${FJ_ICON.trash}</button>
      </div>
      <button class="fjp-pick${fjPickFor === a.id ? ' open' : ''}" data-pickfor="${esc(a.id)}">
        <span class="fjp-lbl">Fichas liberadas</span>
        <span class="fjp-val">${mine.length ? mine.map((c) => `<i style="--c:${esc(c.color)}"></i>${esc(c.name)}${c.kind === 'npc' ? ' <em>NPC</em>' : ''}`).join('<span class="fjp-sep">,</span> ') : '<span class="fjp-none">Nenhuma</span>'}</span>
        <span class="fjp-car">${FJ_ICON.down}</span>
      </button>
    </div>`;
  }).join('');
  return `<form class="fjp-reg" data-fjreg>
      <input type="text" data-fjregname maxlength="24" placeholder="Nome do jogador" autocomplete="off" />
      <button class="btn primary" type="submit">Cadastrar</button>
    </form>
    <p class="fjp-hint">Quem entrar na mesa com o nome cadastrado fica com a conta. No login, o jogador só escolhe entre as fichas liberadas para ele.</p>
    ${rows ? `<div class="fjp-list">${rows}</div>` : `<div class="fj-empty"><p>Nenhum jogador cadastrado.</p><small>Digite o nome acima. Quem entrar sozinho na mesa também aparece aqui.</small></div>`}`;
}

/* ---------- seletor de fichas de um jogador (abre embaixo do jogador) ---------- */
let fjPickFor = null, fjPickQ = '', fjPickEl = null;
function fjPickOpen(acc, anchor) {
  if (fjPickFor === acc) return fjPickClose();
  fjPickClose();
  fjPickFor = acc; fjPickQ = '';
  fjPickEl = document.createElement('div');
  fjPickEl.className = 'fjk';
  document.body.appendChild(fjPickEl);
  fjPickEl.style.zIndex = HidroZ.next();
  fjPickEl._anchor = anchor;
  fjPickRender(true);
  setTimeout(() => document.addEventListener('mousedown', fjPickOutside), 0);
}
function fjPickOutside(e) { if (fjPickEl && !fjPickEl.contains(e.target) && !e.target.closest('[data-pickfor]')) fjPickClose(); }
function fjPickClose() {
  if (fjPickEl) fjPickEl.remove();
  fjPickEl = null; fjPickFor = null;
  document.removeEventListener('mousedown', fjPickOutside);
  const w = HidroWin.get('fj-players');
  if (w) w.body.querySelectorAll('.fjp-pick.open').forEach((b) => b.classList.remove('open'));
}
function fjPickRender(focus) {
  if (!fjPickEl) return;
  const acc = fjAccounts.find((a) => a.id === fjPickFor);
  if (!acc) return fjPickClose();
  // posiciona embaixo do botão do jogador (que pode ter sido redesenhado)
  const w = HidroWin.get('fj-players');
  const anchor = (w && w.body.querySelector(`[data-pickfor="${CSS.escape(acc.id)}"]`)) || fjPickEl._anchor;
  if (anchor && anchor.isConnected) {
    anchor.classList.add('open');
    const r = anchor.getBoundingClientRect();
    const W = Math.max(280, r.width);
    Object.assign(fjPickEl.style, { left: Math.min(innerWidth - W - 8, r.left) + 'px', top: Math.min(innerHeight - 340, r.bottom + 4) + 'px', width: W + 'px' });
  }
  const all = fjList('character');
  const match = (c) => fjMatch(fjPickQ, c.name, c.subtitle);
  const group = (kind, title) => {
    const list = all.filter((c) => (c.kind === 'npc') === (kind === 'npc') && match(c));
    if (!list.length) return '';
    return `<div class="fjk-g"><h4>${title}<span>${list.length}</span></h4>${list.map((c) => {
      const on = (c.players || []).includes(acc.id);
      const others = (c.players || []).filter((p) => p !== acc.id).map((p) => (fjAccounts.find((a) => a.id === p) || {}).name).filter(Boolean);
      return `<button class="fjk-row${on ? ' on' : ''}" data-free="${esc(c.id)}">
        <span class="fjk-box">${on ? FJ_ICON.check : ''}</span>
        <i class="fjk-c" style="--c:${esc(c.color)}"></i>
        <span class="fjk-n"><b>${esc(c.name)}</b><small>${esc([c.subtitle, others.length ? 'também: ' + others.join(', ') : ''].filter(Boolean).join(' · ')) || '&nbsp;'}</small></span>
        <span class="fjk-tag ${c.kind === 'npc' ? 'npc' : 'pc'}">${c.kind === 'npc' ? 'NPC' : 'Jogador'}</span>
      </button>`;
    }).join('')}</div>`;
  };
  const body = group('pc', 'Fichas de jogador') + group('npc', 'NPCs');
  fjPickEl.innerHTML = `<div class="fjk-head"><span>Fichas para <b>${esc(acc.name)}</b></span><button class="fjk-x" title="Fechar">${FJ_ICON.x}</button></div>
    <input type="search" class="fjk-q" placeholder="Buscar ficha…" value="${esc(fjPickQ)}" />
    <div class="fjk-list">${body || `<div class="fjk-empty">${all.length ? 'Nada encontrado.' : 'Nenhuma ficha criada ainda. Crie em Fichas ou NPCs.'}</div>`}</div>`;
  const q = fjPickEl.querySelector('.fjk-q');
  q.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') fjPickClose(); });
  q.oninput = () => { fjPickQ = q.value; const pos = q.selectionStart; fjPickRender(); const n = fjPickEl && fjPickEl.querySelector('.fjk-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } };
  if (focus) q.focus();
  fjPickEl.querySelector('.fjk-x').onclick = fjPickClose;
  fjPickEl.querySelectorAll('[data-free]').forEach((b) => (b.onclick = () => fjToggleFree(acc.id, b.dataset.free)));
}
async function fjToggleFree(acc, charId) {
  const c = fjList('character').find((x) => x.id === charId);
  if (!c) return;
  const ids = new Set(c.players || []);
  if (ids.has(acc)) ids.delete(acc); else ids.add(acc);
  const saved = await fjSave('character', { ...c, players: [...ids] });
  if (saved) { const w = HidroSheet.get(c.id); if (w) w.update(saved); fjRender(); }
}

/* ---------- Fichas e NPCs ---------- */
function fjNewCharacter(kind) {
  const t = fjSheet();
  const list = fjList('character');
  const c = {
    id: fjNewId(kind === 'npc' ? 'npc' : 'ficha', list), kind,
    name: kind === 'npc' ? `NPC ${list.filter((x) => x.kind === 'npc').length + 1}` : `Personagem ${list.filter((x) => x.kind !== 'npc').length + 1}`,
    subtitle: '', color: kind === 'npc' ? '#b48cff' : ['#5ab4ff', '#3ddc84', '#ffd25a', '#ff9f43', '#ff5a5a'][list.length % 5],
    players: [], attrs: Object.fromEntries(t.attrs.map((a) => [a.key, a.def])),
    res: Object.fromEntries(t.res.map((r) => [r.key, { cur: r.max, max: r.max }])), fields: t.fields.some((f) => f.key === 'nivel') ? { nivel: 1 } : {}, skills: {}, saves: {}, items: [], abilities: [], notes: '', gmNotes: '',
  };
  return c;
}
function fjOpenSheet(id) {
  const c = fjList('character').find((x) => x.id === id);
  if (!c) return;
  HidroSheet.open({
    character: c, template: fjSheet(), gm: true, editable: true, players: fjAccounts,
    assetUrl: (f) => assetUrl(f),
    pickPortrait: fjPickPortrait,
    onRoll: ({ formula, label, shift }) => chat.post(`/r ${formula} ${label}`.trim(), undefined, shift ? 'gm' : undefined),
    onError: (m) => note('Ficha: ' + m),
    getCatalog: () => ({ items: fjList('item'), abilities: fjList('ability') }),
    onChange: async (next) => { const saved = await fjSave('character', next); if (saved) fjSyncTokens(saved); fjRender(); },
    onClose: () => fjRender(),
    onAction: (cmd, cur) => fjSheetAction(cmd, cur),
  });
  fjRender();
}
async function fjSheetAction(cmd, c) {
  if (cmd === 'duplicate') {
    const copy = { ...JSON.parse(JSON.stringify(c)), id: fjNewId(c.kind === 'npc' ? 'npc' : 'ficha', fjList('character')), name: `${c.name} (cópia)`.slice(0, 40), players: [] };
    if (await fjSave('character', copy)) { fjRender(); fjOpenSheet(copy.id); }
  }
  if (cmd === 'kind') { await fjSave('character', c); fjShow(c.kind); note(c.kind === 'npc' ? `${c.name} agora é NPC` : `${c.name} agora é ficha de jogador`); }
  if (cmd === 'delete') {
    if (!confirm(`Apagar a ficha "${c.name}"? Não dá para desfazer.`)) return;
    const w = HidroSheet.get(c.id);
    if (await fjDelete('character', c.id)) { if (w) w.close(); fjRender(); note(`"${c.name}" apagada`); }
  }
  if (cmd === 'token') fjPlaceToken(c);
  if (cmd === 'template') fjEditTemplate(c);
}
// token da ficha no centro da tela; ficha de jogador: o token é de quem estiver com a ficha
function fjPlaceToken(c, at) {
  const sc = scene();
  if (!sc) return note('Abra uma cena primeiro');
  sc.tokens = sc.tokens || [];
  const cell = sc.cell, ox = sc.gridOffX || 0, oy = sc.gridOffY || 0;
  const p = at || map.viewCenter();
  const clampTo = (v, max) => Math.min(max - cell / 2, Math.max(cell / 2, v));
  let n = 1;
  while (sc.tokens.some((t) => t.id === `tok-${n}`)) n++;
  sc.tokens.push({
    id: `tok-${n}`, name: c.name.slice(0, 30), color: c.color, char: c.id, img: c.portrait || '', owner: c.kind === 'npc' ? '' : c.id,
    x: clampTo(Math.floor((p.x - ox) / cell) * cell + cell / 2 + ox, sc.cols * cell), y: clampTo(Math.floor((p.y - oy) / cell) * cell + cell / 2 + oy, sc.rows * cell),
    size: 1, vision: c.kind !== 'npc', sight: 0,
  });
  HidroVision.explore(sc);
  map.refresh(); sceneChanged();
  note(`Token de ${c.name} na cena${c.kind === 'npc' ? '' : ' · quem estiver com a ficha move ele'}`);
}

// tokens da cena ligados à ficha acompanham o retrato, o nome e a cor
function fjSyncTokens(c) {
  const sc = scene();
  if (!sc || !sc.tokens) return;
  let changed = false;
  for (const t of sc.tokens) {
    if (t.char !== c.id) continue;
    const next = { img: c.portrait || '', name: c.name.slice(0, 30), color: c.color };
    if (t.img !== next.img || t.name !== next.name || t.color !== next.color) { Object.assign(t, next); changed = true; }
  }
  if (changed) { map.refresh(); sceneChanged(); }
}
// envia uma imagem do computador para os Ativos da campanha; devolve o nome do arquivo (ou null)
function fjUploadImage() {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/gif';
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      const added = await uploadFiles([f]);
      resolve(added[0] ? added[0].file : null);
    };
    inp.click();
  });
}
// escolher o retrato entre as imagens da campanha (ou enviar uma)
function fjPickPortrait(done, current) {
  const imgs = (typeof mtAssets !== 'undefined' ? mtAssets : []).filter((a) => a.kind === 'image');
  const w = HidroWin.open({ id: 'fj-portrait', title: 'Retrato da ficha', icon: FJ_TABS.pc.icon, width: 380, height: 420, x: 120 });
  w.body.innerHTML = `<p class="hint">Escolha uma imagem da campanha (Ferramentas de mapa › Ativos). Para enviar uma nova, use lá.</p>
    <div class="asset-grid small fj-portraits">${imgs.map((a) => `<button class="fj-pimg${a.file === current ? ' on' : ''}" data-pimg="${esc(a.file)}" title="${esc(a.file)}"><img src="${esc(assetUrl(a.file))}" alt="" /></button>`).join('') || '<span class="sw-empty">Nenhuma imagem na campanha ainda.</span>'}</div>
    <div class="fj-pacts"><button class="btn primary" data-pup>Enviar imagem…</button><button class="btn" data-pimg="">Sem retrato</button></div>`;
  w.body.querySelectorAll('[data-pimg]').forEach((b) => (b.onclick = () => { done(b.dataset.pimg); w.close(); }));
  w.body.querySelector('[data-pup]').onclick = async () => { const f = await fjUploadImage(); if (f) { done(f); w.close(); } };
}

/* ---------- Modelo da ficha: editor visual (frontend/table/sheetedit.js) ---------- */
function fjEditTemplate(sample) {
  HidroSheetEdit.open({
    template: fjSheet(),
    sample: sample || fjList('character')[0] || null,
    assetUrl: (f) => assetUrl(f),
    listImages: () => (typeof mtAssets !== 'undefined' ? mtAssets : []).filter((a) => a.kind === 'image'),
    getCatalog: () => ({ items: fjList('item'), abilities: fjList('ability') }),
    onSave: async (tpl) => {
      table.sheet = await api.comp.saveSheet(campaignId, tpl);
      for (const id of HidroSheet.openIds) { const w = HidroSheet.get(id), c = fjList('character').find((x) => x.id === id); if (w && c) w.update(c, table.sheet); }
      note('Modelo da ficha salvo');
      return table.sheet;
    },
  });
}
/* ---------- eventos ---------- */
function fjWire(sec, fjTab) {
  sec.querySelectorAll('input, textarea, select').forEach((inp) => inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') inp.blur(); }));
  sec.querySelectorAll('[data-search]').forEach((inp) => inp.addEventListener('input', () => {
    fjSearch[inp.dataset.search] = inp.value;
    const pos = inp.selectionStart;
    fjRenderTab(fjTab);
    const again = sec.querySelector(`[data-search="${inp.dataset.search}"]`);
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  }));
  sec.querySelectorAll('[data-fjact]').forEach((b) => (b.onclick = async () => {
    const a = b.dataset.fjact;
    if (a === 'refresh') return fjOpen();
    if (a === 'new-pc' || a === 'new-npc') {
      const c = fjNewCharacter(a === 'new-npc' ? 'npc' : 'pc');
      if (await fjSave('character', c)) { fjRender(); fjOpenSheet(c.id); }
    }
  }));
  sec.querySelectorAll('[data-pickfor]').forEach((b) => (b.onclick = () => fjPickOpen(b.dataset.pickfor, b)));
  // Fichas: abrir
  sec.querySelectorAll('[data-char]').forEach((r) => (r.onclick = () => fjOpenSheet(r.dataset.char)));
  // Jogadores: cadastrar e remover
  const reg = sec.querySelector('[data-fjreg]');
  if (reg) reg.onsubmit = async (e) => {
    e.preventDefault();
    const inp = reg.querySelector('[data-fjregname]');
    const name = inp.value.trim();
    if (!name) return;
    try {
      const acc = await api.comp.addPlayer(campaignId, name);
      fjAccounts.push(acc);
      note(`${acc.name} cadastrado · quem entrar com esse nome fica com a conta`);
      fjRender();
    } catch (err) { note(clean(err)); }
  };
  sec.querySelectorAll('[data-rmplayer]').forEach((b) => (b.onclick = async () => {
    const a = fjAccounts.find((x) => x.id === b.dataset.rmplayer);
    if (!a || !confirm(`Remover o jogador "${a.name}"? As fichas liberadas para ele deixam de ser dele.`)) return;
    try { await api.comp.removePlayer(campaignId, a.id); } catch (err) { return note(clean(err)); }
    fjAccounts = fjAccounts.filter((x) => x.id !== a.id);
    for (const c of fjList('character')) if ((c.players || []).includes(a.id)) c.players = c.players.filter((p) => p !== a.id);
    fjRender();
  }));
}

/* ---------- jogador mudou a ficha dele (mesa aberta) ---------- */
function fjFromServer(c) {
  const list = fjList('character');
  const i = list.findIndex((x) => x.id === c.id);
  if (i >= 0) list[i] = c; else list.push(c);
  const w = HidroSheet.get(c.id);
  if (w) w.update(c);
  fjRender();
}

/* ---------- token: abrir a ficha ligada ---------- */
function fjTokenSheet(t) {
  const id = t.char || (fjList('character').some((c) => c.id === t.owner) ? t.owner : null);
  return id && fjList('character').some((c) => c.id === id) ? id : null;
}
