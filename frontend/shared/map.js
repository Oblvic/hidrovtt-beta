// Mapa da cena: fundo, camadas de imagem (mapa base e sobreposições), grade, objetos, tokens,
// paredes/portas, névoa de guerra, sons, zoom, arrastar, régua e marcação (ping).
// Usado na mesa do mestre (frontend/table) e na dos jogadores (frontend/game).
// Precisa de shared/vision.js carregado antes.
//
//   const map = HidroMap.create(elemento, {
//     onPing(x, y) {}, onZoom(z) {}, insets: () => ({ left, right, top, bottom }),
//     assetUrl: (arquivo) => url,      // de onde vêm as imagens das camadas e objetos
//     gm: true,                        // mestre: vê camadas "só mestre", gatilhos, sons e portas secretas
//     onLayerChange(layer, final) {},  // edição: camada movida/girada/redimensionada
//     onLayerSelect(id) {},            // edição: camada clicada (ou null)
//     onTriggerDraw(rect) {},          // edição: área de gatilho desenhada
//     onTriggerClick(layerId) {},      // clique na etiqueta de um gatilho
//     tokens: true,                    // false oculta os tokens sem alterar os dados da cena
//     canMoveToken(token) {},          // pode arrastar este token?
//     onTokenMove(token) {},           // token solto numa nova posição
//     onTokenMenu(token, cx, cy) {},   // botão direito num token
//     onBlocked(token) {},             // o token bateu numa parede
//     passWalls(evento) {},            // true = este arrasto ignora as paredes (mestre com Ctrl)
//     tokenColor(token) {},            // cor do token (ex.: a cor do jogador dono)
//     viewer() {},                     // quem olha: { gm: true } ou { owns(token) } (névoa)
//     onObjectChange(obj, final) {}, onObjectSelect(id) {},   // objetos (mestre, ferramenta Selecionar)
//     onWallsChange(wall, final) {}, onWallSelect(id) {},     // paredes: wall/translucent/temp (arrastar), wallsel (editar)
//     onOpeningPlace(wall, ligouNaParede) {},                 // ferramentas door/window: clique num quadrado (R gira)
//     onDoorClick(door) {},            // clique no ícone de uma porta
//     onSoundChange(som) {}, onSoundClick(som) {},            // sons (mestre)
//     onFogRect(rect, revelar) {},     // ferramentas fogshow / foghide
//     onLightPlace(x, y) {}, lightPreview() {},               // ferramenta light: clique coloca uma luz
//     onLightClick(luz) {}, onLightChange(luz) {},            // ícone da luz (mestre): clique liga/desliga, arrastar move
//     onAreaDraw(rect) {}, onAreaSelect(id) {},               // áreas de gatilho: ferramenta trigarea / clique na área (mestre)
//     onPickPoint(x, y) {},                                   // ferramenta pickpoint: escolher um ponto (ex.: destino do teletransporte)
//     onMapClick(x, y) {},                                    // clique simples no mapa com Selecionar (jogador: áreas de clique)
//   });
//   map.setScene(cena); map.setTool('select' | 'pan' | 'ruler' | 'ping' | 'layer' | 'trigger'
//     | 'wall' | 'window' | 'door' | 'wallsel' | 'fogshow' | 'foghide'); map.fit();
//   map.select(idDaCamada); map.selectObject(id); map.selectWall(id); map.showWalls(true/false);
//   map.previewGrid(true/false); map.setFogPreview(true/false); map.showPing(x, y, cor, nome);
//
// Coordenadas do mapa = pixels da cena (colunas × tamanho do quadrado).
(function () {
  const MIN_Z = 0.05;
  const MAX_Z = 6;
  const FOG_MAX = 2048; // resolução máxima do desenho da névoa
  const svgNS = 'http://www.w3.org/2000/svg';
  const V = window.HidroVision;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Ícones das portas (fechada / aberta) e do som
  const DOOR_CLOSED = '<svg viewBox="0 0 24 24"><path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17"/><path d="M3 21h18"/><path d="M8 6h8v13H8z" fill="currentColor" fill-opacity=".18"/><circle cx="14.2" cy="12.5" r="1" fill="currentColor"/></svg>';
  const DOOR_OPEN = '<svg viewBox="0 0 24 24"><path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17"/><path d="M3 21h18"/><path d="M8 5l6 2.2v14L8 19z" fill="currentColor" fill-opacity=".18"/><circle cx="12.4" cy="13" r=".9" fill="currentColor"/></svg>';
  const LOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const SPEAKER = '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" fill-opacity=".2"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>';
  const SPEAKER_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" fill-opacity=".2"/><path d="M17 10l4 4M21 10l-4 4"/></svg>';
  window.HidroDoorIcons = { closed: DOOR_CLOSED, open: DOOR_OPEN, lock: LOCK, speaker: SPEAKER };

  function hexToRgba(hex, a) {
    const n = parseInt(String(hex).slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  function uid(prefix, list) {
    let n = list.length + 1;
    while (list.some((x) => x.id === `${prefix}-${n}`)) n++;
    return `${prefix}-${n}`;
  }

  function create(root, opts = {}) {
    root.classList.add('hm');
    if (opts.gm) root.classList.add('hm-gm');
    root.innerHTML = `
      <div class="hm-world">
        <div class="hm-layers"></div>
        <div class="hm-grid"></div>
        <div class="hm-objects"></div>
        <div class="hm-triggers"></div>
        <div class="hm-lights"></div>
        <svg class="hm-annot"></svg>
        <div class="hm-tokens"></div>
        <canvas class="hm-fog" hidden></canvas>
        <svg class="hm-walls" hidden></svg>
        <div class="hm-areas"></div>
        <div class="hm-marks"></div>
        <div class="hm-sel" hidden><i class="hm-h nw" data-h="nw"></i><i class="hm-h ne" data-h="ne"></i><i class="hm-h sw" data-h="sw"></i><i class="hm-h se" data-h="se"></i><i class="hm-rot" data-h="rot"></i></div>
        <svg class="hm-msel"></svg>
        <svg class="hm-overlay"></svg>
        <div class="hm-pings"></div>
      </div>
      <div class="hm-empty" hidden>Nenhuma cena</div>`;
    const world = root.querySelector('.hm-world');
    const layersEl = root.querySelector('.hm-layers');
    const grid = root.querySelector('.hm-grid');
    const objectsEl = root.querySelector('.hm-objects');
    const triggersEl = root.querySelector('.hm-triggers');
    const lightsEl = root.querySelector('.hm-lights');
    const tokensEl = root.querySelector('.hm-tokens');
    const fogEl = root.querySelector('.hm-fog');
    const wallsEl = root.querySelector('.hm-walls');
    const marksEl = root.querySelector('.hm-marks');
    const areasEl = root.querySelector('.hm-areas');
    const sel = root.querySelector('.hm-sel');
    const overlay = root.querySelector('.hm-overlay');
    const annotEl = root.querySelector('.hm-annot');
    const mselEl = root.querySelector('.hm-msel');
    const A = window.HidroAnnot;
    const pings = root.querySelector('.hm-pings');
    const assetUrl = opts.assetUrl || ((f) => f);
    const showTokens = opts.tokens !== false;

    let scene = null;
    let tool = 'select';
    let z = 1, tx = 0, ty = 0;
    let fitted = false;
    let spaceDown = false;
    let selected = null;     // id da camada selecionada (edição)
    let selObj = null;       // id do objeto selecionado (mestre)
    let selWall = null;      // id da parede selecionada
    let wallsShown = false;  // linhas das paredes visíveis (mestre editando)
    let areasShown = false;  // contorno das áreas de gatilho (mestre editando)
    let selArea = null;      // área de gatilho selecionada
    let fogPreview = false;  // mestre vendo a névoa como um jogador
    let gridPreview = false; // grade visível enquanto se mexe nela
    let hoverEdge = null;    // lado de quadrado com a prévia de porta/janela
    // desenho e moldes de área (barra de ferramentas da esquerda)
    let drawStyle = { kind: 'free', color: '#ff5a5a', width: 4, fill: false, size: 28, gmOnly: false };
    let tplStyle = { shape: 'circle', color: '#ff7a3c' };
    // seleção múltipla (mestre, ferramenta Selecionar): ids por tipo
    const MKINDS = ['objects', 'walls', 'drawings', 'templates', 'lights', 'sounds'];
    let msel = null;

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
      if (wallsShown) renderWalls(); // espessura das linhas acompanha o zoom
      if (scene) { renderAnnot(); renderMsel(); if (ruler) drawRuler(); }
      if (hoverEdge) { hoverEdge = null; overlay.innerHTML = ''; } // a prévia é redesenhada no tamanho novo
      if (opts.onZoom) opts.onZoom(z);
    };
    const toWorld = (cx, cy) => {
      const r = root.getBoundingClientRect();
      return { x: (cx - r.left - tx) / z, y: (cy - r.top - ty) / z };
    };
    const layerOf = (id) => scene && (scene.layers || []).find((l) => l.id === id);
    const objectOf = (id) => scene && (scene.objects || []).find((o) => o.id === id);
    const wallOf = (id) => scene && (scene.walls || []).find((w) => w.id === id);

    /* ---------- quem olha (névoa) ---------- */
    const fogOn = () => !!(scene && scene.fog && scene.fog.enabled);
    // o mestre vê tudo; na prévia "como jogador", vê a visão do grupo
    const viewer = () => (opts.gm ? (fogPreview ? { owns: () => false } : { gm: true }) : (opts.viewer ? opts.viewer() : { owns: () => false }));
    const asPlayer = () => !opts.gm || fogPreview;
    let views = [];
    const updateViews = () => { views = fogOn() ? V.views(scene, viewer()) : []; };
    // o jogador vê este ponto agora?
    const seen = (x, y) => !fogOn() || !asPlayer() || V.sees(views, x, y);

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
    }
    const tokensIn = (a) => ((scene && scene.tokens) || []).some((k) => k.x >= a.x && k.x <= a.x + a.w && k.y >= a.y && k.y <= a.y + a.h);

    /* ---------- objetos (imagens soltas por cima do mapa) ---------- */
    function renderObjects() {
      const list = (scene && scene.objects) || [];
      const keep = new Set(list.map((o) => o.id));
      [...objectsEl.children].forEach((el) => { if (!keep.has(el.dataset.id)) el.remove(); });
      list.forEach((o, i) => {
        let img = objectsEl.querySelector(`[data-id="${CSS.escape(o.id)}"]`);
        if (!img) {
          img = document.createElement('img');
          img.className = 'hm-obj'; img.alt = ''; img.draggable = false;
          img.dataset.id = o.id;
        }
        objectsEl.appendChild(img);
        const src = assetUrl(o.asset);
        if (img.getAttribute('src') !== src) img.setAttribute('src', src);
        Object.assign(img.style, {
          left: o.x - o.w / 2 + 'px', top: o.y - o.h / 2 + 'px', width: o.w + 'px', height: o.h + 'px',
          transform: `rotate(${o.rot}deg)`, opacity: o.opacity, zIndex: i,
        });
        img.classList.toggle('gm-only', !!o.gmOnly);
        img.classList.toggle('sel', o.id === selObj);
      });
    }

    /* ---------- tokens ---------- */
    function renderTokens() {
      const list = !showTokens ? [] : (scene && scene.tokens) || [];
      const keep = new Set(list.map((t) => t.id));
      [...tokensEl.children].forEach((el) => { if (!keep.has(el.dataset.id)) el.remove(); });
      list.forEach((t) => {
        let el = tokensEl.querySelector(`[data-id="${CSS.escape(t.id)}"]`);
        if (!el) {
          el = document.createElement('div');
          el.className = 'hm-tok';
          el.dataset.id = t.id;
          el.innerHTML = '<b></b><span></span><i class="hm-eye" hidden></i>';
          tokensEl.appendChild(el);
        }
        const size = (t.size || 1) * scene.cell;
        const color = (opts.tokenColor && opts.tokenColor(t)) || t.color || '#8b97ab';
        const at = drag && drag.type === 'token' && drag.t === t && drag.ghost ? drag.ghost : t; // arrastando: segue o mouse
        Object.assign(el.style, { left: at.x - size / 2 + 'px', top: at.y - size / 2 + 'px', width: size + 'px', height: size + 'px', fontSize: size * 0.42 + 'px' });
        el.style.setProperty('--c', color);
        el.firstChild.textContent = t.img ? '' : (t.name.trim()[0] || '?').toUpperCase();
        const bg = t.img ? `url("${assetUrl(t.img)}")` : '';
        if (el.style.backgroundImage !== bg) el.style.backgroundImage = bg;
        el.classList.toggle('img', !!t.img);
        el.children[1].textContent = t.name;
        el.children[2].hidden = !(opts.gm && t.vision && fogOn());
        const mine = !!(opts.canMoveToken && opts.canMoveToken(t));
        el.classList.toggle('mine', mine);
        // sob a névoa, o jogador só vê os tokens que estão na visão dele
        el.classList.toggle('fogged', !mine && !seen(t.x, t.y));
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

    /* ---------- paredes (linhas, só para o mestre editando) ---------- */
    // Parede = traço sólido; janela = vidro (faixa clara com moldura); porta = batente laranja (o ícone fica por cima).
    function wallSvg(w, cls, extra = '') {
      const sw = 4 / z, r = 5 / z;
      const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
      const nx = -(w.y2 - w.y1) / len, ny = (w.x2 - w.x1) / len; // normal
      const ux = (w.x2 - w.x1) / len, uy = (w.y2 - w.y1) / len;
      let body;
      if (w.kind === 'wall' || w.kind === 'translucent' || w.kind === 'temp') {
        // translúcida: traço claro com brilho; temporária: tracejado roxo (apagado depois de vista)
        const dash = w.kind === 'temp' ? ` stroke-dasharray="${12 / z} ${7 / z}"` : w.kind === 'translucent' ? ` stroke-dasharray="${2 / z} ${5 / z}"` : '';
        body = `<line class="halo" x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" stroke-width="${sw * 2.4}"/>
          ${w.kind === 'translucent' ? `<line class="glow" x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" stroke-width="${sw * 2}"/>` : ''}
          <line class="ln" x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" stroke-width="${sw}"${dash}/>`;
      } else {
        // faixa com espessura de 1/5 do quadrado (no mínimo 8px na tela), recuada das pontas
        const t = Math.max(scene.cell * 0.2, 8 / z) / 2;
        const inset = Math.min(len * 0.08, 6 / z);
        const ax = w.x1 + ux * inset, ay = w.y1 + uy * inset, bx = w.x2 - ux * inset, by = w.y2 - uy * inset;
        const quad = (k) => `${ax + nx * t * k},${ay + ny * t * k} ${bx + nx * t * k},${by + ny * t * k} ${bx - nx * t * k},${by - ny * t * k} ${ax - nx * t * k},${ay - ny * t * k}`;
        const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
        // porta: arco de abertura (dobradiça na 1ª ponta, abre para a esquerda do sentido da porta)
        const swing = w.kind === 'door'
          ? `<path class="swing" d="M ${w.x2} ${w.y2} A ${len} ${len} 0 0 1 ${w.x1 + nx * len} ${w.y1 + ny * len}" stroke-width="${1.4 / z}" stroke-dasharray="${4 / z} ${3 / z}"/>
             <line class="leaf" x1="${w.x1}" y1="${w.y1}" x2="${w.x1 + nx * len}" y2="${w.y1 + ny * len}" stroke-width="${2 / z}"/>
             <circle class="hinge" cx="${w.x1}" cy="${w.y1}" r="${3 / z}"/>`
          : '';
        body = `${swing}<line class="halo" x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" stroke-width="${sw * 2.4}"/>
          <line class="jamb" x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" stroke-width="${sw * 1.2}"/>
          <polygon class="pane" points="${quad(1)}" stroke-width="${1.5 / z}"/>
          ${w.kind === 'window'
            ? `<line class="glass" x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke-width="${1.2 / z}"/>
               <line class="mullion" x1="${mx + nx * t}" y1="${my + ny * t}" x2="${mx - nx * t}" y2="${my - ny * t}" stroke-width="${1.5 / z}"/>
               <line class="shine" x1="${ax + ux * len * 0.12 + nx * t * 0.45}" y1="${ay + uy * len * 0.12 + ny * t * 0.45}" x2="${ax + ux * len * 0.32 - nx * t * 0.45}" y2="${ay + uy * len * 0.32 - ny * t * 0.45}" stroke-width="${1.6 / z}"/>`
            : ''}`;
      }
      return `<g class="${cls}" data-id="${esc(w.id || '')}"${extra}>${body}
        <circle class="end" data-end="1" cx="${w.x1}" cy="${w.y1}" r="${w.id === selWall ? r * 1.5 : r}"/>
        <circle class="end" data-end="2" cx="${w.x2}" cy="${w.y2}" r="${w.id === selWall ? r * 1.5 : r}"/></g>`;
    }
    function renderWalls() {
      const off = !wallsShown || !scene;
      wallsEl.toggleAttribute('hidden', off); // SVG não tem a propriedade .hidden
      if (off) { wallsEl.innerHTML = ''; return; }
      let html = '';
      // portas e janelas por cima das paredes
      const opening = (k) => (k === 'door' || k === 'window' ? 1 : 0);
      const list = [...(scene.walls || [])].sort((p, q) => opening(p.kind) - opening(q.kind));
      for (const w of list) html += wallSvg(w, `hm-wall k-${w.kind}${w.kind === 'door' && w.open ? ' open' : ''}${w.kind === 'temp' && w.seen ? ' seen' : ''}${w.id === selWall ? ' sel' : ''}`);
      wallsEl.innerHTML = html;
    }

    /* ---------- luzes: brilho colorido, recortado pelas paredes ---------- */
    // Cada luz é um elemento com dois desenhos iguais: um clareia (screen) e outro tinge o mapa cinza
    // com a cor da luz (color). O brilho cai de forma suave (curva, não linear) e a borda recortada pelas
    // paredes ganha um leve desfoque. Tremular/pulsar/piscar usa animação do navegador (sem redesenhar).
    let lightCache = new Map(); // id -> chave do último desenho
    const animCache = new Map(); // id -> { key, anim }
    // gerador previsível por luz (o tremular de cada uma é diferente, mas igual a cada recarga)
    const seeded = (str) => { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 4294967296); };
    function lightFrames(l) {
      const amp = Math.max(0, Math.min(1, l.amp ?? 0.5));
      if (l.anim === 'pulse') return { frames: [{ opacity: 1, transform: 'scale(1)' }, { opacity: 1 - amp * 0.7, transform: `scale(${1 - amp * 0.06})` }, { opacity: 1, transform: 'scale(1)' }], easing: 'ease-in-out' };
      if (l.anim === 'blink') {
        const period = Math.max(0.1, l.period || 1.5);
        const off = Math.min(0.95, Math.max(0.02, (l.off || 0.25) / period)); // fração do ciclo apagada
        const edge = Math.min(0.04, off / 3);
        return { frames: [
          { opacity: 1, offset: 0 }, { opacity: 1, offset: Math.max(0, 1 - off - edge) },
          { opacity: 1 - amp, offset: 1 - off }, { opacity: 1 - amp, offset: Math.min(1, 1 - edge) }, { opacity: 1, offset: 1 },
        ], easing: 'linear' };
      }
      if (l.anim === 'flicker') {
        const rnd = seeded(l.id);
        const frames = [{ opacity: 1, transform: 'scale(1)', offset: 0 }];
        const n = 14;
        for (let i = 1; i < n; i++) frames.push({ opacity: 1 - amp * (0.15 + rnd() * 0.55), transform: `scale(${1 + (rnd() - 0.5) * amp * 0.04})`, offset: i / n });
        frames.push({ opacity: 1, transform: 'scale(1)', offset: 1 });
        return { frames, easing: 'ease-in-out' };
      }
      return null;
    }
    function animateLight(el, l) {
      const key = `${l.anim}|${l.period}|${l.amp}|${l.off}`;
      const cur = animCache.get(l.id);
      if (cur && cur.key === key && cur.el === el) return;
      if (cur && cur.anim) cur.anim.cancel();
      const spec = lightFrames(l);
      const anim = spec && el.animate ? el.animate(spec.frames, { duration: Math.max(100, (l.period || 2.5) * 1000), iterations: Infinity, easing: spec.easing, delay: -seeded(l.id + 'd')() * 3000 }) : null;
      animCache.set(l.id, { key, anim, el });
    }
    function renderLights() {
      if (!scene) { lightsEl.innerHTML = ''; return; }
      const dragAt = (t) => (drag && drag.type === 'token' && drag.t === t ? t : null);
      const list = V.lights(scene, dragAt);
      const wallsKey = (scene.walls || []).filter(V.blocksSight).map((w) => `${w.x1},${w.y1},${w.x2},${w.y2}`).join('|');
      const keep = new Set();
      for (const l of list) {
        keep.add(l.id);
        let el = lightsEl.querySelector(`[data-id="${CSS.escape(l.id)}"]`);
        if (!el) {
          el = document.createElement('div');
          el.className = 'hm-light';
          el.dataset.id = l.id;
          el.innerHTML = '<canvas class="glow"></canvas><canvas class="tint"></canvas>';
          lightsEl.appendChild(el);
        }
        el.style.setProperty('--int', Math.max(0.1, Math.min(1, l.intensity ?? 0.8)));
        animateLight(el, l);
        const r = l.r;
        Object.assign(el.style, { left: l.x - r + 'px', top: l.y - r + 'px', width: r * 2 + 'px', height: r * 2 + 'px' });
        const key = `${l.x},${l.y},${r},${l.rb},${l.color}|${wallsKey}`; // intensidade e animação não exigem redesenhar
        if (lightCache.get(l.id) === key) continue;
        lightCache.set(l.id, key);
        const size = Math.max(16, Math.min(512, Math.round(r * 2)));
        const k = size / (r * 2);
        const [glow, tint] = el.children;
        for (const cv of [glow, tint]) { cv.width = size; cv.height = size; }
        const ctx = glow.getContext('2d');
        ctx.setTransform(k, 0, 0, k, (r - l.x) * k, (r - l.y) * k);
        ctx.beginPath();
        l.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.clip();
        // queda suave: cheio perto do centro, curva lenta até a borda do claro e some devagar na penumbra
        const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, r);
        const col = l.color || '#ffb35c';
        const b = Math.max(0.05, Math.min(0.95, l.rb / r));
        const alpha = (t) => (t <= b ? 1 - 0.45 * Math.pow(t / b, 1.6) : 0.55 * Math.pow(1 - (t - b) / (1 - b), 2.2));
        for (let i = 0; i <= 16; i++) { const t = i / 16; g.addColorStop(t, hexToRgba(col, Math.max(0, Math.min(1, alpha(t))))); }
        ctx.fillStyle = g;
        ctx.fillRect(l.x - r, l.y - r, r * 2, r * 2);
        // a borda recortada pela parede fica macia (desfoque pequeno, proporcional ao tamanho do desenho)
        const t2 = tint.getContext('2d');
        t2.filter = `blur(${Math.max(1, size * 0.012).toFixed(1)}px)`;
        t2.drawImage(glow, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'copy';
        ctx.drawImage(tint, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
      }
      [...lightsEl.children].forEach((el) => {
        if (keep.has(el.dataset.id)) return;
        const a = animCache.get(el.dataset.id);
        if (a && a.anim) a.anim.cancel();
        animCache.delete(el.dataset.id);
        el.remove(); lightCache.delete(el.dataset.id);
      });
    }

    /* ---------- áreas de gatilho ---------- */
    // Mestre: contorno quando está editando (ou selecionada) e uma etiqueta no canto.
    // Jogador: só as áreas marcadas como visíveis, e só se estiverem no campo de visão.
    const AREA_ICONS = {
      none: '', alert: '<path d="M12 4v10M12 18v.5" stroke-width="3"/>',
      question: '<path d="M9 9a3 3 0 1 1 4.5 2.6c-.9.5-1.5 1.2-1.5 2.4M12 18v.5" stroke-width="2.6"/>',
      hand: '<path d="M8 13V6a1.5 1.5 0 0 1 3 0v6M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1a5 5 0 0 1-4.3-2.5L4 14a1.5 1.5 0 0 1 2.6-1.5L8 14"/>',
      eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
      scroll: '<path d="M7 4h11a2 2 0 0 1 2 2v1h-4M7 4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7M7 4a2 2 0 0 1 2 2v12M11 9h4M11 13h4"/>',
      star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
      door: '<path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18"/><circle cx="14.5" cy="12" r="1"/>',
    };
    window.HidroAreaIcons = AREA_ICONS;
    const WHEN_ICON = { enter: '<path d="M10 17l5-5-5-5M15 12H3M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/>', leave: '<path d="M14 17l5-5-5-5M19 12H7M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/>', click: AREA_ICONS.hand, both: AREA_ICONS.hand };
    function renderAreas() {
      if (!scene) { areasEl.innerHTML = ''; return; }
      const list = scene.triggers || [];
      areasEl.innerHTML = list.map((t) => {
        const player = !opts.gm || fogPreview;
        if (player && !t.visible) return '';
        if (player && fogOn() && ![[t.x + t.w / 2, t.y + t.h / 2], [t.x + 4, t.y + 4], [t.x + t.w - 4, t.y + t.h - 4], [t.x + t.w - 4, t.y + 4], [t.x + 4, t.y + t.h - 4]].some(([x, y]) => seen(x, y))) return '';
        const used = t.repeat === 'once' && t.used;
        const gmView = opts.gm && !fogPreview;
        const rect = gmView ? areasShown || t.id === selArea : true;
        const icon = gmView ? WHEN_ICON[t.when] || '' : AREA_ICONS[t.icon] || '';
        const label = gmView ? t.name : t.label;
        const cls = `hm-area w-${t.when}${gmView ? ' gm' : ' pl'}${rect ? ' rect' : ''}${t.on === false ? ' off' : ''}${used ? ' used' : ''}${t.id === selArea ? ' sel' : ''}${t.visible ? ' vis' : ''}`;
        return `<div class="${cls}" data-id="${esc(t.id)}" style="left:${t.x}px;top:${t.y}px;width:${t.w}px;height:${t.h}px">
          ${icon || label ? `<button class="hm-area-tag" data-id="${esc(t.id)}" title="${esc(gmView ? `${t.name} · ${{ enter: 'ao passar por cima', leave: 'ao sair', click: 'ao clicar', both: 'ao clicar ou passar por cima' }[t.when]}${used ? ' · já disparou' : ''}` : t.label || '')}">${icon ? `<svg viewBox="0 0 24 24">${icon}</svg>` : ''}${label ? `<span>${esc(label)}</span>` : ''}</button>` : ''}
        </div>`;
      }).join('');
      areasEl.querySelectorAll('.hm-area-tag').forEach((b) => {
        b.addEventListener('pointerdown', (e) => { if (tool === 'select' || tool === 'trigarea') e.stopPropagation(); });
        b.addEventListener('click', () => {
          const t = list.find((x) => x.id === b.dataset.id);
          if (!t) return;
          if (opts.gm && !fogPreview) { selArea = t.id; renderAreas(); if (opts.onAreaSelect) opts.onAreaSelect(t.id); }
          else if (opts.onMapClick) opts.onMapClick(t.x + t.w / 2, t.y + t.h / 2);
        });
      });
    }

    /* ---------- ícones: portas e sons ---------- */
    function renderMarks() {
      if (!scene) { marksEl.innerHTML = ''; return; }
      const c = scene.cell;
      const keep = new Set();
      const mark = (id, cls) => {
        keep.add(id);
        let el = marksEl.querySelector(`[data-mid="${CSS.escape(id)}"]`);
        if (!el) {
          el = document.createElement('button');
          el.dataset.mid = id;
          marksEl.appendChild(el);
          wireMark(el);
        }
        el.className = cls;
        return el;
      };
      for (const w of scene.walls || []) {
        if (w.kind !== 'door') continue;
        const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2;
        // jogador: só vê a porta que está no campo de visão (olha dos dois lados dela)
        if (asPlayer() && fogOn()) {
          const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
          const nx = (-(w.y2 - w.y1) / len) * c * 0.3, ny = ((w.x2 - w.x1) / len) * c * 0.3;
          if (!seen(mx + nx, my + ny) && !seen(mx - nx, my - ny)) continue;
        }
        const el = mark('door:' + w.id, `hm-door${w.open ? ' open' : ''}${w.locked ? ' locked' : ''}${w.secret ? ' secret' : ''}${w.id === selWall ? ' sel' : ''}`);
        Object.assign(el.style, { left: mx + 'px', top: my + 'px' });
        el.style.setProperty('--s', c * 0.5 + 'px');
        el.dataset.kind = 'door'; el.dataset.id = w.id;
        el.title = `${w.name || 'Porta'} · ${w.open ? 'aberta' : 'fechada'}${w.locked ? ' · trancada' : ''}${w.secret ? ' · secreta' : ''}`;
        el.innerHTML = (w.open ? DOOR_OPEN : DOOR_CLOSED) + (w.locked ? `<i class="lk">${LOCK}</i>` : '');
      }
      if (opts.gm) {
        for (const s of scene.sounds || []) {
          const el = mark('sound:' + s.id, `hm-sound${s.playing ? ' playing' : ''}`);
          const rad = s.radius > 0 ? s.radius * c : 0;
          Object.assign(el.style, { left: s.x + 'px', top: s.y + 'px' });
          el.style.setProperty('--s', c * 0.55 + 'px');
          el.style.setProperty('--rad', rad + 'px');
          el.dataset.kind = 'sound'; el.dataset.id = s.id;
          el.title = `${s.name} · ${s.playing ? 'tocando (clique para parar)' : 'parado (clique para tocar)'}${s.radius > 0 ? ` · ouve-se a ${s.radius} quadrados` : ' · a cena toda ouve'}`;
          el.innerHTML = `${rad ? '<i class="ring"></i>' : ''}${s.playing ? SPEAKER : SPEAKER_OFF}`;
        }
      }
      if (opts.gm) {
        for (const l of scene.lights || []) {
          const el = mark('light:' + l.id, `hm-lightmark${l.on === false ? ' off' : ''}`);
          Object.assign(el.style, { left: l.x + 'px', top: l.y + 'px' });
          el.style.setProperty('--s', c * 0.5 + 'px');
          el.style.setProperty('--lc', l.color || '#ffb35c');
          el.style.setProperty('--rb', (l.bright || 0) * c + 'px');
          el.style.setProperty('--rd', (l.dim || 0) * c + 'px');
          el.dataset.kind = 'light'; el.dataset.id = l.id;
          el.title = `${l.name} · ${l.on === false ? 'apagada (clique para acender)' : 'acesa (clique para apagar)'} · claro ${l.bright} q, penumbra ${l.dim} q`;
          el.innerHTML = `<i class="ring rd"></i><i class="ring rb"></i><svg viewBox="0 0 24 24"><path d="M12 3c2.5 3 5 5.6 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.5 1.2 2.5 2 2.5-.8-2.3 0-5 1-7z" fill="currentColor" fill-opacity=".35"/></svg>`;
        }
      }
      [...marksEl.children].forEach((el) => { if (!keep.has(el.dataset.mid)) el.remove(); });
    }
    // portas: clique abre/fecha; sons: clique toca/para, arrastar move
    function wireMark(el) {
      let d = null;
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || spaceDown || !['select', 'wallsel'].includes(tool)) return;
        e.stopPropagation();
        d = { x: e.clientX, y: e.clientY, moved: false };
        if ((el.dataset.kind === 'sound' || el.dataset.kind === 'light') && tool === 'select') el.setPointerCapture(e.pointerId);
      });
      el.addEventListener('pointermove', (e) => {
        if (!d || (el.dataset.kind !== 'sound' && el.dataset.kind !== 'light')) return;
        if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
        d.moved = true;
        const s = ((el.dataset.kind === 'light' ? scene.lights : scene.sounds) || []).find((x) => x.id === el.dataset.id);
        if (!s) return;
        const p = toWorld(e.clientX, e.clientY);
        const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0;
        s.x = e.shiftKey ? Math.round(p.x) : Math.floor((p.x - ox) / c) * c + c / 2 + ox;
        s.y = e.shiftKey ? Math.round(p.y) : Math.floor((p.y - oy) / c) * c + c / 2 + oy;
        renderMarks();
        if (el.dataset.kind === 'light') { updateViews(); renderLights(); queueFog(); }
      });
      el.addEventListener('pointerup', (e) => {
        if (!d) return;
        const moved = d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5;
        d = null;
        if (el.dataset.kind === 'door') {
          if (moved) return;
          const w = wallOf(el.dataset.id);
          if (!w) return;
          // no modo Editar paredes, clicar no ícone seleciona a porta (para girar com R, apagar...)
          if (tool === 'wallsel') { selWall = w.id; renderWalls(); renderMarks(); if (opts.onWallSelect) opts.onWallSelect(w.id); return; }
          if (opts.onDoorClick) opts.onDoorClick(w);
        } else if (el.dataset.kind === 'light') {
          const l = (scene.lights || []).find((x) => x.id === el.dataset.id);
          if (!l) return;
          if (moved) { V.explore(scene); renderAll(); if (opts.onLightChange) opts.onLightChange(l); }
          else if (opts.onLightClick) opts.onLightClick(l);
        } else {
          const s = (scene.sounds || []).find((x) => x.id === el.dataset.id);
          if (!s) return;
          if (moved) { if (opts.onSoundChange) opts.onSoundChange(s); }
          else if (opts.onSoundClick) opts.onSoundClick(s);
        }
      });
      el.addEventListener('pointercancel', () => (d = null));
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    /* ---------- névoa de guerra ---------- */
    // Camadas: névoa com textura de nuvem (nunca visto) → explorado (mapa escurecido, sem tokens)
    // → visível agora (limpo, com a borda do alcance esmaecendo). As bordas da memória vêm de
    // sub-quadrados (4 × 4 por quadrado) suavizados, então não vazam através das paredes.
    let fogQueued = false;
    const queueFog = () => { if (!fogQueued) { fogQueued = true; requestAnimationFrame(() => { fogQueued = false; drawFog(); }); } };
    let fogTex = null;   // { key, canvas }
    let fogMask = null;  // { key, canvas }
    // textura de névoa: ruído suave em várias escalas, presa ao tamanho da cena
    function fogTexture(cw, ch) {
      const key = `${scene.id}|${cw}x${ch}|${scene.cols}x${scene.rows}`;
      if (fogTex && fogTex.key === key) return fogTex.canvas;
      const cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      const x = cv.getContext('2d');
      const g = x.createLinearGradient(0, 0, cw, ch);
      g.addColorStop(0, '#070a12'); g.addColorStop(0.5, '#0a0e18'); g.addColorStop(1, '#06080f');
      x.fillStyle = g; x.fillRect(0, 0, cw, ch);
      let seed = 0;
      for (const ch2 of scene.id) seed = (seed * 31 + ch2.charCodeAt(0)) >>> 0;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.globalCompositeOperation = 'lighter';
      // quadrados por "nuvem" e intensidade de cada escala
      for (const [per, alpha] of [[6, 0.55], [3, 0.35], [1.5, 0.22], [0.75, 0.12]]) {
        const gw = Math.max(2, Math.ceil(scene.cols / per) + 2), gh = Math.max(2, Math.ceil(scene.rows / per) + 2);
        const s = document.createElement('canvas');
        s.width = gw; s.height = gh;
        const sx = s.getContext('2d');
        const img = sx.createImageData(gw, gh);
        for (let i = 0; i < gw * gh; i++) {
          const v = rnd();
          img.data[i * 4] = 18 * v; img.data[i * 4 + 1] = 24 * v; img.data[i * 4 + 2] = 40 * v; img.data[i * 4 + 3] = 255;
        }
        sx.putImageData(img, 0, 0);
        x.globalAlpha = alpha;
        x.drawImage(s, 0.5, 0.5, gw - 1, gh - 1, 0, 0, cw, ch);
      }
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-over';
      fogTex = { key, canvas: cv };
      return cv;
    }
    // máscara do explorado: 1 pixel por sub-quadrado (opaco = já visto)
    function exploredMask() {
      const f = scene.fog || {};
      const key = `${scene.id}|${f.dims}|${f.explored}`;
      if (fogMask && fogMask.key === key) return fogMask.canvas;
      const gw = scene.cols * V.RES, gh = scene.rows * V.RES;
      const cv = fogMask && fogMask.canvas.width === gw && fogMask.canvas.height === gh ? fogMask.canvas : document.createElement('canvas');
      cv.width = gw; cv.height = gh;
      const x = cv.getContext('2d');
      const img = x.createImageData(gw, gh);
      const b = V.bits(scene);
      for (let i = 0; i < b.length; i++) if (b[i]) img.data[i * 4 + 3] = 255;
      x.putImageData(img, 0, 0);
      fogMask = { key, canvas: cv };
      return cv;
    }
    function drawFog() {
      if (!scene || !fogOn()) { fogEl.hidden = true; return; }
      updateViews();
      const W = scene.cols * scene.cell, H = scene.rows * scene.cell;
      const k = Math.min(1, FOG_MAX / Math.max(W, H));
      const cw = Math.max(1, Math.round(W * k)), ch = Math.max(1, Math.round(H * k));
      if (fogEl.width !== cw || fogEl.height !== ch) { fogEl.width = cw; fogEl.height = ch; }
      fogEl.style.width = W + 'px'; fogEl.style.height = H + 'px';
      fogEl.hidden = false;
      fogEl.classList.toggle('gm', !asPlayer());
      const ctx = fogEl.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'copy';
      ctx.globalAlpha = 1;
      ctx.filter = 'none';
      ctx.drawImage(fogTexture(cw, ch), 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      // já explorado: o mapa aparece escurecido
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.globalAlpha = V.periodOf(scene) === 'night' ? 0.45 : V.periodOf(scene) === 'dusk' ? 0.55 : 0.62; // de noite a memória é mais escura
      ctx.filter = `blur(${Math.max(0.5, ((scene.cell * k) / V.RES) * 0.6).toFixed(2)}px)`; // ~1/6 de quadrado: suaviza sem atravessar parede
      ctx.drawImage(exploredMask(), 0, 0, cw, ch);
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
      // visível agora: limpo; no limite do alcance, esmaece até o explorado
      ctx.setTransform(k, 0, 0, k, 0, 0);
      for (const v of views) {
        if (v.pts.length < 3) continue;
        ctx.save();
        ctx.beginPath();
        v.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.clip();
        if (v.r < Infinity) {
          const feather = Math.min(v.r * 0.35, scene.cell * 1.2);
          const g = ctx.createRadialGradient(v.x, v.y, 0, v.x, v.y, v.r);
          g.addColorStop(0, 'rgba(0,0,0,1)');
          g.addColorStop(Math.max(0, 1 - feather / v.r), 'rgba(0,0,0,1)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(v.x - v.r, v.y - v.r, v.r * 2, v.r * 2);
        } else {
          ctx.fillStyle = '#000';
          ctx.fillRect(0, 0, W, H);
        }
        // no escuro: o que está iluminado e em linha de visão também aparece (claro inteiro, penumbra um pouco mais escura)
        for (const l of views.lights || []) {
          if (l.pts.length < 3) continue;
          ctx.save();
          ctx.beginPath();
          l.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.closePath();
          ctx.clip();
          const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
          g.addColorStop(0, 'rgba(0,0,0,1)');
          g.addColorStop(Math.max(0.01, Math.min(0.9, l.rb / l.r)), 'rgba(0,0,0,1)');
          g.addColorStop(0.9, 'rgba(0,0,0,0.72)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
          ctx.restore();
        }
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
      if (asPlayer()) { renderTokens(); renderMarks(); renderAreas(); }
    }

    // Moldura de seleção com alças (gira junto com a camada ou o objeto)
    function selTarget() {
      if (tool === 'layer' || tool === 'trigger') return { kind: 'layer', item: layerOf(selected) };
      if (tool === 'select' && opts.gm && selObj) return { kind: 'object', item: objectOf(selObj) };
      return { kind: null, item: null };
    }
    function renderSel() {
      const { kind, item: l } = selTarget();
      sel.hidden = !l;
      if (!l) return;
      Object.assign(sel.style, {
        left: l.x - l.w / 2 + 'px', top: l.y - l.h / 2 + 'px', width: l.w + 'px', height: l.h + 'px',
        transform: `rotate(${l.rot}deg)`,
      });
      sel.classList.toggle('locked', !!l.locked);
      sel.classList.toggle('no-handles', kind === 'layer' && tool !== 'layer');
    }

    function renderAll() {
      if (!scene) return;
      updateViews();
      renderLayers();
      renderObjects();
      renderTriggers();
      renderLights();
      renderTokens();
      renderWalls();
      renderAreas();
      renderMarks();
      renderSel();
      renderAnnot();
      renderMsel();
      const period = V.periodOf(scene);
      root.classList.toggle('hm-dusk', period === 'dusk');
      root.classList.toggle('hm-night', period === 'night');
      queueFog();
    }

    function setScene(sc) {
      const sameSize = scene && sc && scene.id === sc.id && scene.cols === sc.cols && scene.rows === sc.rows && scene.cell === sc.cell;
      scene = sc;
      root.querySelector('.hm-empty').hidden = !!sc;
      world.hidden = !sc;
      if (!sc) { areasEl.innerHTML = ''; lightsEl.innerHTML = ''; lightCache.clear(); root.classList.remove('hm-dusk', 'hm-night'); layersEl.innerHTML = ''; objectsEl.innerHTML = ''; triggersEl.innerHTML = ''; tokensEl.innerHTML = ''; marksEl.innerHTML = ''; wallsEl.innerHTML = ''; fogEl.hidden = true; sel.hidden = true; return; }
      sc.walls = sc.walls || []; sc.objects = sc.objects || []; sc.sounds = sc.sounds || []; sc.tokens = sc.tokens || []; sc.lights = sc.lights || []; sc.triggers = sc.triggers || [];
      sc.templates = sc.templates || []; sc.drawings = sc.drawings || [];
      if (msel) { for (const k of MKINDS) for (const id of [...msel[k]]) if (!(sc[k] || []).some((x) => x.id === id)) msel[k].delete(id); }
      if (selObj && !objectOf(selObj)) selObj = null;
      if (selWall && !wallOf(selWall)) selWall = null;
      const w = sc.cols * sc.cell;
      const h = sc.rows * sc.cell;
      world.style.width = w + 'px';
      world.style.height = h + 'px';
      world.style.background = sc.bg;
      overlay.setAttribute('width', w);
      overlay.setAttribute('height', h);
      wallsEl.setAttribute('width', w);
      wallsEl.setAttribute('height', h);
      for (const el of [annotEl, mselEl]) { el.setAttribute('width', w); el.setAttribute('height', h); }
      gridLine = hexToRgba(sc.gridColor, sc.gridOpacity);
      grid.style.backgroundSize = `${sc.cell}px ${sc.cell}px`;
      grid.style.backgroundPosition = `${sc.gridOffX || 0}px ${sc.gridOffY || 0}px`;
      drawGrid();
      V.explore(sc);
      renderAll();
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
    // vista inicial ao entrar na campanha: zoom normal (100%) com o centro do mapa no centro da área livre
    function home() {
      if (!scene) return;
      const r = root.getBoundingClientRect();
      if (!r.width || !r.height) return;
      z = Math.min(MAX_Z, Math.max(MIN_Z, 1));
      fitted = true;
      centerOn((scene.cols * scene.cell) / 2, (scene.rows * scene.cell) / 2);
    }
    // centro da área livre da tela, em coordenadas do mapa
    function viewCenter() {
      const r = root.getBoundingClientRect();
      const ins = { left: 0, right: 0, top: 0, bottom: 0, ...(typeof opts.insets === 'function' ? opts.insets() : opts.insets) };
      return toWorld(r.left + ins.left + (r.width - ins.left - ins.right) / 2, r.top + ins.top + (r.height - ins.top - ins.bottom) / 2);
    }
    function centerOn(x, y) {
      const r = root.getBoundingClientRect();
      const ins = { left: 0, right: 0, top: 0, bottom: 0, ...(typeof opts.insets === 'function' ? opts.insets() : opts.insets) };
      tx = ins.left + (r.width - ins.left - ins.right) / 2 - x * z;
      ty = ins.top + (r.height - ins.top - ins.bottom) / 2 - y * z;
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
      if (tool === t) return;
      tool = t;
      root.dataset.tool = t;
      overlay.innerHTML = '';
      ruler = null;
      if (t !== 'select' && msel) setMsel(null);
      if (scene) { renderObjects(); renderSel(); }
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

    /* ---------- régua e desenhos temporários ---------- */
    let ruler = null;
    let rulerFade = null;
    const mk = (tag, attrs) => { const e = document.createElementNS(svgNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); overlay.appendChild(e); return e; };
    /* ---------- régua (vários trechos: Ctrl fixa o trecho e começa outro) ---------- */
    // ruler = { pts: [pontos fixos], b: ponta atual }
    function pill(parent, x, y, lines, color, anchor = 'start') {
      const fs = 13 / z, lh = fs * 1.35, padX = 9 / z, padY = 6 / z;
      const w = Math.max(...lines.map((l) => l.text.length * fs * (l.bold ? 0.6 : 0.55))) + padX * 2;
      const h = lines.length * lh + padY * 2 - (lh - fs) ;
      const x0 = anchor === 'middle' ? x - w / 2 : x;
      const g = document.createElementNS(svgNS, 'g');
      g.innerHTML = `<rect x="${x0}" y="${y - h}" width="${w}" height="${h}" rx="${7 / z}" fill="rgba(8,14,28,.92)" stroke="${color}" stroke-width="${1.2 / z}"/>`
        + lines.map((l, i) => `<text x="${x0 + padX}" y="${y - h + padY + fs * 0.85 + i * lh}" fill="${l.color || '#fff'}" font-size="${fs}" font-weight="${l.bold ? 700 : 500}" font-family="Segoe UI, sans-serif">${esc(l.text)}</text>`).join('');
      parent.appendChild(g);
    }
    function drawRuler() {
      overlay.innerHTML = '';
      if (!ruler || !scene) return;
      const pts = [...ruler.pts, ruler.b];
      const GOLD = '#ffd25a';
      // traço contínuo (com contorno escuro para aparecer em qualquer mapa) e uma bolinha na ponta
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
      mk('path', { d, fill: 'none', stroke: 'rgba(0,0,0,.55)', 'stroke-width': 6 / z, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      mk('path', { d, fill: 'none', stroke: GOLD, 'stroke-width': 3 / z, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      mk('circle', { cx: ruler.b.x, cy: ruler.b.y, r: 6 / z, fill: GOLD, stroke: 'rgba(0,0,0,.6)', 'stroke-width': 1.5 / z });
      let total = 0;
      for (let i = 0; i < pts.length - 1; i++) total += A.cellSteps(scene, pts[i], pts[i + 1]);
      // medida de cada trecho já fixado (no meio dele)
      for (let i = 0; i < ruler.pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1];
        pill(overlay, (p.x + q.x) / 2, (p.y + q.y) / 2 - 8 / z, [{ text: A.distLabel(scene, A.cellSteps(scene, p, q)), color: '#ffe7a8' }], 'rgba(255,210,90,.6)', 'middle');
      }
      // ponta: total e trecho atual
      const last = A.cellSteps(scene, pts[pts.length - 2], ruler.b);
      const lines = ruler.pts.length > 1
        ? [{ text: 'Total: ' + A.distLabel(scene, total), bold: true }, { text: 'Trecho: ' + A.distLabel(scene, last), color: '#ffe7a8' }]
        : [{ text: A.distLabel(scene, total), bold: true }];
      if (ruler.follow) lines.push({ text: 'Ctrl marca · clique termina · Esc cancela', color: '#8b97ab' });
      else if (ruler.live) lines.push({ text: 'Ctrl marca o trecho', color: '#8b97ab' });
      pill(overlay, ruler.b.x + 14 / z, ruler.b.y - 12 / z, lines, GOLD);
    }
    const rulerActive = () => !!ruler && ((drag && drag.type === 'ruler') || ruler.follow);
    function endRuler() { ruler = null; overlay.innerHTML = ''; }
    window.addEventListener('keydown', (e) => {
      if (!rulerActive()) return;
      // Ctrl: fixa o trecho e começa outro dali (a ponta continua seguindo o mouse)
      if (e.key === 'Control' && !e.repeat) {
        const lastPt = ruler.pts[ruler.pts.length - 1];
        if (Math.hypot(lastPt.x - ruler.b.x, lastPt.y - ruler.b.y) < 2 / z) return;
        ruler.pts.push({ ...ruler.b });
        drawRuler();
      }
      // Esc: cancela a medição que está seguindo o mouse
      if (e.key === 'Escape' && ruler.follow) { e.preventDefault(); e.stopImmediatePropagation(); endRuler(); }
    }, true);

    /* ---------- moldes de área e desenhos ---------- */
    const canEditAnnot = (it) => (opts.canEditAnnot ? opts.canEditAnnot(it) : !!opts.gm);
    function templateSvg(t, cls = '') {
      const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0, col = t.color || '#ff7a3c';
      const fillC = hexToRgba(col, 0.26), lineC = col;
      let h = `<g class="hm-tpl ${cls}" data-annot="templates:${esc(t.id || '')}">`;
      for (const [gx, gy] of A.cells(scene, t)) h += `<rect x="${ox + gx * c}" y="${oy + gy * c}" width="${c}" height="${c}" fill="${fillC}" stroke="${hexToRgba(col, 0.5)}" stroke-width="${1 / z}"/>`;
      const o = A.outline(scene, t);
      const sw = 2.5 / z;
      if (o.circle) h += `<circle cx="${o.circle.cx}" cy="${o.circle.cy}" r="${o.circle.r}" fill="${hexToRgba(col, 0.07)}" stroke="${lineC}" stroke-width="${sw}"/>`;
      else h += `<polygon points="${o.pts.map((p) => p.join(',')).join(' ')}" fill="${hexToRgba(col, 0.07)}" stroke="${lineC}" stroke-width="${sw}" stroke-linejoin="round"/>`;
      h += `<circle cx="${t.x}" cy="${t.y}" r="${5 / z}" fill="${lineC}" stroke="#0008" stroke-width="${1.5 / z}"/>`;
      return h + '</g>';
    }
    function drawingSvg(d, cls = '') {
      const col = d.color || '#ff5a5a', w = d.width || 4;
      const base = `class="hm-drw${d.gmOnly ? ' gm-only' : ''} ${cls}" data-annot="drawings:${esc(d.id || '')}"`;
      const halo = `stroke="#000" stroke-opacity=".45" stroke-width="${w + 3 / z}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
      const line = `stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
      const [a, b] = d.pts;
      if (d.kind === 'text') {
        return `<g ${base}><text x="${a[0]}" y="${a[1]}" fill="${col}" font-size="${d.size || 28}" font-weight="700" font-family="Segoe UI, sans-serif" stroke="#000" stroke-opacity=".6" stroke-width="${Math.max(2, (d.size || 28) / 9)}" paint-order="stroke" style="white-space:pre">${esc(d.text)}</text></g>`;
      }
      let shape;
      if (d.kind === 'free') { const pts = d.pts.map((p) => p.join(',')).join(' '); shape = (attrs) => `<polyline points="${pts}" ${attrs}/>`; }
      else if (d.kind === 'line') shape = (attrs) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" ${attrs}/>`;
      else if (d.kind === 'rect') shape = (attrs) => `<rect x="${Math.min(a[0], b[0])}" y="${Math.min(a[1], b[1])}" width="${Math.abs(b[0] - a[0])}" height="${Math.abs(b[1] - a[1])}" rx="${2 / z}" ${attrs}/>`;
      else shape = (attrs) => `<ellipse cx="${(a[0] + b[0]) / 2}" cy="${(a[1] + b[1]) / 2}" rx="${Math.abs(b[0] - a[0]) / 2}" ry="${Math.abs(b[1] - a[1]) / 2}" ${attrs}/>`;
      const fill = d.fill ? hexToRgba(col, 0.22) : 'none';
      return `<g ${base}>${shape(halo)}${shape(`${line} fill="${fill}"`)}</g>`;
    }
    function renderAnnot() {
      if (!scene) { annotEl.innerHTML = ''; return; }
      annotEl.innerHTML = (scene.templates || []).map((t) => templateSvg(t, canEditAnnot(t) ? 'mine' : '')).join('')
        + (scene.drawings || []).filter((d) => opts.gm || !d.gmOnly).map((d) => drawingSvg(d, canEditAnnot(d) ? 'mine' : '')).join('');
    }
    // prévia do que está sendo desenhado/colocado
    function previewAnnot(kind, it) {
      overlay.innerHTML = kind === 'templates' ? templateSvg(it, 'preview') : drawingSvg(it, 'preview');
      if (kind === 'templates') {
        const ang = Math.atan2(it.dy, it.dx);
        pill(overlay, it.x + it.dx + Math.cos(ang) * 16 / z + 6 / z, it.y + it.dy + Math.sin(ang) * 16 / z, [{ text: A.templateLabel(scene, it), bold: true }, { text: 'Shift: 45° · solte para colocar', color: '#8b97ab' }], it.color);
      }
    }
    function drawPoint(p, free) {
      if (free) return [Math.round(p.x), Math.round(p.y)];
      return [Math.round(p.x), Math.round(p.y)];
    }
    // texto: caixinha no lugar do clique (Enter confirma, Esc cancela)
    function askText(p) {
      const old = root.querySelector('.hm-textin');
      if (old) old.remove();
      const r = root.getBoundingClientRect();
      const inp = document.createElement('input');
      inp.className = 'hm-textin';
      inp.placeholder = 'Escreva e aperte Enter';
      inp.maxLength = 500;
      const s = drawStyle.size * z;
      Object.assign(inp.style, { left: tx + p.x * z + 'px', top: ty + p.y * z - s + 'px', fontSize: Math.max(12, s * 0.8) + 'px', color: drawStyle.color });
      root.appendChild(inp);
      setTimeout(() => inp.focus(), 0);
      let done = false;
      const finish = (ok) => {
        if (done) return; done = true;
        const text = inp.value;
        inp.remove();
        if (ok && text.trim() && opts.onAnnotAdd) opts.onAnnotAdd('drawing', { kind: 'text', pts: [[Math.round(p.x), Math.round(p.y)]], text, color: drawStyle.color, size: drawStyle.size, width: drawStyle.width, gmOnly: !!(opts.gm && drawStyle.gmOnly) });
      };
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
      inp.addEventListener('blur', () => finish(true));
      inp.addEventListener('pointerdown', (e) => e.stopPropagation());
    }

    /* ---------- seleção múltipla (mestre) ---------- */
    const emptySel = () => Object.fromEntries(MKINDS.map((k) => [k, new Set()]));
    const mselSize = () => (msel ? MKINDS.reduce((n, k) => n + msel[k].size, 0) : 0);
    function setMsel(next) {
      msel = next && MKINDS.some((k) => next[k].size) ? next : null;
      renderMsel();
      if (opts.onMultiChange) opts.onMultiChange(msel ? Object.fromEntries(MKINDS.map((k) => [k, msel[k].size])) : null);
    }
    const itemOf = (k, id) => (scene[k] || []).find((x) => x.id === id);
    // pontos que representam cada item (para caixa de seleção e contorno)
    function itemPts(k, it) {
      if (k === 'objects') {
        const a = (it.rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [it.x + (u * it.w / 2) * ca - (v * it.h / 2) * sa, it.y + (u * it.w / 2) * sa + (v * it.h / 2) * ca]);
      }
      if (k === 'walls') return [[it.x1, it.y1], [it.x2, it.y2]];
      if (k === 'drawings') { const b = A.drawingBox(it); return [[b.x0, b.y0], [b.x1, b.y1]]; }
      if (k === 'templates') {
        const o = A.outline(scene, it);
        return o.circle ? [[o.circle.cx - o.circle.r, o.circle.cy - o.circle.r], [o.circle.cx + o.circle.r, o.circle.cy + o.circle.r]] : o.pts;
      }
      return [[it.x, it.y]];
    }
    // o item cai na caixa? (objeto/desenho/molde: pelo centro; parede: as duas pontas; luz/som: o ponto)
    function inBox(k, it, r) {
      const isIn = (x, y) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
      if (k === 'walls') return V.isOpening(it) ? isIn((it.x1 + it.x2) / 2, (it.y1 + it.y2) / 2) : isIn(it.x1, it.y1) && isIn(it.x2, it.y2);
      if (k === 'templates') return isIn(it.x, it.y);
      const ps = itemPts(k, it);
      const cx = ps.reduce((s, p) => s + p[0], 0) / ps.length, cy = ps.reduce((s, p) => s + p[1], 0) / ps.length;
      return isIn(cx, cy);
    }
    function boxSelect(r, add) {
      const next = add && msel ? msel : emptySel();
      if (add && !msel && selObj) next.objects.add(selObj);
      for (const k of MKINDS) for (const it of scene[k] || []) {
        if (k === 'drawings' && !opts.gm) continue;
        if (inBox(k, it, r)) next[k].add(it.id);
      }
      // porta/janela leva junto as ligações dela
      for (const id of [...next.walls]) { const w = itemOf('walls', id); if (w && w.links) w.links.forEach((l) => next.walls.add(l)); }
      return next;
    }
    // o ponto está em cima de algum item da seleção?
    function hitMsel(p) {
      if (!msel) return false;
      const tol = 8 / z;
      for (const k of MKINDS) for (const id of msel[k]) {
        const it = itemOf(k, id);
        if (!it) continue;
        if (k === 'walls') { if (distSeg(p, it) <= tol) return true; continue; }
        if (k === 'objects') { if (hitBox(it, p)) return true; continue; }
        if (k === 'templates') { if (A.contains(scene, it, p.x, p.y) || Math.hypot(p.x - it.x, p.y - it.y) <= tol * 2) return true; continue; }
        if (k === 'lights' || k === 'sounds') { if (Math.hypot(p.x - it.x, p.y - it.y) <= 16 / z) return true; continue; }
        const b = A.drawingBox(it);
        if (p.x >= b.x0 - tol && p.x <= b.x1 + tol && p.y >= b.y0 - tol && p.y <= b.y1 + tol) return true;
      }
      return false;
    }
    // desenho ou molde debaixo do mouse (o de cima primeiro): { k, it }
    function pickAnnot(p) {
      const tol = 6 / z;
      const nearSeg = (a, b, w) => distSeg(p, { x1: a[0], y1: a[1], x2: b[0], y2: b[1] }) <= Math.max(w / 2, tol);
      const ds = [...(scene.drawings || [])].reverse();
      for (const d of ds) {
        const w = d.width || 4;
        if (d.kind === 'free') { for (let i = 0; i < d.pts.length - 1; i++) if (nearSeg(d.pts[i], d.pts[i + 1], w)) return { k: 'drawings', it: d }; continue; }
        if (d.kind === 'line') { if (nearSeg(d.pts[0], d.pts[1], w)) return { k: 'drawings', it: d }; continue; }
        const b = A.drawingBox(d);
        const inside = p.x >= b.x0 - tol && p.x <= b.x1 + tol && p.y >= b.y0 - tol && p.y <= b.y1 + tol;
        if (!inside) continue;
        if (d.kind === 'text' || d.fill) return { k: 'drawings', it: d };
        // retângulo/elipse vazados: só pela borda
        if (d.kind === 'rect') { const e2 = Math.max(w / 2, tol); if (p.x <= b.x0 + e2 * 2 || p.x >= b.x1 - e2 * 2 || p.y <= b.y0 + e2 * 2 || p.y >= b.y1 - e2 * 2) return { k: 'drawings', it: d }; continue; }
        const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, rx = (b.x1 - b.x0) / 2 || 1, ry = (b.y1 - b.y0) / 2 || 1;
        const r = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
        if (Math.abs(r - 1) * Math.min(rx, ry) <= Math.max(w / 2, tol) * 1.5) return { k: 'drawings', it: d };
      }
      for (const t of [...(scene.templates || [])].reverse()) if (A.contains(scene, t, p.x, p.y) || Math.hypot(p.x - t.x, p.y - t.y) <= tol * 2) return { k: 'templates', it: t };
      return null;
    }
    function moveItem(k, it, s, dx, dy) {
      if (k === 'walls') {
        it.x1 = s.x1 + dx; it.y1 = s.y1 + dy; it.x2 = s.x2 + dx; it.y2 = s.y2 + dy;
        if (s.fill) it.fill = s.fill.map(([a, b, c2, d]) => [a + dx, b + dy, c2 + dx, d + dy]);
      } else if (k === 'drawings') it.pts = s.pts.map(([x, y]) => [x + dx, y + dy]);
      else { it.x = s.x + dx; it.y = s.y + dy; }
    }
    function renderMsel() {
      if (!scene || !msel) { mselEl.innerHTML = ''; return; }
      const BLUE = '#5ab4ff';
      let h = '', x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const k of MKINDS) for (const id of msel[k]) {
        const it = itemOf(k, id);
        if (!it) continue;
        const ps = itemPts(k, it);
        for (const [x, y] of ps) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        if (k === 'walls') h += `<line x1="${it.x1}" y1="${it.y1}" x2="${it.x2}" y2="${it.y2}" stroke="${BLUE}" stroke-opacity=".75" stroke-width="${7 / z}" stroke-linecap="round"/>`;
        else if (k === 'objects') h += `<polygon points="${ps.map((p) => p.join(',')).join(' ')}" fill="rgba(90,180,255,.1)" stroke="${BLUE}" stroke-width="${2 / z}"/>`;
        else if (k === 'lights' || k === 'sounds') h += `<circle cx="${it.x}" cy="${it.y}" r="${15 / z}" fill="rgba(90,180,255,.18)" stroke="${BLUE}" stroke-width="${2 / z}"/>`;
        else h += `<rect x="${ps[0][0]}" y="${ps[0][1]}" width="${Math.max(...ps.map((p) => p[0])) - ps[0][0]}" height="${Math.max(...ps.map((p) => p[1])) - ps[0][1]}" fill="rgba(90,180,255,.08)" stroke="${BLUE}" stroke-width="${1.5 / z}" stroke-dasharray="${5 / z} ${3 / z}"/>`;
      }
      if (x0 < Infinity) {
        const pad = 8 / z;
        h = `<rect x="${x0 - pad}" y="${y0 - pad}" width="${x1 - x0 + pad * 2}" height="${y1 - y0 + pad * 2}" fill="none" stroke="${BLUE}" stroke-width="${1.5 / z}" stroke-dasharray="${8 / z} ${5 / z}" rx="${4 / z}"/>` + h;
      }
      mselEl.innerHTML = h;
    }
    const PREFIX = { objects: 'objeto', drawings: 'desenho', templates: 'molde', lights: 'luz', sounds: 'som' };
    const wallPrefix = (w) => (w.kind === 'door' ? 'porta' : w.kind === 'window' ? 'janela' : 'parede');
    // cópia dos itens selecionados (para copiar/colar e duplicar)
    function copyMsel() {
      if (!msel) return null;
      const out = {};
      for (const k of MKINDS) out[k] = [...msel[k]].map((id) => itemOf(k, id)).filter(Boolean).map((x) => JSON.parse(JSON.stringify(x)));
      return out;
    }
    // cola itens: ids novos; o grupo é deslocado (em quadrados inteiros) até "at" ou por "delta"
    function pasteItems(items, { at, delta } = {}) {
      if (!scene || !items) return 0;
      let dx = 0, dy = 0;
      const c = scene.cell;
      if (delta) { dx = delta.x; dy = delta.y; }
      else if (at) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const k of MKINDS) for (const it of items[k] || []) for (const [x, y] of itemPts(k, it)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        if (x0 < Infinity) { dx = Math.round((at.x - (x0 + x1) / 2) / c) * c; dy = Math.round((at.y - (y0 + y1) / 2) / c) * c; }
      }
      const next = emptySel();
      const wallIds = new Map();
      let n = 0;
      for (const k of MKINDS) {
        scene[k] = scene[k] || [];
        for (const src of items[k] || []) {
          const it = JSON.parse(JSON.stringify(src));
          const old = it.id;
          it.id = uid(k === 'walls' ? wallPrefix(it) : PREFIX[k], scene[k]);
          if (k === 'walls') wallIds.set(old, it.id);
          if (k === 'sounds') it.playing = false;
          moveItem(k, it, JSON.parse(JSON.stringify(it)), dx, dy);
          scene[k].push(it);
          next[k].add(it.id);
          n++;
        }
      }
      // ligações das portas/janelas copiadas apontam para as cópias (ou somem)
      for (const id of next.walls) { const w = itemOf('walls', id); if (w && w.links) w.links = w.links.map((l) => wallIds.get(l)).filter(Boolean); }
      V.explore(scene);
      renderAll();
      setMsel(next);
      return n;
    }
    function deleteMsel() {
      if (!msel || !scene) return 0;
      let n = 0;
      const walls = [...msel.walls].map((id) => itemOf('walls', id)).filter(Boolean);
      // só portas/janelas: devolve as paredes que elas substituíram
      if (walls.length && walls.every((w) => V.isOpening(w) || walls.some((o) => (o.links || []).includes(w.id)))) {
        for (const w of walls.filter((x) => V.isOpening(x))) if (scene.walls.includes(w)) { V.removeOpening(scene, w, (p) => uid(p, scene.walls)); n++; }
      } else {
        const ids = new Set(walls.map((w) => w.id));
        walls.forEach((w) => (w.links || []).forEach((l) => ids.add(l)));
        n += scene.walls.filter((w) => ids.has(w.id)).length;
        scene.walls = scene.walls.filter((w) => !ids.has(w.id));
      }
      for (const k of MKINDS) {
        if (k === 'walls') continue;
        const before = (scene[k] || []).length;
        scene[k] = (scene[k] || []).filter((x) => !msel[k].has(x.id));
        n += before - scene[k].length;
      }
      if (msel.objects.has(selObj)) selObj = null;
      V.explore(scene);
      setMsel(null);
      renderAll();
      return n;
    }
    function nudgeMsel(dx, dy) {
      if (!msel || !scene) return;
      for (const k of MKINDS) for (const id of msel[k]) { const it = itemOf(k, id); if (it) moveItem(k, it, JSON.parse(JSON.stringify(it)), dx, dy); }
      V.explore(scene);
      renderAll();
    }
    // retângulo sendo desenhado (gatilho, revelar/esconder névoa)
    function drawRect(a, b, color = '#ffc440') {
      overlay.innerHTML = '';
      if (!a || !b) return;
      mk('rect', { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y),
        fill: hexToRgba(color, 0.12), stroke: color, 'stroke-width': 2 / z, 'stroke-dasharray': `${8 / z} ${5 / z}` });
    }
    const WALL_COLOR = { wall: '#e6edf7', translucent: '#9be8ff', temp: '#c49bff', window: '#6fd6ff', door: '#ffb347' };
    function drawSegment(a, b, kind) {
      overlay.innerHTML = '';
      if (!a) return;
      const col = WALL_COLOR[kind] || '#e6edf7';
      if (b) {
        mk('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#000', 'stroke-opacity': 0.55, 'stroke-width': 10 / z, 'stroke-linecap': 'round' });
        mk('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: col, 'stroke-width': 4 / z, 'stroke-linecap': 'round', ...(kind === 'temp' ? { 'stroke-dasharray': `${12 / z} ${7 / z}` } : kind === 'translucent' ? { 'stroke-dasharray': `${2 / z} ${5 / z}` } : {}) });
        mk('circle', { cx: b.x, cy: b.y, r: 6 / z, fill: col });
      }
      mk('circle', { cx: a.x, cy: a.y, r: 6 / z, fill: col });
    }

    // prévia da porta/janela no quadrado sob o mouse: o quadrado, a porta, o que some e as ligações
    let lastHover = null;     // último ponto do mouse (para redesenhar ao girar)
    let turn = null;          // { key: quadrado, orient: graus } quando o mestre gira com R
    function cellOrient(cell) {
      const key = `${cell.gx},${cell.gy}`;
      if (turn && turn.key === key) return turn.orient;
      return V.orientAt(scene, cell, 'h').orient === 'h' ? 0 : 90;
    }
    function drawOpeningPreview(p) {
      const cell = V.cellAt(scene, p);
      if (cell.gx < 0 || cell.gy < 0 || cell.gx >= scene.cols || cell.gy >= scene.rows) { clearHover(); return; } // fora da cena
      lastHover = p;
      const orient = cellOrient(cell);
      const key = `${cell.gx},${cell.gy},${orient},${tool}`;
      if (hoverEdge === key) return;
      hoverEdge = key;
      const plan = V.planCell(scene, cell, orient);
      const old = (scene.walls || []).find((w) => w.kind === tool && Math.abs((w.x1 + w.x2) / 2 - (cell.x0 + cell.c / 2)) < 0.5 && Math.abs((w.y1 + w.y2) / 2 - (cell.y0 + cell.c / 2)) < 0.5 && V.rotOf(w) === orient % 360);
      const exists = !!old;
      const e = plan.door;
      overlay.innerHTML = '';
      mk('rect', { x: cell.x0, y: cell.y0, width: cell.c, height: cell.c, fill: exists ? 'rgba(255,107,94,0.12)' : 'rgba(90,180,255,0.14)', stroke: exists ? '#ff6b5e' : '#5ab4ff', 'stroke-width': 2 / z, 'stroke-dasharray': `${6 / z} ${4 / z}`, rx: 3 / z });
      for (const k of plan.cuts) mk('line', { x1: k.a[0], y1: k.a[1], x2: k.b[0], y2: k.b[1], stroke: '#ff6b5e', 'stroke-width': 4 / z, 'stroke-linecap': 'round', 'stroke-dasharray': `${3 / z} ${4 / z}` });
      for (const l of plan.links) mk('line', { x1: l[0], y1: l[1], x2: l[2], y2: l[3], stroke: '#3ddc84', 'stroke-width': 4 / z, 'stroke-linecap': 'round' });
      overlay.insertAdjacentHTML('beforeend', wallSvg({ ...e, kind: tool, id: '' }, `hm-wall k-${tool} preview${exists ? ' exists' : ''}`));
      const mx = (e.x1 + e.x2) / 2, my = (e.y1 + e.y2) / 2;
      const label = exists ? `Já tem ${tool === 'door' ? 'porta' : 'janela'} aqui` : `${orient}° · ${plan.joins ? 'liga nas paredes' : tool === 'door' ? 'porta' : 'janela'} · R gira`;
      const fs = 12 / z;
      const tx2 = mx + 14 / z, ty2 = my - 14 / z;
      mk('rect', { x: tx2 - 6 / z, y: ty2 - fs * 1.15, rx: 4 / z, height: fs * 1.6, width: label.length * fs * 0.56 + 12 / z, fill: 'rgba(8,16,32,.9)', stroke: exists ? '#ff6b5e' : plan.joins ? '#3ddc84' : '#8b97ab', 'stroke-width': 1 / z });
      mk('text', { x: tx2, y: ty2, fill: '#fff', 'font-size': fs, 'font-family': 'Segoe UI, sans-serif' }).textContent = label;
    }
    // prévia da luz que vai ser colocada: os dois raios na cor dela
    function drawLightPreview(p, free) {
      const L = (opts.lightPreview && opts.lightPreview()) || { bright: 4, dim: 8, color: '#ffb35c' };
      const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0;
      const x = free ? p.x : Math.floor((p.x - ox) / c) * c + c / 2 + ox, y = free ? p.y : Math.floor((p.y - oy) / c) * c + c / 2 + oy;
      hoverEdge = 'light';
      overlay.innerHTML = '';
      mk('circle', { cx: x, cy: y, r: L.dim * c, fill: hexToRgba(L.color, 0.08), stroke: L.color, 'stroke-width': 1.5 / z, 'stroke-dasharray': `${6 / z} ${4 / z}` });
      mk('circle', { cx: x, cy: y, r: Math.min(L.bright, L.dim) * c, fill: hexToRgba(L.color, 0.14), stroke: L.color, 'stroke-width': 1.5 / z });
      mk('circle', { cx: x, cy: y, r: 6 / z, fill: L.color });
    }
    const clearHover = () => { if (hoverEdge) { hoverEdge = null; overlay.innerHTML = ''; } lastHover = null; };
    root.addEventListener('pointerleave', () => { if (!drag) clearHover(); });
    // R gira a prévia da porta/janela (antes dos atalhos da mesa, que usam R para a régua):
    // toque = +45° (passa pelas diagonais); segurar = gira devagar (uma volta em 4 s) até soltar.
    let spinR = null; // { timer, raf, last, deg, holding }
    const setTurn = (deg) => {
      if (!lastHover) return;
      const cell = V.cellAt(scene, lastHover);
      turn = { key: `${cell.gx},${cell.gy}`, orient: ((Math.floor(deg) % 360) + 360) % 360 };
      hoverEdge = null;
      drawOpeningPreview(lastHover);
    };
    const spinFrame = (now) => {
      if (!spinR || !spinR.holding) return;
      spinR.deg = (spinR.deg + 90 * Math.min(0.1, (now - spinR.last) / 1000)) % 360;
      spinR.last = now;
      setTurn(spinR.deg);
      spinR.raf = requestAnimationFrame(spinFrame);
    };
    window.addEventListener('keydown', (e) => {
      if ((tool !== 'door' && tool !== 'window') || !lastHover || !scene || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key.toLowerCase() !== 'r' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat || spinR) return;
      spinR = { deg: cellOrient(V.cellAt(scene, lastHover)), holding: false };
      spinR.timer = setTimeout(() => { if (!spinR) return; spinR.holding = true; spinR.last = performance.now(); spinR.raf = requestAnimationFrame(spinFrame); }, 220);
    }, true);
    const stopSpin = () => {
      if (!spinR) return;
      clearTimeout(spinR.timer); cancelAnimationFrame(spinR.raf);
      if (!spinR.holding) setTurn((Math.floor(spinR.deg / 45) + 1) * 45);
      spinR = null;
    };
    window.addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'r' && spinR) { e.preventDefault(); e.stopImmediatePropagation(); stopSpin(); } }, true);
    window.addEventListener('blur', stopSpin);

    // retângulo encaixado nos quadrados (cobre os quadrados tocados pelo arrasto)
    function areaRect(a, b, free) {
      if (free) return { x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)), w: Math.round(Math.abs(b.x - a.x)), h: Math.round(Math.abs(b.y - a.y)) };
      const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0;
      const x0 = Math.floor((Math.min(a.x, b.x) - ox) / c) * c + ox, y0 = Math.floor((Math.min(a.y, b.y) - oy) / c) * c + oy;
      const x1 = Math.ceil((Math.max(a.x, b.x) - ox) / c) * c + ox, y1 = Math.ceil((Math.max(a.y, b.y) - oy) / c) * c + oy;
      return { x: x0, y: y0, w: Math.max(c, x1 - x0), h: Math.max(c, y1 - y0) };
    }

    /* ---------- encaixe ---------- */
    // pontas de parede: encaixam nos cantos da grade ou numa ponta já existente (Shift = livre)
    function snapPoint(p, free, skip) {
      if (free) return { x: Math.round(p.x), y: Math.round(p.y) };
      const near = 12 / z;
      let best = null, bd = near;
      for (const w of scene.walls || []) {
        if (w === skip) continue;
        for (const [x, y] of [[w.x1, w.y1], [w.x2, w.y2]]) {
          const d = Math.hypot(p.x - x, p.y - y);
          if (d < bd) { bd = d; best = { x, y }; }
        }
      }
      if (best) return best;
      const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0;
      // cantos e meios dos lados dos quadrados
      const h = c / 2;
      return { x: Math.round(Math.round((p.x - ox) / h) * h + ox), y: Math.round(Math.round((p.y - oy) / h) * h + oy) };
    }
    // distância de um ponto até um segmento
    function distSeg(p, w) {
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - w.x1) * dx + (p.y - w.y1) * dy) / l2));
      return Math.hypot(p.x - (w.x1 + t * dx), p.y - (w.y1 + t * dy));
    }

    /* ---------- mouse ---------- */
    let drag = null;
    const snapCell = (v, off) => { const c = scene.cell / 2; return Math.round((v - off) / c) * c + off; };
    // o ponto cai dentro da camada/objeto (considerando a rotação)?
    function hitBox(l, p) {
      const a = (-l.rot * Math.PI) / 180;
      const dx = p.x - l.x, dy = p.y - l.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      return Math.abs(lx) <= l.w / 2 && Math.abs(ly) <= l.h / 2;
    }
    const notify = (d, final) => {
      if (d.kind === 'object') { if (opts.onObjectChange) opts.onObjectChange(d.l, final); }
      else if (opts.onLayerChange) opts.onLayerChange(d.l, final);
    };
    const pan = (e) => ({ type: 'pan', x: e.clientX, y: e.clientY, tx, ty });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    root.addEventListener('pointerdown', (e) => {
      if (!scene) return;
      const p = toWorld(e.clientX, e.clientY);
      const tokEl = !spaceDown && (tool === 'select' || tool === 'layer') && e.target.closest('.hm-tok:not(.fogged)');
      const tok = tokEl && (scene.tokens || []).find((k) => k.id === tokEl.dataset.id);
      // botão direito num token: menu (mestre)
      if (tok && e.button === 2 && opts.onTokenMenu) { opts.onTokenMenu(tok, e.clientX, e.clientY); return; }
      // botão direito num desenho/molde (com a ferramenta de desenho ou de molde): apaga
      if (e.button === 2 && (tool === 'draw' || tool === 'template') && e.target.closest) {
        const el = e.target.closest('[data-annot]');
        const [k, id] = el ? el.dataset.annot.split(':') : [];
        const it = el && itemOf(k, id);
        if (it && canEditAnnot(it) && opts.onAnnotDelete) { opts.onAnnotDelete(k === 'templates' ? 'template' : 'drawing', id); return; }
      }
      const panning = e.button === 1 || e.button === 2 || (e.button === 0 && (tool === 'pan' || spaceDown));
      if (tok && e.button === 0 && opts.canMoveToken && opts.canMoveToken(tok)) {
        drag = { type: 'token', t: tok, dx: p.x - tok.x, dy: p.y - tok.y, el: tokEl, from: { x: tok.x, y: tok.y } };
        tokEl.classList.add('dragging');
      } else if (panning) {
        drag = pan(e);
      } else if (e.button === 0 && (tool === 'ping' || e.altKey) && !['layer', 'trigger', 'wall', 'window', 'door', 'wallsel', 'fogshow', 'foghide'].includes(tool)) {
        showPing(p.x, p.y, opts.pingColor ? opts.pingColor() : undefined);
        if (opts.onPing) opts.onPing(p.x, p.y);
        return;
      } else if (e.button === 0 && tool === 'ruler') {
        clearTimeout(rulerFade);
        // medição seguindo o mouse (depois de marcar trechos): o clique termina ali
        if (ruler && ruler.follow) {
          ruler.b = { x: p.x, y: p.y };
          ruler.follow = false; ruler.live = false;
          drawRuler();
          rulerFade = setTimeout(() => { if (!rulerActive()) endRuler(); }, 2600);
          return;
        }
        // começa no centro do quadrado clicado (Shift = no ponto exato); a ponta segue o mouse
        const a = A.snapCenter(scene, p, e.shiftKey);
        // Ctrl + clique logo depois de medir: continua a medição anterior a partir do fim dela
        ruler = e.ctrlKey && ruler ? { pts: [...ruler.pts, ruler.b], b: { x: p.x, y: p.y }, live: true } : { pts: [a], b: { x: p.x, y: p.y }, live: true };
        drag = { type: 'ruler' };
        drawRuler();
      } else if (e.button === 0 && tool === 'template') {
        drag = { type: 'tpl', o: A.snapOrigin(scene, p, e.shiftKey), t: null };
      } else if (e.button === 0 && tool === 'draw') {
        if (drawStyle.kind === 'text') { askText(p); return; }
        const q = [Math.round(p.x), Math.round(p.y)];
        drag = { type: 'draw', pts: [q, q] };
      } else if (e.button === 0 && (tool === 'trigger' || tool === 'fogshow' || tool === 'foghide')) {
        drag = { type: 'rect', a: p, b: p, color: tool === 'trigger' ? '#ffc440' : tool === 'fogshow' ? '#3ddc84' : '#ff6b5e' };
      } else if (e.button === 0 && tool === 'trigarea') {
        // área de gatilho: encaixa nos quadrados (Shift = livre)
        drag = { type: 'area', a: p, b: p, free: e.shiftKey };
      } else if (e.button === 0 && tool === 'pickpoint') {
        const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0;
        const x = e.shiftKey ? Math.round(p.x) : Math.floor((p.x - ox) / c) * c + c / 2 + ox;
        const y = e.shiftKey ? Math.round(p.y) : Math.floor((p.y - oy) / c) * c + c / 2 + oy;
        if (opts.onPickPoint) opts.onPickPoint(x, y);
        return;
      } else if (e.button === 0 && tool === 'select' && !opts.gm) {
        drag = { type: 'click', p, cx: e.clientX, cy: e.clientY };
      } else if (e.button === 0 && (tool === 'wall' || tool === 'translucent' || tool === 'temp')) {
        const a = snapPoint(p, e.shiftKey);
        drag = { type: 'newwall', a, b: null, kind: tool };
        drawSegment(a, null, tool);
      } else if (e.button === 0 && tool === 'light') {
        // coloca uma luz no centro do quadrado (Shift = livre)
        const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0;
        const x = e.shiftKey ? Math.round(p.x) : Math.floor((p.x - ox) / c) * c + c / 2 + ox;
        const y = e.shiftKey ? Math.round(p.y) : Math.floor((p.y - oy) / c) * c + c / 2 + oy;
        if (opts.onLightPlace) opts.onLightPlace(x, y);
        return;
      } else if (e.button === 0 && (tool === 'window' || tool === 'door')) {
        // porta e janela: ocupam o quadrado clicado; a parede de dentro some e as de fora se ligam
        const cell = V.cellAt(scene, p);
        if (cell.gx < 0 || cell.gy < 0 || cell.gx >= scene.cols || cell.gy >= scene.rows) return;
        const res = V.placeInCell(scene, cell, tool, cellOrient(cell), (prefix) => uid(prefix, scene.walls));
        hoverEdge = null;
        if (!res) return;
        V.explore(scene);
        renderAll();
        drawOpeningPreview(p);
        if (opts.onOpeningPlace) opts.onOpeningPlace(res.wall, res.joined);
        return;
      } else if (e.button === 0 && tool === 'wallsel') {
        const w = wallOf(selWall);
        const end = e.target.closest && e.target.closest('.hm-wall.sel .end');
        if (w && end && !V.isOpening(w)) {
          drag = { type: 'wallend', w, end: end.dataset.end };
        } else {
          // parede mais perto do clique
          let best = null, bd = 9 / z;
          for (const x of scene.walls || []) { const d = distSeg(p, x); if (d < bd) { bd = d; best = x; } }
          selWall = best ? best.id : null;
          if (opts.onWallSelect) opts.onWallSelect(selWall);
          renderWalls(); renderMarks();
          // porta e janela ficam presas ao lado do quadrado: só seleciona
          drag = best && !V.isOpening(best) ? { type: 'wallmove', w: best, p0: p, start: { ...best } } : best ? null : pan(e);
          if (!drag) return;
        }
      } else if (e.button === 0 && tool === 'layer') {
        const h = e.target.closest('[data-h]');
        const l = layerOf(selected);
        if (h && l && !l.locked) {
          drag = { type: h.dataset.h === 'rot' ? 'rot' : 'scale', kind: 'layer', l, start: { ...l }, p0: p };
        } else {
          // camada de cima que está sob o mouse
          const hit = [...(scene.layers || [])].reverse().find((ly) => !ly.hidden && hitBox(ly, p));
          selected = hit ? hit.id : null;
          if (opts.onLayerSelect) opts.onLayerSelect(selected);
          renderLayers(); renderTriggers(); renderSel();
          if (hit && !hit.locked) drag = { type: 'move', kind: 'layer', l: hit, start: { ...hit }, p0: p };
          else drag = pan(e);
        }
      } else if (e.button === 0 && tool === 'select' && opts.gm) {
        // mestre: objetos da mesa (alças quando selecionado); arrastar no vazio = caixa de seleção
        const h = e.target.closest('[data-h]');
        const o = objectOf(selObj);
        const hit = [...(scene.objects || [])].reverse().find((x) => hitBox(x, p));
        if (h && o && !o.locked && !msel) {
          drag = { type: h.dataset.h === 'rot' ? 'rot' : 'scale', kind: 'object', l: o, start: { ...o }, p0: p };
        } else if (!hit && !e.shiftKey && !(msel && hitMsel(p)) && pickAnnot(p)) {
          // clique num desenho ou molde: seleciona (Delete apaga) e já pode arrastar
          const a = pickAnnot(p);
          if (selObj) { selObj = null; if (opts.onObjectSelect) opts.onObjectSelect(null); renderObjects(); renderSel(); }
          const one = emptySel(); one[a.k].add(a.it.id);
          setMsel(one);
          drag = { type: 'group', p0: p, start: [{ k: a.k, it: a.it, s: JSON.parse(JSON.stringify(a.it)) }] };
        } else if (msel && !e.shiftKey && hitMsel(p)) {
          // arrastar a seleção: move o grupo inteiro
          const start = [];
          for (const k of MKINDS) for (const id of msel[k]) { const it = itemOf(k, id); if (it) start.push({ k, it, s: JSON.parse(JSON.stringify(it)) }); }
          drag = { type: 'group', p0: p, start };
        } else if (e.shiftKey) {
          // Shift + clique num objeto: põe/tira da seleção; Shift + arrastar: soma uma caixa à seleção
          const ah = !hit && pickAnnot(p);
          if (hit || ah) {
            const next = msel || emptySel();
            if (!msel && selObj) next.objects.add(selObj);
            const [k, id] = hit ? ['objects', hit.id] : [ah.k, ah.it.id];
            if (next[k].has(id)) next[k].delete(id); else next[k].add(id);
            selObj = null;
            if (opts.onObjectSelect) opts.onObjectSelect(null);
            renderObjects(); renderSel(); setMsel(next);
            return;
          }
          drag = { type: 'marquee', a: p, b: p, add: true, cx: e.clientX, cy: e.clientY };
        } else if (!hit) {
          drag = { type: 'marquee', a: p, b: p, add: false, cx: e.clientX, cy: e.clientY };
        } else {
          if (msel) setMsel(null);
          if ((hit ? hit.id : null) !== selObj) {
            selObj = hit ? hit.id : null;
            if (opts.onObjectSelect) opts.onObjectSelect(selObj);
            renderObjects(); renderSel();
          }
          if (!hit.locked) drag = { type: 'move', kind: 'object', l: hit, start: { ...hit }, p0: p };
          else return;
        }
      } else return;
      root.setPointerCapture(e.pointerId);
      root.classList.add('hm-dragging');
    });
    root.addEventListener('pointermove', (e) => {
      if (!drag && ruler && ruler.follow && scene) { ruler.b = toWorld(e.clientX, e.clientY); drawRuler(); return; }
      if (!drag) {
        if (scene && (tool === 'door' || tool === 'window') && !spaceDown) drawOpeningPreview(toWorld(e.clientX, e.clientY));
        else if (scene && tool === 'light' && !spaceDown) drawLightPreview(toWorld(e.clientX, e.clientY), e.shiftKey);
        else clearHover();
        return;
      }
      const p = toWorld(e.clientX, e.clientY);
      if (drag.type === 'pan') {
        tx = drag.tx + (e.clientX - drag.x);
        ty = drag.ty + (e.clientY - drag.y);
        apply();
      } else if (drag.type === 'ruler') {
        ruler.b = { x: p.x, y: p.y };
        drawRuler();
      } else if (drag.type === 'tpl') {
        if (Math.hypot(p.x - drag.o.x, p.y - drag.o.y) < scene.cell * 0.4 && !drag.t) return;
        const v = A.snapVector(scene, drag.o, p, e.shiftKey);
        drag.t = { shape: tplStyle.shape, color: tplStyle.color, x: drag.o.x, y: drag.o.y, dx: v.dx, dy: v.dy };
        previewAnnot('templates', drag.t);
      } else if (drag.type === 'draw') {
        const q = [Math.round(p.x), Math.round(p.y)];
        const k = drawStyle.kind;
        if (k === 'free') {
          const last = drag.pts[drag.pts.length - 1];
          if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= 2 / z) drag.pts.push(q);
        } else {
          const a = drag.pts[0];
          let b = q;
          if (e.shiftKey) { // Shift: linha de 45 em 45°, retângulo/elipse viram quadrado/círculo
            const dx = q[0] - a[0], dy = q[1] - a[1];
            if (k === 'line') { const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), L = Math.hypot(dx, dy); b = [Math.round(a[0] + Math.cos(ang) * L), Math.round(a[1] + Math.sin(ang) * L)]; }
            else { const m = Math.max(Math.abs(dx), Math.abs(dy)); b = [a[0] + Math.sign(dx || 1) * m, a[1] + Math.sign(dy || 1) * m]; }
          }
          drag.pts = [a, b];
        }
        drag.moved = true;
        previewAnnot('drawings', { kind: k, pts: drag.pts, color: drawStyle.color, width: drawStyle.width, fill: drawStyle.fill, gmOnly: !!(opts.gm && drawStyle.gmOnly) });
      } else if (drag.type === 'marquee') {
        drag.b = p;
        if (Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) > 4) { drag.moved = true; drawRect(drag.a, drag.b, '#5ab4ff'); }
      } else if (drag.type === 'group') {
        let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
        if (!drag.moved && Math.hypot(dx, dy) < 4 / z) return;
        if (!e.shiftKey) { const h2 = scene.cell / 2; dx = Math.round(dx / h2) * h2; dy = Math.round(dy / h2) * h2; } // encaixa de meio em meio quadrado (Shift = livre)
        dx = Math.round(dx); dy = Math.round(dy);
        for (const g of drag.start) moveItem(g.k, g.it, g.s, dx, dy);
        drag.moved = true;
        renderAll();
      } else if (drag.type === 'rect') {
        drag.b = p;
        drawRect(drag.a, drag.b, drag.color);
      } else if (drag.type === 'area') {
        drag.b = p;
        const r = areaRect(drag.a, drag.b, drag.free || e.shiftKey);
        drawRect({ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, '#b48cff');
      } else if (drag.type === 'click') {
        if (Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) > 5) drag.moved = true;
      } else if (drag.type === 'newwall') {
        drag.b = snapPoint(p, e.shiftKey);
        drawSegment(drag.a, drag.b, drag.kind);
      } else if (drag.type === 'wallend') {
        const q = snapPoint(p, e.shiftKey, drag.w);
        drag.w['x' + drag.end] = q.x; drag.w['y' + drag.end] = q.y;
        drag.moved = true;
        renderWalls(); renderMarks();
      } else if (drag.type === 'wallmove') {
        let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
        if (!drag.moved && Math.hypot(dx, dy) < 4 / z) return;
        if (!e.shiftKey) { const h = scene.cell / 2; dx = Math.round(dx / h) * h; dy = Math.round(dy / h) * h; }
        const w = drag.w, s = drag.start;
        w.x1 = Math.round(s.x1 + dx); w.y1 = Math.round(s.y1 + dy); w.x2 = Math.round(s.x2 + dx); w.y2 = Math.round(s.y2 + dy);
        drag.moved = true;
        renderWalls(); renderMarks();
      } else if (drag.type === 'token') {
        const t = drag.t;
        let x = p.x - drag.dx, y = p.y - drag.dy;
        if (!e.shiftKey) { // encaixa no centro do quadrado (Shift = livre)
          const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0;
          const even = Math.round(t.size || 1) % 2 === 0;
          x = even ? Math.round((x - ox) / c) * c + ox : Math.floor((x - ox) / c) * c + c / 2 + ox;
          y = even ? Math.round((y - oy) / c) * c + oy : Math.floor((y - oy) / c) * c + c / 2 + oy;
        }
        // O token desenhado segue o mouse; a posição de verdade (e a visão) só acompanha se o caminho
        // estiver livre. Forçar contra a parede nunca mostra o que há do outro lado.
        const cand = { x: Math.round(x), y: Math.round(y) };
        const free = opts.passWalls && opts.passWalls(e);
        drag.blocked = !free && V.blocked(scene, drag.from, cand);
        drag.ghost = cand;
        t.x = drag.blocked ? drag.from.x : cand.x;
        t.y = drag.blocked ? drag.from.y : cand.y;
        drag.moved = true;
        drag.el.classList.toggle('blocked', drag.blocked);
        renderTokens();
        if (t.light) renderLights();
        if (t.vision || t.light) queueFog();
      } else if (drag.type === 'move') {
        const l = drag.l, s = drag.start;
        l.x = s.x + (p.x - drag.p0.x);
        l.y = s.y + (p.y - drag.p0.y);
        if (e.shiftKey) { l.x = snapCell(l.x, scene.gridOffX || 0); l.y = snapCell(l.y, scene.gridOffY || 0); } // Shift: encaixa na grade
        l.x = Math.round(l.x); l.y = Math.round(l.y);
        drag.moved = true;
        renderAll(); notify(drag, false);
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
        renderAll(); notify(drag, false);
      } else if (drag.type === 'rot') {
        const l = drag.l;
        let deg = (Math.atan2(p.y - l.y, p.x - l.x) * 180) / Math.PI + 90;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15; // Shift: de 15 em 15 graus
        deg = ((Math.round(deg) + 540) % 360) - 180;
        l.rot = deg;
        drag.moved = true;
        renderAll(); notify(drag, false);
      }
    });
    const end = (e) => {
      const d = drag;
      drag = null;
      root.classList.remove('hm-dragging');
      if (!d) return;
      if (d.type === 'ruler' && ruler) {
        if (ruler.pts.length > 1) {
          // já marcou trechos: solta o botão e a régua continua seguindo o mouse até o próximo clique
          ruler.follow = true;
          drawRuler();
        } else {
          ruler.live = false;
          drawRuler();
          // continua na tela um pouco (Ctrl + clique nesse tempo continua a medição)
          rulerFade = setTimeout(() => { if (!rulerActive()) endRuler(); }, 2600);
        }
      }
      if (d.type === 'tpl') {
        overlay.innerHTML = '';
        if (d.t && opts.onAnnotAdd) opts.onAnnotAdd('template', d.t);
      }
      if (d.type === 'draw') {
        overlay.innerHTML = '';
        const k = drawStyle.kind;
        let pts = d.pts;
        if (k === 'free') pts = A.simplify(pts, 1.2 / z);
        const b = A.drawingBox({ kind: k, pts, width: 0 });
        if (d.moved && (b.x1 - b.x0 >= 3 || b.y1 - b.y0 >= 3) && opts.onAnnotAdd) {
          opts.onAnnotAdd('drawing', { kind: k, pts, color: drawStyle.color, width: drawStyle.width, fill: drawStyle.fill, gmOnly: !!(opts.gm && drawStyle.gmOnly) });
        }
      }
      if (d.type === 'marquee') {
        overlay.innerHTML = '';
        if (!d.moved) {
          // clique no vazio: tira a seleção (e, editando áreas de gatilho, seleciona a área clicada)
          if (!d.add) {
            setMsel(null);
            if (selObj) { selObj = null; if (opts.onObjectSelect) opts.onObjectSelect(null); renderObjects(); renderSel(); }
            if (areasShown) {
              const p = d.a;
              const a = [...(scene.triggers || [])].reverse().find((t) => p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h);
              if (a) { selArea = a.id; renderAreas(); if (opts.onAreaSelect) opts.onAreaSelect(a.id); }
            }
          }
        } else {
          const r = { x0: Math.min(d.a.x, d.b.x), y0: Math.min(d.a.y, d.b.y), x1: Math.max(d.a.x, d.b.x), y1: Math.max(d.a.y, d.b.y) };
          const next = boxSelect(r, d.add);
          const total = MKINDS.reduce((n, k) => n + next[k].size, 0);
          if (total === 1 && next.objects.size === 1) {
            // um objeto só: seleção normal (com alças)
            setMsel(null);
            selObj = [...next.objects][0];
            if (opts.onObjectSelect) opts.onObjectSelect(selObj);
            renderObjects(); renderSel();
          } else {
            if (selObj) { selObj = null; if (opts.onObjectSelect) opts.onObjectSelect(null); renderObjects(); renderSel(); }
            setMsel(next);
          }
        }
      }
      if (d.type === 'group' && d.moved) {
        V.explore(scene);
        renderAll();
        if (opts.onMultiEdit) opts.onMultiEdit('move');
      }
      if (d.type === 'rect') {
        overlay.innerHTML = '';
        const { a, b } = d;
        const r = { x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)), w: Math.round(Math.abs(b.x - a.x)), h: Math.round(Math.abs(b.y - a.y)) };
        if (r.w >= 10 && r.h >= 10) {
          if (tool === 'trigger' && opts.onTriggerDraw) opts.onTriggerDraw(r);
          if ((tool === 'fogshow' || tool === 'foghide') && opts.onFogRect) opts.onFogRect(r, tool === 'fogshow');
        }
      }
      if (d.type === 'area') {
        overlay.innerHTML = '';
        const r = areaRect(d.a, d.b, d.free || (e && e.shiftKey));
        if (r.w >= 10 && r.h >= 10 && opts.onAreaDraw) opts.onAreaDraw(r);
      }
      if (d.type === 'click' && !d.moved && opts.onMapClick) opts.onMapClick(d.p.x, d.p.y);
      if (d.type === 'newwall') {
        overlay.innerHTML = '';
        const { a, b } = d;
        if (b && Math.hypot(b.x - a.x, b.y - a.y) >= 4) {
          const w = { id: uid('parede', scene.walls), kind: d.kind, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
          if (d.kind === 'temp') w.seen = false;
          scene.walls.push(w);
          V.explore(scene);
          renderAll();
          if (opts.onWallsChange) opts.onWallsChange(w, true);
        }
      }
      if ((d.type === 'wallend' || d.type === 'wallmove') && d.moved) {
        if (d.w.x1 === d.w.x2 && d.w.y1 === d.w.y2) { scene.walls.splice(scene.walls.indexOf(d.w), 1); selWall = null; }
        V.explore(scene);
        renderAll();
        if (opts.onWallsChange) opts.onWallsChange(d.w, true);
      }
      if (d.l && d.moved) notify(d, true);
      if (d.type === 'token') {
        d.el.classList.remove('dragging', 'blocked');
        if (!d.moved) return;
        const t = d.t;
        if (d.blocked) {
          t.x = d.from.x; t.y = d.from.y;
          renderAll();
          if (opts.onBlocked) opts.onBlocked(t);
          return;
        }
        V.explore(scene);
        renderAll();
        if (opts.onTokenMove) opts.onTokenMove(t, d.from);
      }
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

    tool = null;
    setTool('select');
    return {
      setScene, setTool, fit, home, showPing, centerOn, viewCenter,
      zoomBy: (f) => zoomAt(f),
      panBy(dx, dy = 0) { tx += dx; ty += dy; apply(); },
      worldAt: toWorld,
      // ponto do mapa → posição na tela
      screenAt(x, y) { const r = root.getBoundingClientRect(); return { x: r.left + tx + x * z, y: r.top + ty + y * z }; },
      select(id) { selected = id; if (scene) renderAll(); },
      selectObject(id) { selObj = id; if (scene) renderAll(); },
      selectWall(id) { selWall = id; if (scene) renderAll(); },
      showAreas(on) { if (areasShown === !!on) return; areasShown = !!on; if (scene) renderAreas(); },
      selectArea(id) { selArea = id; if (scene) renderAreas(); },
      showWalls(on) { if (wallsShown === !!on) return; wallsShown = !!on; root.classList.toggle('hm-walls-on', wallsShown); if (scene) renderAll(); },
      setFogPreview(on) { fogPreview = !!on; if (scene) renderAll(); },
      previewGrid(on) { gridPreview = !!on; drawGrid(); },
      refresh() { if (scene) renderAll(); },
      // posição de um token vinda de fora (outro jogador / mestre)
      moveToken(id, x, y) {
        const t = scene && (scene.tokens || []).find((k) => k.id === id);
        if (!t || (drag && drag.t === t)) return;
        t.x = x; t.y = y;
        V.explore(scene);
        renderAll();
      },
      get zoom() { return z; },
      get tool() { return tool; },
      get selectedObject() { return selObj; },
      get selectedWall() { return selWall; },
      // desenho e moldes
      setDrawStyle(s) { drawStyle = { ...drawStyle, ...s }; },
      setTemplateStyle(s) { tplStyle = { ...tplStyle, ...s }; },
      get drawStyle() { return { ...drawStyle }; },
      get templateStyle() { return { ...tplStyle }; },
      // seleção múltipla (mestre)
      get multiCount() { return mselSize(); },
      clearMulti() { setMsel(null); },
      selectAll() { if (!scene) return; const all = emptySel(); for (const k of MKINDS) for (const it of scene[k] || []) all[k].add(it.id); setMsel(all); },
      dropFromMulti(kind) { if (!msel) return; msel[kind].clear(); setMsel(msel); },
      copyMulti: copyMsel,
      pasteItems,
      deleteMulti: deleteMsel,
      nudgeMulti: nudgeMsel,
    };
  }

  window.HidroMap = { create };
})();
