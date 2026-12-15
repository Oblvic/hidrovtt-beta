// Fórmulas das fichas: contas seguras (sem eval) e montagem de rolagens.
//   evalExpr('floor((for-10)/2)', { for: 16 })        → 3
//   fill('1d20+{mod+prof*lv}', { mod: 3, prof: 2, lv: 1 }) → '1d20+5'
//   bonus('1d20+{mod+prof}', ctx)                      → valor fixo da fórmula (dados contam 0)
// Aceita números, + - * / %, parênteses, variáveis e as funções floor, ceil, round, min, max, abs.
// Usado pelo servidor (validação), pela mesa do mestre e pela página do jogador.
(function (root) {
  const FUNCS = {
    floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs,
    min: Math.min, max: Math.max, trunc: Math.trunc,
  };

  function tokenize(src) {
    const out = [];
    const re = /\s*(?:(\d+(?:\.\d+)?)|([a-zA-Z_À-ÿ][a-zA-Z0-9_À-ÿ.]*)|([-+*/%(),]))/y;
    let pos = 0;
    const s = String(src || '');
    while (pos < s.length) {
      if (/^\s*$/.test(s.slice(pos))) break;
      re.lastIndex = pos;
      const m = re.exec(s);
      if (!m) throw new Error('Expressão inválida');
      if (m[1] !== undefined) out.push({ t: 'n', v: Number(m[1]) });
      else if (m[2] !== undefined) out.push({ t: 'i', v: m[2].toLowerCase() });
      else out.push({ t: 'o', v: m[3] });
      pos = re.lastIndex;
    }
    return out;
  }

  function evalExpr(src, vars) {
    const toks = tokenize(src);
    let i = 0;
    const peek = () => toks[i];
    const eat = (v) => { const t = toks[i]; if (t && t.t === 'o' && t.v === v) { i++; return true; } return false; };
    function primary() {
      const t = toks[i++];
      if (!t) throw new Error('Expressão incompleta');
      if (t.t === 'n') return t.v;
      if (t.t === 'i') {
        if (eat('(')) {
          const fn = FUNCS[t.v];
          if (!fn) throw new Error('Função desconhecida: ' + t.v);
          const args = [];
          if (!eat(')')) { do args.push(expr()); while (eat(',')); if (!eat(')')) throw new Error('Faltou )'); }
          return fn(...args);
        }
        const v = vars && vars[t.v];
        return Number.isFinite(Number(v)) ? Number(v) : 0; // variável que não existe vale 0
      }
      if (t.v === '(') { const v = expr(); if (!eat(')')) throw new Error('Faltou )'); return v; }
      if (t.v === '-') return -unary();
      if (t.v === '+') return unary();
      throw new Error('Expressão inválida');
    }
    function unary() { return primary(); }
    function term() {
      let v = unary();
      for (;;) {
        if (eat('*')) v *= unary();
        else if (eat('/')) { const d = unary(); v = d === 0 ? 0 : v / d; }
        else if (eat('%')) { const d = unary(); v = d === 0 ? 0 : v % d; }
        else return v;
      }
    }
    function expr() {
      let v = term();
      for (;;) {
        if (eat('+')) v += term();
        else if (eat('-')) v -= term();
        else return v;
      }
    }
    const v = expr();
    if (peek()) throw new Error('Expressão inválida');
    return Number.isFinite(v) ? v : 0;
  }

  const safe = (src, vars) => { try { return evalExpr(src, vars); } catch { return 0; } };

  // "1d20+{mod+prof}" → "1d20+5"  (cada {…} é uma conta; o resultado entra com sinal)
  function fill(formula, vars) {
    const out = String(formula || '').replace(/\{([^{}]*)\}/g, (_, e) => {
      const n = Math.round(safe(e, vars));
      return n < 0 ? String(n) : '+' + n;
    });
    return out.replace(/\s+/g, '').replace(/\+\+/g, '+').replace(/\+-/g, '-').replace(/-\+/g, '-').replace(/--/g, '+').replace(/^\+/, '');
  }

  // valor fixo de uma fórmula de rolagem: os dados contam 0, o resto é somado
  function bonus(formula, vars) {
    const f = fill(formula, vars).replace(/\d*d\d+/gi, '0');
    return Math.round(safe(f, vars));
  }

  const modOf = (score, rule) => Math.round(safe(rule || 'floor((v-10)/2)', { v: Number(score) || 0, valor: Number(score) || 0 }));
  const signed = (n) => (n < 0 ? '−' : '+') + Math.abs(n);


  const DEF_RULES = { mod: 'floor((v-10)/2)', check: '1d20+{mod}', skill: '1d20+{mod+prof*lv}', save: '1d20+{mod+prof*lv}', saves: true };

  // Tudo que a ficha calcula: modificadores, estatísticas, perícias e salvaguardas.
  //   → { vars, mod:{atributo}, stat:{chave}, skill:{chave:{lv,bonus,formula,attr}}, save:{atributo:{lv,bonus,formula}}, check:{atributo:{bonus,formula}} }
  function derive(c, tpl) {
    c = c || {};
    tpl = tpl || {};
    const rules = { ...DEF_RULES, ...(tpl.rules || {}) };
    const vars = {};
    const mod = {};
    for (const a of tpl.attrs || []) {
      const score = Number((c.attrs || {})[a.key] ?? a.def) || 0;
      vars[a.key] = score;
      mod[a.key] = modOf(score, rules.mod);
      vars['mod_' + a.key] = mod[a.key];
    }
    for (const f of tpl.fields || []) if (f.type === 'number') vars[f.key] = Number((c.fields || {})[f.key]) || 0;
    for (const r of tpl.res || []) {
      const v = (c.res || {})[r.key] || { cur: r.empty ? 0 : r.max, max: r.max };
      vars[r.key] = v.cur; vars[r.key + '_max'] = v.max;
    }
    const stat = {};
    const runStats = () => { for (const s of tpl.stats || []) { stat[s.key] = Math.round(safe(s.formula, vars)); vars[s.key] = stat[s.key]; } };
    runStats();
    const skill = {}, save = {}, check = {};
    const calc = () => {
      for (const a of tpl.attrs || []) {
        const ctx = { ...vars, mod: mod[a.key], score: vars[a.key], lv: 0 };
        const f = a.roll || rules.check;
        check[a.key] = { formula: f, bonus: bonus(f, ctx), attr: a.key };
        if (rules.saves !== false) {
          const lv = Number((c.saves || {})[a.key]) || 0;
          const fs = a.saveRoll || rules.save;
          const cs = { ...ctx, lv };
          save[a.key] = { lv, formula: fs, bonus: bonus(fs, cs), attr: a.key };
          vars['save_' + a.key] = save[a.key].bonus;
        }
      }
      for (const s of tpl.skills || []) {
        const lv = Number((c.skills || {})[s.key]) || 0;
        const f = s.roll || rules.skill;
        const ctx = { ...vars, mod: mod[s.attr] || 0, score: vars[s.attr] || 0, lv };
        skill[s.key] = { lv, formula: f, bonus: bonus(f, ctx), attr: s.attr };
        vars['skill_' + s.key] = skill[s.key].bonus;
      }
    };
    calc();
    runStats(); // estatísticas que usam perícias (ex.: percepção passiva)
    calc();
    return { vars, mod, stat, skill, save, check };
  }

  // Fórmula pronta para o chat: "check:for" | "skill:furtividade" | "save:des" | texto livre com {contas}
  function rollRequest(spec, c, tpl, d) {
    d = d || derive(c, tpl);
    spec = String(spec || '').trim();
    const m = /^(check|skill|save):([a-z0-9_]+)$/.exec(spec);
    if (m) {
      const [, kind, key] = m;
      const rec = d[kind === 'check' ? 'check' : kind][key];
      if (!rec) return null;
      const lists = { check: tpl.attrs, skill: tpl.skills, save: tpl.attrs };
      const item = (lists[kind] || []).find((x) => x.key === key) || {};
      const ctx = { ...d.vars, mod: kind === 'skill' ? d.mod[rec.attr] || 0 : d.mod[key] || 0, score: d.vars[rec.attr] || 0, lv: rec.lv || 0 };
      const label = kind === 'check' ? `${item.name} (teste)` : kind === 'save' ? `${item.name} (resistência)` : item.name;
      return { formula: fill(rec.formula, ctx), label };
    }
    return { formula: fill(spec, d.vars), label: '' };
  }

  const api = { evalExpr, safe, fill, bonus, modOf, signed, derive, rollRequest, DEF_RULES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroFormula = api;
})(typeof window !== 'undefined' ? window : globalThis);
