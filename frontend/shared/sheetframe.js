// Ficha custom: HTML, CSS e JavaScript do mestre, ligados ao HidroVTT pela API v2 (HidroVTT.conectar).
// Documentação completa: docs/FICHAS-CUSTOM.md (e a aba Ajuda do editor).
//
// A ficha roda em shared/card.html: uma moldura com origem opaca (sandbox sem allow-same-origin), sem acesso
// à página da mesa, ao servidor ou ao banco. Ela só conversa por mensagens, com um token de canal sorteado a cada
// abertura. Quem decide tudo (qual personagem, permissões, regras, gravação, rolagem) é a mesa: o lado de fora.
//
// Lado de fora (mesa):
//   HidroSheetFrame.mount(elemento, {
//     custom: { html, css, js },
//     state()          → { view, legacy, perms, schema, online, preview }   (o que a ficha enxerga agora)
//     request(m, args) → Promise<{ ok, ... } | { ok:false, error:{ code, message } }>   (executa um pedido)
//     assetUrl, onError(msg), onLog(nível, texto)
//   }) → { frame, push(motivo), event(nome, dados), setOnline(bool), destroy() }
(function () {
  const CARD_URL = new URL('card.html', (document.currentScript && document.currentScript.src) || location.href).href;
  const SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads allow-presentation allow-orientation-lock';
  const ALLOW = 'fullscreen; autoplay; clipboard-read; clipboard-write; gamepad; screen-wake-lock; picture-in-picture; web-share; accelerometer; gyroscope';
  const METHODS = ['state', 'schema', 'catalog', 'ops', 'roll', 'transfer'];
  const frames = new Map(); // contentWindow → registro

  window.addEventListener('message', async (ev) => {
    const f = frames.get(ev.source);
    const d = ev.data;
    if (!f || !d || typeof d !== 'object') return;
    if (d.hidroCard === 'ready') return ev.source.postMessage({ hidroCard: 'doc', doc: f.doc, store: {} }, '*');
    // mensagens da API: origem opaca ("null") + token do canal desta abertura
    if (d.hv !== 2 || d.ch !== f.token || (ev.origin !== 'null' && ev.origin !== location.origin)) return;
    const o = f.o;
    if (d.t === 'hello') { f.ready = true; if (o.onReady) o.onReady(); return f.api.push('hello'); }
    if (d.t === 'log') return o.onLog && o.onLog(String(d.level || 'log'), String(d.text || '').slice(0, 2000));
    if (d.t === 'error') return o.onError && o.onError(String(d.message || '').slice(0, 500));
    if (d.t === 'close') return o.onClose && o.onClose();
    if (d.t === 'req') {
      const reply = (r) => ev.source.postMessage({ hv: 2, ch: f.token, t: 'res', id: d.id, ...r }, '*');
      if (!METHODS.includes(d.m)) return reply({ ok: false, error: { code: 'metodo_desconhecido', message: `Pedido "${d.m}" não existe.` } });
      try { reply(await o.request(d.m, d.a || {})); }
      catch (e) { reply({ ok: false, error: { code: (e && e.code) || 'desconhecido', message: String((e && e.message) || e) } }); }
    }
  });

  /* ======================= SDK que roda dentro da ficha ======================= */
  // Esta função é convertida em texto e injetada na ficha; não pode usar nada de fora dela.
  function sdk(INIT) {
    'use strict';
    const P = window.parent;
    const TOKEN = INIT.token;
    let S = INIT.state;           // { view, legacy, perms, schema, online, preview, viewer, seq }
    // compatibilidade 0.18.1: aoAtualizar(dados) usava dados.character (formato guardado)
    const withCharacter = (st) => { if (st && st.view && !('character' in st.view)) Object.defineProperty(st.view, 'character', { get: () => st.legacy && st.legacy.character, enumerable: false }); return st; };
    withCharacter(S);
    let seq = S.seq || 0;
    let reqN = 0;
    const pending = new Map();    // id → { resolve, reject, timer }
    const subs = {};              // evento → [fn]
    const post = (m) => P.postMessage({ hv: 2, ch: TOKEN, ...m }, '*');

    class HidroVTTError extends Error {
      constructor(code, message) { super(message); this.name = 'HidroVTTError'; this.code = code; }
    }
    const misuse = (fn, msg) => { const e = new HidroVTTError('uso_incorreto', `${fn}: ${msg}`); logOut('error', [e.message]); return e; };

    // console da ficha também aparece no editor
    function logOut(level, args) {
      try { post({ t: 'log', level, text: args.map((a) => (typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(' ') }); } catch {}
    }
    if (typeof console !== 'undefined') ['log', 'info', 'warn', 'error'].forEach((lv) => {
      const orig = console[lv].bind(console);
      console[lv] = (...a) => { orig(...a); logOut(lv, a); };
    });
    window.addEventListener('error', (e) => post({ t: 'error', message: (e.error && e.error.message) || e.message }));
    window.addEventListener('unhandledrejection', (e) => post({ t: 'error', message: 'Promessa sem tratamento: ' + ((e.reason && e.reason.message) || e.reason) }));

    function request(m, a) {
      return new Promise((resolve, reject) => {
        const id = ++reqN;
        const timer = setTimeout(() => { pending.delete(id); const e = new HidroVTTError('tempo_esgotado', `A mesa não respondeu a "${m}" a tempo.`); emit('error', e); reject(e); }, 12000);
        pending.set(id, { resolve, reject, timer });
        post({ t: 'req', id, m, a });
      });
    }
    // pedido que aplica operações; devolve o resultado (results[0] quando é uma só)
    // a ficha nova da resposta entra na hora em vtt.dados (sem esperar o próximo aviso da mesa)
    const ops = (list, extra) => request('ops', { ops: list, ...(extra || {}) }).then((r) => {
      if (r && r.character && S) {
        const prev = S.view;
        if (JSON.stringify(prev) !== JSON.stringify(r.character)) {
          S = withCharacter({ ...S, view: r.character });
          bindAll(); diff(prev, S.view);
          conns.forEach((c) => c.atualizou('ops'));
        }
      }
      return list.length === 1 ? { ...r, result: r.results && r.results[0] } : r;
    });

    /* ---------- eventos ---------- */
    function emit(name, data) { (subs[name] || []).slice().forEach((fn) => { try { fn(data); } catch (e) { post({ t: 'error', message: `Erro no evento "${name}": ${e.message}` }); } }); }
    const byId = (list) => new Map((list || []).map((e) => [e.id, e]));
    function diff(prev, next) {
      if (!prev) return;
      const ev = [];
      for (const kind of ['item', 'ability']) {
        const k = kind === 'item' ? 'items' : 'abilities';
        const a = byId(prev[k]), b = byId(next[k]);
        for (const [id, e] of b) {
          if (!a.has(id)) ev.push([`${kind}:add`, e]);
          else if (JSON.stringify(a.get(id)) !== JSON.stringify(e)) ev.push([`${kind}:update`, { ...e, previous: a.get(id) }]);
        }
        for (const [id, e] of a) if (!b.has(id)) ev.push([`${kind}:remove`, e]);
      }
      for (const [key, r] of Object.entries(next.resources || {})) {
        const o = (prev.resources || {})[key];
        if (!o || o.current !== r.current || o.max !== r.max) ev.push(['resource:update', { ...r, previous: o ? { current: o.current, max: o.max } : null }]);
      }
      const changed = Object.keys(next).filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
      if (changed.length) ev.push(['character:update', { character: next, changed }]);
      ev.forEach(([n, d]) => emit(n, d));
    }

    /* ---------- leitura por caminho ---------- */
    function read(path, root) {
      let t = root || (S && S.view);
      for (const part of String(path || '').replace(/^character\./, '').split('.').filter(Boolean)) { if (t == null) return undefined; t = t[part]; }
      return t;
    }
    function readLegacy(path) {
      const L = S && S.legacy;
      if (!L) return undefined;
      let parts = String(path || '').split('.'), t = L.character;
      const root = parts[0];
      if (['mod', 'skill', 'save', 'stat', 'vars'].includes(root)) { t = L[root]; parts = parts.slice(1); }
      for (const p of parts) { if (t == null) return undefined; t = t[p]; }
      return t;
    }

    /* ---------- ligações no HTML (v2: data-vtt-*, v1: data-bind, data-text…) ---------- */
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = (v, signed) => (v == null ? '' : typeof v === 'number' && signed ? (v < 0 ? '−' : '+') + Math.abs(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
    function fill(html, e) {
      const val = (k) => k.split('.').reduce((t, p) => (t == null ? t : t[p]), e);
      return html.replace(/\{\{\{\s*([\w.]+)\s*\}\}\}/g, (_, k) => (val(k) == null ? '' : String(val(k)))).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => { const v = val(k); return esc(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v); });
    }
    function renderLists(attr, source, kindAttr) {
      document.querySelectorAll(`[${attr}]`).forEach((box) => {
        const kind = box.getAttribute(attr), tpl = box.querySelector(':scope > template');
        if (!tpl) return;
        let list = source(kind);
        if (list && typeof list === 'object' && !Array.isArray(list)) list = Object.values(list); // attributes, skills, saves, resources
        if (!Array.isArray(list)) return;
        const filter = box.getAttribute(attr === 'data-each' ? 'data-filter' : 'data-vtt-filter');
        if (filter) { const [fk, ...fv] = filter.split('='); list = list.filter((e) => String(e[fk]) === fv.join('=')); }
        const sig = JSON.stringify(list) + tpl.innerHTML;
        if (box._sig === sig) return; // nada mudou: não refaz (não perde foco nem estado)
        // alguém digitando num campo da lista: redesenha quando sair do campo
        if (box.contains(document.activeElement) && document.activeElement !== box) {
          if (!box._wait) { box._wait = true; box.addEventListener('focusout', () => setTimeout(() => { box._wait = false; bindAll(); }), { once: true }); }
          return;
        }
        box._sig = sig;
        const empty = box.getAttribute(attr === 'data-each' ? 'data-empty' : 'data-vtt-empty');
        const html = list.length ? list.map((e) => `<div ${kindAttr}="${esc(kind)}" data-vtt-id="${esc(e.id != null ? e.id : e)}" style="display:contents">${fill(tpl.innerHTML, typeof e === 'object' ? e : { value: e, id: e })}</div>`).join('')
          : empty ? `<div class="hidro-empty">${esc(empty)}</div>` : '';
        [...box.children].forEach((ch) => { if (ch !== tpl) ch.remove(); });
        box.insertAdjacentHTML('beforeend', html);
      });
    }
    function bindAll() {
      if (!S) return;
      // v2
      renderLists('data-vtt-each', (k) => (k === 'conditions' ? (S.view.conditions || []).map((c) => ({ id: c, name: c })) : read(k)), 'data-vtt-kind');
      document.querySelectorAll('[data-vtt-text]').forEach((e) => { e.textContent = fmt(read(e.getAttribute('data-vtt-text')), e.hasAttribute('data-vtt-signed')); });
      document.querySelectorAll('[data-vtt-bind]').forEach((e) => {
        if (document.activeElement === e || e._dirty) return; // não atrapalha quem está digitando
        const v = read(e.getAttribute('data-vtt-bind'));
        if (e.type === 'checkbox') e.checked = !!v; else if (e.isContentEditable) e.textContent = v == null ? '' : v; else e.value = v == null ? '' : typeof v === 'object' ? (v.value ?? v.current ?? '') : v;
      });
      document.querySelectorAll('[data-vtt-bar]').forEach((e) => {
        let v = read(e.getAttribute('data-vtt-bar'));
        if (!v) return;
        e.style.width = (v.max > 0 ? Math.max(0, Math.min(100, (v.current / v.max) * 100)) : 0) + '%';
      });
      document.querySelectorAll('[data-vtt-level]').forEach((e) => { const v = read(e.getAttribute('data-vtt-level')); e.setAttribute('data-level', String((v && v.level) || 0)); });
      document.querySelectorAll('[data-vtt-show]').forEach((e) => { const v = read(e.getAttribute('data-vtt-show')); e.hidden = !(Array.isArray(v) ? v.length : v); });
      // v1 (fichas antigas)
      if (S.legacy) {
        renderLists('data-each', (k) => (S.legacy[k] || null), 'data-kind');
        document.querySelectorAll('[data-text]').forEach((e) => { e.textContent = fmt(readLegacy(e.getAttribute('data-text')), e.hasAttribute('data-signed')); });
        document.querySelectorAll('[data-bind]').forEach((e) => {
          if (document.activeElement === e || e._dirty) return;
          const v = readLegacy(e.getAttribute('data-bind'));
          if (e.type === 'checkbox') e.checked = !!v; else e.value = v == null ? '' : v;
        });
        document.querySelectorAll('[data-bar]').forEach((e) => { const v = readLegacy(e.getAttribute('data-bar')); if (v) e.style.width = (v.max > 0 ? Math.max(0, Math.min(100, (v.cur / v.max) * 100)) : 0) + '%'; });
        document.querySelectorAll('[data-prof]').forEach((e) => e.setAttribute('data-level', String(readLegacy(e.getAttribute('data-prof')) || 0)));
      }
      document.documentElement.toggleAttribute('data-vtt-readonly', !S.perms.editar);
      document.documentElement.toggleAttribute('data-vtt-preview', !!S.preview);
    }

    // escrever: espera a pessoa parar de digitar (400 ms) e grava; ao sair do campo grava na hora
    const typing = new Map(); // elemento → timer
    function writeField(el, path, raw) {
      let v = raw;
      if (el.type === 'number' || el.hasAttribute('data-vtt-number') || el.hasAttribute('data-num')) v = Number(raw) || 0;
      el._dirty = true;
      clearTimeout(typing.get(el));
      typing.set(el, setTimeout(() => flush(el, path, v), 400));
      el._flush = () => flush(el, path, v);
    }
    function flush(el, path, v) {
      clearTimeout(typing.get(el)); typing.delete(el); el._flush = null;
      api.saida.character.set(path, v).catch((e) => { el._dirty = false; bindAll(); console.warn(e.message); }).then(() => { el._dirty = false; });
    }
    document.addEventListener('focusout', (e) => { if (e.target._flush) e.target._flush(); }, true);
    const entryOf = (el) => { const r = el.closest('[data-vtt-kind],[data-kind]'); return r ? { kind: r.getAttribute('data-vtt-kind') || r.getAttribute('data-kind'), id: r.getAttribute('data-vtt-id') } : null; };
    const v1to2 = (p) => p.replace(/^attrs\./, 'attributes.').replace(/^res\.([^.]+)\.cur$/, 'resources.$1.current').replace(/^res\.([^.]+)\.max$/, 'resources.$1.max');
    document.addEventListener('input', (ev) => {
      const e = ev.target;
      if (!e.getAttribute) return;
      const val = e.type === 'checkbox' ? e.checked : e.isContentEditable ? e.textContent : e.value;
      const ef = e.getAttribute('data-vtt-field') || e.getAttribute('data-bind-entry');
      if (ef) {
        const en = entryOf(e);
        if (!en) return;
        const ns = en.kind === 'abilities' ? api.saida.ability : api.saida.item;
        const field = ef === 'qty' ? 'quantity' : ef;
        clearTimeout(e._t); e._t = setTimeout(() => ns.set(en.id, field, e.type === 'number' ? Number(val) || 0 : val).catch((x) => console.warn(x.message)), 400);
        return;
      }
      const p = e.getAttribute('data-vtt-bind') || (e.getAttribute('data-bind') && v1to2(e.getAttribute('data-bind')));
      if (p) writeField(e, p.replace(/^character\./, ''), val);
    });
    document.addEventListener('click', (ev) => {
      const t = ev.target.closest ? ev.target : ev.target.parentElement;
      if (!t || t.closest('input,select,textarea,[contenteditable]')) return;
      const opts = (el) => ({ advantage: el.hasAttribute('data-vtt-advantage') || ev.altKey, disadvantage: el.hasAttribute('data-vtt-disadvantage') || ev.ctrlKey, bonus: Number(el.getAttribute('data-vtt-bonus')) || 0, mode: el.getAttribute('data-vtt-mode') || (ev.shiftKey ? 'mestre' : undefined), label: el.getAttribute('data-vtt-label') || el.getAttribute('data-label') || undefined });
      // ações da ficha: data-vtt-do="descanso-curto | descanso-longo | morte | dado-de-vida | inspiracao"
      const doEl = t.closest('[data-vtt-do]');
      if (doEl) {
        const what = doEl.getAttribute('data-vtt-do');
        const run = { 'descanso-curto': () => api.saida.descansar('curto'), 'descanso-longo': () => api.saida.descansar('longo'), morte: () => api.saida.death.roll(), 'dado-de-vida': () => api.saida.hitDie.spend(), inspiracao: () => api.saida.inspiration() }[what];
        if (!run) return console.warn(`data-vtt-do="${what}" não existe. Use descanso-curto, descanso-longo, morte, dado-de-vida ou inspiracao.`);
        run().catch((x) => console.warn(x.message));
        return;
      }
      const act = t.closest('[data-vtt-action],[data-roll-entry],[data-remove-entry]');
      if (act) {
        const en = entryOf(act);
        if (!en) return;
        const a = act.getAttribute('data-vtt-action') || (act.hasAttribute('data-roll-entry') ? 'roll' : 'remove');
        const ns = en.kind === 'abilities' ? api.saida.ability : api.saida.item;
        const fn = a === 'toggle-equip' ? (read(`items`) || []).find((x) => x.id === en.id)?.equipped ? 'unequip' : 'equip' : a;
        if (!ns[fn]) return console.warn(`data-vtt-action="${a}" não existe para ${en.kind}.`);
        (fn === 'roll' ? ns.roll(en.id, opts(act)) : ns[fn](en.id)).catch((x) => console.warn(x.message));
        return;
      }
      const lv = t.closest('[data-vtt-level],[data-prof]');
      if (lv) {
        const path = lv.getAttribute('data-vtt-level') || lv.getAttribute('data-prof');
        const cur = lv.hasAttribute('data-prof') ? Number(readLegacy(path)) || 0 : (read(path) || {}).level || 0;
        api.saida.character.set(path, (cur + 1) % 3).catch((x) => console.warn(x.message));
        return;
      }
      const r = t.closest('[data-vtt-roll],[data-roll]');
      if (r) api.saida.rolar(r.getAttribute('data-vtt-roll') || r.getAttribute('data-roll'), opts(r)).catch((x) => console.warn(x.message));
    });

    /* ---------- receber da mesa ---------- */
    // os dados vêm embutidos na página: a ficha já está pronta antes de a mesa responder
    const ready = Promise.resolve(S && S.view);
    const started = !!S;
    const conns = [];
    if (started) setTimeout(() => emit('ready', S.view));
    window.addEventListener('message', (ev) => {
      const d = ev.data;
      if (ev.source !== P || !d || d.hv !== 2 || d.ch !== TOKEN) return;
      if (d.t === 'res') {
        const p = pending.get(d.id);
        if (!p) return;
        pending.delete(d.id); clearTimeout(p.timer);
        if (d.ok) p.resolve(d);
        else { const e = new HidroVTTError((d.error && d.error.code) || 'desconhecido', (d.error && d.error.message) || 'Falhou.'); emit('error', e); p.reject(e); }
        return;
      }
      if (d.t === 'state') {
        if (d.state.seq <= seq) return; // estado velho ou repetido
        const prev = S && S.view;
        const was = S && S.online;
        const same = prev && JSON.stringify(prev) === JSON.stringify(d.state.view);
        S = withCharacter(d.state); seq = S.seq || seq;
        // primeira resposta da mesa igual ao que veio embutido: nada mudou, não avisa ninguém
        if (same && d.reason === 'hello') { if (was !== S.online) emit('connection', { online: S.online }); return; }
        bindAll();
        diff(prev, S.view);
        conns.forEach((c) => c.atualizou(d.reason));
        if (was !== S.online) emit('connection', { online: S.online });
        return;
      }
      if (d.t === 'event') emit(d.name, d.data);
    });

    /* ---------- API pública ---------- */
    const need = (fn, v, what) => { if (v === undefined || v === null || v === '') throw misuse(fn, `falta ${what}.`); };
    const call = (fn, f) => { try { return f(); } catch (e) { return Promise.reject(e); } };
    const entryNs = (kind) => {
      const k = kind === 'item' ? 'item' : 'ability';
      const nm = `vtt.saida.${k}`;
      const ns = {
        roll: (id, o) => call(`${nm}.roll`, () => { need(`${nm}.roll`, id, 'o id'); return api.saida.rolar(`${k}:${id}`, o); }),
        use: (id, o) => call(`${nm}.use`, () => { need(`${nm}.use`, id, 'o id'); return ops([{ op: `${k}.use`, id }], { mode: o && o.mode }); }),
        add: (catalogId, o) => call(`${nm}.add`, () => {
          need(`${nm}.add`, catalogId, 'o id do catálogo');
          // aceita também a própria entrada do catálogo (vtt.entrada.catalogo() → items[0])
          if (typeof catalogId === 'object') catalogId = catalogId.catalogId || catalogId.id;
          if (typeof catalogId !== 'string') throw misuse(`${nm}.add`, `recebe o id do catálogo (ou a entrada do catálogo). Para criar um novo sem catálogo use ${nm}.create({ name: … }).`);
          return ops([{ op: `${k}.add`, catalogId, quantity: o && o.quantity }]);
        }),
        list: () => ((S && S.view[k === 'item' ? 'items' : 'abilities']) || []).slice(),
        get: (id) => ((S && S.view[k === 'item' ? 'items' : 'abilities']) || []).find((e) => e.id === id) || null,
        create: (entry) => call(`${nm}.create`, () => { if (!entry || typeof entry !== 'object' || !entry.name) throw misuse(`${nm}.create`, 'passe um objeto com pelo menos { name }.'); return ops([{ op: `${k}.add`, entry }]); }),
        remove: (id) => call(`${nm}.remove`, () => { need(`${nm}.remove`, id, 'o id'); return ops([{ op: `${k}.remove`, id }]); }),
        set: (id, field, value) => call(`${nm}.set`, () => { need(`${nm}.set`, id, 'o id'); return ops([typeof field === 'object' ? { op: `${k}.set`, id, values: field } : (need(`${nm}.set`, field, 'o campo'), { op: `${k}.set`, id, field, value })]); }),
        restore: (id) => call(`${nm}.restore`, () => { need(`${nm}.restore`, id, 'o id'); return ops([{ op: `${k}.restore`, id }]); }),
      };
      if (k === 'item') Object.assign(ns, {
        equip: (id) => call('vtt.saida.item.equip', () => { need('vtt.saida.item.equip', id, 'o id'); return ops([{ op: 'item.equip', id }]); }),
        unequip: (id) => call('vtt.saida.item.unequip', () => { need('vtt.saida.item.unequip', id, 'o id'); return ops([{ op: 'item.unequip', id }]); }),
        quantity: (id, value) => call('vtt.saida.item.quantity', () => { need('vtt.saida.item.quantity', id, 'o id'); if (!Number.isFinite(Number(value))) throw misuse('vtt.saida.item.quantity', 'o segundo valor é o novo total (número).'); return ops([{ op: 'item.quantity', id, value: Number(value) }]); }),
        consume: (id, n = 1) => call('vtt.saida.item.consume', () => { need('vtt.saida.item.consume', id, 'o id'); return ops([{ op: 'item.quantity', id, delta: -Math.abs(Number(n) || 1) }]); }),
        transfer: (id, toCharacterId, quantity) => call('vtt.saida.item.transfer', () => { need('vtt.saida.item.transfer', id, 'o id'); need('vtt.saida.item.transfer', toCharacterId, 'o id do personagem de destino'); return request('transfer', { id, to: toCharacterId, quantity }); }),
      });
      return ns;
    };
    const api = {
      versao: 2,
      version: 2,
      get pronto() { return ready; },
      get dados() { return S && S.view; },
      get permissoes() { return S && S.perms; },
      get previa() { return !!(S && S.preview); },
      get online() { return !!(S && S.online); },
      on(name, fn) {
        if (typeof fn !== 'function') throw misuse('vtt.on', 'o segundo valor precisa ser uma função.');
        (subs[name] = subs[name] || []).push(fn);
        if (name === 'ready' && started) setTimeout(() => fn(S.view));
        return () => api.off(name, fn);
      },
      off(name, fn) { subs[name] = (subs[name] || []).filter((f) => f !== fn); },
      entrada: {
        personagem: () => S && S.view,
        ler: (path) => { const v = read(path); return v === undefined ? readLegacy(path) : v; },
        dados: () => S && S.legacy,      // formato da API v1 (character, items, abilities, mod, skill…)
        jogador: () => S && S.viewer,    // quem está vendo: { role, id, name }
        itens: () => ((S && S.view.items) || []).slice(),
        item: (id) => ((S && S.view.items) || []).find((e) => e.id === id) || null,
        habilidades: () => ((S && S.view.abilities) || []).slice(),
        habilidade: (id) => ((S && S.view.abilities) || []).find((e) => e.id === id) || null,
        recursos: () => ({ ...((S && S.view.resources) || {}) }),
        condicoes: () => ((S && S.view.conditions) || []).slice(),
        esquema: () => S && S.schema,
        caracteristicas: () => ((S && S.view.traits) || []).slice(),
        espacosDeMagia: () => ((S && S.view.spellSlots) || []).slice(),
        permissoes: () => S && S.perms,
        catalogo: () => request('catalog', {}).then((r) => ({ items: r.items, abilities: r.abilities, races: r.races || [], backgrounds: r.backgrounds || [], classes: r.classes || [], languages: r.languages || [], proficiencies: r.proficiencies || [], origins: r.origins || [] })),
      },
      saida: {
        rolar: (spec, o) => call('vtt.saida.rolar', () => {
          if (typeof spec !== 'string' || !spec.trim()) throw misuse('vtt.saida.rolar', 'espera um texto como "check:for", "skill:atletismo", "save:des", "initiative", "item:<id>" ou "1d20+{mod_for}".');
          if (typeof o === 'string') o = { label: o }; // forma da 0.18.1: rolar(fórmula, 'rótulo')
          o = { ...(o || {}) };
          // nomes em português também valem: { vantagem, desvantagem, bonus, rotulo, modo }
          if (o.vantagem) o.advantage = true;
          if (o.desvantagem) o.disadvantage = true;
          if (o.rotulo && !o.label) o.label = o.rotulo;
          if (o.modo && !o.mode) o.mode = o.modo;
          if (o.bonus != null && !Number.isFinite(Number(o.bonus))) throw misuse('vtt.saida.rolar', 'bonus precisa ser um número (ex.: { bonus: 2 }).');
          if (o.advantage && o.disadvantage) throw misuse('vtt.saida.rolar', 'escolha vantagem OU desvantagem, não as duas.');
          const opts = { advantage: !!o.advantage, disadvantage: !!o.disadvantage, bonus: Number(o.bonus) || 0, label: o.label, mode: o.mode };
          return request('roll', { spec, options: opts }).then((r) => r.roll);
        }),
        character: {
          set: (path, value) => call('vtt.saida.character.set', () => { if (typeof path !== 'string') throw misuse('vtt.saida.character.set', 'o primeiro valor é o caminho, ex.: "attributes.for" ou "hp.current".'); return ops([{ op: 'set', path, value }]); }),
          update: (values) => call('vtt.saida.character.update', () => { if (!values || typeof values !== 'object') throw misuse('vtt.saida.character.update', 'espera um objeto { caminho: valor }.'); return ops([{ op: 'update', values }]); }),
        },
        resource: {
          set: (key, current) => api.saida.character.set(`resources.${key}.current`, current),
          setMax: (key, max) => api.saida.character.set(`resources.${key}.max`, max),
          add: (key, amount) => call('vtt.saida.resource.add', () => { need('vtt.saida.resource.add', key, 'a chave do recurso'); return ops([{ op: 'resource.add', key, amount: Number(amount) || 0 }]); }),
        },
        condition: {
          add: (name) => ops([{ op: 'condition.add', name }]),
          remove: (name) => ops([{ op: 'condition.remove', name }]),
        },
        item: entryNs('item'),
        ability: entryNs('ability'),
        // descanso: 'curto' recarrega o que recarrega em descanso curto; 'longo' enche a vida, devolve metade dos
        // dados de vida, zera os testes contra a morte e recarrega todas as habilidades (anuncia no chat)
        descansar: (tipo) => call('vtt.saida.descansar', () => { if (!['curto', 'longo', 'short', 'long'].includes(tipo)) throw misuse('vtt.saida.descansar', "espera 'curto' ou 'longo'."); return ops([{ op: 'rest', kind: tipo }]); }),
        // características: raça, antecedente, classe, origem, línguas, proficiências (campo = chave do campo, ex.: 'idiomas')
        trait: {
          add: (field, name) => call('vtt.saida.trait.add', () => { need('vtt.saida.trait.add', field, 'o campo (ex.: "idiomas")'); need('vtt.saida.trait.add', name, 'o nome'); return ops([{ op: 'trait.add', field, name: typeof name === 'object' ? name.name : name }]); }),
          remove: (field, name) => call('vtt.saida.trait.remove', () => { need('vtt.saida.trait.remove', field, 'o campo'); return ops([{ op: 'trait.remove', field, ...(Number.isInteger(name) ? { index: name } : { name }) }]); }),
          list: () => ((S && S.view.traits) || []).slice(),
        },
        // teste contra a morte: rola 1d20 no chat e marca as esferas (10+ sucesso, abaixo de 10 falha; 1 = duas falhas; 20 = volta com 1 PV)
        death: {
          roll: (o) => call('vtt.saida.death.roll', () => {
            if (!S || !S.view.deathSaves) throw misuse('vtt.saida.death.roll', 'este sistema não tem testes contra a morte (papéis deathOk e deathFail).');
            return api.saida.rolar('1d20', { label: 'Teste contra a morte', mode: o && (o.mode || o.modo) })
              .then((roll) => ops([{ op: 'death.mark', total: roll.total }]).then((r) => ({ roll, ...r.result })));
          }),
          mark: (total) => call('vtt.saida.death.mark', () => { if (!Number.isFinite(Number(total))) throw misuse('vtt.saida.death.mark', 'espera o total do d20.'); return ops([{ op: 'death.mark', total: Number(total) }]); }),
        },
        // dado de vida: gasta um, rola o dado + Constituição no chat e cura
        hitDie: {
          spend: (o) => call('vtt.saida.hitDie.spend', () => {
            const hd = S && S.view.hitDice, roles = (S && S.schema && S.schema.roles) || {};
            if (!hd) throw misuse('vtt.saida.hitDie.spend', 'este sistema não tem dados de vida (papel hitDice).');
            if (!/^d\d{1,3}$/i.test(hd.die || '')) return Promise.reject(new HidroVTTError('valor_invalido', 'Escreva o dado de vida na ficha (ex.: d10) ou escolha uma classe.'));
            if (hd.current <= 0) return Promise.reject(new HidroVTTError('sem_usos', 'Sem dados de vida. Eles voltam no descanso longo.'));
            const attr = (o && o.attribute) || 'con';
            return api.saida.rolar(`1${hd.die.toLowerCase()}+{mod_${attr}}`, { label: 'Dado de vida · cura', mode: o && (o.mode || o.modo) }).then((roll) => {
              const list = [{ op: 'resource.add', key: roles.hitDice, amount: -1 }];
              if (roles.hp) list.push({ op: 'resource.add', key: roles.hp, amount: Math.max(0, roll.total) });
              return ops(list).then((r) => ({ roll, healed: Math.max(0, roll.total), ...r }));
            });
          }),
        },
        // inspiração: liga (true) ou desliga (false); sem valor, alterna
        inspiration: (on) => call('vtt.saida.inspiration', () => {
          const key = S && S.schema && S.schema.roles && S.schema.roles.inspiration;
          if (!key) throw misuse('vtt.saida.inspiration', 'este sistema não tem inspiração (papel inspiration).');
          const v = on === undefined ? !(S.view.inspiration) : !!on;
          return api.saida.resource.set(key, v ? 1 : 0);
        }),
        gravar: (path, value) => api.saida.character.set(v1to2(String(path)), value), // forma da 0.18.1
        lote: (list) => call('vtt.saida.lote', () => { if (!Array.isArray(list)) throw misuse('vtt.saida.lote', 'espera uma lista de operações.'); return ops(list); }),
      },
      desconectar() { conns.length = 0; Object.keys(subs).forEach((k) => delete subs[k]); },
    };
    api.saida.personagem = api.saida.character;
    api.saida.habilidade = api.saida.ability;
    api.saida.recurso = api.saida.resource;
    api.saida.rest = api.saida.descansar;
    api.saida.caracteristica = api.saida.trait;
    api.saida.morte = { rolar: api.saida.death.roll, marcar: api.saida.death.mark };
    api.saida.dadoDeVida = { gastar: api.saida.hitDie.spend };
    api.saida.inspiracao = api.saida.inspiration;

    window.HidroVTT = {
      versao: 2,
      Erro: HidroVTTError,
      // conecta a ficha; os callbacks rodam depois que a conexão está pronta (nunca antes da sua variável existir)
      conectar(opts) {
        opts = opts || {};
        const c = {
          inicial: () => { try { opts.aoAtualizar && opts.aoAtualizar(S.view, { inicial: true, motivo: 'inicio' }); opts.aoConectar && opts.aoConectar(S.view); } catch (e) { post({ t: 'error', message: 'Erro em aoAtualizar: ' + e.message }); } },
          atualizou: (motivo) => { try { opts.aoAtualizar && opts.aoAtualizar(S.view, { inicial: false, motivo: motivo || 'atualizacao' }); } catch (e) { post({ t: 'error', message: 'Erro em aoAtualizar: ' + e.message }); } },
        };
        conns.push(c);
        if (opts.aoErro) api.on('error', opts.aoErro);
        if (started) setTimeout(c.inicial);
        return api;
      },
    };

    /* ---------- compatibilidade: API v1 (objeto hidro) ---------- */
    const legacyNs = (k) => {
      const ns = k === 'items' ? api.saida.item : api.saida.ability;
      return {
        list: () => ((S && S.legacy && S.legacy[k]) || []).slice(),
        get: (id) => ((S && S.legacy && S.legacy[k]) || []).find((e) => e.id === id) || null,
        roll: (id) => ns.roll(id).catch((e) => console.warn(e.message)),
        set: (id, field, value) => ns.set(id, field === 'qty' ? 'quantity' : field, value).catch((e) => console.warn(e.message)),
        remove: (id) => ns.remove(id).catch((e) => console.warn(e.message)),
        add: (entry) => (entry && (entry.catalogId || entry.id) ? ns.add(entry.catalogId || entry.id) : ns.create(entry)).catch((e) => console.warn(e.message)),
      };
    };
    const legacySubs = [];
    window.hidro = {
      get data() { return S && S.legacy; },
      get: readLegacy,
      set: (path, value) => api.saida.character.set(v1to2(String(path)), value).catch((e) => console.warn(e.message)),
      roll: (formula, label, o) => api.saida.rolar(String(formula), { label: label || undefined, mode: o && o.shift ? 'mestre' : undefined }).catch((e) => console.warn(e.message)),
      onData: (fn) => { if (typeof fn === 'function') { legacySubs.push(fn); if (started) fn(S.legacy); } },
      asset: (name) => String(INIT.assetTpl || '').replace('__X__', encodeURIComponent(name)),
      items: legacyNs('items'),
      abilities: legacyNs('abilities'),
      catalog: () => request('catalog', { legacy: true }).then((r) => ({ items: r.legacyItems || [], abilities: r.legacyAbilities || [] })),
    };
    api.on('ready', () => legacySubs.forEach((f) => f(S.legacy)));
    api.on('character:update', () => legacySubs.forEach((f) => f(S.legacy)));

    // primeira pintura com os dados que vieram junto com a página (sem esperar a mesa)
    document.addEventListener('DOMContentLoaded', bindAll);
    if (document.readyState !== 'loading') bindAll();
    // Esc fecha a ficha (o código da ficha pode impedir com event.preventDefault())
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) post({ t: 'close' }); });
    window.addEventListener('load', () => post({ t: 'hello' }));
    if (document.readyState === 'complete') post({ t: 'hello' });
  }

  /* ======================= montar a moldura ======================= */
  const BASE_CSS = 'html,body{margin:0;min-height:100%;background:transparent;color:#e6edf7;font:13px "Segoe UI",system-ui,sans-serif}*{box-sizing:border-box}.hidro-empty{opacity:.6;padding:8px}';
  const safeScript = (s) => String(s || '').replace(/<\/(script)/gi, '<\\/$1');
  const safeStyle = (s) => String(s || '').replace(/<\/(style)/gi, '<\\/$1');
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

  function buildDoc(custom, init) {
    const boot = `(${sdk.toString()})(${JSON.stringify(init).replace(/</g, '\\u003c')});`;
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${BASE_CSS}</style><style>${safeStyle(custom.css)}</style></head><body>${String(custom.html || '')}<script>${safeScript(boot)}</script><script>try{\n${safeScript(custom.js)}\n}catch(e){window.parent.postMessage({hv:2,ch:${JSON.stringify(init.token)},t:'error',message:(e&&e.message)||String(e)},'*')}</script></body></html>`;
  }

  function mount(parent, o) {
    const frame = document.createElement('iframe');
    frame.className = 'sw-custom';
    frame.setAttribute('sandbox', SANDBOX);
    frame.setAttribute('allow', ALLOW);
    frame.setAttribute('allowfullscreen', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    parent.appendChild(frame);
    let seq = 1;
    const tk = token();
    const snapshot = () => ({ ...o.state(), seq: seq });
    const rec = { o, token: tk, ready: false, api: null, doc: buildDoc(o.custom || {}, { token: tk, state: snapshot(), assetTpl: o.assetUrl ? o.assetUrl('__X__') : '' }) };
    const api = {
      frame,
      push(reason) {
        if (!frame.contentWindow || !rec.ready) return;
        seq++;
        frame.contentWindow.postMessage({ hv: 2, ch: tk, t: 'state', state: snapshot(), reason: reason || 'atualizacao' }, '*');
      },
      event(name, data) { if (frame.contentWindow && rec.ready) frame.contentWindow.postMessage({ hv: 2, ch: tk, t: 'event', name, data }, '*'); },
      destroy() { frames.delete(frame.contentWindow); frame.remove(); },
    };
    rec.api = api;
    frames.set(frame.contentWindow, rec);
    frame.src = CARD_URL;
    return api;
  }

  // dados no formato antigo (API v1, objeto hidro) — mantido para fichas existentes
  function decorate(list, kind, assetUrl, rollOf) {
    const I = window.HidroEntryIcons;
    return (list || []).map((e) => {
      const spec = I ? I.rollSpec(e) : '';
      const img = typeof e.icon === 'string' && e.icon.startsWith('img:') && assetUrl ? assetUrl(e.icon.slice(4)) : '';
      return {
        ...JSON.parse(JSON.stringify(e)),
        roll: spec ? (rollOf ? rollOf(spec) : spec) : '', canRoll: spec ? 'yes' : '',
        icon: I ? I.html(e.icon, kind, assetUrl) : '', iconKey: e.icon || '', iconUrl: img, attrName: e.attr || '',
        modSigned: e.mod ? (e.mod > 0 ? '+' : '−') + Math.abs(e.mod) : '', qty: kind === 'item' ? (e.qty ?? 1) : '',
      };
    });
  }
  function dataFor(c, tpl, assetUrl, viewer = null) {
    const d = window.HidroFormula.derive(c, tpl);
    const bonus = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.bonus]));
    const rollOf = (spec) => { const q = window.HidroFormula.rollRequest(spec, c, tpl, d); return q ? q.formula : spec; };
    const { gmNotes, players, ...pub } = JSON.parse(JSON.stringify(c || {}));
    // atributos e recursos que a ficha ainda não preencheu aparecem com o valor inicial do modelo
    pub.attrs = { ...(pub.attrs || {}), ...Object.fromEntries((tpl.attrs || []).map((a) => [a.key, (c.attrs || {})[a.key] ?? a.def])) };
    pub.res = { ...(pub.res || {}), ...Object.fromEntries((tpl.res || []).map((r) => [r.key, (c.res || {})[r.key] || { cur: r.empty ? 0 : r.max, max: r.max }])) };
    return {
      viewer,
      attributes: (tpl.attrs || []).map((a) => ({ id: a.key, name: a.name, abbr: a.abbr || a.name, spec: 'check:' + a.key })),
      character: pub, vars: d.vars, mod: d.mod, stat: d.stat, skill: bonus(d.skill), save: bonus(d.save),
      items: decorate(c.items, 'item', assetUrl, rollOf), abilities: decorate(c.abilities, 'ability', assetUrl, rollOf),
      template: { attrs: tpl.attrs, skills: tpl.skills, res: tpl.res, fields: tpl.fields, stats: tpl.stats },
    };
  }

  // Liga a ficha custom a um "host" (quem de fato executa os pedidos). O host muda conforme o lugar:
  //   mesa do mestre (grava local e avisa os jogadores), página do jogador (pede ao servidor) ou prévia do editor.
  //   host = { role, character(), template(), assetUrl, online(),
  //            ops(ops, { mode }) → Promise<{ ok, character, results } | { ok:false, error }>,
  //            roll(spec, options) → Promise<{ ok, roll } | { ok:false, error }>,
  //            catalog() → Promise<{ item:[], ability:[] }>, transfer?(args) → Promise<…> }
  function bridge(host) {
    const CC = window.HidroCharCore;
    const err = (code, message) => ({ ok: false, error: { code, message } });
    const state = () => {
      const c = host.character() || {}, tpl = host.template();
      return {
        view: CC.view(c, tpl, { assetUrl: host.assetUrl, role: host.role }),
        legacy: dataFor(c, CC.normTpl(tpl), host.assetUrl, host.viewer || null),
        perms: CC.perms(host.role, CC.normTpl(tpl)),
        schema: CC.schema(tpl),
        online: host.online ? !!host.online() : true,
        preview: host.role === 'previa',
        viewer: host.viewer || { role: host.role === 'mestre' ? 'gm' : host.role === 'previa' ? 'preview' : 'player', id: null, name: host.role === 'mestre' ? 'Mestre' : '' },
      };
    };
    async function request(m, a) {
      const role = host.role, P = CC.perms(role, CC.normTpl(host.template()));
      if (m === 'state') return { ok: true, state: state() };
      if (m === 'schema') return { ok: true, schema: CC.schema(host.template()) };
      if (m === 'catalog') {
        if (P.catalogo === 'nenhum') return { ok: true, items: [], abilities: [], legacyItems: [], legacyAbilities: [] };
        const cat = (await host.catalog()) || {};
        const c = host.character() || {}, tpl = host.template();
        return {
          ok: true,
          items: CC.catalogView(cat.item || [], 'item', c, tpl, host.assetUrl), abilities: CC.catalogView(cat.ability || [], 'ability', c, tpl, host.assetUrl),
          ...(a && a.legacy ? { legacyItems: decorate(cat.item, 'item', host.assetUrl), legacyAbilities: decorate(cat.ability, 'ability', host.assetUrl) } : {}),
          // raças, antecedentes, classes, línguas, proficiências e origens da campanha
          ...Object.fromEntries(Object.entries((typeof HidroSheetDefault !== 'undefined' && HidroSheetDefault.TRAITS) || {}).map(([k, T]) => [T.list, (cat[k] || []).map((e) => ({
            id: e.id, name: e.name, category: e.tag || '', details: e.details || '', description: e.desc || '', ...(k === 'class' ? { hitDie: e.hitDie || '' } : {}),
          }))])),
        };
      }
      if (m === 'ops') {
        if (!P.editar) return err('permissao', role === 'observador' ? 'Você só pode ver esta ficha.' : 'Sem permissão para alterar esta ficha.');
        if (host.online && !host.online()) return err('conexao', 'Sem conexão com a mesa. A alteração não foi feita; tente de novo quando reconectar.');
        const r = await host.ops(Array.isArray(a.ops) ? a.ops : [], { mode: a.mode });
        if (!r || !r.ok) return r || err('desconhecido', 'Falhou.');
        return { ok: true, results: r.results || [], character: CC.view(r.character || host.character(), host.template(), { assetUrl: host.assetUrl, role }) };
      }
      if (m === 'roll') {
        if (!P.rolar) return err('permissao', 'Você não pode rolar por esta ficha.');
        if (host.online && !host.online()) return err('conexao', 'Sem conexão com a mesa para rolar.');
        return host.roll(String(a.spec || ''), a.options || {});
      }
      if (m === 'transfer') {
        if (!P.transferir || !host.transfer) return err('permissao', 'Só o mestre transfere itens entre personagens.');
        return host.transfer(a);
      }
      return err('metodo_desconhecido', `Pedido "${m}" não existe.`);
    }
    return { state, request };
  }

  window.HidroSheetFrame = { mount, bridge, buildDoc, dataFor, decorate, sdkSource: () => sdk.toString() };
})();
