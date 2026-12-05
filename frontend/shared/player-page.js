// Página que o jogador vê ao entrar na mesa + tela de carregamento.
// Usada em dois lugares, com o mesmo código, para a prévia ser fiel:
//   - frontend/create  (prévia editável: componentes arrastáveis)
//   - frontend/game    (página real do jogador)
// Tamanhos em --u (ver player-page.css): crescem com a tela até um limite.
// Posições = centro do componente em % da tela.
(function () {
  const CUSTOM_FONT = 'custom';
  const CUSTOM_FAMILY = 'HidroCustomFont';

  const DEFAULT_THEME = {
    accent: '#3fa9f5',
    panel: '#08101e',
    titleColor: '#ffffff',
    infoColor: '#e6eefb',
    joinColor: '#eef4ff',
    font: 'Palatino Linotype',
    titleFont: 'Palatino Linotype',
    titleSize: 3.4,
    panelOpacity: 0.55,
    radius: 0.6,
    bgBlur: 0.35,
    bgDim: 0.7,
    infoMax: 30, // altura máxima do painel de descrição (% da largura da tela)
  };
  const DEFAULT_LAYOUT = {
    logo: { x: 11, y: 10 },
    title: { x: 50, y: 12 },
    info: { x: 25, y: 58 },
    join: { x: 75, y: 58 },
  };
  const DEFAULT_SHOW = { logo: true, title: true, info: true };
  // Cores que o jogador pode escolher (as mesmas do servidor)
  const PLAYER_COLORS = ['#e24b4b', '#f08a24', '#f2c94c', '#4cc76a', '#2fb5c9', '#4c7df0', '#9b6cf0', '#e05cb5'];
  const LABELS = { logo: 'Logo', title: 'Título', info: 'Descrição', join: 'Entrada' };
  const SAMPLE_CHARACTERS = [
    { id: 'ex1', name: 'Aldric', subtitle: 'Guerreiro · nível 3' },
    { id: 'ex2', name: 'Lyra', subtitle: 'Maga · nível 3' },
    { id: 'ex3', name: 'Thorne', subtitle: 'Ladino · nível 2' },
  ];

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hexToRgb = (hex) => {
    const n = parseInt(String(hex).slice(1), 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  };
  const cssUrl = (u) => `url("${String(u).replace(/"/g, '%22')}")`;
  const family = (f) => (f === CUSTOM_FONT ? `'${CUSTOM_FAMILY}', Georgia, serif` : `'${f}', Georgia, serif`);
  const avatar = (ch) => `<span class="pp-avatar">${ch.icon || esc((ch.name || '?').trim().charAt(0).toUpperCase())}</span>`;

  // Fonte enviada pelo mestre (arquivo .ttf/.otf/.woff/.woff2)
  let customFace = null;
  function loadCustomFont(src) {
    if (customFace) document.fonts.delete(customFace);
    customFace = null;
    if (!src) return Promise.resolve();
    const face = new FontFace(CUSTOM_FAMILY, cssUrl(src));
    return face.load().then((f) => {
      document.fonts.add(f);
      customFace = f;
    });
  }

  // Descrição montada em blocos: subtítulo, texto e imagem
  function renderBlocks(blocks, editable) {
    const list = (blocks || []).filter((b) => (b.type === 'image' ? b.src : String(b.text || '').trim()));
    if (!list.length) return editable ? '<div class="pp-blocks"><p class="pp-b-text pp-placeholder">A descrição da campanha aparece aqui.</p></div>' : '';
    return `<div class="pp-blocks">${list.map((b) => {
      if (b.type === 'heading') return `<h3 class="pp-b-heading">${esc(b.text)}</h3>`;
      if (b.type === 'image') return `<figure class="pp-b-image"><img src="${esc(b.src)}" alt="" draggable="false" />${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`;
      return `<p class="pp-b-text">${esc(b.text)}</p>`;
    }).join('')}</div>`;
  }

  /**
   * opts:
   *  assetBase      pasta dos assets (ex.: '/assets/base' ou '../../assets/base')
   *  campaign       { name, system, blocks }
   *  coverUrl       foto da campanha (opcional)
   *  backgroundUrl  fundo personalizado (opcional; sem ele usa o padrão)
   *  theme, layout, show   configuração da página
   *  characters     personagens criados pelo mestre
   *  hasPassword    mostra o campo de senha
   *  editable       prévia: arrastar componentes, campos desativados
   *  listOpen       prévia: mostra a lista de personagens aberta
   *  grid           prévia: mostra a grade e encaixa nela
   *  selected       prévia: componente selecionado ('logo' | 'title' | 'info' | 'join')
   *  onSelect(key)  prévia: chamado ao clicar num componente
   *  onLayoutChange(layout)  chamado ao soltar um componente
   */
  function render(root, opts) {
    const theme = { ...DEFAULT_THEME, ...(opts.theme || {}) };
    const layout = JSON.parse(JSON.stringify({ ...DEFAULT_LAYOUT, ...(opts.layout || {}) }));
    const show = { ...DEFAULT_SHOW, ...(opts.show || {}) };
    const c = opts.campaign || {};
    const chars = opts.characters && opts.characters.length ? opts.characters : opts.editable ? SAMPLE_CHARACTERS : [];
    const bg = opts.backgroundUrl || `${opts.assetBase}/fire-dungeon-background.jpg`;

    root.classList.add('pp');
    root.classList.toggle('pp-editable', !!opts.editable);
    const vars = {
      '--pp-accent': theme.accent,
      '--pp-accent-rgb': hexToRgb(theme.accent),
      '--pp-title-color': theme.titleColor,
      '--pp-info-color': theme.infoColor,
      '--pp-join-color': theme.joinColor,
      '--pp-panel-rgb': hexToRgb(theme.panel),
      '--pp-font': family(theme.font),
      '--pp-title-font': family(theme.titleFont),
      '--pp-title-size': `calc(var(--u) * ${theme.titleSize * 1.1})`,
      '--pp-alpha': theme.panelOpacity,
      '--pp-radius': `calc(var(--u) * ${theme.radius * 1.1})`,
      '--pp-bg-blur': `calc(var(--u) * ${theme.bgBlur * 1.1})`,
      '--pp-bg-dim': theme.bgDim,
      '--pp-info-max': `calc(var(--u) * ${theme.infoMax * 1.1})`,
    };
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);

    const dis = opts.editable ? 'disabled tabindex="-1"' : '';
    const charItem = (ch) => `
      <button type="button" class="pp-char" role="option" data-char="${esc(ch.id)}" ${dis}>
        ${avatar(ch)}
        <span class="pp-char-name">${esc(ch.name)}<small>${esc(ch.subtitle || '')}</small></span>
      </button>`;

    root.innerHTML = `
      <div class="pp-bg" style="${esc('background-image:' + cssUrl(bg))}"></div>
      <div class="pp-shade"></div>
      <div class="pp-stage">
      ${opts.editable && opts.grid ? '<div class="pp-grid"></div>' : ''}
      <div class="pp-guides"></div>

      ${show.logo ? `<img class="pp-comp pp-logo" data-key="logo" src="${esc(opts.assetBase)}/main-menu-logo.png" alt="Hidro Virtual Tabletop" draggable="false" />` : ''}

      ${show.title ? `<h1 class="pp-comp pp-title" data-key="title">${esc(c.name || 'Nome da campanha')}</h1>` : ''}

      ${show.info ? `
      <section class="pp-comp pp-panel pp-info" data-key="info">
        <div class="pp-info-scroll">
          ${opts.coverUrl ? `<div class="pp-cover" style="${esc('background-image:' + cssUrl(opts.coverUrl))}"></div>` : ''}
          ${c.system ? `<div class="pp-system">${esc(c.system)}</div>` : ''}
          ${renderBlocks(c.blocks, opts.editable)}
        </div>
      </section>` : ''}

      <section class="pp-comp pp-panel pp-join" data-key="join">
        <h2>Entrar na mesa</h2>
        <p class="pp-hint">O personagem e a sua cor você escolhe logo depois de entrar.</p>
        <label class="pp-field">Seu nome <input class="pp-name" type="text" maxlength="24" placeholder="Como você quer ser chamado" autocomplete="nickname" ${dis} /></label>
        ${opts.hasPassword || opts.editable ? `<label class="pp-field">Senha da mesa <input class="pp-pass" type="password" ${dis} /></label>` : ''}
        <p class="pp-error" hidden></p>
        <button type="button" class="pp-enter" ${dis}>Entrar</button>
      </section>
      </div>`;

    const comps = [...root.querySelectorAll('.pp-comp')];
    const place = (el) => {
      const p = layout[el.dataset.key];
      el.style.left = p.x + '%';
      el.style.top = p.y + '%';
    };
    comps.forEach(place);

    fitTitle(root);
    if (opts.editable) enableDrag(root, comps, layout, place, opts);
    return { layout };
  }

  // Título grande: se o nome não couber na largura (fontes largas ou nomes longos),
  // diminui a fonte até caber. Refaz quando a tela muda de tamanho ou a fonte carrega.
  function fitTitle(root) {
    const t = root.querySelector('.pp-title');
    if (!t) return;
    const run = () => {
      if (!t.isConnected) return;
      let k = 1;
      t.style.setProperty('--pp-title-fit', 1);
      while (k > 0.4 && t.scrollWidth > t.clientWidth + 1) {
        k -= 0.04;
        t.style.setProperty('--pp-title-fit', k.toFixed(2));
      }
    };
    run();
    if (document.fonts) document.fonts.ready.then(run);
    if (!root._fitObs) {
      root._fitObs = new ResizeObserver(() => { const f = root._fitTitle; if (f) f(); });
      root._fitObs.observe(root);
    }
    root._fitTitle = run;
  }

  // Botão que abre a lista de personagens; o escolhido fica em pick.dataset.char
  function wirePicker(root) {
    const picker = root.querySelector('.pp-picker');
    const pick = root.querySelector('.pp-pick');
    const list = root.querySelector('.pp-list');
    const setOpen = (open) => {
      list.hidden = !open;
      pick.setAttribute('aria-expanded', String(open));
    };
    pick.addEventListener('click', () => setOpen(list.hidden));
    list.querySelectorAll('.pp-char').forEach((b) => b.addEventListener('click', () => select(root, b.dataset.char)));
    root.querySelectorAll('.pp-color').forEach((b) => b.addEventListener('click', () => selectColor(root, b.dataset.color)));
    document.addEventListener('click', (e) => { if (!picker.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  }

  // Marca um personagem como escolhido (id '' = espectador). Retorna false se não existir.
  function select(root, id) {
    const item = root.querySelector(`.pp-list .pp-char[data-char="${CSS.escape(String(id))}"]`);
    if (!item) return false;
    const pick = root.querySelector('.pp-pick');
    root.querySelectorAll('.pp-list .pp-char').forEach((x) => x.classList.toggle('sel', x === item));
    pick.dataset.char = item.dataset.char;
    pick.classList.add('chosen');
    pick.querySelector('.pp-avatar').outerHTML = item.querySelector('.pp-avatar').outerHTML;
    pick.querySelector('.pp-char-name').outerHTML = item.querySelector('.pp-char-name').outerHTML;
    root.querySelector('.pp-list').hidden = true;
    pick.setAttribute('aria-expanded', 'false');
    return true;
  }

  // Palco 16:9 onde ficam os componentes (posições em % dele, não da janela)
  const stageOf = (root) => root.querySelector('.pp-stage') || root;

  // Tamanho de cada componente em % da tela (metade da largura/altura),
  // usado para alinhar pelas bordas e não deixar sair da tela.
  function measure(root) {
    const r = stageOf(root).getBoundingClientRect();
    const out = {};
    root.querySelectorAll('.pp-comp').forEach((el) => {
      const b = el.getBoundingClientRect();
      out[el.dataset.key] = { hw: (b.width / r.width) * 50, hh: (b.height / r.height) * 50 };
    });
    return out;
  }

  const SNAP = 0.9; // distância (em %) para grudar numa guia
  const GRID = 2.5; // passo da grade (em %)
  const round = (n) => Math.round(n * 10) / 10;

  // Marca a cor escolhida; fica em root.dataset.color
  function selectColor(root, color) {
    const btn = root.querySelector(`.pp-color[data-color="${color}"]`) || root.querySelector('.pp-color');
    if (!btn) return;
    root.querySelectorAll('.pp-color').forEach((b) => b.classList.toggle('sel', b === btn));
    root.dataset.color = btn.dataset.color;
  }

  function enableDrag(root, comps, layout, place, opts) {
    const guides = root.querySelector('.pp-guides');
    const draw = (xs, ys) => {
      guides.innerHTML =
        xs.map((x) => `<i class="pp-gx" style="left:${x}%"></i>`).join('') +
        ys.map((y) => `<i class="pp-gy" style="top:${y}%"></i>`).join('');
    };

    comps.forEach((el) => {
      const key = el.dataset.key;
      el.setAttribute('data-label', LABELS[key]);
      el.classList.toggle('selected', opts.selected === key);

      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        comps.forEach((c) => c.classList.toggle('selected', c === el));
        if (opts.onSelect) opts.onSelect(key);
        el.setPointerCapture(e.pointerId);
        el.classList.add('dragging');

        const size = measure(root);
        const me = size[key];
        // linhas onde dá para grudar: centro e margens da tela + bordas/centro dos outros
        const tx = [50, 3, 97];
        const ty = [50, 3, 97];
        comps.forEach((o) => {
          if (o === el) return;
          const k = o.dataset.key, p = layout[k], s = size[k];
          tx.push(p.x - s.hw, p.x, p.x + s.hw);
          ty.push(p.y - s.hh, p.y, p.y + s.hh);
        });
        // procura a guia mais próxima de alguma borda/centro do componente
        const snap = (v, half, targets) => {
          let best = null;
          for (const off of [-half, 0, half]) {
            for (const t of targets) {
              const d = Math.abs(v + off - t);
              if (d < SNAP && (!best || d < best.d)) best = { d, v: t - off, line: t };
            }
          }
          return best;
        };

        const r = stageOf(root).getBoundingClientRect();
        const start = { px: e.clientX, py: e.clientY, ...layout[key] };
        let moved = false;

        const move = (ev) => {
          moved = true;
          let x = start.x + ((ev.clientX - start.px) / r.width) * 100;
          let y = start.y + ((ev.clientY - start.py) / r.height) * 100;
          const lx = [], ly = [];
          if (opts.grid) {
            x = Math.round(x / GRID) * GRID;
            y = Math.round(y / GRID) * GRID;
          } else if (!ev.altKey) { // segure Alt para mover livre
            const sx = snap(x, me.hw, tx);
            const sy = snap(y, me.hh, ty);
            if (sx) { x = sx.v; lx.push(sx.line); }
            if (sy) { y = sy.v; ly.push(sy.line); }
          }
          x = Math.min(100 - me.hw, Math.max(me.hw, x));
          y = Math.min(100 - me.hh, Math.max(me.hh, y));
          draw(lx, ly);
          layout[key] = { x: round(x), y: round(y) };
          place(el);
        };
        const up = () => {
          el.classList.remove('dragging');
          draw([], []);
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          if (moved && opts.onLayoutChange) opts.onLayoutChange(JSON.parse(JSON.stringify(layout)));
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      });
    });
  }

  /**
   * Tela de carregamento: fundo padrão, logo no meio, barra laranja
   * com o d20 girando na ponta. Retorna { el, set(0..1, texto), done() }.
   */
  function loading(root, assetBase) {
    const el = document.createElement('div');
    el.className = 'ld';
    el.innerHTML = `
      <div class="ld-bg" style="${esc('background-image:' + cssUrl(assetBase + '/fire-dungeon-background.jpg'))}"></div>
      <img class="ld-logo" src="${esc(assetBase)}/main-menu-logo.png" alt="Hidro Virtual Tabletop" />
      <div class="ld-track">
        <div class="ld-fill"></div>
        <img class="ld-d20" src="${esc(assetBase)}/d20.png" alt="" />
      </div>
      <div class="ld-text">Carregando…</div>`;
    root.appendChild(el);
    const fill = el.querySelector('.ld-fill');
    const d20 = el.querySelector('.ld-d20');
    const text = el.querySelector('.ld-text');
    let shown = 0;
    const set = (p, label) => {
      shown = Math.max(shown, Math.min(1, p));
      fill.style.width = shown * 100 + '%';
      d20.style.left = shown * 100 + '%';
      if (label) text.textContent = label;
    };
    set(0);
    return {
      el,
      set,
      done() {
        set(1);
        return new Promise((resolve) => {
          setTimeout(() => {
            el.classList.add('ld-out');
            setTimeout(() => { el.remove(); resolve(); }, 450);
          }, 350);
        });
      },
    };
  }

  window.HidroPlayerPage = { render, loading, select, selectColor, PLAYER_COLORS, measure, loadCustomFont, LABELS, CUSTOM_FONT, DEFAULT_THEME, DEFAULT_LAYOUT, DEFAULT_SHOW };
})();
