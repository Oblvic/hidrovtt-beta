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

  // opções por tipo: { name, w, h (tamanho ao criar), props: [{ k, label, type, options|src, def }] }
  // src: 'attrs' | 'res' | 'fields' | 'bind' preenchem uma lista de escolha com o modelo
  const META = {
    title: { name: 'Nome e descrição', w: 420, h: 56, props: [] },
    portrait: { name: 'Retrato', w: 200, h: 236, props: [{ k: 'shape', label: 'Formato', type: 'select', options: [['rect', 'Retângulo'], ['round', 'Redondo']] }] },
    attrs: { name: 'Atributos (todos)', w: 556, h: 88, props: [{ k: 'cols', label: 'Colunas', type: 'number', def: 6 }, { k: 'style', label: 'Estilo', type: 'select', options: [['card', 'Cartões'], ['row', 'Linhas']] }] },
    attr: { name: 'Um atributo', w: 90, h: 88, props: [{ k: 'key', label: 'Atributo', type: 'select', src: 'attrs' }] },
    skills: { name: 'Perícias', w: 274, h: 352, props: [{ k: 'title', label: 'Título', type: 'text', def: 'Perícias' }, { k: 'showAttr', label: 'Mostrar atributo', type: 'bool', def: '1' }] },
    saves: { name: 'Testes de resistência', w: 270, h: 184, props: [{ k: 'title', label: 'Título', type: 'text', def: 'Testes de resistência' }] },
    res: { name: 'Recurso (barra, pontos…)', w: 200, h: 56, props: [{ k: 'key', label: 'Recurso', type: 'select', src: 'res' }, { k: 'style', label: 'Estilo', type: 'select', options: [['bar', 'Barra'], ['dots', 'Bolinhas'], ['number', 'Número']] }, { k: 'title', label: 'Título (opcional)', type: 'text' }] },
    stat: { name: 'Valor (campo, cálculo…)', w: 96, h: 66, props: [{ k: 'bind', label: 'Mostrar', type: 'select', src: 'bind' }, { k: 'label', label: 'Rótulo (opcional)', type: 'text' }, { k: 'style', label: 'Estilo', type: 'select', options: [['box', 'Caixa'], ['badge', 'Distintivo'], ['plain', 'Simples']] }, { k: 'signed', label: 'Mostrar com + ou −', type: 'bool' }, { k: 'roll', label: 'Rolar ao clicar (fórmula)', type: 'text' }] },
    field: { name: 'Campo de texto', w: 200, h: 52, props: [{ k: 'key', label: 'Campo', type: 'select', src: 'fields' }, { k: 'noLabel', label: 'Esconder rótulo', type: 'bool' }] },
    items: { name: 'Lista de itens', w: 360, h: 300, props: [] },
    abilities: { name: 'Lista de habilidades', w: 360, h: 300, props: [] },
    notes: { name: 'Anotações', w: 360, h: 200, props: [] },
    label: { name: 'Texto solto', w: 200, h: 30, props: [{ k: 'text', label: 'Texto', type: 'text', def: 'Título' }, { k: 'size', label: 'Tamanho', type: 'number', def: 16 }, { k: 'color', label: 'Cor', type: 'color' }, { k: 'align', label: 'Alinhar', type: 'select', options: [['left', 'Esquerda'], ['center', 'Centro'], ['right', 'Direita']] }, { k: 'weight', label: 'Peso', type: 'select', options: [['400', 'Normal'], ['700', 'Negrito']] }] },
    box: { name: 'Caixa decorativa', w: 240, h: 160, props: [{ k: 'bg', label: 'Fundo', type: 'color' }, { k: 'border', label: 'Borda', type: 'color' }, { k: 'radius', label: 'Arredondar', type: 'number', def: 10 }] },
    roll: { name: 'Botão de rolagem', w: 140, h: 40, props: [{ k: 'label', label: 'Texto do botão', type: 'text', def: 'Rolar' }, { k: 'formula', label: 'Fórmula (ex.: 1d20+{mod_for})', type: 'text', def: '1d20' }, { k: 'color', label: 'Cor', type: 'color' }] },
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
    if (kind === 'res') { const r = (tpl.res || []).find((y) => y.key === key); const v = (c.res || {})[key] || { cur: r && r.max, max: r && r.max }; return r ? { name: r.name, value: v.cur, edit: { data: 'rescur', key }, num: true } : null; }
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
        return `<div class="sb-title"><input class="sb-name" data-k="name" maxlength="40" value="${esc(c.name)}" ${dis} /><input class="sb-sub" data-k="subtitle" maxlength="60" placeholder="${ed ? 'Classe, nível, origem…' : ''}" value="${esc(c.subtitle)}" ${dis} /></div>`;
      case 'portrait': {
        const url = c.portrait && x.assetUrl ? x.assetUrl(c.portrait) : '';
        return `<div class="sb-portrait ${p.shape === 'round' ? 'round' : ''}" ${x.canPortrait ? 'data-portrait="1" title="Trocar retrato"' : ''}>${url ? `<img src="${esc(url)}" alt="" draggable="false" />` : `<span style="--c:${esc(c.color || '#5ab4ff')}">${esc(initials(c.name))}</span>`}</div>`;
      }
      case 'attrs': {
        const cols = Math.max(1, Math.min(12, Number(p.cols) || 6));
        const row = p.style === 'row';
        return `<div class="sb-attrs${row ? ' row' : ''}" style="grid-template-columns:repeat(${row ? 1 : cols},minmax(0,1fr))">${(tpl.attrs || []).map((a) => attrCard(a, x)).join('')}</div>`;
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
        return `<div class="sb-list"><h4>${esc(p.title || 'Testes de resistência')}</h4><div class="sb-rows">${(tpl.attrs || []).filter(() => (tpl.rules || {}).saves !== false).map((a) => {
          const r = d.save[a.key] || { lv: 0, bonus: 0 };
          return `<div class="sb-row" data-rollspec="save:${esc(a.key)}" title="Rolar ${esc(a.name)}"><button class="sb-dot lv${r.lv}" data-prof="saves.${esc(a.key)}" title="Proficiência"></button><i>${esc(a.abbr || a.name.slice(0, 3))}</i><span>${esc(a.name)}</span><b>${sgn(r.bonus)}</b></div>`;
        }).join('')}</div></div>`;
      case 'res': {
        const r = (tpl.res || []).find((y) => y.key === p.key);
        if (!r) return '<div class="sb-empty">Escolha o recurso</div>';
        const v = (c.res || {})[r.key] || { cur: r.max, max: r.max };
        const title = esc(p.title || r.name);
        const pct = v.max > 0 ? Math.max(0, Math.min(100, (v.cur / v.max) * 100)) : 0;
        if (p.style === 'dots' && v.max <= 20) {
          return `<div class="sb-res dots" style="--c:${esc(r.color)}"><h4>${title}</h4><div class="sb-dots">${Array.from({ length: Math.max(0, v.max) }, (_, i) => `<button data-dot="${esc(r.key)}:${i + 1}" class="${i < v.cur ? 'on' : ''}" ${dis}></button>`).join('')}</div><small>${v.cur} / ${v.max}</small></div>`;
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
          ? `<input class="sb-val" type="${v.num ? 'number' : 'text'}" ${v.edit.data === 'field' ? `data-field="${esc(v.edit.key)}" ${v.num ? 'data-num="1"' : ''}` : v.edit.data === 'attr' ? `data-attr="${esc(v.edit.key)}"` : `data-res="${esc(v.edit.key)}.cur"`} value="${esc(v.value)}" />`
          : `<b class="sb-val">${p.signed && typeof v.value === 'number' ? sgn(v.value) : esc(v.value)}</b>`;
        return `<div class="sb-stat st-${esc(p.style || 'box')}${spec ? ' rollable' : ''}" ${spec}>${val}<small>${label}</small></div>`;
      }
      case 'field': {
        const f = (tpl.fields || []).find((y) => y.key === p.key);
        if (!f) return '<div class="sb-empty">Escolha o campo</div>';
        const v = (c.fields || {})[f.key] ?? '';
        const input = f.type === 'long' ? `<textarea data-field="${esc(f.key)}" ${dis}>${esc(v)}</textarea>` : `<input type="${f.type === 'number' ? 'number' : 'text'}" data-field="${esc(f.key)}" ${f.type === 'number' ? 'data-num="1"' : ''} value="${esc(v)}" ${dis} />`;
        return `<label class="sb-field">${p.noLabel ? '' : `<span>${esc(f.name)}</span>`}${input}</label>`;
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
  function attrCard(a, x) {
    const { c, d, ed } = x;
    const score = (c.attrs || {})[a.key] ?? a.def;
    const chk = d.check[a.key];
    return `<div class="sb-attr"><button class="sb-attr-roll" data-rollspec="check:${esc(a.key)}" title="Rolar teste de ${esc(a.name)}"><small>${esc(a.abbr || a.name)}</small><b>${sgn(d.mod[a.key])}</b></button><input type="number" data-attr="${esc(a.key)}" value="${score}" ${ed ? '' : 'disabled'} title="${esc(a.name)}${chk ? ' · ' + esc(chk.formula) : ''}" /></div>`;
  }

  // posição e tamanho do bloco → style
  const boxStyle = (b, i) => `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;z-index:${i + 1}`;
  const themeStyle = (t) => {
    t = t || {};
    return ['bg', 'panel', 'line', 'accent', 'text', 'muted'].filter((k) => t[k]).map((k) => `--sh-${k}:${esc(t[k])}`).join(';');
  };

  window.HidroSheetBlocks = { META, render, bindables, boxStyle, themeStyle, bound, esc };
})();
