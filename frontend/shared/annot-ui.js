// Botões das ferramentas de molde de área e de desenho na barra da esquerda (mestre e jogador).
// Cada mesa monta a barra dela; este arquivo dá os itens, os controles (cor, espessura...) e
// traduz o id da ferramenta ('tpl-cone', 'draw-rect'...) para o mapa ('template' / 'draw').
(function () {
  const ICONS = {
    tplCircle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity=".18"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/></svg>',
    tplCone: '<svg viewBox="0 0 24 24"><path d="M4 12L19 5a8.5 8.5 0 0 1 0 14z" fill="currentColor" fill-opacity=".18"/><circle cx="4" cy="12" r="1.6" fill="currentColor"/></svg>',
    tplLine: '<svg viewBox="0 0 24 24"><path d="M4 15.5l15-9 1.6 2.6-15 9z" fill="currentColor" fill-opacity=".18"/><circle cx="4.8" cy="16.8" r="1.6" fill="currentColor"/></svg>',
    tplSquare: '<svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor" fill-opacity=".18"/><circle cx="5" cy="5" r="1.6" fill="currentColor"/></svg>',
    tplCat: '<svg viewBox="0 0 24 24"><path d="M3 12L17 5.5a8 8 0 0 1 0 13z" fill="currentColor" fill-opacity=".15"/><circle cx="17" cy="12" r="4" stroke-dasharray="2 2"/></svg>',
    drawFree: '<svg viewBox="0 0 24 24"><path d="M3 17c3-5 5 2 8-3s4-7 7-4 2 6 3 7"/></svg>',
    drawLine: '<svg viewBox="0 0 24 24"><path d="M5 19L19 5"/><circle cx="5" cy="19" r="1.6" fill="currentColor"/><circle cx="19" cy="5" r="1.6" fill="currentColor"/></svg>',
    drawRect: '<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="1.5"/></svg>',
    drawEllipse: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="8.5" ry="6"/></svg>',
    drawText: '<svg viewBox="0 0 24 24"><path d="M5 6V4h14v2M12 4v16M9 20h6"/></svg>',
    drawCat: '<svg viewBox="0 0 24 24"><path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    fill: '<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="1.5" fill="currentColor" fill-opacity=".45"/></svg>',
    gmOnly: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/></svg>',
  };
  window.HidroAnnotIcons = ICONS;
  const SWATCHES = ['#ff5a5a', '#ff9f43', '#ffd25a', '#3ddc84', '#5ab4ff', '#b48cff', '#ffffff', '#1b1b1b'];
  const WIDTHS = [2, 4, 8, 14];
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  let draw = store.get('hidro.drawStyle', { color: '#ff5a5a', width: 4, fill: false, gmOnly: false });
  let tpl = store.get('hidro.tplStyle', { color: '#ff7a3c' });
  const last = store.get('hidro.toolLast', {});
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const TPL = [
    ['tpl-circle', 'circle', 'tplCircle', 'Círculo (raio a partir do canto da grade)'],
    ['tpl-cone', 'cone', 'tplCone', 'Cone (largura = comprimento)'],
    ['tpl-line', 'line', 'tplLine', 'Linha (1 quadrado de largura)'],
    ['tpl-square', 'square', 'tplSquare', 'Quadrado / cubo (a partir do canto)'],
  ];
  const DRAW = [
    ['draw-free', 'free', 'drawFree', 'Traço livre'],
    ['draw-line', 'line', 'drawLine', 'Linha (Shift: 45°)'],
    ['draw-rect', 'rect', 'drawRect', 'Retângulo (Shift: quadrado)'],
    ['draw-ellipse', 'ellipse', 'drawEllipse', 'Elipse (Shift: círculo)'],
    ['draw-text', 'text', 'drawText', 'Texto (clique no mapa e escreva)'],
  ];
  const TOOL_LAYER = {};
  // grupos da barra: moldes ficam em Medição, desenho e texto em Anotação (junto com a marcação)
  TPL.forEach(([id]) => (TOOL_LAYER[id] = 'measure'));
  DRAW.forEach(([id]) => (TOOL_LAYER[id] = 'annot'));

  const colorCtl = (kind, color) => `<label class="sub anno-color" data-tip="Cor"><input type="color" data-anno="${kind}-color" value="${esc(color)}" /><i style="background:${esc(color)}"></i></label>`
    + `<span class="anno-sw">${SWATCHES.map((c) => `<button class="sw" data-anno="${kind}-sw" data-c="${c}" style="background:${c}" data-tip="${c}"></button>`).join('')}</span>`;

  function templateItems(gm) {
    return [
      { html: () => '<span class="vsep"></span>' },
      ...TPL.map(([id, , icon, tip]) => ({ tool: id, icon, tip: `Molde: ${tip} · arraste a partir da origem · Shift: livre/45° · botão direito apaga` })),
      { html: () => '<span class="vsep"></span>' + colorCtl('tpl', tpl.color) },
      { act: 'tpl-clear', icon: 'trash', tip: gm === false ? 'Apagar os meus moldes' : 'Apagar todos os moldes da cena' },
    ];
  }
  function drawItems(gm) {
    return [
      { html: () => '<span class="vsep"></span>' },
      ...DRAW.map(([id, , icon, tip]) => ({ tool: id, icon, tip: `Desenho: ${tip} · botão direito apaga` })),
      { html: () => '<span class="vsep"></span>' + colorCtl('draw', draw.color)
        + `<button class="sub anno-w" data-anno="draw-width" data-tip="Espessura (texto: tamanho)"><i style="width:${draw.width + 2}px;height:${draw.width + 2}px"></i></button>`
        + `<button class="sub${draw.fill ? ' toggle-on' : ''}" data-anno="draw-fill" data-tip="Preencher retângulo/elipse">${ICONS.fill}</button>`
        + (gm ? `<button class="sub${draw.gmOnly ? ' toggle-on' : ''}" data-anno="draw-gm" data-tip="Só o mestre vê os próximos desenhos">${ICONS.gmOnly}</button>` : '') },
      { act: 'draw-clear', icon: 'trash', tip: gm ? 'Apagar todos os desenhos da cena' : 'Apagar os meus desenhos' },
    ];
  }
  const textSize = (w) => 14 + w * 3;
  // id da ferramenta → ferramenta do mapa (e ajusta o estilo)
  function apply(id, map) {
    const t = TPL.find((x) => x[0] === id);
    if (t) { map.setTemplateStyle({ shape: t[1], color: tpl.color }); return 'template'; }
    const d = DRAW.find((x) => x[0] === id);
    if (d) { map.setDrawStyle({ kind: d[1], ...draw, size: textSize(draw.width) }); return 'draw'; }
    return id;
  }
  // última ferramenta usada em cada grupo (abrir o grupo volta para ela)
  const lastTool = (layer) => last[layer] || null;
  const remember = (layer, id) => { if (layer) { last[layer] = id; store.set('hidro.toolLast', last); } };
  // liga os controles de cor/espessura da barra aberta
  function wire(fly, map, rerender) {
    const setDraw = (patch) => { draw = { ...draw, ...patch }; store.set('hidro.drawStyle', draw); map.setDrawStyle({ ...draw, size: textSize(draw.width) }); };
    const setTpl = (patch) => { tpl = { ...tpl, ...patch }; store.set('hidro.tplStyle', tpl); map.setTemplateStyle(tpl); };
    fly.querySelectorAll('[data-anno]').forEach((el) => {
      const a = el.dataset.anno;
      if (a === 'draw-color' || a === 'tpl-color') {
        el.addEventListener('input', () => { (a === 'draw-color' ? setDraw : setTpl)({ color: el.value }); el.nextElementSibling.style.background = el.value; });
        el.addEventListener('change', rerender);
      } else el.addEventListener('click', () => {
        if (a === 'draw-sw') setDraw({ color: el.dataset.c });
        if (a === 'tpl-sw') setTpl({ color: el.dataset.c });
        if (a === 'draw-width') setDraw({ width: WIDTHS[(WIDTHS.indexOf(draw.width) + 1) % WIDTHS.length] });
        if (a === 'draw-fill') setDraw({ fill: !draw.fill });
        if (a === 'draw-gm') setDraw({ gmOnly: !draw.gmOnly });
        rerender();
      });
    });
  }
  window.HidroAnnotUI = { ICONS, TOOL_LAYER, templateItems, drawItems, apply, lastTool, remember, wire };
})();
