// Janela de ficha (mestre e jogador). Abre por cima do mapa; dá para abrir várias e arrastar.
// A ficha segue o modelo montado pelo mestre: atributos, recursos (atual/máximo) e campos,
// mais itens, habilidades e notas. Itens/habilidades do catálogo podem ser soltos na janela.
//
//   const w = HidroSheet.open({
//     character, template,            // ficha e modelo (template null = modelo padrão)
//     gm: true,                       // mestre: vê notas do mestre, jogadores liberados e o menu
//     editable: true,                 // false = só leitura
//     players: [{ id, name }],        // (mestre) contas que podem ser liberadas para esta ficha
//     host,                           // quem executa rolagens e operações (ver HidroSheetFrame.bridge):
//                                     //   { role, ops(ops, meta), roll(spec, opções), catalog(), transfer?, online() }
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
    let grownH = 0;        // quanto a folha cresceu para baixo (caixas de características somadas)
    let c = clone(o.character);
    let tpl = normTpl(o.template);
    let tabName = 'main';
    let pending = null;   // atualização de fora que chegou enquanto se digitava
    let timer = null;
    const ed = o.editable !== false;
    const el = document.createElement('div');
    el.className = 'sheet-win';
    const custom0 = (tpl.custom && tpl.custom.on) ? tpl.custom : null;
    // a ficha nativa abre um pouco reduzida (94%); dá para aumentar puxando o canto
    const W = Math.min(innerWidth - 12, custom0 ? (custom0.w || 760) : Math.round((tpl.layout.w || 760) * 0.94) + 44);
    const H = Math.min(innerHeight - 40, custom0 ? custom0.h : Math.ceil(tpl.layout.h * Math.max(0.70, (W - 44) / tpl.layout.w)) + 42);
    // abre à esquerda dos painéis da direita (não cobre a lista de onde se arrastam itens)
    const side = [...document.querySelectorAll('#toolpanel:not([hidden]), .sidebar, #sb-rail')].map((x) => x.getBoundingClientRect().left).filter((x) => x > innerWidth / 2);
    const right = side.length ? Math.min(...side) - 16 : innerWidth - 40;
    const step = (cascade % 6) * 28;
    Object.assign(el.style, { width: W + 'px', height: H + 'px', left: Math.max(6, right - W - step) + 'px', top: Math.max(6, Math.min(50 + step, innerHeight - H - 6)) + 'px', zIndex: HidroZ.next() });
    cascade++;
    document.body.appendChild(el);

    const changed = (now) => {
      clearTimeout(timer);
      const fire = () => { timer = null; if (o.onChange) o.onChange(clone(c)); };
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
      // ícones das abas: ficha (brasão), mochila, chama arcana, pena e coroa do mestre
      const icons = {
        main: '<path d="M12 2.5l7.5 3v6c0 5-3.2 8.3-7.5 10-4.3-1.7-7.5-5-7.5-10v-6z"/><path d="M12 7v9M8.5 10.5h7"/>',
        items: '<path d="M8 7V5.5a4 4 0 0 1 8 0V7"/><path d="M5 9.5A2.5 2.5 0 0 1 7.5 7h9A2.5 2.5 0 0 1 19 9.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M9 13h6v4H9z"/>',
        abilities: '<path d="M12 2.5c1 3.5 5 5 5 10a5 5 0 0 1-10 0c0-2.4 1.2-3.8 2.4-5 .2 1.8 1 2.8 2.1 3.1C11 7.6 11.2 5 12 2.5z"/><path d="M12 17.5a1.8 1.8 0 0 1-1.8-1.8c0-1.3 1.8-2.7 1.8-2.7s1.8 1.4 1.8 2.7a1.8 1.8 0 0 1-1.8 1.8z"/>',
        notes: '<path d="M20 3.5C13 4.5 8 9.5 6.5 17"/><path d="M20 3.5c-.5 5-3.5 9.5-9 11.5M14 8.5l-5 .5M16.5 11l-4.5.2"/><path d="M4 21l2.5-4"/>',
        gm: '<path d="M3.5 8l4 3.5L12 5l4.5 6.5 4-3.5-1.8 10.5H5.3z"/><path d="M5.5 21h13"/>',
      };
      const tabs = `<nav class="sw-tabs" aria-label="Seções da ficha">${[['main', 'Ficha'], ['items', `Itens (${(c.items || []).length})`], ['abilities', `Habilidades (${(c.abilities || []).length})`], ['notes', 'Notas'], ...(o.gm ? [['gm', 'Mestre']] : [])]
        .map(([k, n]) => `<button data-tab="${k}" title="${n}" aria-label="${n}" aria-current="${tabName === k ? 'page' : 'false'}" class="${tabName === k ? 'on' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true">${icons[k]}</svg><span>${n}</span></button>`).join('')}</nav>`;
      return `<header class="sw-head" aria-label="Ficha de ${esc(c.name)}">
        ${o.gm ? `<button class="sw-btn" data-sw="menu" title="Mais">${ICON.more}</button>` : ''}
        <button class="sw-btn" data-sw="close" title="Fechar">${ICON.x}</button>
      </header>${tabs}`;
    }
    const dis = ed ? '' : 'disabled';
    const derived = () => HidroFormula.derive(c, tpl);
    // catálogo de características (raças, classes, línguas…) para ícones e para a lista de escolha
    let traitCat = null, traitAsk = null;
    const loadTraits = () => {
      if (traitCat || traitAsk) return traitAsk;
      traitAsk = Promise.resolve(frameHost.catalog()).then((cat) => { traitCat = cat || {}; traitAsk = null; if (tabName === 'main' && !(tpl.custom && tpl.custom.on) && tpl.layout.blocks.some((b) => b.type === 'traits')) refreshSoon(true); return traitCat; }).catch(() => { traitAsk = null; return {}; });
      return traitAsk;
    };
    const blockCtx = () => ({ c, tpl, d: derived(), ed, assetUrl: o.assetUrl, canPortrait: !!(o.gm && ed && o.pickPortrait), entryList, traitCat });
    function mainTab() {
      if (tpl.custom && tpl.custom.on) return '<div class="sw-frame-host"></div>';
      const L = tpl.layout, x = blockCtx();
      const blocks = L.blocks.map((b, i) => `<div class="sb sbk-${esc(b.type)}" data-b="${esc(b.id)}" style="${HidroSheetBlocks.boxStyle(b, i)}">${HidroSheetBlocks.render(b, x)}</div>`).join('');
      return `<div class="sb-fit"><div class="sb-canvas${L.transparent ? ' sb-clear' : ''}${L.ornate ? ' sb-ornate' : ''}" style="width:${L.w}px;height:${L.h}px;${HidroSheetBlocks.themeStyle(L.theme)}">${blocks}</div></div>`;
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
    // dá para "usar"? (tem usos, cargas, é consumível ou gasta recurso)
    const usable = (e, kind) => (kind === 'item' ? e.chargesMax > 0 || e.consumable : e.usesMax > 0 || (e.resource && e.resourceCost > 0)) && ed;
    const useCount = (e, kind) => (kind === 'item' ? (e.chargesMax > 0 ? ` <i>${e.charges ?? 0}/${e.chargesMax}</i>` : '') : e.usesMax > 0 ? ` <i>${e.uses ?? 0}/${e.usesMax}</i>` : '');
    const useHint = (e, kind) => {
      if (kind === 'item') return e.chargesMax > 0 ? ' (gasta 1 carga)' : e.consumable ? ' (gasta 1 unidade)' : '';
      const r = e.resource && tpl.res.find((x) => x.key === e.resource);
      return [e.usesMax > 0 ? 'gasta 1 uso' : '', r && e.resourceCost ? `gasta ${e.resourceCost} de ${r.name}` : ''].filter(Boolean).map((t, i) => (i ? ', ' : ' (') + t).join('') + (e.usesMax > 0 || (r && e.resourceCost) ? ')' : '');
    };
    function entryList(kind) {
      const list = (kind === 'item' ? c.items : c.abilities) || [];
      const rows = list.map((e) => `<div class="sw-entry" data-eid="${esc(e.id)}">
        <div class="sw-entry-h">
          <button class="sw-exp" data-exp="${esc(e.id)}" title="Detalhes">${ICON.down}</button>
          <span class="sw-eico">${HidroEntryIcons.html(e.icon, kind, o.assetUrl)}</span>
          <span class="sw-entry-n"><b>${esc(e.name)}</b>${e.tag ? `<em>${esc(e.tag)}</em>` : ''}${e.details || e.range ? `<small>${esc([e.details, e.range].filter(Boolean).join(' · '))}</small>` : ''}</span>
          ${usable(e, kind) ? `<button class="sw-use" data-use="${esc(e.id)}" title="Usar ${esc(e.name)}${useHint(e, kind)}">Usar${useCount(e, kind)}</button>` : ''}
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
          ${kind === 'item' ? `<div class="sw-row3">
            <label class="sw-field"><span>Cargas</span><input type="number" data-e="charges" min="0" value="${e.charges || 0}" ${dis} /></label>
            <label class="sw-field"><span>Cargas máx.</span><input type="number" data-e="chargesMax" min="0" value="${e.chargesMax || 0}" ${dis} /></label>
            <label class="check"><input type="checkbox" data-e="consumable" ${e.consumable ? 'checked' : ''} ${dis} /> Consumível</label>
            <label class="check"><input type="checkbox" data-e="equipped" ${e.equipped ? 'checked' : ''} ${dis} /> Equipado</label>
          </div>` : `<div class="sw-row3">
            <label class="sw-field"><span>Usos</span><input type="number" data-e="uses" min="0" value="${e.uses || 0}" ${dis} /></label>
            <label class="sw-field"><span>Usos máx.</span><input type="number" data-e="usesMax" min="0" value="${e.usesMax || 0}" ${dis} /></label>
            <label class="sw-field"><span>Gasta</span><select data-e="resource" ${dis}><option value="">Nada</option>${tpl.res.map((r) => `<option value="${esc(r.key)}"${e.resource === r.key ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>
            <label class="sw-field"><span>Quanto</span><input type="number" data-e="resourceCost" min="0" value="${e.resourceCost || 0}" ${dis} /></label>
          </div>
          <label class="sw-field wide"><span>Recarga</span><input type="text" data-e="recharge" maxlength="40" placeholder="descanso curto, por dia…" value="${esc(e.recharge)}" ${dis} /></label>`}
          ${(kind === 'item' ? e.chargesMax : e.usesMax) > 0 && ed ? `<button class="sw-restore" data-restore="${esc(e.id)}">Recarregar ${kind === 'item' ? 'cargas' : 'usos'}</button>` : ''}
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
    // lista do catálogo (aba correspondente) para escolher uma característica na ficha
    let picker = null;
    function closePicker() { if (picker) { picker.remove(); picker = null; document.removeEventListener('pointerdown', outside, true); } }
    function outside(e) { if (picker && !picker.contains(e.target)) closePicker(); }
    function addTrait(field, kind, name, index, entry) {
      const list = HidroSheetBlocks.splitTags((c.fields || {})[field]);
      name = String(name).replace(/[,;]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!name) return;
      const dup = list.findIndex((x) => x.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
      if (index >= 0 && index < list.length) { if (dup >= 0 && dup !== index) list.splice(index, 1); else list[index] = name; }
      else if (dup < 0) list.push(name);
      set('fields.' + field, list.join(', '), true);
      // classe com dado de vida: preenche o dado da ficha se estiver vazio
      if (kind === 'class') {
        const e = entry || HidroSheetBlocks.findTrait(traitCat, 'class', name);
        const dieKey = (tpl.layout.blocks.find((b) => b.type === 'res' && b.p && b.p.die) || {}).p?.die;
        if (e && e.hitDie && dieKey && !String((c.fields || {})[dieKey] || '').trim()) set('fields.' + dieKey, e.hitDie, true);
      }
      render();
    }
    // janela de rolagem do atributo: mostra o modificador; bônus extra; desvantagem, normal ou vantagem
    let rollPrefs = { mode: 'normal', bonus: 0 };
    function placeBox(anchor, w, h) {
      const r = anchor.getBoundingClientRect(), wr = el.getBoundingClientRect();
      let left = r.left - wr.left + r.width / 2 - w / 2, top = r.bottom - wr.top + 8;
      left = Math.max(6, Math.min(left, wr.width - 50 - w));
      if (top + h > wr.height) top = Math.max(40, r.top - wr.top - h - 8);
      Object.assign(picker.style, { left: left + 'px', top: top + 'px', width: w + 'px' });
    }
    function openRollBox(anchor, spec) {
      closePicker();
      const key = spec.split(':')[1];
      const a = tpl.attrs.find((x) => x.key === key);
      if (!a) return;
      const d = derived();
      const mod = d.mod[key] || 0, score = (c.attrs || {})[key] ?? a.def;
      const sg = (n) => (n < 0 ? '−' : '+') + Math.abs(n);
      picker = document.createElement('div');
      picker.className = 'sb-picker sb-rollbox';
      picker.setAttribute('role', 'dialog');
      picker.setAttribute('aria-label', 'Rolar teste de ' + a.name);
      picker.innerHTML = `<div class="sb-pk-h"><b>Teste de ${esc(a.name)}</b><button class="sb-pk-x" aria-label="Fechar">×</button></div>
        <div class="sb-rb-mod"><span class="sb-rb-big">${sg(mod)}</span><span class="sb-rb-sub"><small>Modificador de ${esc(a.abbr || a.name)}</small><em>valor ${esc(score)}</em></span></div>
        <label class="sb-rb-bonus"><span>Bônus extra</span><span class="sb-rb-step"><button data-rb="-1" aria-label="Menos 1">−</button><input type="number" value="${rollPrefs.bonus}" aria-label="Bônus extra" /><button data-rb="1" aria-label="Mais 1">+</button></span></label>
        <div class="sb-rb-modes" role="radiogroup" aria-label="Modo da rolagem">
          ${[['dis', 'Desvantagem', '▼'], ['normal', 'Normal', '●'], ['adv', 'Vantagem', '▲']].map(([k, n, i]) => `<button role="radio" data-rm="${k}" class="${rollPrefs.mode === k ? 'on' : ''}" aria-checked="${rollPrefs.mode === k}"><i>${i}</i>${n}</button>`).join('')}
        </div>
        <div class="sb-rb-preview"></div>
        <button class="sb-rb-go">Rolar</button>`;
      el.appendChild(picker);
      placeBox(anchor, 260, 290);
      setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
      const inp = picker.querySelector('input');
      const preview = () => {
        const b = Math.round(Number(inp.value) || 0);
        const die = rollPrefs.mode === 'adv' ? '2d20 (maior)' : rollPrefs.mode === 'dis' ? '2d20 (menor)' : '1d20';
        picker.querySelector('.sb-rb-preview').textContent = `${die} ${sg(mod)}${b ? ' ' + sg(b) : ''}`;
      };
      picker.querySelector('.sb-pk-x').onclick = closePicker;
      picker.querySelectorAll('[data-rb]').forEach((b) => (b.onclick = () => { inp.value = (Math.round(Number(inp.value) || 0) + Number(b.dataset.rb)); preview(); }));
      picker.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => {
        rollPrefs.mode = b.dataset.rm;
        picker.querySelectorAll('[data-rm]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
        preview();
      }));
      inp.addEventListener('input', preview);
      const go = (e) => {
        const bonus = Math.max(-99, Math.min(99, Math.round(Number(inp.value) || 0)));
        rollPrefs = { mode: rollPrefs.mode, bonus };
        closePicker();
        flash(anchor);
        frameHost.roll(spec, { advantage: rollPrefs.mode === 'adv', disadvantage: rollPrefs.mode === 'dis', bonus, mode: e && e.shiftKey ? 'mestre' : undefined })
          .then((r) => { if (r && !r.ok && o.onError) o.onError(r.error.message); });
      };
      picker.querySelector('.sb-rb-go').onclick = go;
      picker.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') closePicker(); if (e.key === 'Enter') { e.preventDefault(); go(e); } });
      preview();
      picker.querySelector('.sb-rb-go').focus();
    }
    async function openPicker(anchor, sec) {
      closePicker();
      const T = HidroSheetDefault.TRAITS[sec.kind] || { one: 'Item', many: 'Itens' };
      picker = document.createElement('div');
      picker.className = 'sb-picker';
      picker.setAttribute('role', 'dialog');
      picker.setAttribute('aria-label', 'Escolher ' + T.one.toLowerCase());
      picker.innerHTML = `<div class="sb-pk-h"><b>${esc(sec.index >= 0 ? 'Trocar ' : 'Escolher ')}${esc(T.one.toLowerCase())}</b><button class="sb-pk-x" aria-label="Fechar">×</button></div>
        <input class="sb-pk-q" type="search" placeholder="Buscar ou escrever…" aria-label="Buscar" /><div class="sb-pk-list" role="listbox"><div class="sb-pk-wait">Carregando ${esc(T.many.toLowerCase())}…</div></div>`;
      el.appendChild(picker);
      const r = anchor.getBoundingClientRect(), wr = el.getBoundingClientRect();
      const pw = 290;
      let left = r.left - wr.left, top = r.bottom - wr.top + 6;
      if (left + pw > wr.width - 50) left = Math.max(6, wr.width - 50 - pw);
      if (top + 340 > wr.height) top = Math.max(40, r.top - wr.top - 346);
      Object.assign(picker.style, { left: left + 'px', top: top + 'px', width: pw + 'px' });
      setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
      picker.querySelector('.sb-pk-x').onclick = closePicker;
      const q = picker.querySelector('.sb-pk-q');
      q.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') closePicker();
        if (e.key === 'Enter') { const first = picker.querySelector('[data-pk]'); if (first) first.click(); }
      });
      const cat = await (traitCat ? Promise.resolve(traitCat) : loadTraits());
      if (!picker) return;
      const chosen = new Set(HidroSheetBlocks.splitTags((c.fields || {})[sec.field]).map((x) => x.toLocaleLowerCase('pt-BR')));
      const all = ((cat || {})[sec.kind] || []).filter((e) => !sec.filter || String(e.tag || '').toLocaleLowerCase('pt-BR').startsWith(sec.filter.toLocaleLowerCase('pt-BR')));
      const draw = () => {
        const term = q.value.trim(), lo = term.toLocaleLowerCase('pt-BR');
        const found = all.filter((e) => !lo || [e.name, e.tag, e.details, e.book].join(' ').toLocaleLowerCase('pt-BR').includes(lo));
        const rows = found.slice(0, 200); // a lista Padrão pode ser enorme: busque para achar
        const exact = all.some((e) => e.name.toLocaleLowerCase('pt-BR') === lo);
        picker.querySelector('.sb-pk-list').innerHTML = rows.map((e) => `<button class="sb-pk-row${chosen.has(e.name.toLocaleLowerCase('pt-BR')) ? ' on' : ''}" data-pk="${esc(e.name)}" data-pkid="${esc(e.id || '')}" role="option"><span class="sb-pk-ico">${HidroSheetBlocks.traitIcon(e, sec.kind, { assetUrl: o.assetUrl })}</span><span class="sb-pk-t"><b>${esc(e.name)}</b>${e.details || e.tag || e.book ? `<small>${esc([e.tag, e.details].filter(Boolean).join(' · '))}${e.book ? `<em class="sb-pk-bk">${esc(e.book)}</em>` : ''}</small>` : ''}</span>${sec.kind === 'class' && e.hitDie ? `<code>${esc(e.hitDie)}</code>` : ''}</button>`).join('')
          + (found.length > rows.length ? `<div class="sb-pk-wait">Mostrando ${rows.length} de ${found.length.toLocaleString('pt-BR')}. Escreva para achar.</div>` : '')
          + (term && !exact ? `<button class="sb-pk-row free" data-pk="${esc(term)}"><span class="sb-pk-ico">+</span><span class="sb-pk-t"><b>Usar “${esc(term)}”</b><small>Fora do catálogo</small></span></button>` : '')
          + (!rows.length && !term ? `<div class="sb-pk-wait">${all.length ? '' : `Nenhum${['race', 'language', 'proficiency', 'origin', 'class'].includes(sec.kind) ? 'a' : ''} ${esc(T.one.toLowerCase())} no catálogo. ${o.gm ? `Cadastre em Fichas e Jogadores › ${esc(T.many)}, ou escreva acima.` : 'Escreva acima.'}`}</div>` : '');
        picker.querySelectorAll('[data-pk]').forEach((b) => (b.onclick = () => { const name = b.dataset.pk; const entry = b.dataset.pkid ? all.find((x) => x.id === b.dataset.pkid) : null; closePicker(); addTrait(sec.field, sec.kind, name, sec.index, entry); }));
      };
      q.oninput = draw;
      draw();
      q.focus();
    }
    // as caixas de características se somam: quando passam da altura do bloco, a ficha cresce para baixo
    function grow() {
      const canvas = el.querySelector('.sb-canvas');
      if (!canvas || tabName !== 'main') return;
      let need = 0;
      for (const b of tpl.layout.blocks) {
        if (b.type !== 'traits') continue;
        const box = canvas.querySelector(`.sbk-traits[data-b="${CSS.escape(b.id)}"] .sb-traits`);
        if (box) need = Math.max(need, b.y + box.scrollHeight + 16 - tpl.layout.h);
      }
      grownH = Math.max(0, Math.ceil(need));
      canvas.style.height = tpl.layout.h + grownH + 'px';
      for (const b of tpl.layout.blocks) if (b.type === 'traits') { const n = canvas.querySelector(`.sbk-traits[data-b="${CSS.escape(b.id)}"]`); if (n) n.style.height = Math.max(b.h, tpl.layout.h + grownH - b.y - 16) + 'px'; }
    }
    function render() {
      closePicker();
      const sb = el.querySelector('.sw-body');
      const scroll = sb ? sb.scrollTop : 0;
      const openEntries = [...el.querySelectorAll('.sw-entry-b:not([hidden])')].map((b) => b.parentElement.dataset.eid);
      if (frameApi) { frameApi.destroy(); frameApi = null; }
      el.classList.add('sw-folio');
      el.classList.toggle('sw-custom-only', !!tpl.custom?.on);
      el.classList.toggle('sw-front', tabName === 'main');
      for (const [key, color] of Object.entries(tpl.layout.theme || {})) el.style.setProperty('--sh-' + key, color);
      el.innerHTML = header() + `<div class="sw-body${ed ? '' : ' ro'}${tabName === 'main' && tpl.custom && tpl.custom.on ? ' custom' : ''}">${body()}</div>`;
      el.querySelector('.sw-body').scrollTop = scroll;
      openEntries.forEach((id) => { const b = el.querySelector(`.sw-entry[data-eid="${CSS.escape(id)}"] .sw-entry-b`); if (b) b.hidden = false; });
      wire();
      fit();
      grow();
      fit();
      if (!traitCat && tabName === 'main' && tpl.layout.blocks.some((b) => b.type === 'traits')) loadTraits();
      const host = el.querySelector('.sw-frame-host');
      if (host) {
        const br = HidroSheetFrame.bridge(frameHost);
        frameApi = HidroSheetFrame.mount(host, {
          custom: tpl.custom, assetUrl: o.assetUrl, state: br.state, request: br.request,
          onClose: close,
          onError: (m) => { if (o.onError) o.onError(m); },
          onLog: (lv, t) => { if (lv === 'error' && o.onError) o.onError(t); },
        });
      }
    }
    // a folha é desenhada no tamanho do modelo e escalada para caber na janela
    function fit() {
      const body = el.querySelector('.sw-body'), fitEl = el.querySelector('.sb-fit'), canvas = el.querySelector('.sb-canvas');
      if (!body || !fitEl || !canvas) return;
      const W = tpl.layout.w;
      const s = Math.max(0.70, Math.min(1.6, body.clientWidth / W));
      canvas.style.transform = `scale(${s})`;
      fitEl.style.width = W * s + 'px';
      fitEl.style.height = (tpl.layout.h + grownH) * s + 'px';
    }
    if (window.ResizeObserver) new ResizeObserver(() => fit()).observe(el);
    // a ficha custom (e os botões de rolar/usar da nativa) passam por aqui: o host decide e executa
    const HOST = o.host || {};
    const frameHost = {
      get role() { return HOST.role || (o.gm ? 'mestre' : ed ? 'jogador' : 'observador'); },
      character: () => c, template: () => tpl, assetUrl: o.assetUrl,
      online: () => (HOST.online ? HOST.online() : true),
      catalog: () => (HOST.catalog ? HOST.catalog() : Promise.resolve({ item: [], ability: [] })),
      roll: (spec, opts) => (HOST.roll ? HOST.roll(spec, opts || {}, c) : Promise.resolve({ ok: false, error: { code: 'indisponivel', message: 'Rolagem indisponível aqui.' } })),
      ops: async (ops, meta) => {
        if (!HOST.ops) return { ok: false, error: { code: 'indisponivel', message: 'Alteração indisponível aqui.' } };
        // edição nativa ainda esperando para gravar vai antes, para nada se perder
        if (timer) { clearTimeout(timer); timer = null; if (o.onChange) await o.onChange(clone(c)); }
        const r = await HOST.ops(ops, { ...(meta || {}), character: c });
        if (r && r.ok && r.character) { c = clone(r.character); afterChange(); }
        return r;
      },
      transfer: HOST.transfer ? (a) => HOST.transfer(a, c) : null,
    };
    // contadores das abas (mudam quando a ficha custom ou outra janela mexe na lista)
    function refreshCounts() {
      for (const [tab, label] of [['items', 'Itens'], ['abilities', 'Habilidades']]) {
        const button = el.querySelector('[data-tab="' + tab + '"]');
        if (!button) continue;
        const text = label + ' (' + (c[tab] || []).length + ')';
        const span = button.querySelector('span');
        if (span) span.textContent = text; else button.textContent = text;
        button.title = text;
        button.setAttribute('aria-label', text);
      }
    }
    function afterChange() {
      refreshHead();
      if (frameApi) frameApi.push('operacao');
      if (tabName !== 'main' || !frameApi) refreshSoon(true);
    }
    function refreshCounts() {
      for (const [tab, label] of [['items', 'Itens'], ['abilities', 'Habilidades']]) {
        const button = el.querySelector('[data-tab="' + tab + '"]');
        const text = label + ' (' + (c[tab] || []).length + ')';
        button.querySelector('span').textContent = text;
        button.title = text;
        button.setAttribute('aria-label', text);
      }
    }
    // muda só os números calculados sem refazer a tela (não perde o foco de quem está digitando)
    let soon = null;
    function refreshSoon(any) {
      if (frameApi) frameApi.push();
      if (!any && (tabName !== 'main' || (tpl.custom && tpl.custom.on))) return;
      clearTimeout(soon);
      soon = setTimeout(() => {
        const a = document.activeElement;
        const sel = a && el.contains(a) && /INPUT|TEXTAREA/.test(a.tagName) ? ['data-attr', 'data-field', 'data-res', 'data-k', 'data-e'].map((k) => a.hasAttribute(k) ? `[${k}="${CSS.escape(a.getAttribute(k))}"]` : '').find(Boolean) : '';
        const pos = sel ? [a.selectionStart, a.selectionEnd] : null;
        render();
        if (sel) { const n = el.querySelector(sel); if (n) { n.focus(); try { n.setSelectionRange(pos[0], pos[1]); } catch {} } }
      }, 350);
    }
    // rola pelo host (servidor ou mesa do mestre): spec = 'check:for' | 'skill:x' | 'save:x' | 'item:id' | fórmula livre
    function emitRoll(spec, label, shift) {
      frameHost.roll(spec, { label: label || undefined, mode: shift ? 'mestre' : undefined })
        .then((r) => { if (r && !r.ok && o.onError) o.onError(r.error.message); });
    }
    // usar item/habilidade (gasta cargas, usos, quantidade ou recurso, e rola se tiver dados)
    async function useEntry(kind, id, shift) {
      const r = await frameHost.ops([{ op: `${kind}.use`, id }], { mode: shift ? 'mestre' : undefined });
      if (r && !r.ok && o.onError) o.onError(r.error.message);
    }
    // o que este personagem rolou chegou no chat (também avisa a ficha custom)
    function chatSeen(m) {
      if (frameApi && m && m.roll && m.as === c.id) frameApi.event('roll:result', { ref: m.ref || null, total: m.roll.total, formula: m.roll.formula, label: m.roll.label, parts: m.roll.parts, mode: m.mode, at: m.at });
    }
    const refreshHead = () => {
      const h = el.querySelector('.sw-title');
      if (h) h.innerHTML = `<b>${esc(c.name)}</b><small>${esc([c.kind === 'npc' ? 'NPC' : 'Ficha de jogador', c.subtitle].filter(Boolean).join(' · '))}</small>`;
      const a = el.querySelector('.sw-avatar');
      if (a) { a.textContent = initials(c.name); a.style.setProperty('--c', c.color || '#5ab4ff'); }
      refreshCounts();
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
        const v = { ...((c.res || {})[key] || { cur: r.empty ? 0 : r.max, max: r.max }) };
        const was = { ...v };
        v[part] = num(inp.value);
        // subir o máximo com o recurso cheio (ou o espaço de magia novo) enche junto
        if (part === 'max' && was.cur >= was.max && v.max > was.max && !r.empty) v.cur = v.max;
        if (part === 'max' && v.cur > v.max) v.cur = Math.max(0, v.max);
        set('res.' + key, v);
        const holder = inp.closest('.sw-res, .sb-res');
        if (inp.closest('.sb-slots')) { refreshSoon(true); return; }
        const bar = holder && holder.querySelector('.sw-bar i, .sb-bar i');
        if (bar) bar.style.width = (v.max > 0 ? Math.max(0, Math.min(100, (v.cur / v.max) * 100)) : 0) + '%';
        refreshSoon();
      }));
      // rolagens, proficiência, bolinhas, retrato
      el.querySelectorAll('[data-prof]').forEach((b) => (b.onclick = (e) => {
        e.stopPropagation();
        if (!ed) return;
        const [root, key] = b.dataset.prof.split('.');
        set(`${root}.${key}`, ((Number((c[root] || {})[key]) || 0) + 1) % 3, true);
        render();
      }));
      el.querySelectorAll('[data-rollspec]').forEach((b) => (b.onclick = (e) => {
        if (e.target.closest('input,[data-prof]')) return;
        // atributo: abre a janela de rolagem (modificador, bônus extra e vantagem/desvantagem)
        if (b.classList.contains('sb-attr') && /^check:/.test(b.dataset.rollspec)) { openRollBox(b, b.dataset.rollspec); return; }
        flash(b); emitRoll(b.dataset.rollspec, '', e.shiftKey);
      }));
      el.querySelectorAll('[data-rollfree]').forEach((b) => (b.onclick = (e) => { if (e.target.closest('input')) return; flash(b); emitRoll(b.dataset.rollfree, b.dataset.label || '', e.shiftKey); }));
      el.querySelectorAll('[data-dot]').forEach((b) => (b.onclick = () => {
        const [key, n] = b.dataset.dot.split(':');
        const r = tpl.res.find((x) => x.key === key);
        const v = { ...((c.res || {})[key] || { cur: r.empty ? 0 : r.max, max: r.max }) };
        v.cur = v.cur === Number(n) ? Number(n) - 1 : Number(n);
        set('res.' + key, v, true); render();
      }));
      const por = el.querySelector('[data-portrait]');
      if (por && o.pickPortrait) por.onclick = () => o.pickPortrait((file) => { set('portrait', file || '', true); render(); }, c.portrait);
      el.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => {
        const key = b.dataset.step, r = tpl.res.find((x) => x.key === key);
        const v = { ...((c.res || {})[key] || { cur: r.empty ? 0 : r.max, max: r.max }) };
        v.cur += Number(b.dataset.d);
        set('res.' + key, v);
        render();
      }));
      // etiquetas (idiomas, proficiências): o campo guarda o texto separado por vírgulas
      const tagsOf = (key) => HidroSheetBlocks.splitTags((c.fields || {})[key]);
      el.querySelectorAll('[data-tagdel]').forEach((b) => (b.onclick = (e) => {
        e.preventDefault();
        if (!ed) return;
        const [key, i] = b.dataset.tagdel.split(':');
        const list = tagsOf(key); list.splice(Number(i), 1);
        set('fields.' + key, list.join(', '), true); render();
      }));
      el.querySelectorAll('[data-tagadd]').forEach((inp) => {
        const add = () => {
          const v = inp.value.replace(/[,;]/g, ' ').replace(/\s+/g, ' ').trim();
          if (!v || !ed) return false;
          const key = inp.dataset.tagadd, list = tagsOf(key);
          if (!list.some((x) => x.toLowerCase() === v.toLowerCase())) list.push(v);
          inp.value = '';
          set('fields.' + key, list.join(', '), true);
          return true;
        };
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); if (add()) { render(); const n = el.querySelector(`[data-tagadd="${CSS.escape(inp.dataset.tagadd)}"]`); if (n) n.focus(); } }
          else if (e.key === 'Backspace' && !inp.value) { const list = tagsOf(inp.dataset.tagadd); if (list.length) { list.pop(); set('fields.' + inp.dataset.tagadd, list.join(', '), true); render(); const n = el.querySelector(`[data-tagadd="${CSS.escape(inp.dataset.tagadd)}"]`); if (n) n.focus(); } }
        });
        inp.addEventListener('blur', () => { if (add()) render(); });
      });
      // descanso curto/longo: o primeiro clique pede confirmação, o segundo descansa (as regras ficam no charcore)
      el.querySelectorAll('[data-rest]').forEach((b) => (b.onclick = async () => {
        if (!ed) return;
        if (!b.classList.contains('ask')) {
          el.querySelectorAll('[data-rest].ask').forEach((x) => x.classList.remove('ask'));
          b.classList.add('ask'); b.dataset.tip = b.title; b.title = 'Clique de novo para confirmar: ' + b.title.toLowerCase();
          setTimeout(() => { b.classList.remove('ask'); if (b.dataset.tip) b.title = b.dataset.tip; }, 3000);
          return;
        }
        b.classList.remove('ask'); b.title = b.dataset.tip || b.title;
        const r = await frameHost.ops([{ op: 'rest', kind: b.dataset.rest }]);
        if (r && !r.ok && o.onError) o.onError(r.error.message);
      }));
      // características: tirar uma, ou abrir a lista do catálogo para escolher/trocar
      el.querySelectorAll('[data-tdel]').forEach((b) => (b.onclick = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!ed) return;
        const [key, i] = b.dataset.tdel.split(':');
        const list = tagsOf(key); list.splice(Number(i), 1);
        set('fields.' + key, list.join(', '), true); render();
      }));
      el.querySelectorAll('[data-tpick]').forEach((b) => (b.onclick = (e) => {
        if (!ed || e.target.closest('[data-tdel]')) return;
        const [field, kind, filter, i] = b.dataset.tpick.split('|');
        openPicker(b, { field, kind, filter, index: Number(i) });
      }));
      // dado de vida: gasta um, rola o dado + modificador e cura
      el.querySelectorAll('[data-spend]').forEach((b) => (b.onclick = async () => {
        if (!ed) return;
        const [key, dieKey, attr] = b.dataset.spend.split('|');
        const r = tpl.res.find((x) => x.key === key);
        const v = (c.res || {})[key] || { cur: r.empty ? 0 : r.max, max: r.max };
        const die = String((c.fields || {})[dieKey] || '').trim().toLowerCase();
        if (!/^d\d{1,3}$/.test(die)) { if (o.onError) o.onError('Escreva o dado de vida na barra (ex.: d10) ou escolha uma classe.'); return; }
        if (v.cur <= 0) { if (o.onError) o.onError(`Sem ${r.name.toLowerCase()} para gastar. Eles voltam no descanso longo.`); return; }
        flash(b);
        const rr = await frameHost.roll(`1${die}+{mod_${attr}}`, { label: r.name.replace(/^Dados/, 'Dado') + ' · cura' });
        if (!rr || !rr.ok || !rr.roll) { if (rr && !rr.ok && o.onError) o.onError(rr.error.message); return; }
        const heal = Math.max(0, Number(rr.roll.total) || 0);
        const hp = tpl.roles && tpl.roles.hp;
        const ops = [{ op: 'resource.add', key, amount: -1 }];
        if (hp && tpl.res.some((x) => x.key === hp)) ops.push({ op: 'resource.add', key: hp, amount: heal });
        const res = await frameHost.ops(ops);
        if (res && !res.ok && o.onError) o.onError(res.error.message);
      }));
      // teste contra a morte: d20; 10 ou mais é sucesso, abaixo de 10 é falha (o resultado marca as esferas)
      el.querySelectorAll('[data-death]').forEach((b) => (b.onclick = async (e) => {
        flash(b);
        const rr = await frameHost.roll(b.dataset.death || '1d20', { label: 'Teste contra a morte', mode: e.shiftKey ? 'mestre' : undefined });
        if (!rr || !rr.ok || !rr.roll) { if (rr && !rr.ok && o.onError) o.onError(rr.error.message); return; }
        if (!ed) return;
        const res = await frameHost.ops([{ op: 'death.mark', total: rr.roll.total }], { mode: e.shiftKey ? 'mestre' : undefined });
        if (res && !res.ok && o.onError) o.onError(res.error.message);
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
      el.querySelectorAll('[data-use]').forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); flash(b); useEntry(kindOf(b), b.dataset.use, ev.shiftKey); }));
      el.querySelectorAll('[data-restore]').forEach((b) => (b.onclick = async () => {
        const r = await frameHost.ops([{ op: `${kindOf(b)}.restore`, id: b.dataset.restore }]);
        if (r && !r.ok && o.onError) o.onError(r.error.message);
      }));
      el.querySelectorAll('[data-rollentry]').forEach((b) => (b.onclick = (ev) => {
        ev.stopPropagation();
        const kind = kindOf(b), e = listOf(kind).find((x) => x.id === b.dataset.rollentry);
        if (e) { flash(b); emitRoll(`${kind}:${e.id}`, '', ev.shiftKey); }
      }));
      el.querySelectorAll('[data-e]').forEach((inp) => inp.addEventListener(inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input', () => {
        const kind = kindOf(inp), e = listOf(kind).find((x) => x.id === inp.closest('.sw-entry').dataset.eid);
        if (inp.dataset.e === 'name' && !inp.value.trim()) return;
        if (inp.dataset.e === 'dice' && !/^[0-9dD+\- ]*$/.test(inp.value)) return;
        e[inp.dataset.e] = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? Math.max(inp.min === '0' ? 0 : -999, Math.round(Number(inp.value) || 0)) : inp.value;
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
      if (HidroSheetDefault.TRAITS[data.kind]) {
        // raça/classe/língua… arrastada do catálogo: vai para a primeira seção daquele catálogo
        for (const b of tpl.layout.blocks) {
          if (b.type !== 'traits') continue;
          const sec = HidroSheetBlocks.traitSections(b.p && b.p.list).find((x) => x.kind === data.kind && (!x.filter || String(data.entry.tag || '').toLowerCase().startsWith(x.filter.toLowerCase())))
            || HidroSheetBlocks.traitSections(b.p && b.p.list).find((x) => x.kind === data.kind);
          if (sec) { tabName = 'main'; addTrait(sec.field, data.kind, data.entry.name, -1); return; }
        }
        return;
      }
      addEntry(data.kind, data.entry);
    }
    // item/habilidade do catálogo solto na ficha: passa pela mesma regra de "pegar do catálogo" (cópia; o mesmo item soma)
    function addEntry(kind, entry) {
      const list = (kind === 'ability' ? c.abilities : c.items) || [];
      const same = kind === 'item' && list.find((x) => x.src && x.src === entry.id);
      // com a ficha custom aberta, o item só aparece nela; na nativa, mostra a aba da lista
      if (!(frameApi && tabName === 'main')) tabName = kind === 'ability' ? 'abilities' : 'items';
      frameHost.ops([{ op: `${kind}.add`, catalogId: entry.id }]).then((r) => { if (r && !r.ok && o.onError) o.onError(r.error.message); });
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
    el.addEventListener('keydown', (e) => {
      if (tpl.custom?.on && e.key === 'Escape') { e.stopPropagation(); close(); }
    });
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
        // modelo novo de verdade (o servidor manda um objeto novo a cada atualização, mesmo sem mudança)
        const tplNew = !!template && JSON.stringify(normTpl(template)) !== JSON.stringify(tpl);
        if (!next) return close();
        if (el.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) { pending = { c: next, t: template }; return; }
        if (template) tpl = normTpl(template);
        c = clone(next);
        if (frameApi && !tplNew && tabName === 'main') {
          refreshHead();
          refreshCounts();
          return frameApi.push('externa');
        }
        render();
      },
      setPlayers(list) { o.players = list; if (tabName === 'gm') render(); },
      chatSeen,
      setOnline() { if (frameApi) frameApi.push('conexao'); },
      addEntry,
      focus() { el.style.zIndex = HidroZ.next(); },
      close,
    };
    wins.set(o.character.id, api);
    render();
    return api;
  }
  // rolagens com ref: quem pediu espera o resultado chegar no chat
  const waiting = new Map(); // ref → { resolve, timer }
  function awaitRef(ref, ms = 10000) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { waiting.delete(ref); resolve({ ok: false, error: { code: 'tempo_esgotado', message: 'O resultado da rolagem não chegou a tempo.' } }); }, ms);
      waiting.set(ref, { resolve, timer });
    });
  }
  // a página chama isto para cada mensagem do chat
  function onChat(m) {
    if (!m || m.system) return;
    if (m.ref && waiting.has(m.ref)) { const w = waiting.get(m.ref); waiting.delete(m.ref); clearTimeout(w.timer); w.resolve(m.roll ? { ok: true, roll: { ...m.roll, mode: m.mode, ref: m.ref } } : { ok: true }); }
    for (const w of wins.values()) w.chatSeen(m);
  }
  const newRef = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
  window.HidroSheet = {
    onChat, awaitRef, newRef,
    setOnline: () => { for (const w of wins.values()) w.setOnline(); },
    open, DND, DEFAULT,
    get: (id) => wins.get(id) || null,
    closeAll: () => [...wins.values()].forEach((w) => w.close()),
    get openIds() { return [...wins.keys()]; },
  };
})();
