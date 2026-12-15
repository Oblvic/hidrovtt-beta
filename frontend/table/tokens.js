// Aba "Tokens" (mesa do mestre): é daqui que os tokens vão para a mesa.
// Três grupos: Jogadores (fichas de jogador), NPCs e Monstros (NPCs marcados como monstro).
// Arraste um token até o mapa para colocá-lo onde soltar (o soltar fica em charlist.js); clique para ver
// os detalhes, colocar no centro, tirar da cena ou trocar entre NPC e Monstro.
const TK = {
  st: { group: 'pc', q: '', sel: null },
  groups: [
    ['pc', 'Jogadores', 'Nenhuma ficha de jogador ainda. Crie em Fichas e Jogadores › Fichas.'],
    ['npc', 'NPCs', 'Nenhum NPC ainda. Clique em <b>Novo NPC</b>.'],
    ['monster', 'Monstros', 'Nenhum monstro ainda. Clique em <b>Novo monstro</b> ou marque um NPC como monstro.'],
  ],
};
// imagem do token como ela é (sem cortar em círculo); sem imagem, a moeda com a inicial
const tkFace = (c, cls) => (c.portrait ? `<span class="tk-face ${cls || ''}" style="--c:${esc(c.color || '#5ab4ff')}"><img src="${esc(assetUrl(c.portrait))}" alt="" draggable="false" /></span>` : chPortrait(c, cls === 'big' ? 'hero' : 'tk'));
const tkGroupOf = (c) => (c.kind !== 'npc' ? 'pc' : c.cat === 'monstro' ? 'monster' : 'npc');
const tkInScene = (c) => ((scene() || {}).tokens || []).filter((t) => t.char === c.id).length;
const TK_ICO = {
  center: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  remove: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M7 7h12l-3-3M17 17H5l3 3"/></svg>',
  open: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/></svg>',
  drag: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>',
};

function fjTokensOpen() {
  const W = Math.min(1040, innerWidth - 100), H = Math.min(660, innerHeight - 80);
  const fresh = !HidroWin.get('fj-tokens');
  const w = HidroWin.open({ id: 'fj-tokens', title: 'Tokens', icon: FJ_TABS.tokens.icon, width: W, height: H, x: Math.max(20, (innerWidth - W) / 2 - 40), onClose: fjLauncher });
  if (fresh) {
    w.el.classList.add('ct-win', 'tk-win');
    w.body.classList.add('ct-body');
    w.body.innerHTML = `<div class="ct-bar">
        <div class="ct-src" role="tablist" aria-label="Grupo">${TK.groups.map(([k, t]) => `<button role="tab" data-tkg="${k}"><i></i>${t}<em></em></button>`).join('')}</div>
        <label class="ct-find">${CH_ICO.search}<input type="search" class="ct-search" placeholder="Buscar token…" aria-label="Buscar" /></label>
        <span class="ct-grow"></span>
        <button class="btn primary ct-new tk-new">${FJ_ICON.plus}<span></span></button>
      </div>
      <div class="ct-orn" aria-hidden="true"><span></span></div>
      <div class="ct-main"><div class="ct-scroll tk-scroll"><div class="tk-grid" role="listbox" aria-label="Tokens"></div><div class="ct-empty" hidden></div></div><aside class="ct-detail ch-detail tk-detail"></aside></div>
      <div class="tk-foot">${TK_ICO.drag}<span>Arraste um token até o mapa para colocá-lo onde soltar</span></div>`;
    const q = w.body.querySelector('.ct-search');
    q.addEventListener('keydown', (e) => e.stopPropagation());
    q.oninput = () => { TK.st.q = q.value; tkGrid(); };
    w.body.querySelectorAll('[data-tkg]').forEach((b) => (b.onclick = () => { TK.st.group = b.dataset.tkg; TK.st.sel = null; fjTokensRender(); }));
    w.body.querySelector('.tk-new').onclick = async () => {
      const g = TK.st.group;
      if (g === 'pc') return fjShow('pc');
      const c = fjNewCharacter(g === 'monster' ? 'monster' : 'npc');
      if (await fjSave('character', c)) { TK.st.sel = c.id; fjRender(); fjOpenSheet(c.id); }
    };
  }
  fjTokensRender();
}
function fjTokensRender() { if (HidroWin.get('fj-tokens')) { tkGrid(); tkDetail(); } }
// abre a aba já no grupo e no token desta ficha
function fjTokensFocus(c) {
  TK.st.group = tkGroupOf(c); TK.st.sel = c.id; TK.st.q = '';
  fjTokensOpen();
  const q = HidroWin.get('fj-tokens').body.querySelector('.ct-search'); if (q) q.value = '';
}

function tkRows() {
  return fjList('character').filter((c) => tkGroupOf(c) === TK.st.group && fjMatch(TK.st.q, c.name, c.subtitle))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}
function tkGrid() {
  const w = HidroWin.get('fj-tokens');
  if (!w) return;
  const st = TK.st, all = fjList('character');
  w.body.querySelectorAll('[data-tkg]').forEach((b) => {
    const on = b.dataset.tkg === st.group;
    b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
    b.querySelector('em').textContent = all.filter((c) => tkGroupOf(c) === b.dataset.tkg).length;
  });
  const nb = w.body.querySelector('.tk-new');
  nb.querySelector('span').textContent = { pc: 'Nova ficha', npc: 'Novo NPC', monster: 'Novo monstro' }[st.group];
  const rows = tkRows();
  w.body.querySelector('.tk-grid').innerHTML = rows.map((c) => {
    const n = tkInScene(c);
    return `<div class="tk-card${st.sel === c.id ? ' sel' : ''}" data-tk="${esc(c.id)}" draggable="true" role="option" aria-selected="${st.sel === c.id}" title="Arraste até o mapa" style="--c:${esc(c.color || '#5ab4ff')}">
        <span class="tk-coin">${tkFace(c)}${n ? `<em class="tk-n" title="${n} na cena">${n}</em>` : ''}</span>
        <b>${esc(c.name)}</b>
        <small>${esc(c.subtitle || TK.groups.find(([k]) => k === st.group)[1].replace(/s$/, ''))}</small>
      </div>`;
  }).join('');
  const empty = w.body.querySelector('.ct-empty');
  empty.hidden = rows.length > 0;
  empty.innerHTML = all.some((c) => tkGroupOf(c) === st.group) ? 'Nada encontrado.' : TK.groups.find(([k]) => k === st.group)[2];
  w.body.querySelectorAll('.tk-card[data-tk]').forEach((el) => {
    el.onclick = () => { st.sel = el.dataset.tk; tkGrid(); tkDetail(); };
    el.ondblclick = () => fjOpenSheet(el.dataset.tk);
    el.addEventListener('dragstart', (ev) => {
      ev.dataTransfer.setData(CH_DND, el.dataset.tk);
      ev.dataTransfer.effectAllowed = 'copy';
      const c = fjList('character').find((x) => x.id === el.dataset.tk);
      // imagem de arrasto: a moeda do token
      const ghost = document.createElement('div');
      ghost.className = 'ch-ghost';
      ghost.innerHTML = c ? tkFace(c, 'ghost') : '';
      document.body.appendChild(ghost);
      ev.dataTransfer.setDragImage(ghost, 32, 32);
      setTimeout(() => ghost.remove(), 0);
      el.classList.add('dragging');
      setTimeout(() => document.body.classList.add('ch-dragging'), 0);
    });
    el.addEventListener('dragend', () => { el.classList.remove('dragging'); setTimeout(() => document.body.classList.remove('ch-dragging'), 0); fjTokensRender(); });
  });
}
function tkDetail() {
  const w = HidroWin.get('fj-tokens');
  if (!w) return;
  const box = w.body.querySelector('.tk-detail');
  const c = fjList('character').find((x) => x.id === TK.st.sel && tkGroupOf(x) === TK.st.group);
  if (!c) { box.innerHTML = `<div class="ch-dnone"><span class="ch-dnone-ico">${FJ_TABS.tokens.icon}</span><b>Arraste para a mesa</b><small>Pegue um token da lista e solte no mapa, onde ele deve ficar.<br>Clique num token para ver as opções.</small></div>`; return; }
  const n = tkInScene(c), g = tkGroupOf(c);
  box.innerHTML = `<div class="ch-hero" style="--c:${esc(c.color || '#5ab4ff')}">
      <span class="tk-coin big" draggable="true" title="Arraste até o mapa">${tkFace(c, 'big')}</span>
      <h3>${esc(c.name)}</h3>
      <small>${{ pc: 'Jogador', npc: 'NPC', monster: 'Monstro' }[g]}${c.subtitle ? ' · ' + esc(c.subtitle) : ''}</small>
    </div>
    <div class="ch-stats"><div class="ch-stat"><b>${n}</b><small>Na cena</small></div><div class="ch-stat"><b>${g === 'pc' ? ((c.players || []).length ? 'Sim' : 'Não') : 'Mestre'}</b><small>${g === 'pc' ? 'Com jogador' : 'Controle'}</small></div></div>
    <p class="tk-tip">${g === 'pc' ? 'O token é movido por quem estiver jogando com a ficha e enxerga o mapa (visão).' : 'Só o mestre move. Sem visão própria.'}</p>
    <button class="btn primary ch-openbtn" data-t="center">${TK_ICO.center}<span>Colocar no centro da tela</span></button>
    <div class="ch-iacts tk-acts">
      <button class="ch-ib" data-t="open" title="Abrir a ficha">${TK_ICO.open}<span>Ficha</span></button>
      ${g !== 'pc' ? `<button class="ch-ib" data-t="cat" title="${g === 'monster' ? 'Passar para NPCs' : 'Passar para Monstros'}">${TK_ICO.swap}<span>${g === 'monster' ? 'Virar NPC' : 'Virar monstro'}</span></button>` : ''}
      <button class="ch-ib danger" data-t="clear" title="Tirar os tokens desta ficha da cena"${n ? '' : ' disabled'}>${TK_ICO.remove}<span>Tirar da cena</span></button>
    </div>`;
  const coin = box.querySelector('.tk-coin.big');
  coin.addEventListener('dragstart', (ev) => { ev.dataTransfer.setData(CH_DND, c.id); ev.dataTransfer.effectAllowed = 'copy'; setTimeout(() => document.body.classList.add('ch-dragging'), 0); });
  coin.addEventListener('dragend', () => { setTimeout(() => document.body.classList.remove('ch-dragging'), 0); fjTokensRender(); });
  box.querySelectorAll('[data-t]').forEach((b) => (b.onclick = async () => {
    const a = b.dataset.t;
    if (a === 'open') return fjOpenSheet(c.id);
    if (a === 'center') { fjPlaceToken(c); return fjRender(); }
    if (a === 'cat') {
      const saved = await fjSave('character', { ...c, cat: c.cat === 'monstro' ? '' : 'monstro' });
      if (saved) { TK.st.group = tkGroupOf(saved); TK.st.sel = saved.id; note(saved.cat === 'monstro' ? `${c.name} agora está em Monstros` : `${c.name} agora está em NPCs`); fjRender(); }
      return;
    }
    if (a === 'clear') {
      const sc = scene();
      if (!sc || !n) return;
      sc.tokens = sc.tokens.filter((t) => t.char !== c.id);
      map.refresh(); sceneChanged();
      note(`Tokens de ${c.name} saíram da cena`);
      fjRender();
    }
  }));
}
