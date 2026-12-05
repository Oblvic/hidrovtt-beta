// Mapa da cena: fundo, camadas de imagem (mapa base e sobreposições), grade, zoom, arrastar,
// régua e marcação (ping). Usado na mesa do mestre (frontend/table) e na dos jogadores (frontend/game).
//
//   const map = HidroMap.create(elemento, {
//     onPing(x, y) {}, onZoom(z) {}, insets: () => ({ left, right, top, bottom }),
//     assetUrl: (arquivo) => url,      // de onde vêm as imagens das camadas
//     gm: true,                        // mestre: vê camadas "só mestre" e as áreas de gatilho
//     onLayerChange(layer, final) {},  // edição: camada movida/girada/redimensionada
//     onLayerSelect(id) {},            // edição: camada clicada (ou null)
//     onTriggerDraw(rect) {},          // edição: área de gatilho desenhada
//     onTriggerClick(layerId) {},      // clique na etiqueta de um gatilho
//     canMoveToken(token) {},          // pode arrastar este token?
//     onTokenMove(token) {},           // token solto numa nova posição
//     tokenColor(token) {},            // cor do token (ex.: a cor do jogador dono)
//   });
//   map.setScene(cena); map.setTool('select' | 'pan' | 'ruler' | 'ping' | 'layer' | 'trigger'); map.fit();
//   map.select(idDaCamada); map.previewGrid(true/false); map.showPing(x, y, cor, nome);
//
// Coordenadas do mapa = pixels da cena (colunas × tamanho do quadrado).
(function () {
  const MIN_Z = 0.05;
  const MAX_Z = 6;
  const svgNS = 'http://www.w3.org/2000/svg';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function hexToRgba(hex, a) {
    const n = parseInt(String(hex).slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  function create(root, opts = {}) {
    root.classList.add('hm');
    if (opts.gm) root.classList.add('hm-gm');
    root.innerHTML = `
      <div class="hm-world">
        <div class="hm-layers"></div>
        <div class="hm-grid"></div>
        <div class="hm-triggers"></div>
        <div class="hm-tokens"></div>
        <div class="hm-sel" hidden><i class="hm-h nw" data-h="nw"></i><i class="hm-h ne" data-h="ne"></i><i class="hm-h sw" data-h="sw"></i><i class="hm-h se" data-h="se"></i><i class="hm-rot" data-h="rot"></i></div>
        <svg class="hm-overlay"></svg>
        <div class="hm-pings"></div>
      </div>
      <div class="hm-empty" hidden>Nenhuma cena</div>`;
    const world = root.querySelector('.hm-world');
    const layersEl = root.querySelector('.hm-layers');
    const grid = root.querySelector('.hm-grid');
    const triggersEl = root.querySelector('.hm-triggers');
    const tokensEl = root.querySelector('.hm-tokens');
    const sel = root.querySelector('.hm-sel');
    const overlay = root.querySelector('.hm-overlay');
    const pings = root.querySelector('.hm-pings');
    const assetUrl = opts.assetUrl || ((f) => f);

    let scene = null;
    let tool = 'select';
    let z = 1, tx = 0, ty = 0;
    let fitted = false;
    let spaceDown = false;
    let selected = null;     // id da camada selecionada (edição)
    let gridPreview = false; // grade visível enquanto se mexe nela

    let gridLine = 'transparent';
    // a linha da grade engrossa quando o zoom diminui, para continuar visível (1px na tela)
    const drawGrid = () => {
      const lw = Math.max(1, 1 / z).toFixed(2);
      const line = gridPreview && scene ? hexToRgba(scene.gridColor, Math.max(0.55, scene.gridOpacity)) : gridLine;
      grid.style.backgroundImage = `linear-gradient(to right, ${line} ${lw}px, transparent ${lw}px), linear-gradient(to bottom, ${line} ${lw}px, transparent ${lw}px)`;
      grid.hidden = !scene || !(scene.grid || gridPreview);
      grid.classList.toggle('preview', gridPreview);
    };
    const apply = () => {
      world.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`;
      drawGrid();
      root.style.setProperty('--hm-z', z);
      if (opts.onZoom) opts.onZoom(z);
    };
    const toWorld = (cx, cy) => {
      const r = root.getBoundingClientRect();
      return { x: (cx - r.left - tx) / z, y: (cy - r.top - ty) / z };
    };
    const layerOf = (id) => scene && (scene.layers || []).find((l) => l.id === id);

    /* ---------- camadas ---------- */
    // Cada camada fica num "envelope" do tamanho da cena; o envelope recorta a área do gatilho.
    function renderLayers() {
      const list = (scene && scene.layers) || [];
      const keep = new Set(list.map((l) => l.id));
      [...layersEl.children].forEach((el) => { if (!keep.has(el.dataset.id)) el.remove(); });
      list.forEach((l, i) => {
        let wrap = layersEl.querySelector(`[data-id="${CSS.escape(l.id)}"]`);
        if (!wrap) {
          wrap = document.createElement('div');
          wrap.className = 'hm-lw';
          wrap.dataset.id = l.id;
          wrap.innerHTML = '<img class="hm-layer" alt="" draggable="false" />';
        }
        layersEl.appendChild(wrap); // mantém a ordem (de baixo para cima)
        const img = wrap.firstChild;
        const src = assetUrl(l.asset);
        if (img.getAttribute('src') !== src) img.setAttribute('src', src);
        Object.assign(img.style, {
          left: l.x - l.w / 2 + 'px', top: l.y - l.h / 2 + 'px', width: l.w + 'px', height: l.h + 'px',
          transform: `rotate(${l.rot}deg)${l.flipX ? ' scaleX(-1)' : ''}`,
          opacity: l.opacity,
        });
        const t = l.trigger;
        // mestre: camada de gatilho fica esmaecida até algum token entrar na área
        const on = !t || (t.active && (!opts.gm || tokensIn(t)));
        const off = !on || l.hidden;
        wrap.classList.toggle('off', !!off);
        wrap.classList.toggle('gm-only', !!l.gmOnly);
        wrap.classList.toggle('locked', !!l.locked);
        wrap.style.zIndex = i;
        wrap.style.clipPath = t && t.clip && t.active ? `inset(${t.y}px ${Math.max(0, scene.cols * scene.cell - t.x - t.w)}px ${Math.max(0, scene.rows * scene.cell - t.y - t.h)}px ${t.x}px)` : '';
      });
      renderTriggers();
      renderTokens();
      renderSel();
    }
    const tokensIn = (a) => ((scene && scene.tokens) || []).some((k) => k.x >= a.x && k.x <= a.x + a.w && k.y >= a.y && k.y <= a.y + a.h);

    /* ---------- tokens ---------- */
    function renderTokens() {
      const list = (scene && scene.tokens) || [];
      const keep = new Set(list.map((t) => t.id));
      [...tokensEl.children].forEach((el) => { if (!keep.has(el.dataset.id)) el.remove(); });
      list.forEach((t) => {
        let el = tokensEl.querySelector(`[data-id="${CSS.escape(t.id)}"]`);
        if (!el) {
          el = document.createElement('div');
          el.className = 'hm-tok';
          el.dataset.id = t.id;
          el.innerHTML = '<b></b><span></span>';
          tokensEl.appendChild(el);
        }
        const size = (t.size || 1) * scene.cell;
        const color = (opts.tokenColor && opts.tokenColor(t)) || t.color || '#8b97ab';
        Object.assign(el.style, { left: t.x - size / 2 + 'px', top: t.y - size / 2 + 'px', width: size + 'px', height: size + 'px', fontSize: size * 0.42 + 'px' });
        el.style.setProperty('--c', color);
        el.firstChild.textContent = (t.name.trim()[0] || '?').toUpperCase();
        el.lastChild.textContent = t.name;
        el.classList.toggle('mine', !!(opts.canMoveToken && opts.canMoveToken(t)));
      });
    }
    function renderTriggers() {
      if (!opts.gm || !scene) { triggersEl.innerHTML = ''; return; }
      triggersEl.innerHTML = (scene.layers || []).filter((l) => l.trigger).map((l) => {
        const t = l.trigger;
        return `<div class="hm-trig${t.active ? ' on' : ''}${l.id === selected ? ' sel' : ''}" data-id="${esc(l.id)}" style="left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px">
          <button class="hm-trig-tag" data-id="${esc(l.id)}" title="Clique para ${t.active ? 'desligar' : 'ligar'}">${t.active ? '●' : '○'} ${esc(l.name)}</button></div>`;
      }).join('');
      triggersEl.querySelectorAll('.hm-trig-tag').forEach((b) => {
        b.addEventListener('pointerdown', (e) => e.stopPropagation());
        b.addEventListener('click', () => opts.onTriggerClick && opts.onTriggerClick(b.dataset.id));
      });
    }
    // Moldura de seleção com alças (gira junto com a camada)
    function renderSel() {
      const l = layerOf(selected);
      const show = !!l && (tool === 'layer' || tool === 'trigger');
      sel.hidden = !show;
      if (!show) return;
      Object.assign(sel.style, {
        left: l.x - l.w / 2 + 'px', top: l.y - l.h / 2 + 'px', width: l.w + 'px', height: l.h + 'px',
        transform: `rotate(${l.rot}deg)`,
      });
      sel.classList.toggle('locked', !!l.locked);
      sel.classList.toggle('no-handles', tool !== 'layer');
    }

    function setScene(sc) {
      const sameSize = scene && sc && scene.id === sc.id && scene.cols === sc.cols && scene.rows === sc.rows && scene.cell === sc.cell;
      scene = sc;
      root.querySelector('.hm-empty').hidden = !!sc;
      world.hidden = !sc;
      if (!sc) { layersEl.innerHTML = ''; triggersEl.innerHTML = ''; tokensEl.innerHTML = ''; sel.hidden = true; return; }
      const w = sc.cols * sc.cell;
      const h = sc.rows * sc.cell;
      world.style.width = w + 'px';
      world.style.height = h + 'px';
      world.style.background = sc.bg;
      overlay.setAttribute('width', w);
      overlay.setAttribute('height', h);
      gridLine = hexToRgba(sc.gridColor, sc.gridOpacity);
      grid.style.backgroundSize = `${sc.cell}px ${sc.cell}px`;
      grid.style.backgroundPosition = `${sc.gridOffX || 0}px ${sc.gridOffY || 0}px`;
      drawGrid();
      renderLayers();
      if (!sameSize || !fitted) fit();
    }

    function fit() {
      if (!scene) return;
      const r = root.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const w = scene.cols * scene.cell, h = scene.rows * scene.cell;
      // área livre = tela menos os painéis que ficam por cima do mapa
      const ins = { left: 0, right: 0, top: 0, bottom: 0, ...(typeof opts.insets === 'function' ? opts.insets() : opts.insets) };
      const aw = Math.max(100, r.width - ins.left - ins.right);
      const ah = Math.max(100, r.height - ins.top - ins.bottom);
      z = Math.min(MAX_Z, Math.max(MIN_Z, Math.min(aw / w, ah / h) * 0.92));
      tx = ins.left + (aw - w * z) / 2;
      ty = ins.top + (ah - h * z) / 2;
      fitted = true;
      apply();
    }

    function zoomAt(factor, cx, cy) {
      const r = root.getBoundingClientRect();
      const px = cx == null ? r.width / 2 : cx - r.left;
      const py = cy == null ? r.height / 2 : cy - r.top;
      const nz = Math.min(MAX_Z, Math.max(MIN_Z, z * factor));
      tx = px - ((px - tx) * nz) / z;
      ty = py - ((py - ty) * nz) / z;
      z = nz;
      apply();
    }

    function setTool(t) {
      tool = t;
      root.dataset.tool = t;
      renderSel();
    }

    // Pulso na cor de quem marcou; o tamanho não depende do zoom
    function showPing(x, y, color = '#5ab4ff', name = '') {
      const el = document.createElement('div');
      el.className = 'hm-ping';
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.setProperty('--c', color);
      el.innerHTML = `<i></i><i></i>${name ? `<span>${esc(name)}</span>` : ''}`;
      pings.appendChild(el);
      setTimeout(() => el.remove(), 1800);
    }

    /* ---------- régua ---------- */
    let ruler = null;
    const mk = (tag, attrs) => { const e = document.createElementNS(svgNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); overlay.appendChild(e); return e; };
    function drawRuler(a, b) {
      overlay.innerHTML = '';
      if (!a || !b || !scene) return;
      const c = scene.cell;
      // distância em quadrados (regra de grade: diagonal conta como 1)
      const cells = Math.max(Math.abs(Math.round(b.x / c - a.x / c)), Math.abs(Math.round(b.y / c - a.y / c)));
      const sw = 3 / z;
      mk('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#000', 'stroke-opacity': 0.5, 'stroke-width': sw * 2.2, 'stroke-linecap': 'round' });
      mk('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#ffd25a', 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-dasharray': `${10 / z} ${6 / z}` });
      mk('circle', { cx: a.x, cy: a.y, r: 5 / z, fill: '#ffd25a' });
      mk('circle', { cx: b.x, cy: b.y, r: 5 / z, fill: '#ffd25a' });
      const dist = scene.gridDist ? ` · ${String(Math.round(cells * scene.gridDist * 100) / 100).replace('.', ',')} ${scene.gridUnit || ''}` : '';
      const label = `${cells} ${cells === 1 ? 'quadrado' : 'quadrados'}${dist}`;
      const fs = 15 / z;
      mk('rect', { x: b.x + 10 / z, y: b.y - fs * 1.9, rx: 4 / z, height: fs * 1.6, width: label.length * fs * 0.56 + 14 / z, fill: 'rgba(8,16,32,.9)', stroke: '#ffd25a', 'stroke-width': 1 / z });
      mk('text', { x: b.x + 17 / z, y: b.y - fs * 0.75, fill: '#fff', 'font-size': fs, 'font-family': 'Segoe UI, sans-serif' }).textContent = label;
    }
    // retângulo do gatilho sendo desenhado
    function drawRect(a, b) {
      overlay.innerHTML = '';
      if (!a || !b) return;
      mk('rect', { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y),
        fill: 'rgba(255, 196, 64, 0.12)', stroke: '#ffc440', 'stroke-width': 2 / z, 'stroke-dasharray': `${8 / z} ${5 / z}` });
    }

    /* ---------- mouse ---------- */
    let drag = null;
    const snapCell = (v, off) => { const c = scene.cell / 2; return Math.round((v - off) / c) * c + off; };
    // o ponto cai dentro da camada (considerando a rotação)?
    function hitLayer(l, p) {
      const a = (-l.rot * Math.PI) / 180;
      const dx = p.x - l.x, dy = p.y - l.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      return Math.abs(lx) <= l.w / 2 && Math.abs(ly) <= l.h / 2;
    }
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    root.addEventListener('pointerdown', (e) => {
      if (!scene) return;
      const panning = e.button === 1 || e.button === 2 || (e.button === 0 && (tool === 'pan' || spaceDown));
      const p = toWorld(e.clientX, e.clientY);
      const tokEl = e.button === 0 && !spaceDown && (tool === 'select' || tool === 'layer') && e.target.closest('.hm-tok');
      const tok = tokEl && (scene.tokens || []).find((k) => k.id === tokEl.dataset.id);
      if (tok && opts.canMoveToken && opts.canMoveToken(tok)) {
        drag = { type: 'token', t: tok, dx: p.x - tok.x, dy: p.y - tok.y, el: tokEl };
        tokEl.classList.add('dragging');
      } else if (panning) {
        drag = { type: 'pan', x: e.clientX, y: e.clientY, tx, ty };
      } else if (e.button === 0 && (tool === 'ping' || e.altKey) && tool !== 'layer' && tool !== 'trigger') {
        showPing(p.x, p.y, opts.pingColor ? opts.pingColor() : undefined);
        if (opts.onPing) opts.onPing(p.x, p.y);
        return;
      } else if (e.button === 0 && tool === 'ruler') {
        ruler = { a: p, b: p };
        drag = { type: 'ruler' };
      } else if (e.button === 0 && tool === 'trigger') {
        drag = { type: 'rect', a: p, b: p };
      } else if (e.button === 0 && tool === 'layer') {
        const h = e.target.closest('[data-h]');
        const l = layerOf(selected);
        if (h && l && !l.locked) {
          drag = { type: h.dataset.h === 'rot' ? 'rot' : 'scale', l, start: { ...l }, p0: p };
        } else {
          // camada de cima que está sob o mouse
          const hit = [...(scene.layers || [])].reverse().find((ly) => !ly.hidden && hitLayer(ly, p));
          selected = hit ? hit.id : null;
          if (opts.onLayerSelect) opts.onLayerSelect(selected);
          renderLayers();
          if (hit && !hit.locked) drag = { type: 'move', l: hit, start: { ...hit }, p0: p };
          else drag = { type: 'pan', x: e.clientX, y: e.clientY, tx, ty };
        }
      } else return;
      root.setPointerCapture(e.pointerId);
      root.classList.add('hm-dragging');
    });
    root.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = toWorld(e.clientX, e.clientY);
      if (drag.type === 'pan') {
        tx = drag.tx + (e.clientX - drag.x);
        ty = drag.ty + (e.clientY - drag.y);
        apply();
      } else if (drag.type === 'ruler') {
        ruler.b = p;
        drawRuler(ruler.a, ruler.b);
      } else if (drag.type === 'rect') {
        drag.b = p;
        drawRect(drag.a, drag.b);
      } else if (drag.type === 'token') {
        const t = drag.t;
        let x = p.x - drag.dx, y = p.y - drag.dy;
        if (!e.shiftKey) { // encaixa no centro do quadrado (Shift = livre)
          const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0;
          const even = Math.round(t.size || 1) % 2 === 0;
          x = even ? Math.round((x - ox) / c) * c + ox : Math.floor((x - ox) / c) * c + c / 2 + ox;
          y = even ? Math.round((y - oy) / c) * c + oy : Math.floor((y - oy) / c) * c + c / 2 + oy;
        }
        t.x = Math.round(x); t.y = Math.round(y);
        drag.moved = true;
        renderTokens();
      } else if (drag.type === 'move') {
        const l = drag.l, s = drag.start;
        l.x = s.x + (p.x - drag.p0.x);
        l.y = s.y + (p.y - drag.p0.y);
        if (e.shiftKey) { l.x = snapCell(l.x, scene.gridOffX || 0); l.y = snapCell(l.y, scene.gridOffY || 0); } // Shift: encaixa na grade
        l.x = Math.round(l.x); l.y = Math.round(l.y);
        drag.moved = true;
        renderLayers(); if (opts.onLayerChange) opts.onLayerChange(l, false);
      } else if (drag.type === 'scale') {
        const l = drag.l, s = drag.start;
        const a = (-s.rot * Math.PI) / 180;
        const dx = p.x - s.x, dy = p.y - s.y;
        const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
        if (e.altKey) { // Alt: estica livre
          l.w = Math.max(8, Math.abs(lx) * 2); l.h = Math.max(8, Math.abs(ly) * 2);
        } else { // mantém a proporção
          const d0 = Math.hypot(drag.p0.x - s.x, drag.p0.y - s.y) || 1;
          const k = Math.max(0.01, Math.hypot(dx, dy) / d0);
          l.w = Math.max(8, s.w * k); l.h = Math.max(8, s.h * k);
        }
        l.w = Math.round(l.w); l.h = Math.round(l.h);
        drag.moved = true;
        renderLayers(); if (opts.onLayerChange) opts.onLayerChange(l, false);
      } else if (drag.type === 'rot') {
        const l = drag.l;
        let deg = (Math.atan2(p.y - l.y, p.x - l.x) * 180) / Math.PI + 90;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15; // Shift: de 15 em 15 graus
        deg = ((Math.round(deg) + 540) % 360) - 180;
        l.rot = deg;
        drag.moved = true;
        renderLayers(); if (opts.onLayerChange) opts.onLayerChange(l, false);
      }
    });
    const end = () => {
      if (drag && drag.type === 'ruler') setTimeout(() => { if (!drag) overlay.innerHTML = ''; }, 900);
      if (drag && drag.type === 'rect') {
        overlay.innerHTML = '';
        const { a, b } = drag;
        const r = { x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)), w: Math.round(Math.abs(b.x - a.x)), h: Math.round(Math.abs(b.y - a.y)) };
        if (r.w >= 10 && r.h >= 10 && opts.onTriggerDraw) opts.onTriggerDraw(r);
      }
      if (drag && drag.l && drag.moved && opts.onLayerChange) opts.onLayerChange(drag.l, true);
      if (drag && drag.type === 'token') {
        drag.el.classList.remove('dragging');
        if (drag.moved) { renderLayers(); if (opts.onTokenMove) opts.onTokenMove(drag.t); }
      }
      drag = null;
      root.classList.remove('hm-dragging');
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY);
    }, { passive: false });

    // Espaço segurado = arrastar o mapa com qualquer ferramenta
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { spaceDown = true; root.classList.add('hm-space'); e.preventDefault(); }
    });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; root.classList.remove('hm-space'); } });
    new ResizeObserver(() => { if (!fitted) fit(); }).observe(root);

    setTool('select');
    return {
      setScene, setTool, fit, showPing,
      zoomBy: (f) => zoomAt(f),
      select(id) { selected = id; renderLayers(); },
      previewGrid(on) { gridPreview = !!on; drawGrid(); },
      refresh: renderLayers,
      // posição de um token vinda de fora (outro jogador / mestre)
      moveToken(id, x, y) {
        const t = scene && (scene.tokens || []).find((k) => k.id === id);
        if (!t || (drag && drag.t === t)) return;
        t.x = x; t.y = y;
        renderLayers();
      },
      get zoom() { return z; },
      get tool() { return tool; },
    };
  }

  window.HidroMap = { create };
})();
