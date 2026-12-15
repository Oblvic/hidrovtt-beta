// Blocos da ficha: cada um é um pedaço posicionado livremente (x, y, largura, altura) numa folha.
// Este arquivo sabe desenhar cada tipo (HidroSheetBlocks.render) e descrever as opções de cada tipo
// para o editor (HidroSheetBlocks.META). Os eventos ficam em sheet.js (por data-atributos).
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const F = () => window.HidroFormula;
  const sgn = (n) => F().signed(n);
  const ICON = {
    minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    dice: '<svg viewBox="0 0 24 24"><path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 2v20M3 7l18 10M21 7L3 17"/></svg>',
  };
  // molduras e ornamentos (SVG próprio; a cor vem do tema da ficha)
  const ORN = {
    shield: '<svg class="sb-frame" viewBox="0 0 100 116" preserveAspectRatio="none" aria-hidden="true"><path class="f" d="M50 3 L93 15 V56 C93 86 73 104 50 113 C27 104 7 86 7 56 V15 Z"/><path class="l" d="M50 10 L86 20 V56 C86 81 69 97 50 105 C31 97 14 81 14 56 V20 Z"/><path class="g" d="M50 0 l4 5 -4 5 -4 -5z M50 106 l4 5 -4 5 -4 -5z"/></svg>',
    hex: '<svg class="sb-frame" viewBox="0 0 100 88" preserveAspectRatio="none" aria-hidden="true"><path class="f" d="M24 3 H76 L97 44 L76 85 H24 L3 44 Z"/><path class="l" d="M28 10 H72 L89 44 L72 78 H28 L11 44 Z"/></svg>',
    banner: '<svg class="sb-frame" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><path class="f" d="M14 4 H186 L198 20 L186 36 H14 L2 20 Z"/><path class="l" d="M20 9 H180 L189 20 L180 31 H20 L11 20 Z"/></svg>',
    crest: '<svg class="sb-frame" viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true"><path class="f" d="M8 22 L50 3 L92 22 V117 H8 Z"/><path class="l" d="M14 26 L50 10 L86 26 V111 H14 Z"/><path class="g" d="M50 0 l5 6 -5 6 -5 -6z"/></svg>',
    ring: '<svg class="sb-ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="f" cx="50" cy="50" r="46"/><circle class="t" cx="50" cy="50" r="42.5"/><circle class="l" cx="50" cy="50" r="38"/><path class="g" d="M50 0 l4 5 -4 5 -4 -5z M50 90 l4 5 -4 5 -4 -5z M0 50 l5 -4 5 4 -5 4z M90 50 l5 -4 5 4 -5 4z"/></svg>',
    orbit: '<svg class="sb-orbit" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.7 6.1 6.6.6-5 4.4 1.5 6.5L12 16.7l-5.8 3.4 1.5-6.5-5-4.4 6.6-.6z"/></svg>',
    skull: '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="sk" d="M24 4C13.5 4 6 11.2 6 20.5c0 5.6 2.6 9.7 6.5 12.2V39a3 3 0 0 0 3 3h3v-4h3v4h5v-4h3v4h3a3 3 0 0 0 3-3v-6.3c3.9-2.5 6.5-6.6 6.5-12.2C42 11.2 34.5 4 24 4z"/><path class="ey" d="M17 18.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM31 18.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM24 27.5l2.6 5h-5.2z"/></svg>',
    fire: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.6 3-2.6 4.6-2.6 7.6 0 1.5 1 2.6 2.3 2.6-1.6-2.4 1.5-3.9 1.7-6.2 2.6 1.8 4.1 4.4 4.1 7a5.5 5.5 0 0 1-11 0c0-1.5.5-2.9 1.4-4C7.3 4.8 10.4 3.6 12 2.5z"/><path d="M4 21l16-3M4 18l16 3"/></svg>',
    tent: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L2.5 20.5h19z"/><path d="M12 3v17.5M12 11l-3.6 9.5M12 11l3.6 9.5"/><path d="M18 4.2a2.4 2.4 0 1 0 1.9 3.6 2.9 2.9 0 0 1-1.9-3.6z"/></svg>',
    species: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="3.2"/><path d="M5.5 21v-2.5A6.5 6.5 0 0 1 12 12a6.5 6.5 0 0 1 6.5 6.5V21"/><path d="M4 9.5l-2 -1.5M20 9.5l2-1.5"/></svg>',
    background: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h11a3 3 0 0 1 0 6h-1v8a3 3 0 0 1-3 3H5a3 3 0 0 1 0-6h1z"/><path d="M6 15V4a3 3 0 0 0-3 3v1h3M9.5 8h4M9.5 11.5h4"/></svg>',
    class: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3l9.5 9.5M3.5 3.5L4 7l2 .5M20 3l-9.5 9.5M20.5 3.5L20 7l-2 .5"/><path d="M7.5 14.5l-3 3M5.5 13.5l4.5 4.5M16.5 14.5l3 3M18.5 13.5L14 18"/><path d="M4 18.5l1.5 1.5M20 18.5L18.5 20"/></svg>',
    hood: '<svg viewBox="0 0 120 140" aria-hidden="true"><path class="hd" d="M60 8C34 8 20 32 20 58v26c0 8-6 16-14 24l-2 32h112l-2-32c-8-8-14-16-14-24V58C100 32 86 8 60 8z"/><path class="fc" d="M60 34c-17 0-27 13-27 30 0 18 12 34 27 34s27-16 27-34c0-17-10-30-27-30z"/><path class="ey" d="M40 62c5-3 13-3 16 3-6 3-12 2-16-3zM80 62c-5-3-13-3-16 3 6 3 12 2 16-3z"/></svg>',
  };
  const CARD_ICONS = { species: ORN.species, background: ORN.background, class: ORN.class, star: ORN.star };
  // ícone padrão de cada catálogo de características
  ORN.origin = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21V11M12 11C12 7 9 4 5 4c0 4 3 7 7 7zM12 13c0-3.5 2.5-6 6-6 0 3.5-2.5 6-6 6z"/></svg>';
  const TRAIT_ICON = { race: ORN.species, background: ORN.background, class: ORN.class, origin: ORN.origin };
  const TRAIT_CARD = new Set(['race', 'background', 'class', 'origin']);
  // "campo:catálogo[=categoria], …" → seções do bloco de características
  function traitSections(list) {
    return String(list || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
      const [field, rest = ''] = x.split(':');
      const [kind, filter = ''] = rest.split('=');
      return { field: field.trim(), kind: kind.trim(), filter: filter.trim() };
    });
  }
  const findTrait = (cat, kind, name) => ((cat && cat[kind]) || []).find((e) => e.name.toLocaleLowerCase('pt-BR') === String(name).toLocaleLowerCase('pt-BR')) || null;
  function traitIcon(e, kind, x) {
    if (e && e.icon && window.HidroEntryIcons) return window.HidroEntryIcons.html(e.icon, 'item', x.assetUrl);
    return TRAIT_ICON[kind] || ORN.star;
  }
  const splitTags = (v) => String(v == null ? '' : v).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  const XP_DEFAULT = '0,300,900,2700,6500,14000,23000,34000,48000,64000,85000,100000,120000,140000,165000,195000,225000,265000,305000,355000';

  // opções por tipo: { name, w, h (tamanho ao criar), props: [{ k, label, type, options|src, def }] }
  // src: 'attrs' | 'res' | 'fields' | 'bind' preenchem uma lista de escolha com o modelo
  const META = {
    title: { name: 'Nome e descrição', w: 420, h: 56, props: [{ k: 'noSub', label: 'Só o nome (sem descrição)', type: 'bool' }] },
    portrait: { name: 'Retrato', w: 200, h: 236, props: [{ k: 'shape', label: 'Formato', type: 'select', options: [['rect', 'Retângulo'], ['round', 'Redondo']] }, { k: 'fade', label: 'Degradê embaixo', type: 'bool' }] },
    attrs: { name: 'Atributos (todos)', w: 556, h: 88, props: [{ k: 'cols', label: 'Colunas', type: 'number', def: 6 }, { k: 'style', label: 'Estilo', type: 'select', options: [['card', 'Cartões'], ['shield', 'Brasões'], ['row', 'Linhas']] }] },
    attr: { name: 'Um atributo', w: 90, h: 88, props: [{ k: 'key', label: 'Atributo', type: 'select', src: 'attrs' }] },
    skills: { name: 'Perícias', w: 274, h: 352, props: [{ k: 'title', label: 'Título', type: 'text', def: 'Perícias' }, { k: 'showAttr', label: 'Mostrar atributo', type: 'bool', def: '1' }] },
    saves: { name: 'Testes de resistência', w: 270, h: 184, props: [{ k: 'title', label: 'Título', type: 'text', def: 'Testes de resistência' }, { k: 'style', label: 'Estilo', type: 'select', options: [['list', 'Lista'], ['grid', 'Grade compacta']] }] },
    res: { name: 'Recurso (barra, pontos…)', w: 200, h: 56, props: [{ k: 'key', label: 'Recurso', type: 'select', src: 'res' }, { k: 'style', label: 'Estilo', type: 'select', options: [['bar', 'Barra'], ['ornate', 'Barra grossa ornamentada'], ['dots', 'Bolinhas'], ['number', 'Número']] }, { k: 'title', label: 'Título (opcional)', type: 'text' }, { k: 'die', label: 'Campo do dado (ex.: dado de vida)', type: 'select', src: 'fields' }] },
    stat: { name: 'Valor (campo, cálculo…)', w: 96, h: 66, props: [{ k: 'bind', label: 'Mostrar', type: 'select', src: 'bind' }, { k: 'label', label: 'Rótulo (opcional)', type: 'text' }, { k: 'style', label: 'Estilo', type: 'select', options: [['box', 'Caixa'], ['badge', 'Distintivo'], ['shield', 'Escudo'], ['hex', 'Hexágono'], ['banner', 'Faixa'], ['plain', 'Simples']] }, { k: 'signed', label: 'Mostrar com + ou −', type: 'bool' }, { k: 'roll', label: 'Rolar ao clicar (fórmula)', type: 'text' }] },
    field: { name: 'Campo de texto', w: 200, h: 52, props: [{ k: 'key', label: 'Campo', type: 'select', src: 'fields' }, { k: 'noLabel', label: 'Esconder rótulo', type: 'bool' }] },
    items: { name: 'Lista de itens', w: 360, h: 300, props: [] },
    abilities: { name: 'Lista de habilidades', w: 360, h: 300, props: [] },
    notes: { name: 'Anotações', w: 360, h: 200, props: [] },
    label: { name: 'Texto solto', w: 200, h: 30, props: [{ k: 'text', label: 'Texto', type: 'text', def: 'Título' }, { k: 'size', label: 'Tamanho', type: 'number', def: 16 }, { k: 'color', label: 'Cor', type: 'color' }, { k: 'align', label: 'Alinhar', type: 'select', options: [['left', 'Esquerda'], ['center', 'Centro'], ['right', 'Direita']] }, { k: 'weight', label: 'Peso', type: 'select', options: [['400', 'Normal'], ['700', 'Negrito']] }] },
    box: { name: 'Caixa decorativa', w: 240, h: 160, props: [{ k: 'bg', label: 'Fundo', type: 'color' }, { k: 'border', label: 'Borda', type: 'color' }, { k: 'radius', label: 'Arredondar', type: 'number', def: 10 }] },
    roll: { name: 'Botão de rolagem', w: 140, h: 40, props: [{ k: 'label', label: 'Texto do botão', type: 'text', def: 'Rolar' }, { k: 'formula', label: 'Fórmula (ex.: 1d20+{mod_for})', type: 'text', def: '1d20' }, { k: 'color', label: 'Cor', type: 'color' }] },
    level: { name: 'Nível, inspiração e XP', w: 288, h: 136, props: [{ k: 'level', label: 'Campo do nível', type: 'select', src: 'fields' }, { k: 'insp', label: 'Recurso da inspiração', type: 'select', src: 'res' }, { k: 'xp', label: 'Campo da experiência', type: 'select', src: 'fields' }, { k: 'table', label: 'XP por nível (lista)', type: 'text' }, { k: 'rest', label: 'Botões de descanso', type: 'bool', def: '1' }] },
    death: { name: 'Testes contra a morte', w: 216, h: 66, props: [{ k: 'ok', label: 'Recurso dos sucessos', type: 'select', src: 'res' }, { k: 'fail', label: 'Recurso das falhas', type: 'select', src: 'res' }, { k: 'roll', label: 'Rolagem da caveira', type: 'text', def: '1d20' }] },
    fields: { name: 'Detalhes (vários campos)', w: 216, h: 280, props: [{ k: 'title', label: 'Título', type: 'text', def: 'Detalhes' }, { k: 'keys', label: 'Campos (chaves separadas por vírgula)', type: 'text' }] },
    card: { name: 'Cartão (espécie, antecedente…)', w: 290, h: 58, props: [{ k: 'key', label: 'Campo', type: 'select', src: 'fields' }, { k: 'title', label: 'Título (opcional)', type: 'text' }, { k: 'icon', label: 'Ícone', type: 'select', options: [['species', 'Pessoa'], ['background', 'Pergaminho'], ['class', 'Espadas'], ['star', 'Estrela']] }] },
    tags: { name: 'Etiquetas (idiomas, proficiências…)', w: 290, h: 92, props: [{ k: 'key', label: 'Campo (texto, separado por vírgulas)', type: 'select', src: 'fields' }, { k: 'title', label: 'Título (opcional)', type: 'text' }] },
    traits: { name: 'Características (raça, classe, línguas…)', w: 290, h: 700, props: [{ k: 'list', label: 'Seções: campo:catálogo[=categoria], separadas por vírgula', type: 'text' }] },
    slots: { name: 'Espaços de magia', w: 520, h: 112, props: [{ k: 'title', label: 'Título', type: 'text', def: 'Espaços de magia' }] },
    image: { name: 'Imagem da campanha', w: 160, h: 160, props: [{ k: 'file', label: 'Arquivo (nome na campanha)', type: 'text' }, { k: 'fit', label: 'Ajuste', type: 'select', options: [['cover', 'Preencher'], ['contain', 'Caber']] }] },
  };

  const initials = (name) => (String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('') || '?').toUpperCase();
  const attrOf = (tpl, key) => (tpl.attrs || []).find((a) => a.key === key);

  // valor de um "bind": field:chave | stat:chave | res:chave | attr:chave | mod:chave | skill:chave | save:chave
  function bound(bind, x) {
    const [kind, key] = String(bind || '').split(':');
    const { c, tpl, d } = x;
    if (kind === 'field') {
      const f = (tpl.fields || []).find((y) => y.key === key);
      return f ? { name: f.name, value: (c.fields || {})[key] ?? '', edit: { data: 'field', key, num: f.type === 'number' }, type: f.type } : null;
    }
    if (kind === 'stat') { const s = (tpl.stats || []).find((y) => y.key === key); return s ? { name: s.name, value: d.stat[key], num: true } : null; }
    if (kind === 'res') { const r = (tpl.res || []).find((y) => y.key === key); const v = (c.res || {})[key] || { cur: r && (r.empty ? 0 : r.max), max: r && r.max }; return r ? { name: r.name, value: v.cur, edit: { data: 'rescur', key }, num: true } : null; }
    if (kind === 'attr') { const a = attrOf(tpl, key); return a ? { name: a.name, value: (c.attrs || {})[key] ?? a.def, edit: { data: 'attr', key }, num: true } : null; }
    if (kind === 'mod') { const a = attrOf(tpl, key); return a ? { name: `${a.name} (mod.)`, value: d.mod[key], num: true, roll: 'check:' + key } : null; }
    if (kind === 'skill') { const s = (tpl.skills || []).find((y) => y.key === key); return s && d.skill[key] ? { name: s.name, value: d.skill[key].bonus, num: true, roll: 'skill:' + key } : null; }
    if (kind === 'save') { const a = attrOf(tpl, key); return a && d.save[key] ? { name: `${a.name} (resist.)`, value: d.save[key].bonus, num: true, roll: 'save:' + key } : null; }
    return null;
  }
  // lista de tudo que o bloco "Valor" pode mostrar (usada pelo editor)
  function bindables(tpl) {
    const o = [];
    (tpl.fields || []).forEach((f) => o.push([`field:${f.key}`, `Campo · ${f.name}`]));
    (tpl.stats || []).forEach((s) => o.push([`stat:${s.key}`, `Cálculo · ${s.name}`]));
    (tpl.res || []).forEach((r) => o.push([`res:${r.key}`, `Recurso · ${r.name}`]));
    (tpl.attrs || []).forEach((a) => { o.push([`attr:${a.key}`, `Atributo · ${a.name}`]); o.push([`mod:${a.key}`, `Modificador · ${a.name}`]); o.push([`save:${a.key}`, `Resistência · ${a.name}`]); });
    (tpl.skills || []).forEach((s) => o.push([`skill:${s.key}`, `Perícia · ${s.name}`]));
    return o;
  }

  // x = { c, tpl, d, ed, assetUrl, canPortrait, entryList(kind), editMode }
  function render(b, x) {
    const p = b.p || {};
    const { c, tpl, d, ed } = x;
    const dis = ed ? '' : 'disabled';
    switch (b.type) {
      case 'title':
        return `<div class="sb-title${p.noSub ? ' solo' : ''}"><input class="sb-name" data-k="name" maxlength="40" value="${esc(c.name)}" aria-label="Nome" ${dis} />${p.noSub ? '' : `<input class="sb-sub" data-k="subtitle" maxlength="60" placeholder="${ed ? 'Classe, nível, origem…' : ''}" value="${esc(c.subtitle)}" ${dis} />`}</div>`;
      case 'portrait': {
        const url = c.portrait && x.assetUrl ? x.assetUrl(c.portrait) : '';
        const empty = p.fade ? `<i class="sb-hood" style="--c:${esc(c.color || '#5ab4ff')}">${ORN.hood}</i>` : `<span style="--c:${esc(c.color || '#5ab4ff')}">${esc(initials(c.name))}</span>`;
        return `<div class="sb-portrait ${p.shape === 'round' ? 'round' : ''}${p.fade ? ' fade' : ''}${url ? '' : ' none'}" ${x.canPortrait ? 'data-portrait="1" title="Trocar retrato"' : ''}>${url ? `<img src="${esc(url)}" alt="" draggable="false" />` : empty}</div>`;
      }
      case 'attrs': {
        const cols = Math.max(1, Math.min(12, Number(p.cols) || 6));
        const row = p.style === 'row', shield = p.style === 'shield';
        return `<div class="sb-attrs${row ? ' row' : ''}${shield ? ' shield' : ''}" style="grid-template-columns:repeat(${row ? 1 : cols},minmax(0,1fr))">${(tpl.attrs || []).map((a) => attrCard(a, x, shield)).join('')}</div>`;
      }
      case 'attr': {
        const a = attrOf(tpl, p.key);
        return a ? `<div class="sb-attrs" style="grid-template-columns:1fr">${attrCard(a, x)}</div>` : '<div class="sb-empty">Escolha o atributo</div>';
      }
      case 'skills':
        return `<div class="sb-list"><h4>${esc(p.title || 'Perícias')}</h4><div class="sb-rows">${(tpl.skills || []).map((s) => {
          const r = d.skill[s.key] || { lv: 0, bonus: 0 };
          const a = attrOf(tpl, s.attr);
          return `<div class="sb-row" data-rollspec="skill:${esc(s.key)}" title="Rolar ${esc(s.name)}"><button class="sb-dot lv${r.lv}" data-prof="skills.${esc(s.key)}" title="Proficiência"></button>${p.showAttr ? `<i>${esc((a && (a.abbr || a.name.slice(0, 3))) || '')}</i>` : ''}<span>${esc(s.name)}</span><b>${sgn(r.bonus)}</b></div>`;
        }).join('') || '<div class="sb-empty">Sem perícias no modelo</div>'}</div></div>`;
      case 'saves':
        if (p.style === 'grid') {
          return `<div class="sb-list sb-sgrid"><h4>${esc(p.title || 'Testes de resistência')}</h4><div class="sb-sg">${(tpl.attrs || []).filter(() => (tpl.rules || {}).saves !== false).map((a) => {
            const r = d.save[a.key] || { lv: 0, bonus: 0 };
            return `<div class="sb-row" data-rollspec="save:${esc(a.key)}" title="Rolar resistência de ${esc(a.name)}"><button class="sb-dot lv${r.lv}" data-prof="saves.${esc(a.key)}" title="Proficiência"></button><i>${esc(a.abbr || a.name.slice(0, 3))}</i><b>${sgn(r.bonus)}</b></div>`;
          }).join('')}</div></div>`;
        }
        return `<div class="sb-list"><h4>${esc(p.title || 'Testes de resistência')}</h4><div class="sb-rows">${(tpl.attrs || []).filter(() => (tpl.rules || {}).saves !== false).map((a) => {
          const r = d.save[a.key] || { lv: 0, bonus: 0 };
          return `<div class="sb-row" data-rollspec="save:${esc(a.key)}" title="Rolar ${esc(a.name)}"><button class="sb-dot lv${r.lv}" data-prof="saves.${esc(a.key)}" title="Proficiência"></button><i>${esc(a.abbr || a.name.slice(0, 3))}</i><span>${esc(a.name)}</span><b>${sgn(r.bonus)}</b></div>`;
        }).join('')}</div></div>`;
      case 'res': {
        const r = (tpl.res || []).find((y) => y.key === p.key);
        if (!r) return '<div class="sb-empty">Escolha o recurso</div>';
        const v = (c.res || {})[r.key] || { cur: r.empty ? 0 : r.max, max: r.max };
        const title = esc(p.title || r.name);
        const pct = v.max > 0 ? Math.max(0, Math.min(100, (v.cur / v.max) * 100)) : 0;
        if (p.style === 'dots' && v.max <= 20) {
          return `<div class="sb-res dots" style="--c:${esc(r.color)}"><h4>${title}</h4><div class="sb-dots">${Array.from({ length: Math.max(0, v.max) }, (_, i) => `<button data-dot="${esc(r.key)}:${i + 1}" class="${i < v.cur ? 'on' : ''}" ${dis}></button>`).join('')}</div><small>${v.cur} / ${v.max}</small></div>`;
        }
        if (p.style === 'ornate') {
          const die = p.die ? (tpl.fields || []).find((y) => y.key === p.die) : null;
          const dieV = die ? (c.fields || {})[die.key] ?? '' : '';
          return `<div class="sb-res ornate" style="--c:${esc(r.color)}"><h4>${title}</h4><div class="sb-obar sb-bar"><i style="width:${pct}%"></i><b class="sb-ocap l"></b><b class="sb-ocap r"></b>`
            + `<span class="sb-onum"><input type="number" data-res="${esc(r.key)}.cur" value="${v.cur}" aria-label="${title} atual" ${dis} /><em>/</em><input type="number" data-res="${esc(r.key)}.max" value="${v.max}" aria-label="${title} máximo" ${dis} />`
            + `${die ? `<input class="sb-die" type="text" data-field="${esc(die.key)}" value="${esc(dieV)}" placeholder="d?" maxlength="6" title="${esc(die.name)}" ${dis} />` : ''}</span></div>`
            + `${p.spend && die ? `<button class="sb-spend" data-spend="${esc(r.key)}|${esc(die.key)}|${esc(p.spend)}" title="Gastar um ${esc(title.toLowerCase().replace(/s$/, '').replace('dados', 'dado'))}: rola ${esc(dieV || 'o dado')} + mod. e cura" ${dis}>Rolar</button>` : ''}</div>`;
        }
        if (p.style === 'number') return `<div class="sb-res num" style="--c:${esc(r.color)}"><h4>${title}</h4><div class="sb-resn"><input type="number" data-res="${esc(r.key)}.cur" value="${v.cur}" ${dis} /><i>/</i><input type="number" data-res="${esc(r.key)}.max" value="${v.max}" ${dis} /></div></div>`;
        return `<div class="sb-res" style="--c:${esc(r.color)}"><div class="sb-res-top"><h4>${title}</h4><span class="sb-resn">${ed ? `<button data-step="${esc(r.key)}" data-d="-1">${ICON.minus}</button>` : ''}<input type="number" data-res="${esc(r.key)}.cur" value="${v.cur}" ${dis} /><i>/</i><input type="number" data-res="${esc(r.key)}.max" value="${v.max}" ${dis} />${ed ? `<button data-step="${esc(r.key)}" data-d="1">${ICON.plus}</button>` : ''}</span></div><div class="sb-bar"><i style="width:${pct}%"></i></div></div>`;
      }
      case 'stat': {
        const v = bound(p.bind, x);
        if (!v) return '<div class="sb-empty">Escolha o que mostrar</div>';
        const label = esc(p.label || v.name);
        const spec = p.roll ? `data-rollfree="${esc(p.roll)}" data-label="${esc(p.label || v.name)}"` : v.roll ? `data-rollspec="${esc(v.roll)}"` : '';
        const val = v.edit && ed
          ? `<input class="sb-val" placeholder="—" type="${v.num ? 'number' : 'text'}" ${v.edit.data === 'field' ? `data-field="${esc(v.edit.key)}" ${v.num ? 'data-num="1"' : ''}` : v.edit.data === 'attr' ? `data-attr="${esc(v.edit.key)}"` : `data-res="${esc(v.edit.key)}.cur"`} value="${esc(v.value)}" />`
          : `<b class="sb-val">${p.signed && typeof v.value === 'number' ? sgn(v.value) : v.value === '' || v.value == null ? '—' : esc(v.value)}</b>`;
        const frame = { shield: ORN.shield, hex: ORN.hex, banner: ORN.banner }[p.style] || '';
        if (p.style === 'banner') return `<div class="sb-stat st-banner${spec ? ' rollable' : ''}" ${spec}>${frame}<small>${label}</small>${val}</div>`;
        return `<div class="sb-stat st-${esc(p.style || 'box')}${spec ? ' rollable' : ''}" ${spec}>${frame}${val}<small>${label}</small></div>`;
      }
      case 'field': {
        const f = (tpl.fields || []).find((y) => y.key === p.key);
        if (!f) return '<div class="sb-empty">Escolha o campo</div>';
        const v = (c.fields || {})[f.key] ?? '';
        const input = f.type === 'long' ? `<textarea data-field="${esc(f.key)}" ${dis}>${esc(v)}</textarea>` : `<input type="${f.type === 'number' ? 'number' : 'text'}" data-field="${esc(f.key)}" ${f.type === 'number' ? 'data-num="1"' : ''} value="${esc(v)}" ${dis} />`;
        return `<label class="sb-field">${p.noLabel ? '' : `<span>${esc(f.name)}</span>`}${input}</label>`;
      }
      case 'level': {
        const lvF = (tpl.fields || []).find((y) => y.key === (p.level || 'nivel'));
        const xpF = (tpl.fields || []).find((y) => y.key === (p.xp || 'xp'));
        const ins = (tpl.res || []).find((y) => y.key === (p.insp || 'inspiracao'));
        const lv = lvF ? Number((c.fields || {})[lvF.key]) || 0 : 0;
        const xp = xpF ? Number((c.fields || {})[xpF.key]) || 0 : 0;
        const table = String(p.table || XP_DEFAULT).split(',').map((n) => Number(n.trim())).filter((n) => Number.isFinite(n));
        const next = table[Math.max(1, lv)] ;
        const prev = table[Math.max(0, lv - 1)] || 0;
        const pct = next ? Math.max(0, Math.min(100, ((xp - prev) / Math.max(1, next - prev)) * 100)) : 100;
        const insOn = ins ? (((c.res || {})[ins.key] || { cur: ins.empty ? 0 : ins.max }).cur > 0) : false;
        const lvVal = lvF && ed ? `<input class="sb-lvn" type="number" data-field="${esc(lvF.key)}" data-num="1" value="${lv}" aria-label="Nível" />` : `<b class="sb-lvn">${lv}</b>`;
        return `<div class="sb-level">`
          + `<div class="sb-lv">${ORN.orbit}${ORN.ring}${lvVal}<small>Nível</small>`
          + (ins ? `<button class="sb-insp${insOn ? ' on' : ''}" data-dot="${esc(ins.key)}:1" title="${esc(ins.name)}${insOn ? ' (tem)' : ''}" aria-pressed="${insOn}" ${dis}>${ORN.star}</button>` : '')
          + `</div>`
          + (p.rest !== '' && p.rest !== '0' ? `<div class="sb-rest"><button data-rest="short" title="Descanso curto" ${dis}>${ORN.fire}</button><button data-rest="long" title="Descanso longo" ${dis}>${ORN.tent}</button></div>` : '')
          + (xpF ? `<div class="sb-xp"><span class="sb-xpn">${ed ? `<input type="number" data-field="${esc(xpF.key)}" data-num="1" value="${xp}" aria-label="Experiência" />` : `<b>${xp}</b>`}<em>/ ${next ? next : 'máx.'}</em><small>XP</small></span><div class="sb-xpbar"><i style="width:${pct}%"></i></div></div>` : '')
          + `</div>`;
      }
      case 'death': {
        const ok = (tpl.res || []).find((y) => y.key === (p.ok || 'morte_ok'));
        const fl = (tpl.res || []).find((y) => y.key === (p.fail || 'morte_falha'));
        if (!ok || !fl) return '<div class="sb-empty">Escolha os recursos dos testes</div>';
        const val = (r) => ((c.res || {})[r.key] || { cur: r.empty ? 0 : r.max, max: r.max });
        const orbs = (r, cls, rev) => {
          const v = val(r), n = Math.max(1, Math.min(5, v.max || 3));
          const list = Array.from({ length: n }, (_, i) => `<button class="sb-orb ${cls}${i < v.cur ? ' on' : ''}" data-dot="${esc(r.key)}:${i + 1}" title="${esc(r.name)}: ${i + 1}" ${dis}></button>`);
          return (rev ? list.reverse() : list).join('');
        };
        return `<div class="sb-death"><div class="sb-orbs fail">${orbs(fl, 'fail', true)}</div>`
          + `<button class="sb-skull" data-death="${esc(p.roll || '1d20')}" title="Rolar teste contra a morte (d20: 10 ou mais é sucesso, abaixo de 10 é falha)">${ORN.skull}</button>`
          + `<div class="sb-orbs ok">${orbs(ok, 'ok', false)}</div><small>Testes contra a morte</small></div>`;
      }
      case 'fields': {
        const keys = String(p.keys || '').split(',').map((k) => k.trim()).filter(Boolean);
        const list = keys.map((k) => (tpl.fields || []).find((y) => y.key === k)).filter(Boolean);
        return `<div class="sb-list sb-details"><h4>${esc(p.title || 'Detalhes')}</h4><div class="sb-dl">${list.map((f) => {
          const v = (c.fields || {})[f.key] ?? '';
          return `<label><span>${esc(f.name)}</span><input type="${f.type === 'number' ? 'number' : 'text'}" data-field="${esc(f.key)}" ${f.type === 'number' ? 'data-num="1"' : ''} value="${esc(v)}" placeholder="${ed ? '—' : ''}" ${dis} /></label>`;
        }).join('') || '<div class="sb-empty">Escolha os campos</div>'}</div></div>`;
      }
      case 'card': {
        const f = (tpl.fields || []).find((y) => y.key === p.key);
        if (!f) return '<div class="sb-empty">Escolha o campo</div>';
        const v = (c.fields || {})[f.key] ?? '';
        return `<label class="sb-card"><span class="sb-cico">${CARD_ICONS[p.icon] || ORN.star}</span><span class="sb-ctx"><small>${esc(p.title || f.name)}</small><input type="text" data-field="${esc(f.key)}" value="${esc(v)}" placeholder="${ed ? 'Adicionar ' + esc((p.title || f.name).toLowerCase()) + '…' : '—'}" ${dis} /></span></label>`;
      }
      case 'tags': {
        const f = (tpl.fields || []).find((y) => y.key === p.key);
        if (!f) return '<div class="sb-empty">Escolha o campo</div>';
        const list = splitTags((c.fields || {})[f.key]);
        return `<div class="sb-tags"><h5 class="sb-rule"><span>${esc(p.title || f.name)}</span></h5><div class="sb-chips">${list.map((t, i) => `<span class="sb-chip">${esc(t)}${ed ? `<button data-tagdel="${esc(f.key)}:${i}" title="Tirar ${esc(t)}" aria-label="Tirar ${esc(t)}">×</button>` : ''}</span>`).join('')}`
          + `${ed ? `<input class="sb-tagadd" data-tagadd="${esc(f.key)}" placeholder="+ adicionar" aria-label="Adicionar em ${esc(p.title || f.name)}" maxlength="40" />` : list.length ? '' : '<span class="sb-none">—</span>'}</div></div>`;
      }
      case 'traits': {
        const secs = traitSections(p.list);
        const T = (window.HidroSheetDefault && window.HidroSheetDefault.TRAITS) || {};
        return `<div class="sb-traits" style="--tw:${b.w}px">${secs.map((sec) => {
          const f = (tpl.fields || []).find((y) => y.key === sec.field);
          if (!f) return '';
          const vals = splitTags((c.fields || {})[f.key]);
          const one = (T[sec.kind] && T[sec.kind].one) || f.name;
          const pick = (i) => `data-tpick="${esc(f.key)}|${esc(sec.kind)}|${esc(sec.filter)}|${i}"`;
          if (TRAIT_CARD.has(sec.kind)) {
            const cards = vals.map((v, i) => {
              const e = findTrait(x.traitCat, sec.kind, v);
              return `<div class="sb-card sb-tcard" ${ed ? pick(i) : ''} title="${esc(e && e.desc ? e.desc.slice(0, 300) : v)}"><span class="sb-cico">${traitIcon(e, sec.kind, x)}</span><span class="sb-ctx"><small>${esc(f.name)}${sec.kind === 'class' && e && e.hitDie ? ` · ${esc(e.hitDie)}` : ''}</small><b>${esc(v)}</b>${e && e.details ? `<em>${esc(e.details)}</em>` : ''}</span>${ed ? `<button class="sb-tdel" data-tdel="${esc(f.key)}:${i}" title="Tirar ${esc(v)}" aria-label="Tirar ${esc(v)}">×</button>` : ''}</div>`;
            }).join('');
            const add = !ed ? (vals.length ? '' : `<div class="sb-card sb-tcard none"><span class="sb-cico">${TRAIT_ICON[sec.kind] || ORN.star}</span><span class="sb-ctx"><small>${esc(f.name)}</small><b class="sb-none">—</b></span></div>`)
              : vals.length ? `<button class="sb-tmore" ${pick(-1)}>+ ${esc(one.toLowerCase())}</button>`
                : `<button class="sb-card sb-tcard add" ${pick(-1)}><span class="sb-cico">${TRAIT_ICON[sec.kind] || ORN.star}</span><span class="sb-ctx"><small>${esc(f.name)}</small><i>Escolher ${esc(one.toLowerCase())}…</i></span></button>`;
            return `<section class="sb-tsec cards">${cards}${add}</section>`;
          }
          return `<section class="sb-tsec sb-tags"><h5 class="sb-rule"><span>${esc(f.name)}</span></h5><div class="sb-chips">${vals.map((v, i) => `<span class="sb-chip">${esc(v)}${ed ? `<button data-tdel="${esc(f.key)}:${i}" title="Tirar ${esc(v)}" aria-label="Tirar ${esc(v)}">×</button>` : ''}</span>`).join('')}`
            + `${ed ? `<button class="sb-chip sb-chipadd" ${pick(-1)}>+ adicionar</button>` : vals.length ? '' : '<span class="sb-none">—</span>'}</div></section>`;
        }).join('')}</div>`;
      }
      case 'slots': {
        const keys = (window.HidroSheetDefault && window.HidroSheetDefault.SLOT_KEYS) || [];
        const list = keys.map((k) => (tpl.res || []).find((y) => y.key === k)).filter(Boolean);
        if (!list.length) return '<div class="sb-empty">O sistema não tem espaços de magia</div>';
        return `<div class="sb-list sb-slots"><h4>${esc(p.title || 'Espaços de magia')}</h4><div class="sb-sl">${list.map((r, i) => {
          const v = (c.res || {})[r.key] || { cur: r.empty ? 0 : r.max, max: r.max };
          const dots = Array.from({ length: Math.max(0, Math.min(9, v.max)) }, (_, j) => `<button class="sb-slot${j < v.cur ? ' on' : ''}" data-dot="${esc(r.key)}:${j + 1}" title="${esc(r.name)}: ${j + 1}" ${dis}></button>`).join('');
          return `<div class="sb-slv${v.max ? '' : ' zero'}"><small>${i + 1}º</small><span class="sb-sdots">${dots || '<i>—</i>'}</span>${ed ? `<input type="number" min="0" max="9" data-res="${esc(r.key)}.max" value="${v.max}" title="Quantos espaços de ${i + 1}º círculo" aria-label="Máximo de ${esc(r.name)}" />` : ''}</div>`;
        }).join('')}</div></div>`;
      }
      case 'items': return `<div class="sb-entries">${x.entryList ? x.entryList('item') : ''}</div>`;
      case 'abilities': return `<div class="sb-entries">${x.entryList ? x.entryList('ability') : ''}</div>`;
      case 'notes': return `<textarea class="sb-notes" data-k="notes" placeholder="${ed ? 'Anotações…' : ''}" ${dis}>${esc(c.notes)}</textarea>`;
      case 'label':
        return `<div class="sb-label" style="font-size:${Math.max(8, Math.min(120, Number(p.size) || 16))}px;text-align:${['center', 'right'].includes(p.align) ? p.align : 'left'};font-weight:${p.weight === '700' ? 700 : 400};${p.color ? `color:${esc(p.color)}` : ''}">${esc(p.text || '')}</div>`;
      case 'box':
        return `<div class="sb-box" style="${p.bg ? `background:${esc(p.bg)};` : ''}${p.border ? `border-color:${esc(p.border)};` : ''}border-radius:${Math.max(0, Math.min(60, Number(p.radius) || 0))}px"></div>`;
      case 'roll':
        return `<button class="sb-rollbtn" data-rollfree="${esc(p.formula || '1d20')}" data-label="${esc(p.label || '')}" style="${p.color ? `--rc:${esc(p.color)}` : ''}">${ICON.dice}<span>${esc(p.label || 'Rolar')}</span></button>`;
      case 'image': {
        const url = p.file && x.assetUrl ? x.assetUrl(p.file) : '';
        return url ? `<img class="sb-img" src="${esc(url)}" alt="" draggable="false" style="object-fit:${p.fit === 'contain' ? 'contain' : 'cover'}" />` : '<div class="sb-empty">Escolha a imagem</div>';
      }
      default: return '';
    }
  }
  function attrCard(a, x, shield) {
    const { c, d, ed } = x;
    const score = (c.attrs || {})[a.key] ?? a.def;
    const chk = d.check[a.key];
    // a caixa inteira rola o teste (menos o campo do valor)
    return `<div class="sb-attr" data-rollspec="check:${esc(a.key)}" title="Rolar teste de ${esc(a.name)}">${shield ? ORN.crest : ''}<button class="sb-attr-roll" type="button" aria-label="Rolar teste de ${esc(a.name)}"><small>${esc(a.abbr || a.name)}</small><b>${sgn(d.mod[a.key])}</b></button><input type="number" data-attr="${esc(a.key)}" value="${score}" ${ed ? '' : 'disabled'} title="${esc(a.name)}${chk ? ' · ' + esc(chk.formula) : ''}" /></div>`;
  }

  // posição e tamanho do bloco → style
  const boxStyle = (b, i) => `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;z-index:${i + 1}`;
  const themeStyle = (t) => {
    t = t || {};
    return ['bg', 'panel', 'line', 'accent', 'text', 'muted'].filter((k) => t[k]).map((k) => `--sh-${k}:${esc(t[k])}`).join(';');
  };

  window.HidroSheetBlocks = { META, render, bindables, boxStyle, themeStyle, bound, esc, splitTags, ORN, traitSections, findTrait, traitIcon, TRAIT_ICON };
})();
