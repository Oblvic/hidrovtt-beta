// Editor visual do modelo da ficha (mesa do mestre).
//   HidroSheetEdit.open({ template, sample, assetUrl, listImages, onSave(modelo) → modelo salvo })
// À esquerda a folha de verdade, com uma ficha de exemplo: clique num bloco para selecionar, arraste para mover,
// use as alças para mudar o tamanho (Alt solta a grade). À direita: opções do bloco, dados (atributos, perícias,
// recursos, campos, cálculos), regras de rolagem, aparência e o modo livre com HTML, CSS e JavaScript.
(function () {
  const B = () => window.HidroSheetBlocks;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const keyFrom = (name, used) => {
    const base = String(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 20) || 'campo';
    let k = base, n = 2;
    while (used.has(k)) k = `${base}_${n++}`;
    return k;
  };
  const TABS = [['block', 'Bloco'], ['data', 'Dados'], ['rules', 'Regras'], ['look', 'Aparência']];
  const CODE_TABS = [['html', 'HTML'], ['css', 'CSS'], ['js', 'JavaScript'], ['help', 'Ajuda']];
  const TRASH = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  const ICON = '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>';

  function open(o) {
    const existing = HidroWin.get('sheet-editor');
    if (existing) { existing.focus(); return; }
    let T = clone(o.template && o.template.layout ? o.template : HidroSheetDefault.DEFAULT);
    let sel = null, tab = 'block', snap = true, zoom = 0; // zoom 0 = ajustar
    let mode = T.custom && T.custom.on ? 'custom' : 'blocks';
    const undo = [], redo = [];
    let lastPush = 0, dirty = false, frameApi = null;
    const sample = () => S;
    const mkSample = () => {
      const base = o.sample ? clone(o.sample) : { name: 'Personagem de exemplo', subtitle: 'Classe · nível 1', color: '#5ab4ff', kind: 'pc' };
      base.attrs = base.attrs || {}; base.res = base.res || {}; base.fields = base.fields || {};
      for (const a of T.attrs) if (base.attrs[a.key] == null) base.attrs[a.key] = a.def;
      for (const r of T.res) if (!base.res[r.key]) base.res[r.key] = { cur: r.empty ? 0 : Math.max(1, Math.ceil(r.max * 0.6)), max: r.max };
      if (base.fields.nivel == null) base.fields.nivel = 3;
      base.skills = base.skills || {}; base.saves = base.saves || {};
      if (!o.sample) { base.skills.furtividade = 1; base.skills.percepcao = 2; base.saves.des = 1; }
      base.items = base.items && base.items.length ? base.items : [
        { id: 'ex-1', name: 'Espada longa', tag: 'Arma', icon: 'espada', dice: '1d8', attr: 'for', mod: 0, range: 'corpo a corpo', qty: 1, details: 'Cortante' },
        { id: 'ex-2', name: 'Poção de cura', tag: 'Consumível', icon: 'pocao', dice: '2d4', attr: '', mod: 2, qty: 3, details: 'Cura' },
        { id: 'ex-3', name: 'Corda (15 m)', tag: 'Equipamento', icon: 'corda', qty: 1 },
      ];
      base.abilities = base.abilities && base.abilities.length ? base.abilities : [
        { id: 'ex-4', name: 'Bola de fogo', tag: 'Magia', icon: 'fogo', dice: '8d6', cost: 'nível 3', range: '45 m', details: 'Explosão de 6 m' },
        { id: 'ex-5', name: 'Segundo fôlego', tag: 'Talento', icon: 'cura', dice: '1d10', attr: '', mod: 3, cost: '1 ação bônus' },
      ];
      return base;
    };
    let S = mkSample();

    const w = HidroWin.open({
      id: 'sheet-editor', title: 'Modelo da ficha', icon: ICON,
      width: Math.min(1240, innerWidth - 60), height: Math.min(780, innerHeight - 60), x: 30,
      onClose: () => { if (frameApi) frameApi.destroy(); },
    });
    w.el.classList.add('se');
    w.body.classList.add('se-body');
    w.body.innerHTML = `<div class="se-top">
        <nav class="se-modes">
          <button data-mode="blocks">Ficha padrão <small>blocos</small></button>
          <button data-mode="custom">Ficha custom <small>HTML · CSS · JS</small></button>
        </nav>
        <span class="se-grow"></span>
        <span class="se-uselbl">As fichas da campanha usam</span>
        <span class="se-use"><button data-use="blocks">Padrão</button><button data-use="custom">Custom</button></span>
        <span class="se-sep"></span>
        <button class="btn" data-se="cancel">Fechar</button>
        <button class="btn primary" data-se="save" title="Ctrl+S">Salvar modelo</button>
      </div>
      <div class="se-blocks">
      <div class="se-main">
        <div class="se-bar">
          <button class="btn" data-se="add">+ Bloco</button>
          <span class="se-sep"></span>
          <button class="btn" data-se="undo" title="Ctrl+Z">Desfazer</button><button class="btn" data-se="redo" title="Ctrl+Y">Refazer</button>
          <span class="se-sep"></span>
          <label class="check"><input type="checkbox" data-se="snap" checked /> Grade</label>
          <button class="btn" data-se="zout">−</button><span class="se-zoom">100%</span><button class="btn" data-se="zin">+</button><button class="btn" data-se="zfit">Ajustar</button>
          <span class="se-grow"></span>
          <button class="btn" data-se="reset" title="Volta ao modelo que vem com o programa">Restaurar padrão</button>
        </div>
        <div class="se-stage"><div class="se-fit"><div class="se-canvas"></div></div></div>
        <div class="se-status"></div>
      </div>
      <aside class="se-side"><nav class="se-tabs"></nav><div class="se-pane"></div></aside>
      </div>
      <div class="se-code" hidden>
        <div class="sc-edit">
          <div class="sc-bar"><nav class="sc-tabs"></nav><span class="se-grow"></span>
            <label class="sc-size">Largura <input type="number" data-cs="w" /></label><label class="sc-size">Altura <input type="number" data-cs="h" /></label>
            <select class="sc-ex" data-cact="example"><option value="">Exemplos…</option>${HidroSheetExamples.list.map(([k, e]) => `<option value="${k}">${esc(e.name)}</option>`).join('')}</select></div>
          <div class="sc-area"><pre class="sc-gutter"></pre><textarea class="sc-text" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea></div>
          <div class="sc-help" hidden></div>
        </div>
        <div class="sc-prev">
          <div class="sc-pbar"><b>Prévia</b><span class="sc-badge" title="Na prévia a ficha usa um personagem de demonstração. Nada é gravado e nada vai para o chat.">demonstração · nada é gravado</span><span class="sc-conn" data-st="wait"><i></i><span>carregando</span></span><span class="se-grow"></span>
            <select class="sc-role" title="Ver a prévia como"><option value="previa">como mestre</option><option value="jogador">como jogador</option><option value="observador">como observador</option></select>
            <button class="btn" data-cact="reset" title="Volta o personagem de demonstração ao começo">Reiniciar</button><button class="btn" data-cact="refresh">Atualizar</button></div>
          <div class="sc-stage"><div class="sc-fit"><div class="sc-host"></div></div></div>
          <div class="sc-dock">
            <nav class="sc-dtabs"><button data-dock="console" class="on">Console <i class="sc-nerr"></i></button><button data-dock="data">Dados recebidos</button><button data-dock="schema">Esquema do sistema</button><span class="se-grow"></span><button class="sc-clear" title="Limpar o console">Limpar</button></nav>
            <div class="sc-dpane"><ol class="sc-console"></ol><pre class="sc-json" hidden></pre></div>
          </div>
        </div>
      </div>`;
    const $q = (s) => w.body.querySelector(s);
    const stage = $q('.se-stage'), fitEl = $q('.se-fit'), canvas = $q('.se-canvas'), pane = $q('.se-pane'), status = $q('.se-status');

    const note = (t) => { status.textContent = t; clearTimeout(note.t); note.t = setTimeout(() => (status.textContent = ''), 3500); };
    const block = (id) => T.layout.blocks.find((b) => b.id === id);

    /* ---------- desfazer ---------- */
    function push(force) {
      const now = Date.now();
      if (!force && now - lastPush < 700) { lastPush = now; return; }
      lastPush = now;
      undo.push(JSON.stringify(T)); if (undo.length > 60) undo.shift();
      redo.length = 0; dirty = true;
    }
    function restore(json) {
      T = JSON.parse(json); S = mkSample();
      if (typeof area !== 'undefined') area.dataset.tab = '';
      if (sel && !block(sel)) sel = null;
      drawAll();
    }
    const doUndo = () => { if (!undo.length) return; redo.push(JSON.stringify(T)); restore(undo.pop()); };
    const doRedo = () => { if (!redo.length) return; undo.push(JSON.stringify(T)); restore(redo.pop()); };

    /* ---------- folha ---------- */
    const scale = () => (zoom || Math.max(0.3, Math.min(1.5, (stage.clientWidth - 40) / T.layout.w)));
    function entryStub(kind) { return `<div class="sw-empty">${kind === 'item' ? 'Itens' : 'Habilidades'} da ficha aparecem aqui</div>`; }
    function drawCanvas() {
      if (mode !== 'blocks') return;
      const L = T.layout, s = scale();
      $q('.se-zoom').textContent = Math.round(s * 100) + '%';
      fitEl.style.width = L.w * s + 'px';
      fitEl.style.height = L.h * s + 'px';
      canvas.style.cssText = `width:${L.w}px;height:${L.h}px;transform:scale(${s});${B().themeStyle(L.theme)}`;
      canvas.className = 'se-canvas sb-canvas' + (L.transparent ? ' sb-clear' : '') + (L.ornate ? ' sb-ornate' : '');
      const d = HidroFormula.derive(S, T);
      const x = { c: S, tpl: T, d, ed: false, assetUrl: o.assetUrl, canPortrait: false, entryList: entryStub };
      canvas.innerHTML = L.blocks.map((b, i) => `<div class="sb sbk-${esc(b.type)} se-blk${b.id === sel ? ' sel' : ''}" data-bid="${esc(b.id)}" style="${B().boxStyle(b, i)}">${B().render(b, x)}${b.id === sel ? handles() : ''}</div>`).join('');
    }
    const handles = () => ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => `<i class="se-h ${h}" data-h="${h}"></i>`).join('');
    /* ---------- arrastar e redimensionar ---------- */
    const gridN = (v, alt) => (snap && !alt ? Math.round(v / 10) * 10 : Math.round(v));
    canvas.addEventListener('pointerdown', (e) => {
      const blk = e.target.closest('.se-blk');
      if (!blk) { if (e.target === canvas) { sel = null; drawCanvas(); drawPane(); } return; }
      const b = block(blk.dataset.bid);
      if (!b) return;
      e.preventDefault();
      if (sel !== b.id) { sel = b.id; drawCanvas(); drawPane(); }
      const el = canvas.querySelector(`[data-bid="${CSS.escape(b.id)}"]`);
      const h = e.target.closest('.se-h');
      const mode = h ? h.dataset.h : 'move';
      const s = scale(), sx = e.clientX, sy = e.clientY, o0 = { x: b.x, y: b.y, w: b.w, h: b.h };
      push(true);
      el.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const dx = (ev.clientX - sx) / s, dy = (ev.clientY - sy) / s;
        let { x, y, w: bw, h: bh } = o0;
        if (mode === 'move') { x = gridN(o0.x + dx, ev.altKey); y = gridN(o0.y + dy, ev.altKey); }
        else {
          if (mode.includes('e')) bw = Math.max(16, gridN(o0.w + dx, ev.altKey));
          if (mode.includes('s')) bh = Math.max(16, gridN(o0.h + dy, ev.altKey));
          if (mode.includes('w')) { const nx = gridN(o0.x + dx, ev.altKey); bw = Math.max(16, o0.w + (o0.x - nx)); x = o0.x + o0.w - bw; }
          if (mode.includes('n')) { const ny = gridN(o0.y + dy, ev.altKey); bh = Math.max(16, o0.h + (o0.y - ny)); y = o0.y + o0.h - bh; }
        }
        Object.assign(b, { x, y, w: bw, h: bh });
        Object.assign(el.style, { left: x + 'px', top: y + 'px', width: bw + 'px', height: bh + 'px' });
        status.textContent = `${b.x}, ${b.y} · ${b.w} × ${b.h}`;
      };
      const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); drawCanvas(); if (tab === 'block') drawPane(); };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
    });

    /* ---------- painel lateral ---------- */
    function drawTabs() {
      $q('.se-tabs').innerHTML = TABS.map(([k, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('');
      $q('.se-tabs').querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; drawTabs(); drawPane(); }));
    }
    const field = (label, inner, cls) => `<label class="sw-field ${cls || ''}"><span>${label}</span>${inner}</label>`;
    function drawPane() {
      if (tab === 'block') paneBlock();
      else if (tab === 'data') paneData();
      else if (tab === 'rules') paneRules();
      else paneLook();
      wirePane();
    }
    const optionsFor = (pr) => {
      if (pr.options) return pr.options;
      if (pr.src === 'attrs') return T.attrs.map((a) => [a.key, a.name]);
      if (pr.src === 'res') return T.res.map((r) => [r.key, r.name]);
      if (pr.src === 'fields') return T.fields.map((f) => [f.key, f.name]);
      if (pr.src === 'bind') return B().bindables(T);
      return [];
    };
    function paneBlock() {
      const b = sel && block(sel);
      if (!b) { pane.innerHTML = `<p class="hint">Clique num bloco da folha para editar, ou adicione um novo em <b>+ Bloco</b>. Arraste para mover; as alças mudam o tamanho. Alt solta a grade.</p>
        <h4 class="se-h4">Blocos na folha</h4><div class="se-blist">${T.layout.blocks.map((x) => `<button data-pick="${esc(x.id)}">${esc(B().META[x.type].name)}${blockHint(x) ? ` <em>· ${esc(blockHint(x))}</em>` : ''}</button>`).join('')}</div>`; return; }
      const m = B().META[b.type];
      pane.innerHTML = `<h4 class="se-h4">${esc(m.name)}</h4>
        ${m.props.map((pr) => {
          const v = b.p[pr.k] ?? (pr.def ?? '');
          if (pr.type === 'select') return field(pr.label, `<select data-bp="${pr.k}"><option value="">— escolha —</option>${optionsFor(pr).map(([k, n]) => `<option value="${esc(k)}"${String(v) === String(k) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`);
          if (pr.type === 'bool') return `<label class="check"><input type="checkbox" data-bp="${pr.k}" ${v ? 'checked' : ''} /> ${pr.label}</label>`;
          if (pr.type === 'color') return field(pr.label, `<span class="se-color"><input type="color" data-bp="${pr.k}" value="${esc(v || '#888888')}" /><button class="btn" data-bpclear="${pr.k}">Padrão</button></span>`);
          return field(pr.label, `<input type="${pr.type === 'number' ? 'number' : 'text'}" data-bp="${pr.k}" value="${esc(v)}" />`);
        }).join('')}
        ${b.type === 'image' && o.listImages ? `<div class="se-imgs">${o.listImages().map((a) => `<button data-bpset="file:${esc(a.file)}" title="${esc(a.file)}"><img src="${esc(o.assetUrl(a.file))}" alt="" /></button>`).join('')}</div>` : ''}
        <h4 class="se-h4">Posição e tamanho</h4>
        <div class="se-xy">${[['x', 'X'], ['y', 'Y'], ['w', 'Largura'], ['h', 'Altura']].map(([k, n]) => field(n, `<input type="number" data-pos="${k}" value="${b[k]}" />`)).join('')}</div>
        <div class="se-acts"><button class="btn" data-bact="dup">Duplicar</button><button class="btn" data-bact="front">Para frente</button><button class="btn" data-bact="back">Para trás</button><button class="btn danger" data-bact="del">${TRASH}<span>Apagar</span></button></div>`;
    }
    const blockHint = (x) => {
      const p = x.p || {};
      if (x.type === 'stat') { const v = B().bound(p.bind, { c: S, tpl: T, d: HidroFormula.derive(S, T) }); return p.label || (v && v.name) || ''; }
      if (x.type === 'res') return (T.res.find((r) => r.key === p.key) || {}).name || '';
      if (x.type === 'field') return (T.fields.find((r) => r.key === p.key) || {}).name || '';
      if (x.type === 'attr') return (T.attrs.find((r) => r.key === p.key) || {}).name || '';
      return p.title || p.text || p.label || '';
    };
    const lists = {
      attrs: { title: 'Atributos', add: 'Atributo', make: (n, k) => ({ key: k, name: n, abbr: n.slice(0, 3).toUpperCase(), def: 10, roll: '', saveRoll: '' }) },
      skills: { title: 'Perícias', add: 'Perícia', make: (n, k) => ({ key: k, name: n, attr: (T.attrs[0] || {}).key || '', roll: '' }) },
      res: { title: 'Recursos (barras e pontos)', add: 'Recurso', make: (n, k) => ({ key: k, name: n, max: 10, color: '#3ddc84' }) },
      fields: { title: 'Campos', add: 'Campo', make: (n, k) => ({ key: k, name: n, type: 'text' }) },
      stats: { title: 'Cálculos', add: 'Cálculo', make: (n, k) => ({ key: k, name: n, formula: '' }) },
    };
    function rowFor(sec, x, i) {
      const col = {
        attrs: `<input data-f="abbr" class="xs" maxlength="6" placeholder="sigla" value="${esc(x.abbr)}" /><input data-f="def" type="number" class="xs" title="Valor inicial" value="${x.def}" /><input data-f="roll" class="wide" placeholder="Teste (padrão das regras)" value="${esc(x.roll)}" />`,
        skills: `<select data-f="attr">${T.attrs.map((a) => `<option value="${esc(a.key)}"${x.attr === a.key ? ' selected' : ''}>${esc(a.abbr || a.name)}</option>`).join('')}</select><input data-f="roll" class="wide" placeholder="Rolagem (padrão das regras)" value="${esc(x.roll)}" />`,
        res: `<input data-f="max" type="number" class="xs" title="Máximo inicial" value="${x.max}" /><input data-f="color" type="color" value="${esc(x.color)}" /><label class="se-empty" title="Fichas novas começam com 0 (ex.: inspiração, testes contra a morte)"><input data-f="empty" type="checkbox" ${x.empty ? 'checked' : ''} /> vazio</label>`,
        fields: `<select data-f="type">${[['text', 'Texto'], ['number', 'Número'], ['long', 'Texto longo']].map(([k, n]) => `<option value="${k}"${x.type === k ? ' selected' : ''}>${n}</option>`).join('')}</select>`,
        stats: `<input data-f="formula" class="wide" placeholder="ex.: 2+floor((nivel-1)/4)" value="${esc(x.formula)}" />`,
      }[sec];
      return `<div class="se-row" data-sec="${sec}" data-i="${i}"><input data-f="name" maxlength="40" value="${esc(x.name)}" /><code title="Nome usado nas fórmulas">${esc(x.key)}</code>${col}<button class="se-del" data-del="1" title="Remover">${TRASH}</button></div>`;
    }
    function paneData() {
      pane.innerHTML = `<p class="hint">Os nomes entre <code>código</code> são usados nas fórmulas (ex.: <code>mod_for</code>, <code>prof</code>, <code>pv_max</code>). Valores já preenchidos nas fichas continuam guardados mesmo se você remover algo daqui.</p>`
        + Object.entries(lists).map(([sec, L]) => `<details class="se-sec" ${sec === 'attrs' ? 'open' : ''}><summary>${L.title} <em>${T[sec].length}</em></summary>${T[sec].map((x, i) => rowFor(sec, x, i)).join('')}<button class="sw-add" data-add="${sec}"><span>+ ${L.add}</span></button></details>`).join('');
      // mantém aberta a seção que estava aberta
      if (drawPane.open) pane.querySelectorAll('details').forEach((d, i) => (d.open = drawPane.open.includes(i)));
    }
    function paneRules() {
      const R = T.rules, d = HidroFormula.derive(S, T);
      const sk = T.skills[0], at = T.attrs[0];
      const ex = [
        at && ['Teste de ' + at.name, `check:${at.key}`],
        sk && ['Perícia ' + sk.name, `skill:${sk.key}`],
        at && ['Resistência de ' + at.name, `save:${at.key}`],
      ].filter(Boolean).map(([n, spec]) => { const q = HidroFormula.rollRequest(spec, S, T, d); return `<div class="se-ex"><span>${esc(n)}</span><code>${esc(q ? q.formula : '—')}</code></div>`; }).join('');
      const vars = Object.keys(d.vars).slice(0, 80).map((k) => `<code>${esc(k)}</code>`).join(' ');
      pane.innerHTML = `<p class="hint">Aqui você decide os dados de cada rolagem. Escreva a fórmula do chat e use <code>{conta}</code> para somar valores da ficha. Dentro de <code>{ }</code> valem + − × / ( ) e <code>floor</code>, <code>ceil</code>, <code>round</code>, <code>min</code>, <code>max</code>.</p>
        ${field('Modificador do atributo (v = valor do atributo)', `<input data-rule="mod" value="${esc(R.mod)}" />`)}
        ${field('Teste de atributo (clicar no atributo)', `<input data-rule="check" value="${esc(R.check)}" />`)}
        ${field('Perícia (clicar na perícia)', `<input data-rule="skill" value="${esc(R.skill)}" />`)}
        ${field('Teste de resistência', `<input data-rule="save" value="${esc(R.save)}" />`)}
        <label class="check"><input type="checkbox" data-rule="saves" ${R.saves !== false ? 'checked' : ''} /> Usar testes de resistência</label>
        <p class="hint">Dentro das contas de perícia e resistência: <code>mod</code> (do atributo), <code>score</code> (valor), <code>lv</code> (0 sem proficiência, 1 proficiente, 2 especialista). Cada atributo e perícia pode ter sua própria fórmula na aba Dados.</p>
        <h4 class="se-h4">Com a ficha de exemplo</h4>${ex}
        <h4 class="se-h4">Nomes disponíveis nas contas</h4><div class="se-vars">${vars}</div>
        <p class="hint">Shift + clique numa rolagem manda o resultado só para o mestre.</p>`;
    }
    function paneLook() {
      const L = T.layout;
      pane.innerHTML = `<div class="se-xy">${field('Largura da folha', `<input type="number" data-look="w" value="${L.w}" />`)}${field('Altura da folha', `<input type="number" data-look="h" value="${L.h}" />`)}</div>
        <h4 class="se-h4">Cores</h4>
        <label><input type="checkbox" data-transparent ${L.transparent ? 'checked' : ''} /> Fundo transparente</label>
        <label><input type="checkbox" data-ornate ${L.ornate ? 'checked' : ''} /> Ornamentos (molduras e brasões)</label>
        <div class="se-colors">${[['bg', 'Fundo'], ['panel', 'Painéis'], ['line', 'Bordas'], ['accent', 'Destaque'], ['text', 'Texto'], ['muted', 'Texto fraco']].map(([k, n]) => field(n, `<input type="color" data-theme="${k}" value="${esc(L.theme[k])}" />`)).join('')}</div>
        <p class="hint">A folha é escalada para caber na janela do jogador, então o tamanho aqui só define a proporção.</p>`;
    }
    function wirePane() {
      pane.querySelectorAll('input, textarea, select').forEach((i) => i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') i.blur(); }));
      pane.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => { sel = b.dataset.pick; drawCanvas(); drawPane(); }));
      const b = sel && block(sel);
      // blocos
      pane.querySelectorAll('[data-bp]').forEach((inp) => inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'checkbox' || inp.type === 'color' ? 'change' : 'input', () => {
        if (!b) return; push();
        b.p[inp.dataset.bp] = inp.type === 'checkbox' ? (inp.checked ? '1' : '') : inp.value;
        drawCanvas();
      }));
      pane.querySelectorAll('[data-bpclear]').forEach((x) => (x.onclick = () => { if (!b) return; push(true); delete b.p[x.dataset.bpclear]; drawCanvas(); drawPane(); }));
      pane.querySelectorAll('[data-bpset]').forEach((x) => (x.onclick = () => { if (!b) return; push(true); const [k, v] = x.dataset.bpset.split(/:(.+)/); b.p[k] = v; drawCanvas(); drawPane(); }));
      pane.querySelectorAll('[data-pos]').forEach((inp) => inp.addEventListener('input', () => { if (!b) return; push(); b[inp.dataset.pos] = Math.max(inp.dataset.pos === 'w' || inp.dataset.pos === 'h' ? 16 : -2000, Math.round(Number(inp.value) || 0)); drawCanvas(); }));
      pane.querySelectorAll('[data-bact]').forEach((x) => (x.onclick = () => blockAct(x.dataset.bact)));
      // dados
      pane.querySelectorAll('.se-row').forEach((row) => {
        const list = T[row.dataset.sec], i = Number(row.dataset.i), item = list[i];
        row.querySelectorAll('[data-f]').forEach((inp) => inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'color' || inp.type === 'checkbox' ? 'change' : 'input', () => {
          push();
          const f = inp.dataset.f;
          if (inp.type === 'checkbox') { if (inp.checked) item[f] = true; else delete item[f]; drawCanvas(); return; }
          item[f] = inp.type === 'number' ? Math.round(Number(inp.value) || 0) : inp.value;
          if (f === 'name' && !String(inp.value).trim()) return;
          drawCanvas();
        }));
        row.querySelector('[data-del]').onclick = () => { remember(); push(true); list.splice(i, 1); drawAll(); };
      });
      pane.querySelectorAll('[data-add]').forEach((x) => (x.onclick = () => {
        remember();
        const sec = x.dataset.add, L = lists[sec];
        push(true);
        const name = `Novo ${L.add.toLowerCase()}`;
        T[sec].push(L.make(name, keyFrom(name, new Set(T[sec].map((y) => y.key)))));
        S = mkSample(); drawAll();
        const rows = pane.querySelectorAll(`.se-row[data-sec="${sec}"] [data-f="name"]`);
        const last = rows[rows.length - 1]; if (last) { last.focus(); last.select(); }
      }));
      // regras
      pane.querySelectorAll('[data-rule]').forEach((inp) => inp.addEventListener(inp.type === 'checkbox' ? 'change' : 'input', () => {
        push(); T.rules[inp.dataset.rule] = inp.type === 'checkbox' ? inp.checked : inp.value;
        drawCanvas();
      }));
      // aparência
      pane.querySelectorAll('[data-look]').forEach((inp) => inp.addEventListener('input', () => { push(); T.layout[inp.dataset.look] = Math.max(200, Math.min(3000, Math.round(Number(inp.value) || 0))); drawCanvas(); }));
      const background = pane.querySelector('[data-transparent]');
      if (background) background.onchange = () => { push(); T.layout.transparent = background.checked; drawCanvas(); };
      const ornate = pane.querySelector('[data-ornate]');
      if (ornate) ornate.onchange = () => { push(); T.layout.ornate = ornate.checked; drawCanvas(); };
      pane.querySelectorAll('[data-theme]').forEach((inp) => inp.addEventListener('input', () => { push(); T.layout.theme[inp.dataset.theme] = inp.value; drawCanvas(); }));
    }
    function remember() { drawPane.open = [...pane.querySelectorAll('details')].map((d, i) => (d.open ? i : -1)).filter((i) => i >= 0); }
    function blockAct(a) {
      const b = sel && block(sel);
      if (!b) return;
      push(true);
      const list = T.layout.blocks, i = list.indexOf(b);
      if (a === 'del') { list.splice(i, 1); sel = null; }
      if (a === 'dup') { const c = clone(b); c.id = newId(); c.x += 16; c.y += 16; list.push(c); sel = c.id; }
      if (a === 'front') { list.splice(i, 1); list.push(b); }
      if (a === 'back') { list.splice(i, 1); list.unshift(b); }
      drawCanvas(); drawPane();
    }
    const newId = () => { let n = T.layout.blocks.length + 1; while (block('b' + n)) n++; return 'b' + n; };
    function addBlock(type) {
      const m = B().META[type];
      push(true);
      const p = {};
      for (const pr of m.props) if (pr.def != null) p[pr.k] = pr.def;
      // primeira opção válida para os que dependem do modelo
      for (const pr of m.props) if (pr.type === 'select' && pr.src && !p[pr.k]) { const op = optionsFor(pr); if (op.length) p[pr.k] = op[0][0]; }
      const n = T.layout.blocks.length;
      const b = { id: newId(), type, x: 20 + (n % 8) * 14, y: 20 + (n % 8) * 14, w: m.w, h: m.h, p };
      T.layout.blocks.push(b);
      sel = b.id; tab = 'block'; drawTabs(); drawCanvas(); drawPane();
    }
    function addMenu(btn) {
      document.querySelectorAll('.se-menu').forEach((m) => m.remove());
      const m = document.createElement('div');
      m.className = 'sw-menu se-menu';
      m.innerHTML = Object.entries(B().META).map(([k, v]) => `<button data-t="${k}">${esc(v.name)}</button>`).join('');
      const r = btn.getBoundingClientRect();
      Object.assign(m.style, { left: r.left + 'px', top: r.bottom + 4 + 'px', zIndex: 99999 });
      document.body.appendChild(m);
      m.querySelectorAll('[data-t]').forEach((x) => (x.onclick = () => { m.remove(); addBlock(x.dataset.t); }));
      setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off); } }), 0);
    }

    /* ---------- barra ---------- */
    const bar = (a) => $q(`[data-se="${a}"]`);
    bar('add').onclick = (e) => addMenu(e.currentTarget);
    bar('undo').onclick = doUndo; bar('redo').onclick = doRedo;
    bar('snap').onchange = (e) => (snap = e.target.checked);
    bar('zin').onclick = () => { zoom = Math.min(2, scale() + 0.1); drawCanvas(); };
    bar('zout').onclick = () => { zoom = Math.max(0.25, scale() - 0.1); drawCanvas(); };
    bar('zfit').onclick = () => { zoom = 0; drawCanvas(); };
    bar('reset').onclick = () => {
      if (!confirm('Voltar a ficha padrão ao layout que vem com o programa? (A ficha custom não é apagada.)')) return;
      push(true);
      const keep = T.custom;
      T = clone(HidroSheetDefault.forSystem(typeof table !== 'undefined' && table ? table.system : '')); T.custom = keep;
      sel = null; S = mkSample(); drawAll();
    };
    bar('cancel').onclick = () => { if (dirty && !confirm('Fechar sem salvar as mudanças?')) return; w.close(); };
    bar('save').onclick = async () => {
      try {
        const saved = await o.onSave(clone(T));
        if (saved) T = clone(saved);
        dirty = false; note('Modelo salvo · as fichas abertas já usam o novo modelo');
        S = mkSample(); drawAll();
      } catch (e) { note('Não consegui salvar: ' + (e && e.message ? e.message : e)); }
    };
    w.body.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); bar('save').click(); return; }
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || mode !== 'blocks') return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
      else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); doRedo(); }
      else if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); blockAct('dup'); }
      else if (k === 'delete' || k === 'backspace') { e.preventDefault(); blockAct('del'); }
      else if (k.startsWith('arrow') && sel && block(sel)) {
        e.preventDefault(); push();
        const b = block(sel), st = e.shiftKey ? 10 : 1;
        if (k === 'arrowleft') b.x -= st; if (k === 'arrowright') b.x += st; if (k === 'arrowup') b.y -= st; if (k === 'arrowdown') b.y += st;
        drawCanvas(); if (tab === 'block') drawPane();
      }
    });
    w.body.tabIndex = 0;
    if (window.ResizeObserver) new ResizeObserver(() => { if (!zoom) drawCanvas(); }).observe(stage);

    function drawAll() { drawModes(); if (mode === 'blocks') { drawTabs(); drawCanvas(); drawPane(); } else drawCode(); }

    /* ---------- modo: ficha padrão (blocos) ou ficha custom (código) ---------- */
    function drawModes() {
      w.body.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
      w.body.querySelectorAll('[data-use]').forEach((b) => b.classList.toggle('on', (b.dataset.use === 'custom') === !!T.custom.on));
      $q('.se-blocks').hidden = mode !== 'blocks';
      $q('.se-code').hidden = mode !== 'custom';
      if (mode !== 'custom' && frameApi) { frameApi.destroy(); frameApi = null; }
    }
    w.body.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { mode = b.dataset.mode; drawAll(); }));
    w.body.querySelectorAll('[data-use]').forEach((b) => (b.onclick = () => {
      const on = b.dataset.use === 'custom';
      if (on === !!T.custom.on) return;
      push(true);
      T.custom.on = on;
      if (on && !T.custom.html.trim() && !T.custom.js.trim()) { const ex = HidroSheetExamples.classica; Object.assign(T.custom, { html: ex.html, css: ex.css, js: ex.js, w: ex.w, h: ex.h }); }
      if (on) mode = 'custom';
      drawAll();
      note(on ? 'As fichas vão usar a ficha custom (salve para valer)' : 'As fichas vão usar a ficha padrão (salve para valer)');
    }));

    /* ---------- ficha custom: editor de código + prévia ---------- */
    const area = $q('.sc-text'), gutter = $q('.sc-gutter');
    let dock = 'console', nerr = 0, previewRole = 'previa';
    const consoleEl = $q('.sc-console');
    // console do editor: erros, console.log da ficha, pedidos e respostas
    function clog(level, text) {
      const li = document.createElement('li');
      li.className = 'lv-' + level;
      li.innerHTML = `<time>${new Date().toLocaleTimeString('pt-BR')}</time><span></span>`;
      li.lastChild.textContent = text;
      consoleEl.appendChild(li);
      while (consoleEl.children.length > 300) consoleEl.firstChild.remove();
      consoleEl.scrollTop = consoleEl.scrollHeight;
      if (level === 'error') { nerr++; $q('.sc-nerr').textContent = nerr; }
    }
    const conn = (st, text) => { const e = $q('.sc-conn'); e.dataset.st = st; e.lastChild.textContent = text; };
    function drawDock() {
      w.body.querySelectorAll('[data-dock]').forEach((b) => b.classList.toggle('on', b.dataset.dock === dock));
      consoleEl.hidden = dock !== 'console';
      const pre = $q('.sc-json');
      pre.hidden = dock === 'console';
      if (dock === 'data') pre.textContent = '// vtt.dados — o que a ficha recebe agora\n' + JSON.stringify(HidroCharCore.view(S, T, { assetUrl: o.assetUrl, role: previewRole }), null, 2);
      if (dock === 'schema') pre.textContent = '// vtt.entrada.esquema()\n' + JSON.stringify(HidroCharCore.schema(T), null, 2) + '\n\n// vtt.permissoes (' + previewRole + ')\n' + JSON.stringify(HidroCharCore.perms(previewRole, HidroCharCore.normTpl(T)), null, 2);
    }
    w.body.querySelectorAll('[data-dock]').forEach((b) => (b.onclick = () => { dock = b.dataset.dock; drawDock(); }));
    $q('.sc-clear').onclick = () => { consoleEl.innerHTML = ''; nerr = 0; $q('.sc-nerr').textContent = ''; };
    $q('.sc-role').onchange = (e) => { previewRole = e.target.value; clog('info', `Prévia agora ${e.target.selectedOptions[0].textContent}.`); preview(); };
    function copyText(text, btn) {
      text = String(text);
      const done = (ok) => { if (!btn) return; const t = btn.textContent; btn.textContent = ok ? 'Copiado ✓' : 'Não deu'; setTimeout(() => (btn.textContent = t), 1200); };
      const fallback = () => {
        const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
        document.body.appendChild(ta); ta.select();
        let ok = false; try { ok = document.execCommand('copy'); } catch {}
        ta.remove(); done(ok);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => done(true), fallback);
      else fallback();
    }
    let ctab = 'html', ctimer = null;
    function drawCode() {
      $q('.sc-tabs').innerHTML = CODE_TABS.map(([k, n]) => `<button data-ctab="${k}" class="${ctab === k ? 'on' : ''}">${n}${k !== 'help' && T.custom[k] ? `<i>${T.custom[k].split('\n').length}</i>` : ''}</button>`).join('');
      $q('.sc-tabs').querySelectorAll('[data-ctab]').forEach((b) => (b.onclick = () => { ctab = b.dataset.ctab; drawCode(); if (ctab !== 'help') area.focus(); }));
      const help = ctab === 'help';
      $q('.sc-area').hidden = help;
      $q('.sc-help').hidden = !help;
      if (help) {
        const box = $q('.sc-help');
        const full = box.dataset.ref === '1';
        box.innerHTML = `<div class="sc-help-bar"><button class="btn sc-help-ref">${full ? '← Guia rápido' : 'Referência completa'}</button><button class="btn sc-copy-all">Copiar tudo</button></div>` + (full ? HidroSheetHelp.htmlRef() : HidroSheetHelp.html());
        box.scrollTop = 0;
        box.querySelectorAll('pre').forEach((pre) => {
          const b = document.createElement('button');
          b.className = 'sc-copy'; b.textContent = 'Copiar'; b.title = 'Copiar este código';
          const code = pre.textContent;
          b.onclick = () => copyText(code, b);
          pre.classList.add('sc-pre'); pre.appendChild(b);
        });
        box.querySelector('.sc-copy-all').onclick = (e) => copyText(full ? HidroSheetHelp.ref : HidroSheetHelp.md, e.currentTarget);
        // alterna entre o guia simples e a referência completa
        box.querySelector('.sc-help-ref').onclick = () => { box.dataset.ref = full ? '' : '1'; drawCode(); };
      }
      else if (area.dataset.tab !== ctab) {
        area.value = T.custom[ctab] || '';
        area.dataset.tab = ctab;
        area.placeholder = { html: '<div class="ficha">…</div>', css: '.ficha { … }', js: 'const vtt = HidroVTT.conectar({ aoAtualizar(dados) { … } });' }[ctab];
        gutterSync();
      }
      $q('[data-cs="w"]').value = T.custom.w;
      $q('[data-cs="h"]').value = T.custom.h;
      preview();
    }
    function gutterSync() {
      const n = area.value.split('\n').length;
      gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n');
      gutter.scrollTop = area.scrollTop;
    }
    area.addEventListener('scroll', () => (gutter.scrollTop = area.scrollTop));
    area.addEventListener('input', () => {
      T.custom[ctab] = area.value;
      dirty = true;
      gutterSync();
      clearTimeout(ctimer); ctimer = setTimeout(preview, 700);
    });
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); bar('save').click(); return; }
      if (e.key === 'Tab') {
        e.preventDefault();
        const a = area.selectionStart, b = area.selectionEnd, v = area.value;
        if (a === b && !e.shiftKey) { area.setRangeText('  ', a, b, 'end'); }
        else {
          // recuo de várias linhas
          const ls = v.lastIndexOf('\n', a - 1) + 1, block = v.slice(ls, b);
          const out = e.shiftKey ? block.replace(/^ {1,2}/gm, '') : block.replace(/^/gm, '  ');
          area.setRangeText(out, ls, b, 'select');
        }
        area.dispatchEvent(new Event('input'));
      }
      if (e.key === 'Enter') {
        // mantém o recuo da linha de cima
        const a = area.selectionStart, v = area.value, ls = v.lastIndexOf('\n', a - 1) + 1;
        const indent = (/^[ \t]*/.exec(v.slice(ls, a)) || [''])[0];
        e.preventDefault();
        area.setRangeText('\n' + indent, a, area.selectionEnd, 'end');
        area.dispatchEvent(new Event('input'));
      }
    });
    w.body.querySelectorAll('[data-cs]').forEach((inp) => inp.addEventListener('input', () => {
      T.custom[inp.dataset.cs] = Math.max(200, Math.min(2000, Math.round(Number(inp.value) || 0)));
      dirty = true; fitPreview();
    }));
    w.body.querySelectorAll('[data-cs]').forEach((inp) => inp.addEventListener('keydown', (e) => e.stopPropagation()));
    w.body.querySelectorAll('[data-cact]').forEach((b) => {
      const go = () => {
        const a = b.dataset.cact;
        if (a === 'example') {
          const ex = HidroSheetExamples[b.value];
          b.value = '';
          if (!ex) return;
          if ((T.custom.html || T.custom.css || T.custom.js).trim() && !confirm(`Trocar o código atual pelo exemplo "${ex.name}"?`)) return;
          push(true);
          Object.assign(T.custom, { html: ex.html, css: ex.css, js: ex.js, w: ex.w, h: ex.h });
          area.dataset.tab = '';
          dirty = true;
        }
        if (a === 'reset') { S = mkSample(); clog('info', 'Personagem de demonstração reiniciado.'); }
        drawCode();
      };
      if (b.tagName === 'SELECT') b.onchange = go; else b.onclick = go;
    });
    function fitPreview() {
      const st = $q('.sc-stage'), fitP = $q('.sc-fit'), host = $q('.sc-host');
      const s = Math.max(0.3, Math.min(1, (st.clientWidth - 24) / T.custom.w));
      Object.assign(host.style, { width: T.custom.w + 'px', height: T.custom.h + 'px', transform: `scale(${s})` });
      fitP.style.width = T.custom.w * s + 'px';
      fitP.style.height = T.custom.h * s + 'px';
    }
    // prévia: a mesma ponte das fichas de verdade, mas o "host" só mexe no personagem de demonstração
    const previewHost = {
      get role() { return previewRole; },
      viewer: { role: 'preview', id: null, name: 'Prévia' },
      character: () => S, template: () => T, assetUrl: o.assetUrl, online: () => true,
      catalog: async () => {
        const cat = o.getCatalog ? await o.getCatalog() : { item: [], ability: [] };
        return previewRole === 'jogador' ? { item: (cat.item || []).filter((e) => e.shared), ability: (cat.ability || []).filter((e) => e.shared) } : cat;
      },
      async ops(ops) {
        const cat = await previewHost.catalog();
        const r = HidroCharCore.apply(S, T, ops, { role: previewRole, catalog: cat });
        if (!r.ok) return r;
        S = r.character;
        for (const rl of r.rolls) previewHost.roll(rl.spec, { label: rl.label });
        for (const an of r.announce) clog('info', `💬 ${S.name} ${String(an.text).replace('|', ' — ')}`);
        if (dock !== 'console') drawDock();
        return { ok: true, character: S, results: r.results };
      },
      async roll(spec, opts) {
        const q = HidroCharCore.roll(spec, S, T, opts || {});
        if (!q.ok) return q;
        const r = HidroDice.roll(q.formula);
        if (!r) return { ok: false, error: { code: 'valor_invalido', message: `Não entendi a rolagem "${q.formula}".` } };
        const roll = { ...r, label: q.label };
        clog('roll', `🎲 ${q.label || 'Rolagem'}: ${q.formula} = ${r.total}${opts && (opts.mode === 'mestre' || opts.mode === 'gm') ? ' (só mestre)' : ''}`);
        if (frameApi) frameApi.event('roll:result', { ref: null, total: r.total, formula: r.formula, label: q.label, parts: r.parts, mode: opts && opts.mode === 'mestre' ? 'gm' : 'public', at: Date.now() });
        return { ok: true, roll };
      },
      transfer: async () => ({ ok: false, error: { code: 'previa', message: 'Na prévia não há outros personagens para transferir.' } }),
    };
    function preview() {
      if (mode !== 'custom') return;
      if (frameApi) { frameApi.destroy(); frameApi = null; }
      const host = $q('.sc-host');
      host.innerHTML = '';
      fitPreview();
      conn('wait', 'carregando');
      const br = HidroSheetFrame.bridge(previewHost);
      frameApi = HidroSheetFrame.mount(host, {
        custom: T.custom, assetUrl: o.assetUrl, state: br.state,
        // cada pedido aparece no console com o resultado (ajuda a achar erros de uso)
        request: async (m, a) => {
          const r = await br.request(m, a);
          const what = m === 'ops' ? (a.ops || []).map((x) => x.op + (x.path ? ' ' + x.path : x.id ? ' ' + x.id : '') + (x.value !== undefined ? ' = ' + JSON.stringify(x.value) : '')).join(', ') : m === 'roll' ? a.spec : m;
          if (!r.ok) clog('warn', `✗ ${what} → ${r.error.code}: ${r.error.message}`);
          else if (m === 'ops') clog('ok', `✓ ${what}`);
          if (m === 'ops' && r.ok) { if (frameApi) setTimeout(() => frameApi && frameApi.push('operacao')); if (dock !== 'console') drawDock(); }
          return r;
        },
        onReady: () => conn('ok', 'conectada'),
        onError: (m) => { clog('error', m); conn('err', 'erro no código'); },
        onLog: (lv, t) => clog(lv === 'log' ? 'log' : lv, t),
      });
      drawDock();
      setTimeout(() => { if ($q('.sc-conn').dataset.st === 'wait') conn('err', 'sem resposta da ficha'); }, 4000);
    }
    if (window.ResizeObserver) new ResizeObserver(() => { if (mode === 'custom') fitPreview(); }).observe($q('.sc-stage'));

    drawAll();
    return { close: w.close };
  }
  window.HidroSheetEdit = { open };
})();
