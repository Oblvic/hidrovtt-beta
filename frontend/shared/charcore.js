// Núcleo das fichas: um único lugar com as regras que a ficha nativa, a ficha custom, a mesa do mestre
// e o servidor usam. Nada aqui grava nem envia: recebe a ficha, devolve a ficha nova e o que aconteceu.
//
//   schema(modelo)                        → o que o sistema de RPG tem (atributos, perícias, recursos…)
//   view(ficha, modelo, { assetUrl, role }) → a ficha no formato público (contrato v2, documentado)
//   apply(ficha, modelo, ops, ctx)         → { ok, character, results, rolls, announce } ou { ok:false, error }
//   roll(spec, ficha, modelo, opções)      → { formula, label } pronto para o chat
//   PERMS[papel]                           → o que cada papel pode fazer
//
// Papéis: 'mestre' (tudo), 'jogador' (a ficha que está usando), 'observador' (só lê), 'previa' (editor do mestre:
// pode tudo, mas quem chama não grava nada).
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const F = isNode ? require('./formula') : root.HidroFormula;
  const EI = isNode ? require('./entryicons') : root.HidroEntryIcons;
  const DEF = isNode ? require('./sheetdefault') : root.HidroSheetDefault;

  const VERSION = 2;
  const KEY = /^[a-z0-9_]{1,24}$/;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const num = (v, lo = -99999, hi = 99999) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };
  const str = (v, n) => String(v == null ? '' : v).slice(0, n);

  const PERMS = {
    mestre: { papel: 'mestre', ler: true, editar: true, rolar: true, catalogo: 'todos', criarEntradas: true, transferir: true, notasMestre: true },
    jogador: { papel: 'jogador', ler: true, editar: true, rolar: true, catalogo: 'compartilhados', criarEntradas: true, transferir: false, notasMestre: false },
    observador: { papel: 'observador', ler: true, editar: false, rolar: false, catalogo: 'nenhum', criarEntradas: false, transferir: false, notasMestre: false },
    previa: { papel: 'previa', ler: true, editar: true, rolar: true, catalogo: 'todos', criarEntradas: true, transferir: false, notasMestre: true },
  };
  const perms = (role, tpl) => {
    const p = { ...(PERMS[role] || PERMS.observador) };
    if (role === 'jogador' && tpl && tpl.rules && tpl.rules.playerEntries === false) p.criarEntradas = false;
    return p;
  };

  class OpError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }
  const fail = (code, message) => { throw new OpError(code, message); };

  // modelo completo (modelos antigos ganham o que falta do padrão)
  // texto "a, b, c" → lista (raças, classes, línguas… ficam assim nos campos)
  const splitList = (v) => String(v == null ? '' : v).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  // seções de características do modelo (blocos "traits": "campo:catálogo[=categoria]")
  function traitSections(t) {
    const out = [];
    for (const b of (t.layout && t.layout.blocks) || []) {
      if (b.type !== 'traits') continue;
      for (const x of String((b.p || {}).list || '').split(',').map((y) => y.trim()).filter(Boolean)) {
        const [field, rest = ''] = x.split(':');
        const [kind, filter = ''] = rest.split('=');
        const f = (t.fields || []).find((y) => y.key === field.trim());
        if (f && !out.some((o) => o.field === f.key)) out.push({ field: f.key, name: f.name, kind: kind.trim(), filter: filter.trim() });
      }
    }
    return out;
  }
  function normTpl(t) {
    const D = DEF.DEFAULT;
    t = t && t.layout ? t : D;
    const roles = { ...(t.roles || {}) };
    const has = (list, k) => (list || []).some((x) => x.key === k);
    if (!roles.hp || !has(t.res, roles.hp)) roles.hp = has(t.res, 'pv') ? 'pv' : has(t.res, 'hp') ? 'hp' : ((t.res || [])[0] || {}).key || '';
    for (const [role, cands] of [['level', ['nivel', 'level']], ['ac', ['defesa', 'ca', 'ac']], ['speed', ['desloc', 'deslocamento', 'speed']]]) {
      if (!roles[role] || !(has(t.fields, roles[role]) || has(t.stats, roles[role]))) roles[role] = cands.find((k) => has(t.fields, k) || has(t.stats, k)) || '';
    }
    if (!roles.initiative || !has(t.stats, roles.initiative)) roles.initiative = has(t.stats, 'iniciativa') ? 'iniciativa' : '';
    // dados de vida, testes contra a morte e inspiração (recursos) e experiência (campo); vazio se o sistema não tiver
    for (const [role, cands] of [['hitDice', ['dv', 'dados_vida', 'hd']], ['deathOk', ['morte_ok']], ['deathFail', ['morte_falha']], ['inspiration', ['inspiracao']]]) {
      if (!roles[role] || !has(t.res, roles[role])) roles[role] = cands.find((k) => has(t.res, k)) || '';
    }
    if (!roles.xp || !has(t.fields, roles.xp)) roles.xp = ['xp', 'experiencia'].find((k) => has(t.fields, k)) || '';
    // espaços de magia: recursos <prefixo>1…9 (ex.: magia1)
    if (roles.spellSlots == null || !(t.res || []).some((r) => new RegExp('^' + roles.spellSlots + '[1-9]$').test(r.key))) roles.spellSlots = (t.res || []).some((r) => /^magia[1-9]$/.test(r.key)) ? 'magia' : '';
    return { ...t, rules: { ...D.rules, ...(t.rules || {}) }, roles, attrs: t.attrs || [], skills: t.skills || [], res: t.res || [], fields: t.fields || [], stats: t.stats || [] };
  }

  /* ---------- esquema do sistema ---------- */
  function schema(tpl) {
    const t = normTpl(tpl);
    return {
      version: VERSION,
      attributes: t.attrs.map((a) => ({ key: a.key, name: a.name, abbr: a.abbr || '', default: a.def, path: `attributes.${a.key}`, calculated: [`attributes.${a.key}.mod`] })),
      skills: t.skills.map((s) => ({ key: s.key, name: s.name, attribute: s.attr, path: `skills.${s.key}`, levels: [0, 1, 2] })),
      saves: t.rules.saves !== false ? t.attrs.map((a) => ({ key: a.key, name: a.name, path: `saves.${a.key}`, levels: [0, 1, 2] })) : [],
      resources: t.res.map((r) => ({ key: r.key, name: r.name, max: r.max, color: r.color, path: `resources.${r.key}.current`, maxPath: `resources.${r.key}.max` })),
      fields: t.fields.map((f) => ({ key: f.key, name: f.name, type: f.type, path: `fields.${f.key}` })),
      stats: t.stats.map((s) => ({ key: s.key, name: s.name, formula: s.formula, path: `stats.${s.key}`, calculated: true })),
      rules: { ...t.rules },
      roles: { ...t.roles },
      shortcuts: { hp: t.roles.hp ? `resources.${t.roles.hp}` : null, level: t.roles.level || null, ac: t.roles.ac || null, speed: t.roles.speed || null, initiative: t.roles.initiative || null },
      rollSpecs: ['check:<atributo>', 'skill:<perícia>', 'save:<atributo>', 'initiative', 'item:<id>', 'ability:<id>', 'fórmula livre, ex.: 1d20+{mod_for+prof}'],
    };
  }

  /* ---------- visão pública (contrato v2) ---------- */
  function entryView(e, kind, c, t, d, assetUrl) {
    const spec = EI.rollSpec(e);
    const q = spec ? F.rollRequest(spec, c, t, d) : null;
    const img = typeof e.icon === 'string' && e.icon.startsWith('img:');
    const v = {
      id: e.id, catalogId: e.src || null, kind, name: e.name, category: e.tag || '', details: e.details || '', description: e.desc || '',
      icon: img ? '' : (e.icon || ''), iconHtml: EI.html(e.icon, kind, assetUrl), image: img && assetUrl ? assetUrl(e.icon.slice(4)) : null,
      dice: e.dice || '', attribute: e.attr || '', bonus: e.mod || 0, range: e.range || '', roll: q ? q.formula : null,
    };
    if (kind === 'item') {
      Object.assign(v, {
        quantity: e.qty ?? 1, weight: e.weight || '', value: e.value || '', equipped: !!e.equipped, consumable: !!e.consumable,
        charges: e.chargesMax > 0 ? { current: e.charges ?? e.chargesMax, max: e.chargesMax } : null,
      });
      v.actions = ['use', v.equipped ? 'unequip' : 'equip', 'remove'].concat(q ? ['roll'] : []);
    } else {
      const r = e.resource && t.res.find((x) => x.key === e.resource);
      Object.assign(v, {
        cost: e.cost || '', recharge: e.recharge || '',
        uses: e.usesMax > 0 ? { current: e.uses ?? e.usesMax, max: e.usesMax } : null,
        resource: r ? { key: r.key, name: r.name, amount: e.resourceCost || 0 } : null,
      });
      v.actions = ['use', 'remove'].concat(q ? ['roll'] : []);
    }
    return v;
  }
  function view(c, tpl, o = {}) {
    const t = normTpl(tpl);
    c = c || {};
    const d = F.derive(c, t);
    const rq = (spec) => { const q = F.rollRequest(spec, c, t, d); return q ? q.formula : null; };
    const attributes = {}, skills = {}, saves = {}, resources = {}, fields = {};
    const sg = (n) => (n < 0 ? '\u2212' : '+') + Math.abs(n || 0);
    for (const a of t.attrs) attributes[a.key] = { key: a.key, name: a.name, abbr: a.abbr || '', value: d.vars[a.key], mod: d.mod[a.key], modText: sg(d.mod[a.key]), roll: rq('check:' + a.key) };
    for (const s of t.skills) { const r = d.skill[s.key] || { lv: 0, bonus: 0 }; const at = t.attrs.find((x) => x.key === s.attr); skills[s.key] = { key: s.key, name: s.name, attribute: s.attr, attributeAbbr: at ? at.abbr || at.name.slice(0, 3) : '', level: r.lv, bonus: r.bonus, bonusText: sg(r.bonus), roll: rq('skill:' + s.key) }; }
    if (t.rules.saves !== false) for (const a of t.attrs) { const r = d.save[a.key] || { lv: 0, bonus: 0 }; saves[a.key] = { key: a.key, name: a.name, abbr: a.abbr || '', level: r.lv, bonus: r.bonus, bonusText: sg(r.bonus), roll: rq('save:' + a.key) }; }
    for (const r of t.res) { const v = (c.res || {})[r.key] || { cur: r.empty ? 0 : r.max, max: r.max }; resources[r.key] = { key: r.key, name: r.name, current: v.cur, max: v.max, color: r.color, percent: v.max > 0 ? Math.max(0, Math.min(100, Math.round((v.cur / v.max) * 100))) : 0 }; }
    for (const f of t.fields) fields[f.key] = (c.fields || {})[f.key] ?? (f.type === 'number' ? 0 : '');
    const role = (k) => t.roles[k];
    const fieldOrStat = (k) => (k ? (k in fields ? fields[k] : k in d.stat ? d.stat[k] : null) : null);
    const out = {
      version: VERSION, rev: c.rev || 0,
      id: c.id || null, name: c.name || '', subtitle: c.subtitle || '', kind: c.kind === 'npc' ? 'npc' : 'pc', color: c.color || '#5ab4ff',
      portrait: c.portrait ? { file: c.portrait, url: o.assetUrl ? o.assetUrl(c.portrait) : null } : null,
      level: fieldOrStat(role('level')),
      hp: role('hp') && resources[role('hp')] ? { current: resources[role('hp')].current, max: resources[role('hp')].max } : null,
      ac: fieldOrStat(role('ac')),
      speed: fieldOrStat(role('speed')),
      initiative: role('initiative') ? { bonus: d.stat[role('initiative')], roll: rollFor('initiative', c, t).formula } : null,
      hitDice: role('hitDice') && resources[role('hitDice')] ? (() => {
        const dieKey = (((t.layout && t.layout.blocks) || []).find((b) => b.type === 'res' && b.p && b.p.key === role('hitDice') && b.p.die) || { p: {} }).p.die || ((t.fields || []).some((f) => f.key === 'dado_vida') ? 'dado_vida' : '');
        return { current: resources[role('hitDice')].current, max: resources[role('hitDice')].max, die: dieKey ? String(fields[dieKey] || '') : '' };
      })() : null,
      xpNext: role('xp') ? (() => {
        const lvb = ((t.layout && t.layout.blocks) || []).find((b) => b.type === 'level');
        const table = String((lvb && lvb.p && lvb.p.table) || DEF.XP_TABLE).split(',').map(Number).filter(Number.isFinite);
        const lv = Math.max(1, Number(role('level') ? fields[role('level')] : 1) || 1);
        return table[lv] || null;
      })() : null,
      spellSlots: t.roles.spellSlots ? t.res.filter((r) => new RegExp('^' + t.roles.spellSlots + '[1-9]$').test(r.key)).map((r) => ({ level: Number(r.key.slice(-1)), key: r.key, current: resources[r.key].current, max: resources[r.key].max })).filter((x) => x.max > 0) : [],
      traits: traitSections(t).map((sec) => ({ ...sec, values: splitList(fields[sec.field]) })),
      deathSaves: role('deathOk') && role('deathFail') ? { successes: resources[role('deathOk')].current, failures: resources[role('deathFail')].current } : null,
      inspiration: role('inspiration') ? resources[role('inspiration')].current > 0 : null,
      xp: role('xp') ? Number(fields[role('xp')]) || 0 : null,
      attributes, skills, saves, resources, fields, stats: { ...d.stat },
      conditions: [...(c.conditions || [])], notes: c.notes || '',
      items: (c.items || []).map((e) => entryView(e, 'item', c, t, d, o.assetUrl)),
      abilities: (c.abilities || []).map((e) => entryView(e, 'ability', c, t, d, o.assetUrl)),
    };
    if (o.role === 'mestre' || o.role === 'previa') out.gmNotes = c.gmNotes || '';
    return out;
  }

  /* ---------- caminhos ---------- */
  // devolve { kind, key, sub } para um caminho gravável; erro 'calculado' ou 'caminho_invalido' se não for
  function resolve(path, t) {
    const p = String(path || '').trim();
    if (!p) fail('caminho_invalido', 'Caminho vazio.');
    const parts = p.split('.');
    const [a, b, c, extra] = parts;
    if (extra !== undefined) fail('caminho_invalido', `Caminho "${p}" tem partes demais.`);
    const has = (list, k) => (list || []).some((x) => x.key === k);
    const calc = () => fail('calculado', `"${p}" é calculado pelo sistema e não pode ser alterado. Mude o valor de origem (ex.: o atributo).`);
    // atalhos
    if (a === 'hp') { if (!t.roles.hp) fail('caminho_invalido', 'Este sistema não tem um recurso marcado como vida (papel hp).'); return resolve(`resources.${t.roles.hp}.${b === 'max' ? 'max' : b === 'current' || !b ? 'current' : fail('caminho_invalido', 'Use hp.current ou hp.max.')}`, t); }
    if (['level', 'ac', 'speed'].includes(a) && !b) {
      const k = t.roles[a];
      if (!k) fail('caminho_invalido', `Este sistema não define o papel "${a}".`);
      if (has(t.stats, k)) calc();
      return { kind: 'field', key: k };
    }
    if (a === 'initiative') calc();
    if (['name', 'subtitle', 'notes', 'color', 'gmNotes', 'conditions'].includes(a) && !b) return { kind: a };
    if (a === 'stats') calc();
    // v2
    if (a === 'attributes' || a === 'attrs') {
      if (!has(t.attrs, b)) fail('caminho_invalido', `Atributo "${b}" não existe neste sistema.`);
      if (c === 'mod' || c === 'roll') calc();
      if (c && c !== 'value') fail('caminho_invalido', `Use attributes.${b} ou attributes.${b}.value.`);
      return { kind: 'attr', key: b };
    }
    if (a === 'skills' || a === 'saves') {
      const ok = a === 'skills' ? has(t.skills, b) : has(t.attrs, b);
      if (!ok) fail('caminho_invalido', `${a === 'skills' ? 'Perícia' : 'Resistência'} "${b}" não existe neste sistema.`);
      if (c === 'bonus' || c === 'roll') calc();
      if (c && c !== 'level') fail('caminho_invalido', `Use ${a}.${b} ou ${a}.${b}.level (0, 1 ou 2).`);
      return { kind: a === 'skills' ? 'skill' : 'save', key: b };
    }
    if (a === 'resources' || a === 'res') {
      if (!has(t.res, b)) fail('caminho_invalido', `Recurso "${b}" não existe neste sistema.`);
      const sub = c === 'current' || c === 'cur' ? 'cur' : c === 'max' ? 'max' : null;
      if (!sub) fail('caminho_invalido', `Use resources.${b}.current ou resources.${b}.max.`);
      return { kind: 'res', key: b, sub };
    }
    if (a === 'fields') {
      if (!has(t.fields, b)) fail('caminho_invalido', `Campo "${b}" não existe neste sistema.`);
      if (c) fail('caminho_invalido', `Use fields.${b}.`);
      return { kind: 'field', key: b };
    }
    fail('caminho_invalido', `Caminho "${p}" não existe. Veja vtt.entrada.esquema() para os caminhos deste sistema.`);
  }

  function setPath(c, t, path, value, P) {
    const r = resolve(path, t);
    const reqNum = (lo, hi) => { const n = num(value, lo, hi); if (n === null) fail('valor_invalido', `"${path}" espera um número.`); return n; };
    switch (r.kind) {
      case 'name': { const v = str(value, 40).trim(); if (!v) fail('valor_invalido', 'O nome não pode ficar vazio.'); c.name = v; break; }
      case 'subtitle': c.subtitle = str(value, 60); break;
      case 'notes': c.notes = str(value, 20000); break;
      case 'color': if (P.papel !== 'mestre' && P.papel !== 'previa') fail('permissao', 'Só o mestre muda a cor da ficha.'); if (!/^#[0-9a-f]{6}$/i.test(String(value))) fail('valor_invalido', 'Cor no formato #rrggbb.'); c.color = value; break;
      case 'gmNotes': if (!P.notasMestre) fail('permissao', 'Só o mestre edita as notas do mestre.'); c.gmNotes = str(value, 20000); break;
      case 'conditions': if (!Array.isArray(value)) fail('valor_invalido', 'conditions espera uma lista de textos.'); c.conditions = [...new Set(value.map((x) => str(x, 30).trim()).filter(Boolean))].slice(0, 30); break;
      case 'attr': (c.attrs = c.attrs || {})[r.key] = reqNum(); break;
      case 'skill': (c.skills = c.skills || {})[r.key] = reqNum(0, 2); break;
      case 'save': (c.saves = c.saves || {})[r.key] = reqNum(0, 2); break;
      case 'res': {
        const tr = t.res.find((x) => x.key === r.key);
        const cur = (c.res = c.res || {})[r.key] || { cur: tr.empty ? 0 : tr.max, max: tr.max };
        c.res[r.key] = { ...cur, [r.sub]: reqNum() };
        break;
      }
      case 'field': {
        const f = t.fields.find((x) => x.key === r.key);
        (c.fields = c.fields || {})[r.key] = f.type === 'number' ? reqNum() : str(value, 2000);
        break;
      }
      default: fail('caminho_invalido', `Não sei gravar "${path}".`);
    }
    return r;
  }

  /* ---------- itens e habilidades ---------- */
  const ENTRY_FIELDS = {
    common: ['name', 'category', 'details', 'description', 'icon', 'dice', 'attribute', 'bonus', 'range'],
    item: ['quantity', 'weight', 'value', 'equipped', 'consumable', 'charges', 'chargesMax'],
    ability: ['cost', 'uses', 'usesMax', 'resource', 'resourceCost', 'recharge'],
  };
  // nome público → campo guardado
  const STORE = { category: 'tag', description: 'desc', attribute: 'attr', bonus: 'mod', quantity: 'qty' };
  function setEntryField(e, kind, field, value) {
    const allowed = [...ENTRY_FIELDS.common, ...ENTRY_FIELDS[kind]];
    if (!allowed.includes(field)) fail('caminho_invalido', `Campo "${field}" não existe em ${kind === 'item' ? 'itens' : 'habilidades'}. Campos: ${allowed.join(', ')}.`);
    const k = STORE[field] || field;
    const n = (lo, hi) => { const x = num(value, lo, hi); if (x === null) fail('valor_invalido', `"${field}" espera um número.`); return x; };
    if (field === 'name') { const v = str(value, 60).trim(); if (!v) fail('valor_invalido', 'O nome não pode ficar vazio.'); e.name = v; return; }
    if (['bonus'].includes(field)) e[k] = n(-999, 999);
    else if (field === 'quantity') e.qty = n(0, 99999);
    else if (['chargesMax', 'usesMax'].includes(field)) { e[k] = n(0, 999); const cur = field === 'chargesMax' ? 'charges' : 'uses'; e[cur] = Math.min(e[cur] ?? e[k], e[k]); }
    else if (field === 'charges') e.charges = Math.max(0, Math.min(e.chargesMax || 0, n(0, 999)));
    else if (field === 'uses') e.uses = Math.max(0, Math.min(e.usesMax || 0, n(0, 999)));
    else if (field === 'resourceCost') e.resourceCost = n(0, 9999);
    else if (['equipped', 'consumable'].includes(field)) e[k] = !!value;
    else if (field === 'dice') { const v = String(value || '').replace(/\s+/g, '').toLowerCase(); if (!/^[0-9d+\-]{0,40}$/.test(v)) fail('valor_invalido', 'Dados no formato 1d8, 2d6+1d4…'); e.dice = v; }
    else if (field === 'attribute' || field === 'resource') { const v = String(value || ''); if (v && !KEY.test(v)) fail('valor_invalido', `"${field}" espera a chave de um ${field === 'attribute' ? 'atributo' : 'recurso'}.`); e[k] = v; }
    else if (field === 'icon') { if (!EI.valid(String(value || ''))) fail('valor_invalido', 'Ícone inválido (use uma chave de ícone ou "img:arquivo.png").'); e.icon = String(value || ''); }
    else e[k] = str(value, field === 'description' ? 5000 : 120);
  }
  const listOf = (c, kind) => (kind === 'item' ? (c.items = c.items || []) : (c.abilities = c.abilities || []));
  const findEntry = (c, kind, id) => {
    const e = listOf(c, kind).find((x) => x.id === id);
    if (!e) fail('nao_encontrado', `${kind === 'item' ? 'Item' : 'Habilidade'} "${id}" não está nesta ficha.`);
    return e;
  };
  function newId(prefix, list) { let n = list.length + 1; while (list.some((x) => x.id === `${prefix}-${n}`)) n++; return `${prefix}-${n}`; }
  // cópia de uma entrada do catálogo para a ficha
  function fromCatalog(src, kind, list) {
    const e = clone(src);
    delete e.shared;
    e.src = src.id;
    e.id = newId(kind === 'ability' ? 'hab' : 'item', list);
    if (kind === 'item') { e.qty = 1; e.equipped = false; e.charges = e.chargesMax || 0; }
    else e.uses = e.usesMax || 0;
    return e;
  }

  /* ---------- operações ---------- */
  // ops: [{ op, ... }] — aplicadas em ordem; se uma falha, nenhuma vale (atômico)
  // ctx: { role, catalog: { item: [], ability: [] } (o que o papel pode pegar) }
  function apply(character, tpl, ops, ctx = {}) {
    const t = normTpl(tpl);
    const P = perms(ctx.role, t);
    const c = clone(character || {});
    const results = [], rolls = [], announce = [], changed = new Set();
    if (!Array.isArray(ops) || !ops.length) return { ok: false, error: { code: 'valor_invalido', message: 'Nenhuma operação.' } };
    if (ops.length > 200) return { ok: false, error: { code: 'valor_invalido', message: 'Operações demais de uma vez (máx. 200).' } };
    try {
      if (!P.editar) fail('permissao', P.papel === 'observador' ? 'Você só pode ver esta ficha.' : 'Sem permissão para alterar esta ficha.');
      ops.forEach((o, i) => {
        if (!o || typeof o !== 'object' || typeof o.op !== 'string') fail('valor_invalido', `Operação ${i + 1} inválida.`);
        const kind = /^ability\./.test(o.op) ? 'ability' : 'item';
        const label = kind === 'item' ? 'item' : 'habilidade';
        switch (o.op) {
          case 'set': { const r = setPath(c, t, o.path, o.value, P); changed.add(r.kind); results.push({ ok: true }); break; }
          case 'update': {
            if (!o.values || typeof o.values !== 'object' || Array.isArray(o.values)) fail('valor_invalido', 'update espera um objeto { caminho: valor }.');
            for (const [path, v] of Object.entries(o.values)) changed.add(setPath(c, t, path, v, P).kind);
            results.push({ ok: true });
            break;
          }
          case 'resource.add': {
            const r = resolve(`resources.${o.key}.current`, t);
            const cur = (c.res = c.res || {})[r.key] || (() => { const q = t.res.find((x) => x.key === r.key); return { cur: q.empty ? 0 : q.max, max: q.max }; })();
            const delta = num(o.amount, -99999, 99999);
            if (delta === null) fail('valor_invalido', 'resource.add espera um número em amount.');
            const next = o.clamp === false ? cur.cur + delta : Math.max(0, Math.min(cur.max, cur.cur + delta));
            c.res[r.key] = { ...cur, cur: next };
            changed.add('res'); results.push({ ok: true, current: next, max: cur.max });
            break;
          }
          case 'trait.add': case 'trait.remove': { // raça, classe, língua… (campo de texto com nomes separados por vírgula)
            const f = (t.fields || []).find((y) => y.key === o.field);
            if (!f || f.type === 'number') fail('caminho_invalido', `"${o.field}" não é um campo de características. Veja vtt.entrada.caracteristicas().`);
            const list = splitList((c.fields || {})[f.key]);
            const name = String(o.name == null ? '' : o.name).replace(/[,;]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
            const lo = (x) => x.toLocaleLowerCase('pt-BR');
            if (o.op === 'trait.add') {
              if (!name) fail('valor_invalido', 'Falta o nome.');
              if (!list.some((x) => lo(x) === lo(name))) list.push(name);
            } else {
              const i = Number.isInteger(o.index) ? o.index : list.findIndex((x) => lo(x) === lo(name));
              if (i < 0 || i >= list.length) fail('nao_encontrado', `"${name || o.index}" não está em ${f.name}.`);
              list.splice(i, 1);
            }
            c.fields = { ...(c.fields || {}), [f.key]: list.join(', ') };
            changed.add('fields');
            results.push({ ok: true, field: f.key, values: list });
            break;
          }
          case 'condition.add': case 'condition.remove': {
            const v = str(o.name, 30).trim();
            if (!v) fail('valor_invalido', 'Diga o nome da condição.');
            const set = new Set(c.conditions || []);
            if (o.op === 'condition.add') set.add(v); else set.delete(v);
            c.conditions = [...set].slice(0, 30); changed.add('conditions'); results.push({ ok: true });
            break;
          }
          case 'item.add': case 'ability.add': {
            const list = listOf(c, kind);
            if (list.length >= 300) fail('valor_invalido', 'Limite de entradas da ficha atingido.');
            let e;
            if (o.catalogId) {
              const src = ((ctx.catalog || {})[kind] || []).find((x) => x.id === o.catalogId);
              if (!src) fail(P.catalogo === 'nenhum' ? 'permissao' : 'catalogo', `${label === 'item' ? 'Item' : 'Habilidade'} "${o.catalogId}" não está disponível no catálogo para você.`);
              // o mesmo item de novo soma na quantidade
              const same = kind === 'item' && list.find((x) => x.src === src.id);
              if (same) { same.qty = Math.min(99999, (same.qty ?? 1) + Math.max(1, num(o.quantity, 1, 9999) || 1)); changed.add('items'); results.push({ ok: true, id: same.id, merged: true }); break; }
              e = fromCatalog(src, kind, list);
              if (kind === 'item' && o.quantity) e.qty = num(o.quantity, 1, 99999) || 1;
            } else {
              if (!P.criarEntradas) fail('permissao', `O mestre não permite criar ${label === 'item' ? 'itens' : 'habilidades'} novos; peça um do catálogo.`);
              const data = o.entry && typeof o.entry === 'object' ? o.entry : null;
              if (!data || !String(data.name || '').trim()) fail('valor_invalido', `Para criar ${label === 'item' ? 'um item' : 'uma habilidade'} sem catálogo, passe pelo menos { name }.`);
              e = { id: newId(kind === 'ability' ? 'hab' : 'item', list), name: 'x', ...(kind === 'item' ? { qty: 1, equipped: false } : {}) };
              for (const [f, v] of Object.entries(data)) if (f !== 'id' && f !== 'catalogId') setEntryField(e, kind, f, v);
            }
            list.push(e); changed.add(kind === 'item' ? 'items' : 'abilities');
            results.push({ ok: true, id: e.id });
            break;
          }
          case 'item.remove': case 'ability.remove': {
            const list = listOf(c, kind), e = findEntry(c, kind, o.id);
            list.splice(list.indexOf(e), 1); changed.add(kind + 's'); results.push({ ok: true });
            break;
          }
          case 'item.set': case 'ability.set': {
            const e = findEntry(c, kind, o.id);
            if (o.values && typeof o.values === 'object') for (const [f, v] of Object.entries(o.values)) setEntryField(e, kind, f, v);
            else setEntryField(e, kind, o.field, o.value);
            changed.add(kind + 's'); results.push({ ok: true });
            break;
          }
          case 'item.equip': case 'item.unequip': {
            const e = findEntry(c, 'item', o.id);
            e.equipped = o.op === 'item.equip'; changed.add('items'); results.push({ ok: true, equipped: e.equipped });
            break;
          }
          case 'item.quantity': {
            const e = findEntry(c, 'item', o.id);
            const delta = o.delta != null ? num(o.delta) : null, abs = o.value != null ? num(o.value, 0, 99999) : null;
            if (delta === null && abs === null) fail('valor_invalido', 'item.quantity espera value (novo total) ou delta (+/−).');
            e.qty = Math.max(0, Math.min(99999, abs !== null ? abs : (e.qty ?? 1) + delta));
            changed.add('items'); results.push({ ok: true, quantity: e.qty });
            break;
          }
          case 'item.use': {
            const e = findEntry(c, 'item', o.id);
            let consumed = null;
            if (e.chargesMax > 0) { if ((e.charges ?? 0) <= 0) fail('sem_cargas', `${e.name} está sem cargas.`); e.charges -= 1; consumed = 'charge'; }
            else if (e.consumable) { if ((e.qty ?? 0) <= 0) fail('sem_quantidade', `Não há mais ${e.name}.`); e.qty -= 1; consumed = 'quantity'; }
            changed.add('items');
            const spec = EI.rollSpec(e);
            if (spec) rolls.push({ spec: `item:${e.id}`, label: e.name });
            else announce.push({ text: `usa ${e.name}${consumed === 'charge' ? ` (${e.charges}/${e.chargesMax} cargas)` : consumed === 'quantity' ? ` (restam ${e.qty})` : ''}` });
            results.push({ ok: true, consumed, charges: e.chargesMax > 0 ? e.charges : null, quantity: e.qty ?? null });
            break;
          }
          case 'ability.use': {
            const e = findEntry(c, 'ability', o.id);
            if (e.usesMax > 0 && (e.uses ?? 0) <= 0) fail('sem_usos', `${e.name} não tem mais usos${e.recharge ? ` (recarga: ${e.recharge})` : ''}.`);
            let spent = null;
            if (e.resource && e.resourceCost > 0) {
              const tr = t.res.find((x) => x.key === e.resource);
              if (!tr) fail('valor_invalido', `${e.name} gasta o recurso "${e.resource}", que não existe neste sistema.`);
              const cur = (c.res = c.res || {})[tr.key] || { cur: tr.empty ? 0 : tr.max, max: tr.max };
              if (cur.cur < e.resourceCost) fail('recurso_insuficiente', `${tr.name} insuficiente para ${e.name} (precisa de ${e.resourceCost}, tem ${cur.cur}).`);
              c.res[tr.key] = { ...cur, cur: cur.cur - e.resourceCost };
              spent = { key: tr.key, amount: e.resourceCost, left: cur.cur - e.resourceCost };
              changed.add('res');
            }
            if (e.usesMax > 0) e.uses -= 1;
            changed.add('abilities');
            const spec = EI.rollSpec(e);
            const note = [e.usesMax > 0 ? `${e.uses}/${e.usesMax} usos` : '', spent ? `−${spent.amount} ${(t.res.find((x) => x.key === spent.key) || {}).name}` : ''].filter(Boolean).join(', ');
            if (spec) rolls.push({ spec: `ability:${e.id}`, label: e.name + (note ? ` (${note})` : '') });
            else announce.push({ text: `usa ${e.name}${note ? ` (${note})` : ''}` });
            results.push({ ok: true, uses: e.usesMax > 0 ? e.uses : null, spent });
            break;
          }
          // grava a entrada inteira (formato guardado) — usado pela ficha nativa ao sincronizar
          case 'item.put': case 'ability.put': {
            const list = listOf(c, kind), e = o.entry;
            if (!e || typeof e !== 'object' || !String(e.name || '').trim() || typeof e.id !== 'string') fail('valor_invalido', 'Entrada inválida.');
            const i = list.findIndex((x) => x.id === e.id);
            if (i < 0 && !P.criarEntradas) fail('permissao', `O mestre não permite criar ${kind === 'item' ? 'itens' : 'habilidades'} novos; peça um do catálogo.`);
            const next = { ...clone(e), src: i >= 0 ? list[i].src || '' : String(e.src || '') };
            // o jogador não inventa vínculo com o catálogo
            if (i < 0 && next.src && P.catalogo !== 'todos' && !((ctx.catalog || {})[kind] || []).some((x) => x.id === next.src)) next.src = '';
            if (i >= 0) list[i] = next; else { if (list.length >= 300) fail('valor_invalido', 'Limite de entradas da ficha atingido.'); list.push(next); }
            changed.add(kind + 's'); results.push({ ok: true, id: e.id });
            break;
          }
          case 'item.order': case 'ability.order': {
            const list = listOf(c, kind);
            if (!Array.isArray(o.ids)) fail('valor_invalido', 'order espera ids.');
            const pos = new Map(o.ids.map((id, i) => [id, i]));
            list.sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9) - (pos.has(b.id) ? pos.get(b.id) : 1e9));
            changed.add(kind + 's'); results.push({ ok: true });
            break;
          }
          case 'rest': { // descanso curto ou longo, pelas regras do sistema (papéis)
            const long = ['long', 'longo'].includes(o.kind);
            if (!long && !['short', 'curto'].includes(o.kind)) fail('valor_invalido', "rest espera kind: 'short' (curto) ou 'long' (longo).");
            const R = (k) => (k ? t.res.find((x) => x.key === k) : null);
            const cur = (r) => (c.res = c.res || {})[r.key] || { cur: r.empty ? 0 : r.max, max: r.max };
            const notes = [];
            if (long) {
              const hp = R(t.roles.hp);
              if (hp) { const v = cur(hp); notes.push(`${hp.name} ${v.max}/${v.max}`); c.res[hp.key] = { ...v, cur: v.max }; }
              const hd = R(t.roles.hitDice);
              if (hd) { const v = cur(hd); notes.push(`${hd.name} ${v.max}/${v.max}`); c.res[hd.key] = { ...v, cur: v.max }; }
              // espaços de magia voltam todos
              let slots = 0;
              if (t.roles.spellSlots) for (const r of t.res.filter((x) => new RegExp('^' + t.roles.spellSlots + '[1-9]$').test(x.key))) { const v = cur(r); if (!(v.max > 0)) continue; if (v.cur < v.max) slots++; c.res[r.key] = { ...v, cur: v.max }; }
              if (slots) notes.push('Espaços de magia recuperados');
              for (const k of [t.roles.deathOk, t.roles.deathFail]) { const r = R(k); if (r) c.res[r.key] = { ...cur(r), cur: 0 }; }
              changed.add('res');
            }
            let restored = 0;
            for (const e of c.abilities || []) {
              if (!(e.usesMax > 0) || (e.uses ?? e.usesMax) >= e.usesMax) continue;
              if (long || /curt|short/i.test(e.recharge || '')) { e.uses = e.usesMax; restored++; }
            }
            if (restored) { changed.add('abilities'); notes.push(`${restored} ${restored === 1 ? 'habilidade recarregada' : 'habilidades recarregadas'}`); }
            if (!long && !notes.length) notes.push('Nada para recarregar');
            // cartão no chat: "título|detalhe · detalhe"
            announce.push({ kind: 'rest', text: `Descanso ${long ? 'longo' : 'curto'}|${notes.join(' · ')}` });
            results.push({ ok: true, kind: long ? 'long' : 'short', restored });
            break;
          }
          case 'death.mark': { // resultado do d20 do teste contra a morte: 10+ sucesso, abaixo de 10 falha (1 natural = 2 falhas, 20 natural = volta com 1 PV)
            const total = num(o.total, -999, 999);
            if (total === null) fail('valor_invalido', 'death.mark espera o total da rolagem em total.');
            const ok = t.res.find((x) => x.key === t.roles.deathOk), bad = t.res.find((x) => x.key === t.roles.deathFail);
            if (!ok || !bad) fail('valor_invalido', 'Este sistema não tem testes contra a morte (papéis deathOk e deathFail).');
            const get = (r) => (c.res = c.res || {})[r.key] || { cur: r.empty ? 0 : r.max, max: r.max };
            const vo = get(ok), vb = get(bad);
            let text = '';
            if (total >= 20) {
              const hp = t.res.find((x) => x.key === t.roles.hp);
              if (hp) { const v = get(hp); c.res[hp.key] = { ...v, cur: Math.max(1, v.cur) }; }
              c.res[ok.key] = { ...vo, cur: 0 }; c.res[bad.key] = { ...vb, cur: 0 };
              text = 'Crítico|Teste contra a morte · volta com 1 PV';
            } else if (total >= 10) {
              const n = Math.min(vo.max || 3, vo.cur + 1);
              c.res[ok.key] = { ...vo, cur: n };

            } else {
              const n = Math.min(vb.max || 3, vb.cur + (total <= 1 ? 2 : 1));
              c.res[bad.key] = { ...vb, cur: n };
              if (total <= 1) text = `Falha completa|Teste contra a morte · conta como duas falhas (${n}/${vb.max || 3})`;
            }
            // só o 1 e o 20 ganham aviso; os outros resultados aparecem nas esferas
            changed.add('res'); if (text) announce.push({ kind: 'event', text });
            results.push({ ok: true, successes: get(ok).cur, failures: get(bad).cur });
            break;
          }
          case 'ability.restore': { // recarrega usos (descanso)
            const e = findEntry(c, 'ability', o.id);
            e.uses = e.usesMax || 0; changed.add('abilities'); results.push({ ok: true, uses: e.uses });
            break;
          }
          case 'item.restore': {
            const e = findEntry(c, 'item', o.id);
            e.charges = e.chargesMax || 0; changed.add('items'); results.push({ ok: true, charges: e.charges });
            break;
          }
          default: fail('operacao_desconhecida', `Operação "${o.op}" não existe.`);
        }
      });
    } catch (e) {
      if (e instanceof OpError) return { ok: false, error: { code: e.code, message: e.message } };
      return { ok: false, error: { code: 'desconhecido', message: String((e && e.message) || e) } };
    }
    return { ok: true, character: c, results, rolls, announce, changed: [...changed] };
  }

  // operações que levam a ficha "antes" para a ficha "depois" (a ficha nativa usa isto para sincronizar só o que mudou)
  function diff(prev, next, tpl) {
    const t = normTpl(tpl);
    const ops = [];
    prev = prev || {}; next = next || {};
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    for (const k of ['name', 'subtitle', 'notes']) if ((prev[k] || '') !== (next[k] || '') && (k !== 'name' || String(next.name || '').trim())) ops.push({ op: 'set', path: k, value: next[k] || '' });
    if (!same(prev.conditions || [], next.conditions || [])) ops.push({ op: 'set', path: 'conditions', value: next.conditions || [] });
    for (const a of t.attrs) if ((prev.attrs || {})[a.key] !== (next.attrs || {})[a.key] && (next.attrs || {})[a.key] != null) ops.push({ op: 'set', path: `attributes.${a.key}`, value: next.attrs[a.key] });
    for (const sk of t.skills) if (((prev.skills || {})[sk.key] || 0) !== ((next.skills || {})[sk.key] || 0)) ops.push({ op: 'set', path: `skills.${sk.key}`, value: (next.skills || {})[sk.key] || 0 });
    for (const a of t.attrs) if (((prev.saves || {})[a.key] || 0) !== ((next.saves || {})[a.key] || 0)) ops.push({ op: 'set', path: `saves.${a.key}`, value: (next.saves || {})[a.key] || 0 });
    for (const r of t.res) {
      const a = (prev.res || {})[r.key], b = (next.res || {})[r.key];
      if (!b) continue;
      if (!a || a.cur !== b.cur) ops.push({ op: 'set', path: `resources.${r.key}.current`, value: b.cur });
      if (!a || a.max !== b.max) ops.push({ op: 'set', path: `resources.${r.key}.max`, value: b.max });
    }
    for (const f of t.fields) if ((prev.fields || {})[f.key] !== (next.fields || {})[f.key] && (next.fields || {})[f.key] !== undefined) ops.push({ op: 'set', path: `fields.${f.key}`, value: next.fields[f.key] });
    for (const [kind, k] of [['item', 'items'], ['ability', 'abilities']]) {
      const a = new Map((prev[k] || []).map((e) => [e.id, e])), b = next[k] || [];
      for (const e of b) if (!a.has(e.id) || !same(a.get(e.id), e)) ops.push({ op: `${kind}.put`, entry: e });
      const ids = new Set(b.map((e) => e.id));
      for (const id of a.keys()) if (!ids.has(id)) ops.push({ op: `${kind}.remove`, id });
      const order = b.map((e) => e.id), before = (prev[k] || []).map((e) => e.id).filter((id) => ids.has(id));
      if (!same(order.filter((id) => a.has(id)), before)) ops.push({ op: `${kind}.order`, ids: order });
    }
    return ops;
  }
  // catálogo no formato público, com a rolagem já calculada para este personagem
  function catalogView(list, kind, c, tpl, assetUrl) {
    const t = normTpl(tpl), d = F.derive(c || {}, t);
    return (list || []).map((e) => { const v = entryView(e, kind, c || {}, t, d, assetUrl); delete v.actions; v.catalogId = e.id; return v; });
  }

  /* ---------- rolagens ---------- */
  // spec: check:<k> | skill:<k> | save:<k> | initiative | item:<id> | ability:<id> | fórmula livre
  // opts: { advantage: true } | { disadvantage: true } | { label }
  function rollFor(spec, c, tpl, opts = {}) {
    const t = normTpl(tpl);
    spec = String(spec || '').trim();
    let req;
    const m = /^(item|ability):(.+)$/.exec(spec);
    if (spec === 'initiative') {
      const k = t.roles.initiative;
      req = { formula: F.fill(k ? `1d20+{${k}}` : '1d20', F.derive(c, t).vars), label: 'Iniciativa' };
    } else if (m) {
      const kind = m[1], e = ((kind === 'item' ? c.items : c.abilities) || []).find((x) => x.id === m[2]);
      if (!e) fail('nao_encontrado', `${kind === 'item' ? 'Item' : 'Habilidade'} "${m[2]}" não está nesta ficha.`);
      const s = EI.rollSpec(e);
      if (!s) fail('sem_dados', `${e.name} não tem dados para rolar.`);
      req = { ...F.rollRequest(s, c, t), label: e.name };
    } else {
      if (/^(check|skill|save):/.test(spec)) {
        const [kind, key] = spec.split(':');
        const ok = kind === 'skill' ? t.skills.some((x) => x.key === key) : t.attrs.some((x) => x.key === key);
        if (!ok) fail('caminho_invalido', `"${spec}" não existe neste sistema. Veja vtt.entrada.esquema().`);
      }
      req = F.rollRequest(spec, c, t);
      if (!req || !req.formula) fail('valor_invalido', `Não entendi a rolagem "${spec}".`);
    }
    let formula = req.formula;
    if (!/^[+-]?(\d*d\d+(k[hl]\d+)?|\d+)([+-](\d*d\d+(k[hl]\d+)?|\d+))*$/i.test(formula)) fail('valor_invalido', `A fórmula "${formula}" não é válida (ex.: 1d20+5, 2d6+1d4).`);
    if (opts.advantage || opts.disadvantage) {
      if (!/(^|[+-])1?d20(?![0-9k])/i.test(formula)) fail('valor_invalido', 'Vantagem e desvantagem só valem para rolagens com 1d20.');
      formula = formula.replace(/(^|[+-])1?d20(?![0-9k])/i, (_, s) => `${s}2d20${opts.advantage ? 'kh1' : 'kl1'}`);
    }
    // bônus extra escolhido na hora (janela de rolagem do atributo)
    const bonus = Math.round(Number(opts.bonus) || 0);
    if (bonus) formula += (bonus > 0 ? '+' : '-') + Math.min(99, Math.abs(bonus));
    let label = String(opts.label || req.label || '').slice(0, 70);
    if (opts.advantage) label = (label ? label + ' · ' : '') + 'vantagem';
    if (opts.disadvantage) label = (label ? label + ' · ' : '') + 'desvantagem';
    return { formula, label };
  }
  // versão que não lança erro
  function tryRoll(spec, c, tpl, opts) {
    try { return { ok: true, ...rollFor(spec, c, tpl, opts) }; } catch (e) { return { ok: false, error: { code: e.code || 'desconhecido', message: e.message } }; }
  }

  const api = { VERSION, PERMS, perms, schema, view, apply, diff, catalogView, roll: tryRoll, rollFor, resolve, normTpl, OpError };
  if (isNode) module.exports = api;
  else root.HidroCharCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
