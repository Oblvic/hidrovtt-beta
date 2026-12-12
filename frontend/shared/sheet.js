// Janela de ficha (mestre e jogador). Abre por cima do mapa; dá para abrir várias e arrastar.
// A ficha segue o modelo montado pelo mestre: atributos, recursos (atual/máximo) e campos,
// mais itens, habilidades e notas. Itens/habilidades do catálogo podem ser soltos na janela.
//
//   const w = HidroSheet.open({
//     character, template,            // ficha e modelo (template null = modelo padrão)
//     gm: true,                       // mestre: vê notas do mestre, jogadores liberados e o menu
//     editable: true,                 // false = só leitura
//     players: [{ id, name }],        // (mestre) contas que podem ser liberadas para esta ficha
//     onChange(ficha) {},             // ficha mudou (já com atraso, para não salvar a cada tecla)
//     onAction(cmd, ficha) {},        // (mestre) 'duplicate' | 'delete' | 'kind' | 'token'
//     onClose() {},
//   });
//   w.update(ficha, modelo); w.close(); HidroSheet.get(id); HidroSheet.closeAll();
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DEFAULT = window.HidroSheetDefault.DEFAULT;
  // modelos antigos (só atributos, recursos e campos) ganham o resto do modelo padrão
  const normTpl = (t) => (t && t.layout ? t : DEFAULT);
  const ICON = {
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    dice: '<svg viewBox="0 0 24 24"><path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 2v20M3 7l18 10M21 7L3 17"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  };
  const DND = 'application/x-hidro-entry'; // { kind: 'item'|'ability', entry }
  const wins = new Map(); // id da ficha → janela
  window.HidroZ = window.HidroZ || { z: 60, next() { return ++this.z; } };
  let cascade = 0;

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const newId = (prefix, list) => { let n = list.length + 1; while (list.some((x) => x.id === `${prefix}-${n}`)) n++; return `${prefix}-${n}`; };
  const initials = (name) => (String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('') || '?').toUpperCase();

  function open(o) {
    const existing = wins.get(o.character.id);
    if (existing) { existing.update(o.character, o.template); existing.focus(); return existing; }
    let frameApi = null;   // ficha em HTML/CSS/JS do mestre
    let c = clone(o.character);
    let tpl = normTpl(o.template);
    let tabName = 'main';
    let pending = null;   // atualização de fora que chegou enquanto se digitava
    let timer = null;
    const ed = o.editable !== false;
    const el = document.createElement('div');
    el.className = 'sheet-win';
    const custom0 = (tpl.custom && tpl.custom.on) ? tpl.custom : null;
    const W = Math.max(380, Math.min(innerWidth - 120, ((custom0 ? custom0.w : tpl.layout.w) || 760) + 30));
    const H = Math.min(innerHeight - 60, ((custom0 ? custom0.h : tpl.layout.h) || 560) + 110);
    // abre à esquerda dos painéis da direita (não cobre a lista de onde se arrastam itens)
    const side = [...document.querySelectorAll('#toolpanel:not([hidden]), .sidebar, #sb-rail')].map((x) => x.getBoundingClientRect().left).filter((x) => x > innerWidth / 2);
    const right = side.length ? Math.min(...side) - 16 : innerWidth - 40;
    const step = (cascade % 6) * 28;
    Object.assign(el.style, { width: W + 'px', height: H + 'px', left: Math.max(70, right - W - step) + 'px', top: 50 + step + 'px', zIndex: HidroZ.next() });
    cascade++;
    document.body.appendChild(el);

    const changed = (now) => {
      clearTimeout(timer);
      const fire = () => { if (o.onChange) o.onChange(clone(c)); };
      if (now) fire(); else timer = setTimeout(fire, 450);
    };
    const set = (path, value, now) => {
      const parts = path.split('.');
      let t = c;
      for (const p of parts.slice(0, -1)) { if (t[p] == null || typeof t[p] !== 'object') t[p] = {}; t = t[p]; }
      t[parts[parts.length - 1]] = value;
      changed(now);
    };
    const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? Math.round(n) : 0; };

    function header() {
      const kind = c.kind === 'npc' ? 'NPC' : 'Ficha de jogador';
      return `<header class="sw-head">
        <span class="sw-avatar" style="--c:${esc(c.color || '#5ab4ff')}">${esc(initials(c.name))}</span>
        <span class="sw-title"><b>${esc(c.name)}</b><small>${esc([kind, c.subtitle].filter(Boolean).join(' · '))}</small></span>
        ${o.gm ? `<button class="sw-btn" data-sw="menu" title="Mais">${ICON.more}</button>` : ''}
        <button class="sw-btn" data-sw="close" title="Fechar">${ICON.x}</button>
      </header>
      <nav class="sw-tabs">${[['main', 'Ficha'], ['items', `Itens (${(c.items || []).length})`], ['abilities', `Habilidades (${(c.abilities || []).length})`], ['notes', 'Notas'], ...(o.gm ? [['gm', 'Mestre']] : [])]
        .map(([k, n]) => `<button data-tab="${k}" class="${tabName === k ? 'on' : ''}">${n}</button>`).join('')}</nav>`;
    }
    const dis = ed ? '' : 'disabled';
    const derived = () => HidroFormula.derive(c, tpl);
    const blockCtx = () => ({ c, tpl, d: derived(), ed, assetUrl: o.assetUrl, canPortrait: !!(o.gm && ed && o.pickPortrait), entryList });
    function mainTab() {
      if (tpl.custom && tpl.custom.on) return '<div class="sw-frame-host"></div>';
      const L = tpl.layout, x = blockCtx();
      const blocks = L.blocks.map((b, i) => `<div class="sb sbk-${esc(b.type)}" style="${HidroSheetBlocks.boxStyle(b, i)}">${HidroSheetBlocks.render(b, x)}</div>`).join('');
      return `<div class="sb-fit"><div class="sb-canvas" style="width:${L.w}px;height:${L.h}px;${HidroSheetBlocks.themeStyle(L.theme)}">${blocks}</div></div>`;
    }
    function gmTab() {
      const players = o.players ? `<div class="sw-sec"><h4>Jogadores que podem escolher esta ficha</h4>
        <div class="sw-chips">${o.players.length ? o.players.map((p) => `<button class="sw-chip${(c.players || []).includes(p.id) ? ' on' : ''}" data-player="${esc(p.id)}">${esc(p.name)}</button>`).join('') : '<span class="sw-empty">Nenhum jogador cadastrado ainda. Cadastre em Fichas e Jogadores › Jogadores.</span>'}</div></div>` : '';
      return `<label class="sw-field sw-color"><span>Cor da ficha (token e lista)</span><input type="color" data-k="color" value="${esc(c.color || '#5ab4ff')}" /></label>
        ${c.kind === 'npc' ? '' : players}
        <div class="sw-sec"><h4>Notas do mestre</h4><p class="sw-hint">Só você vê estas notas.</p><textarea class="sw-notes" data-k="gmNotes" placeholder="Segredos, motivações, ganchos…">${esc(c.gmNotes)}</textarea></div>`;
    }
    // "1d8+3" pronto para mostrar no botão
    function entryRollLabel(e) {
      const q = HidroFormula.rollRequest(HidroEntryIcons.rollSpec(e), c, tpl, derived());
      return q ? q.formula : e.dice;
    }
    function entryList(kind) {
      const list = (kind === 'item' ? c.items : c.abilities) || [];
      const rows = list.map((e) => `<div class="sw-entry" data-eid="${esc(e.id)}">
        <div class="sw-entry-h">
          <button class="sw-exp" data-exp="${esc(e.id)}" title="Detalhes">${ICON.down}</button>
          <span class="sw-eico">${HidroEntryIcons.html(e.icon, kind, o.assetUrl)}</span>
          <span class="sw-entry-n"><b>${esc(e.name)}</b>${e.tag ? `<em>${esc(e.tag)}</em>` : ''}${e.details || e.range ? `<small>${esc([e.details, e.range].filter(Boolean).join(' · '))}</small>` : ''}</span>
          ${HidroEntryIcons.rollSpec(e) ? `<button class="sw-eroll" data-rollentry="${esc(e.id)}" title="Rolar ${esc(e.name)}">${ICON.dice}<span>${esc(entryRollLabel(e))}</span></button>` : ''}
          ${kind === 'item' ? `<span class="sw-qty">${ed ? `<button data-qty="-1">${ICON.minus}</button>` : ''}<b>${e.qty ?? 1}</b>${ed ? `<button data-qty="1">${ICON.plus}</button>` : ''}</span>` : e.cost ? `<span class="sw-cost">${esc(e.cost)}</span>` : ''}
          ${ed ? `<button class="sw-del" data-edel="${esc(e.id)}" title="Tirar da ficha">${ICON.trash}</button>` : ''}
        </div>
        <div class="sw-entry-b" hidden>
          <div class="sw-row2">
            <label class="sw-field"><span>Nome</span><input type="text" data-e="name" maxlength="60" value="${esc(e.name)}" ${dis} /></label>
            <label class="sw-field"><span>Categoria</span><input type="text" data-e="tag" maxlength="30" value="${esc(e.tag)}" ${dis} /></label>
          </div>
          <div class="sw-row2">
            <label class="sw-field"><span>${kind === 'item' ? 'Efeito / dano' : 'Efeito'}</span><input type="text" data-e="details" maxlength="120" value="${esc(e.details)}" ${dis} /></label>
            ${kind === 'item' ? `<label class="sw-field"><span>Peso</span><input type="text" data-e="weight" maxlength="20" value="${esc(e.weight)}" ${dis} /></label>` : `<label class="sw-field"><span>Custo</span><input type="text" data-e="cost" maxlength="30" value="${esc(e.cost)}" ${dis} /></label>`}
          </div>
          <div class="sw-row3">
            <label class="sw-field"><span>Dados</span><input type="text" data-e="dice" maxlength="40" placeholder="1d8" value="${esc(e.dice)}" ${dis} /></label>
            <label class="sw-field"><span>Atributo</span><select data-e="attr" ${dis}><option value="">Nenhum</option>${tpl.attrs.map((a) => `<option value="${esc(a.key)}"${e.attr === a.key ? ' selected' : ''}>${esc(a.abbr || a.name)}</option>`).join('')}</select></label>
            <label class="sw-field"><span>Mod.</span><input type="number" data-e="mod" value="${e.mod || 0}" ${dis} /></label>
            <label class="sw-field"><span>Alcance</span><input type="text" data-e="range" maxlength="30" value="${esc(e.range)}" ${dis} /></label>
          </div>
          ${kind === 'item' ? `<label class="check"><input type="checkbox" data-e="equipped" ${e.equipped ? 'checked' : ''} ${dis} /> Equipado</label>` : ''}
          <label class="sw-field wide"><span>Descrição</span><textarea data-e="desc" rows="3" ${dis}>${esc(e.desc)}</textarea></label>
        </div></div>`).join('');
      const empty = `<p class="sw-empty">${kind === 'item' ? 'Nenhum item.' : 'Nenhuma habilidade.'}${o.gm ? ' Arraste do catálogo (Fichas e Jogadores › ' + (kind === 'item' ? 'Itens' : 'Habilidades') + ') para cá, ou crie uma aqui.' : ''}</p>`;
      return `<div class="sw-drop" data-drop="${kind}">${rows || empty}</div>
        ${ed ? `<button class="sw-add" data-add="${kind}">${ICON.plus}<span>${kind === 'item' ? 'Novo item' : 'Nova habilidade'}</span></button>` : ''}`;
    }
    function body() {
      if (tabName === 'items') return entryList('item');
      if (tabName === 'abilities') return entryList('ability');
      if (tabName === 'notes') return `<textarea class="sw-notes" data-k="notes" placeholder="${ed ? 'História, aparência, anotações da sessão…' : ''}" ${dis}>${esc(c.notes)}</textarea>`;
      if (tabName === 'gm') return gmTab();
      return mainTab();
    }
    function render() {
      const sb = el.querySelector('.sw-body');
      const scroll = sb ? sb.scrollTop : 0;
      const openEntries = [...el.querySelectorAll('.sw-entry-b:not([hidden])')].map((b) => b.parentElement.dataset.eid);
      if (frameApi) { frameApi.destroy(); frameApi = null; }
      el.innerHTML = header() + `<div class="sw-body${ed ? '' : ' ro'}${tabName === 'main' && tpl.custom && tpl.custom.on ? ' custom' : ''}">${body()}</div>`;
      el.querySelector('.sw-body').scrollTop = scroll;
      openEntries.forEach((id) => { const b = el.querySelector(`.sw-entry[data-eid="${CSS.escape(id)}"] .sw-entry-b`); if (b) b.hidden = false; });
      wire();
      fit();
      const host = el.querySelector('.sw-frame-host');
      if (host) {
        frameApi = HidroSheetFrame.mount(host, {
          custom: tpl.custom, assetUrl: o.assetUrl,
          getData: frameData, onSet: applyPath, onRoll: (r) => emitRoll(r.formula, r.label, r.shift, true),
          onEntry: frameEntry, getCatalog: o.getCatalog,
          onError: (m) => { if (o.onError) o.onError(m); },
        });
      }
    }
    // a folha é desenhada no tamanho do modelo e escalada para caber na janela
    function fit() {
      const body = el.querySelector('.sw-body'), fitEl = el.querySelector('.sb-fit'), canvas = el.querySelector('.sb-canvas');
      if (!body || !fitEl || !canvas) return;
      const s = Math.max(0.4, Math.min(1.6, (body.clientWidth - 24) / tpl.layout.w));
      canvas.style.transform = `scale(${s})`;
      fitEl.style.width = tpl.layout.w * s + 'px';
      fitEl.style.height = tpl.layout.h * s + 'px';
    }
    if (window.ResizeObserver) new ResizeObserver(() => fit()).observe(el);
    const frameData = () => HidroSheetFrame.dataFor(c, tpl, o.assetUrl);
    // a ficha custom pediu algo de um item/habilidade
    const ENTRY_FIELDS = ['name', 'tag', 'details', 'desc', 'dice', 'attr', 'mod', 'range', 'weight', 'value', 'cost', 'qty', 'equipped'];
    function frameEntry({ op, kind, id, field, value, entry, shift }) {
      const list = kind === 'item' ? (c.items = c.items || []) : (c.abilities = c.abilities || []);
      const e = list.find((x) => x.id === id);
      if (op === 'roll') { if (e && HidroEntryIcons.rollSpec(e)) emitRoll(HidroEntryIcons.rollSpec(e), e.name, shift); return; }
      if (!ed) return;
      if (op === 'set' && e && ENTRY_FIELDS.includes(field)) {
        if (field === 'name' && !String(value).trim()) return;
        e[field] = ['mod', 'qty'].includes(field) ? Math.round(Number(value) || 0) : field === 'equipped' ? !!value : String(value == null ? '' : value).slice(0, field === 'desc' ? 5000 : 120);
        changed();
      } else if (op === 'remove' && e) { list.splice(list.indexOf(e), 1); changed(true); }
      else if (op === 'add' && entry && typeof entry === 'object' && String(entry.name || '').trim()) {
        const clean = Object.fromEntries(Object.entries(entry).filter(([k]) => ENTRY_FIELDS.includes(k) || k === 'icon'));
        list.push({ ...clean, id: newId(kind === 'ability' ? 'hab' : 'item', list), src: typeof entry.id === 'string' ? entry.id : '', ...(kind === 'item' ? { qty: clean.qty ?? 1, equipped: !!clean.equipped } : {}) });
        changed(true);
      } else return;
      if (frameApi) frameApi.push();
    }
    // muda só os números calculados sem refazer a tela (não perde o foco de quem está digitando)
    let soon = null;
    function refreshSoon() {
      if (frameApi) frameApi.push();
      if (tabName !== 'main' || (tpl.custom && tpl.custom.on)) return;
      clearTimeout(soon);
      soon = setTimeout(() => {
        const a = document.activeElement;
        const sel = a && el.contains(a) && /INPUT|TEXTAREA/.test(a.tagName) ? ['data-attr', 'data-field', 'data-res', 'data-k', 'data-e'].map((k) => a.hasAttribute(k) ? `[${k}="${CSS.escape(a.getAttribute(k))}"]` : '').find(Boolean) : '';
        const pos = sel ? [a.selectionStart, a.selectionEnd] : null;
        render();
        if (sel) { const n = el.querySelector(sel); if (n) { n.focus(); try { n.setSelectionRange(pos[0], pos[1]); } catch {} } }
      }, 350);
    }
    // quem pode mexer no quê, quando o código do mestre (ou um botão) pede para gravar
    const clampN = (v) => Math.max(-99999, Math.min(99999, Math.round(Number(v) || 0)));
    function applyPath(path, value, how) {
      if (!ed) return;
      const parts = String(path).split('.');
      const root = parts[0];
      if (how === 'cycle' && ['skills', 'saves'].includes(root) && parts.length === 2) {
        const cur = Number((c[root] || {})[parts[1]]) || 0;
        set(`${root}.${parts[1]}`, (cur + 1) % 3, true);
        return render();
      }
      if (root === 'name') { if (!String(value).trim()) return; set('name', String(value).slice(0, 40)); }
      else if (root === 'subtitle') set('subtitle', String(value).slice(0, 60));
      else if (root === 'notes') set('notes', String(value).slice(0, 20000));
      else if (['attrs', 'skills', 'saves'].includes(root) && parts.length === 2) set(path, clampN(value));
      else if (root === 'res' && parts.length === 3 && ['cur', 'max'].includes(parts[2])) {
        const r = tpl.res.find((x) => x.key === parts[1]);
        if (!r) return;
        set('res.' + parts[1], { ...((c.res || {})[parts[1]] || { cur: r.max, max: r.max }), [parts[2]]: clampN(value) });
      } else if (root === 'fields' && parts.length === 2) set(path, typeof value === 'number' ? clampN(value) : String(value == null ? '' : value).slice(0, 2000));
      else return;
      if (frameApi) frameApi.push(); else if (tabName === 'main') refreshSoon();
    }
    // rola no chat: spec = 'check:for' | 'skill:x' | 'save:x' | fórmula livre
    function emitRoll(spec, label, shift, fromFrame) {
      const req = HidroFormula.rollRequest(spec, c, tpl, derived());
      if (!req || !req.formula) return;
      let text = req.label || label || '';
      if (!text && fromFrame) text = '';
      if (o.gm && o.character) text = (c.name + (text ? ': ' + text : '')).slice(0, 80);
      else text = text.slice(0, 80);
      if (o.onRoll) o.onRoll({ formula: req.formula, label: text, shift: !!shift });
    }
    const refreshHead = () => {
      const h = el.querySelector('.sw-title');
      if (h) h.innerHTML = `<b>${esc(c.name)}</b><small>${esc([c.kind === 'npc' ? 'NPC' : 'Ficha de jogador', c.subtitle].filter(Boolean).join(' · '))}</small>`;
      const a = el.querySelector('.sw-avatar');
      if (a) { a.textContent = initials(c.name); a.style.setProperty('--c', c.color || '#5ab4ff'); }
    };
    function wire() {
      el.querySelectorAll('.sw-tabs [data-tab]').forEach((b) => (b.onclick = () => { tabName = b.dataset.tab; render(); }));
      el.querySelector('[data-sw="close"]').onclick = close;
      const menu = el.querySelector('[data-sw="menu"]');
      if (menu) menu.onclick = (e) => openMenu(e.currentTarget);
      el.querySelectorAll('input, textarea').forEach((inp) => inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') inp.blur(); }));
      el.querySelectorAll('[data-k]').forEach((inp) => inp.addEventListener('input', () => {
        if (inp.dataset.k === 'name' && !inp.value.trim()) return;
        set(inp.dataset.k, inp.value);
        if (['name', 'subtitle', 'color'].includes(inp.dataset.k)) refreshHead();
      }));
      el.querySelectorAll('[data-attr]').forEach((inp) => inp.addEventListener('input', () => { set('attrs.' + inp.dataset.attr, num(inp.value)); refreshSoon(); }));
      el.querySelectorAll('[data-field]').forEach((inp) => inp.addEventListener('input', () => { set('fields.' + inp.dataset.field, inp.dataset.num ? num(inp.value) : inp.value); refreshSoon(); }));
      el.querySelectorAll('[data-res]').forEach((inp) => inp.addEventListener('input', () => {
        const [key, part] = inp.dataset.res.split('.');
        const r = tpl.res.find((x) => x.key === key);
        const v = { ...((c.res || {})[key] || { cur: r.max, max: r.max }) };
        v[part] = num(inp.value);
        set('res.' + key, v);
        const bar = inp.closest('.sw-res, .sb-res').querySelector('.sw-bar i, .sb-bar i');
        if (bar) bar.style.width = (v.max > 0 ? Math.max(0, Math.min(100, (v.cur / v.max) * 100)) : 0) + '%';
        refreshSoon();
      }));
      // rolagens, proficiência, bolinhas, retrato
      el.querySelectorAll('[data-prof]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); applyPath(b.dataset.prof, 0, 'cycle'); }));
      el.querySelectorAll('[data-rollspec]').forEach((b) => (b.onclick = (e) => { if (e.target.closest('input,[data-prof]')) return; flash(b); emitRoll(b.dataset.rollspec, '', e.shiftKey); }));
      el.querySelectorAll('[data-rollfree]').forEach((b) => (b.onclick = (e) => { if (e.target.closest('input')) return; flash(b); emitRoll(b.dataset.rollfree, b.dataset.label || '', e.shiftKey); }));
      el.querySelectorAll('[data-dot]').forEach((b) => (b.onclick = () => {
        const [key, n] = b.dataset.dot.split(':');
        const r = tpl.res.find((x) => x.key === key);
        const v = { ...((c.res || {})[key] || { cur: r.max, max: r.max }) };
        v.cur = v.cur === Number(n) ? Number(n) - 1 : Number(n);
        set('res.' + key, v, true); render();
      }));
      const por = el.querySelector('[data-portrait]');
      if (por && o.pickPortrait) por.onclick = () => o.pickPortrait((file) => { set('portrait', file || '', true); render(); }, c.portrait);
      el.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => {
        const key = b.dataset.step, r = tpl.res.find((x) => x.key === key);
        const v = { ...((c.res || {})[key] || { cur: r.max, max: r.max }) };
        v.cur += Number(b.dataset.d);
        set('res.' + key, v);
        render();
      }));
      el.querySelectorAll('[data-player]').forEach((b) => (b.onclick = () => {
        const ids = new Set(c.players || []);
        if (ids.has(b.dataset.player)) ids.delete(b.dataset.player); else ids.add(b.dataset.player);
        set('players', [...ids], true);
        b.classList.toggle('on');
      }));
      // itens e habilidades
      const listOf = (kind) => (kind === 'item' ? (c.items = c.items || []) : (c.abilities = c.abilities || []));
      const kindOf = (node) => node.closest('.sw-drop').dataset.drop;
      el.querySelectorAll('[data-exp]').forEach((b) => (b.onclick = () => { const body = b.closest('.sw-entry').querySelector('.sw-entry-b'); body.hidden = !body.hidden; b.classList.toggle('open', !body.hidden); }));
      el.querySelectorAll('[data-edel]').forEach((b) => (b.onclick = () => {
        const kind = kindOf(b), list = listOf(kind);
        list.splice(list.findIndex((x) => x.id === b.dataset.edel), 1);
        changed(true); render();
      }));
      el.querySelectorAll('[data-qty]').forEach((b) => (b.onclick = () => {
        const e = c.items.find((x) => x.id === b.closest('.sw-entry').dataset.eid);
        e.qty = Math.max(0, (e.qty ?? 1) + Number(b.dataset.qty));
        changed(); b.parentElement.querySelector('b').textContent = e.qty;
      }));
      el.querySelectorAll('[data-rollentry]').forEach((b) => (b.onclick = (ev) => {
        ev.stopPropagation();
        const kind = kindOf(b), e = listOf(kind).find((x) => x.id === b.dataset.rollentry);
        if (e) { flash(b); emitRoll(HidroEntryIcons.rollSpec(e), e.name, ev.shiftKey); }
      }));
      el.querySelectorAll('[data-e]').forEach((inp) => inp.addEventListener(inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input', () => {
        const kind = kindOf(inp), e = listOf(kind).find((x) => x.id === inp.closest('.sw-entry').dataset.eid);
        if (inp.dataset.e === 'name' && !inp.value.trim()) return;
        if (inp.dataset.e === 'dice' && !/^[0-9dD+\- ]*$/.test(inp.value)) return;
        e[inp.dataset.e] = inp.type === 'checkbox' ? inp.checked : inp.dataset.e === 'mod' ? Math.round(Number(inp.value) || 0) : inp.value;
        changed();
        if (['name', 'tag', 'details'].includes(inp.dataset.e)) {
          const n = inp.closest('.sw-entry').querySelector('.sw-entry-n');
          n.innerHTML = `<b>${esc(e.name)}</b>${e.tag ? `<em>${esc(e.tag)}</em>` : ''}${e.details ? `<small>${esc(e.details)}</small>` : ''}`;
        }
      }));
      el.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => {
        const kind = b.dataset.add, list = listOf(kind);
        const e = kind === 'item' ? { id: newId('item', list), name: 'Novo item', tag: '', details: '', desc: '', weight: '', value: '', qty: 1, equipped: false, src: '' } : { id: newId('hab', list), name: 'Nova habilidade', tag: '', details: '', desc: '', cost: '', src: '' };
        list.push(e);
        changed(true); render();
        const row = el.querySelector(`.sw-entry[data-eid="${CSS.escape(e.id)}"]`);
        if (row) { row.querySelector('.sw-entry-b').hidden = false; const n = row.querySelector('[data-e="name"]'); n.focus(); n.select(); }
      }));
      // soltar do catálogo
      if (ed) el.querySelectorAll('.sw-drop').forEach((drop) => {
        drop.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes(DND)) { e.preventDefault(); drop.classList.add('over'); } });
        drop.addEventListener('dragleave', () => drop.classList.remove('over'));
        drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); receive(e); });
      });
    }
    // item/habilidade solto na janela (em qualquer aba: vai para a lista certa)
    function receive(e) {
      let data;
      try { data = JSON.parse(e.dataTransfer.getData(DND)); } catch { return; }
      if (!data || !data.entry) return;
      addEntry(data.kind, data.entry);
    }
    function addEntry(kind, entry) {
      const list = kind === 'ability' ? (c.abilities = c.abilities || []) : (c.items = c.items || []);
      const same = kind === 'item' && list.find((x) => x.src && x.src === entry.id);
      if (same) same.qty = (same.qty ?? 1) + 1; // o mesmo item de novo: soma na quantidade
      else list.push({ ...clone(entry), id: newId(kind === 'ability' ? 'hab' : 'item', list), src: entry.id, ...(kind === 'item' ? { qty: 1, equipped: false } : {}) });
      tabName = kind === 'ability' ? 'abilities' : 'items';
      changed(true); render();
      return same ? 'soma' : 'novo';
    }
    el.addEventListener('dragover', (e) => { if (ed && [...e.dataTransfer.types].includes(DND)) { e.preventDefault(); el.classList.add('over'); } });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('over'); });
    el.addEventListener('drop', (e) => { el.classList.remove('over'); if (!ed || e.defaultPrevented) return; if ([...e.dataTransfer.types].includes(DND)) { e.preventDefault(); receive(e); } });

    function flash(b) { b.classList.remove('rolled'); void b.offsetWidth; b.classList.add('rolled'); }
    function openMenu(btn) {
      document.querySelectorAll('.sw-menu').forEach((m) => m.remove());
      const m = document.createElement('div');
      m.className = 'sw-menu';
      m.innerHTML = [
        ['token', 'Colocar token na cena'],
        ['template', 'Editar o modelo da ficha…'],
        ['duplicate', 'Duplicar'],
        ['kind', c.kind === 'npc' ? 'Transformar em ficha de jogador' : 'Transformar em NPC'],
        ['delete', 'Apagar', 'danger'],
      ].map(([k, n, cls]) => `<button data-m="${k}" class="${cls || ''}">${n}</button>`).join('');
      const r = btn.getBoundingClientRect();
      Object.assign(m.style, { left: Math.min(innerWidth - 230, r.right - 220) + 'px', top: r.bottom + 4 + 'px', zIndex: HidroZ.z + 1 });
      document.body.appendChild(m);
      m.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => {
        m.remove();
        clearTimeout(timer);
        if (b.dataset.m === 'kind') { c.kind = c.kind === 'npc' ? 'pc' : 'npc'; changed(true); render(); }
        if (o.onAction) o.onAction(b.dataset.m, clone(c));
      }));
      setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off); } }), 0);
    }

    // arrastar pela barra de título; a janela vai para frente ao clicar
    el.addEventListener('pointerdown', () => { el.style.zIndex = HidroZ.next(); }, true);
    el.addEventListener('pointerdown', (e) => {
      const head = e.target.closest('.sw-head');
      if (!head || e.target.closest('button')) return;
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      const move = (ev) => {
        el.style.left = Math.max(-r.width + 80, Math.min(innerWidth - 80, ev.clientX - dx)) + 'px';
        el.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)) + 'px';
      };
      const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
      head.addEventListener('pointermove', move);
      head.addEventListener('pointerup', up);
    });
    // atualização vinda de fora: espera terminar de digitar
    el.addEventListener('focusout', () => setTimeout(() => { if (pending && !el.contains(document.activeElement)) { const p = pending; pending = null; api.update(p.c, p.t); } }, 0));

    function close() {
      clearTimeout(timer); clearTimeout(soon);
      if (frameApi) frameApi.destroy();
      if (timer && o.onChange) o.onChange(clone(c));
      el.remove();
      wins.delete(o.character.id);
      if (o.onClose) o.onClose();
    }
    const api = {
      el,
      get character() { return clone(c); },
      update(next, template) {
        const tplNew = template && normTpl(template) !== tpl;
        if (template) tpl = normTpl(template);
        if (!next) return close();
        if (el.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) { pending = { c: next, t: template }; return; }
        c = clone(next);
        if (frameApi && !tplNew && tabName === 'main') return frameApi.push();
        render();
      },
      setPlayers(list) { o.players = list; if (tabName === 'main') render(); },
      addEntry,
      focus() { el.style.zIndex = HidroZ.next(); },
      close,
    };
    wins.set(o.character.id, api);
    render();
    return api;
  }
  window.HidroSheet = {
    open, DND, DEFAULT,
    get: (id) => wins.get(id) || null,
    closeAll: () => [...wins.values()].forEach((w) => w.close()),
    get openIds() { return [...wins.keys()]; },
  };
})();
