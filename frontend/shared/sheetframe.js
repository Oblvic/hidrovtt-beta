// Ficha custom: HTML, CSS e JavaScript escritos pelo mestre (Modelo da ficha › Ficha custom).
// Roda em shared/card.html (moldura com origem opaca, como os cartões dos gatilhos): liberdade total
// dentro dela, sem alcançar a página da mesa. A ficha conversa com a mesa só por mensagens:
//
//   HidroSheetFrame.mount(elemento, { custom, getData, onSet, onRoll, onEntry, getCatalog, assetUrl, onError })
//     → { frame, push(), destroy() }
//
// A referência completa do que a ficha pode usar (objeto `hidro`, data-bind, data-each…) está em
// HidroSheetFrame.HELP, mostrada no editor da ficha custom.
(function () {
  const CARD_URL = new URL('card.html', (document.currentScript && document.currentScript.src) || location.href).href;
  const SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads allow-presentation allow-orientation-lock';
  const ALLOW = 'fullscreen; autoplay; clipboard-read; clipboard-write; gamepad; screen-wake-lock; picture-in-picture; web-share; accelerometer; gyroscope';
  const frames = new Map(); // contentWindow → { api, o, doc }
  const KINDS = ['items', 'abilities'];

  window.addEventListener('message', async (ev) => {
    const f = frames.get(ev.source);
    const d = ev.data;
    if (!f || !d || typeof d !== 'object') return;
    const o = f.o;
    if (d.hidroCard === 'ready') return ev.source.postMessage({ hidroCard: 'doc', doc: f.doc, store: {} }, '*');
    if (d.hidroSheet === 'ready') return f.api.push();
    if (d.hidroSheet === 'set' && typeof d.path === 'string') return o.onSet && o.onSet(d.path, d.value);
    if (d.hidroSheet === 'roll' && typeof d.formula === 'string') return o.onRoll && o.onRoll({ formula: d.formula.slice(0, 200), label: String(d.label || '').slice(0, 80), shift: !!d.shift });
    if (d.hidroSheet === 'prof' && typeof d.path === 'string') return o.onSet && o.onSet(d.path, null, 'cycle');
    // itens e habilidades da ficha: rolar, mudar um campo, tirar, pôr (do catálogo ou novo)
    if (d.hidroSheet === 'entry' && KINDS.includes(d.kind) && o.onEntry) return o.onEntry({ op: String(d.op), kind: d.kind === 'items' ? 'item' : 'ability', id: String(d.id || ''), field: String(d.field || ''), value: d.value, entry: d.entry, shift: !!d.shift });
    if (d.hidroSheet === 'catalog') {
      let cat = { items: [], abilities: [] };
      try { if (o.getCatalog) cat = (await o.getCatalog()) || cat; } catch {}
      return ev.source.postMessage({ hidroSheet: 'catalog', req: d.req, items: decorate(cat.items || [], 'item', o.assetUrl, null), abilities: decorate(cat.abilities || [], 'ability', o.assetUrl, null) }, '*');
    }
    if (d.hidroSheet === 'error' && o.onError) o.onError(String(d.message || '').slice(0, 300));
  });

  const BOOT = `(function(){
    var initial = window.__hidroSheetInitial || {};
    delete window.__hidroSheetInitial;
    var P = window.parent, cur = initial.data || null, subs = [], assetTpl = initial.assetTpl || '', reqs = {}, reqN = 0;
    function post(m){ P.postMessage(m, '*'); }
    function get(path){
      var parts = String(path||'').split('.'), t = cur && cur.character, root = parts[0];
      if (root === 'mod' || root === 'skill' || root === 'save' || root === 'stat' || root === 'vars') t = cur && cur[root], parts = parts.slice(1);
      for (var i = 0; i < parts.length; i++){ if (t == null) return undefined; t = t[parts[i]]; }
      return t;
    }
    function fmt(v, signed){ if (v == null) return ''; if (typeof v === 'number' && signed) return (v < 0 ? '\\u2212' : '+') + Math.abs(v); return String(v); }
    function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
    // <div data-each="items"><template> … {{name}} … {{{icon}}} … </template></div>
    function fillTpl(html, e){
      return html.replace(/\\{\\{\\{\\s*([a-zA-Z0-9_]+)\\s*\\}\\}\\}/g, function(_, k){ return e[k] == null ? '' : String(e[k]); })
                 .replace(/\\{\\{\\s*([a-zA-Z0-9_]+)\\s*\\}\\}/g, function(_, k){ return esc(e[k]); });
    }
    function lists(){
      document.querySelectorAll('[data-each]').forEach(function(box){
        var kind = box.getAttribute('data-each'), tpl = box.querySelector(':scope > template');
        if (!tpl || (kind !== 'items' && kind !== 'abilities')) return;
        var list = (cur && cur[kind]) || [], filter = box.getAttribute('data-filter');
        if (filter) { var fk = filter.split('=')[0], fv = filter.split('=').slice(1).join('='); list = list.filter(function(e){ return String(e[fk]) === fv; }); }
        var html = list.map(function(e){ return '<div data-entry="' + esc(e.id) + '" data-kind="' + kind + '" style="display:contents">' + fillTpl(tpl.innerHTML, e) + '</div>'; }).join('');
        if (!list.length && box.hasAttribute('data-empty')) html = '<div class="hidro-empty">' + esc(box.getAttribute('data-empty')) + '</div>';
        [].slice.call(box.children).forEach(function(ch){ if (ch !== tpl) ch.remove(); });
        box.insertAdjacentHTML('beforeend', html);
      });
    }
    function bind(){
      lists();
      document.querySelectorAll('[data-text]').forEach(function(e){ e.textContent = fmt(get(e.getAttribute('data-text')), e.hasAttribute('data-signed')); });
      document.querySelectorAll('[data-bind]').forEach(function(e){
        if (document.activeElement === e) return;
        var v = get(e.getAttribute('data-bind'));
        if (e.type === 'checkbox') e.checked = !!v; else e.value = v == null ? '' : v;
      });
      document.querySelectorAll('[data-bar]').forEach(function(e){
        var v = get(e.getAttribute('data-bar')); if (!v) return;
        e.style.width = (v.max > 0 ? Math.max(0, Math.min(100, v.cur / v.max * 100)) : 0) + '%';
      });
      document.querySelectorAll('[data-prof]').forEach(function(e){ e.setAttribute('data-level', String(get(e.getAttribute('data-prof')) || 0)); });
    }
    function entryOf(el){ var r = el.closest && el.closest('[data-entry]'); return r ? { id: r.getAttribute('data-entry'), kind: r.getAttribute('data-kind') } : null; }
    function find(kind, id){ return ((cur && cur[kind]) || []).filter(function(e){ return e.id === id; })[0] || null; }
    function entryApi(kind){
      return {
        list: function(){ return ((cur && cur[kind]) || []).slice(); },
        get: function(id){ return find(kind, id); },
        roll: function(id, opts){ post({ hidroSheet: 'entry', op: 'roll', kind: kind, id: id, shift: !!(opts && opts.shift) }); },
        set: function(id, field, value){ post({ hidroSheet: 'entry', op: 'set', kind: kind, id: id, field: field, value: value }); },
        remove: function(id){ post({ hidroSheet: 'entry', op: 'remove', kind: kind, id: id }); },
        add: function(entry){ post({ hidroSheet: 'entry', op: 'add', kind: kind, entry: entry }); },
      };
    }
    window.hidro = {
      get data(){ return cur; },
      get: get,
      set: function(path, value){ post({ hidroSheet: 'set', path: String(path), value: value }); },
      roll: function(formula, label, opts){ post({ hidroSheet: 'roll', formula: String(formula), label: label == null ? '' : String(label), shift: !!(opts && opts.shift) }); },
      onData: function(fn){ if (typeof fn === 'function'){ subs.push(fn); if (cur) try { fn(cur); } catch (e) { report(e); } } },
      asset: function(name){ return assetTpl.replace('__X__', encodeURIComponent(name)); },
      items: entryApi('items'),
      abilities: entryApi('abilities'),
      catalog: function(){ return new Promise(function(res){ var id = ++reqN; reqs[id] = res; post({ hidroSheet: 'catalog', req: id }); }); },
    };
    function report(e){ post({ hidroSheet: 'error', message: (e && e.message) || String(e) }); }
    window.addEventListener('error', function(e){ report(e.error || e.message); });
    window.addEventListener('message', function(ev){
      var d = ev.data;
      if (ev.source !== P || !d) return;
      if (d.hidroSheet === 'catalog' && reqs[d.req]) { reqs[d.req]({ items: d.items, abilities: d.abilities }); delete reqs[d.req]; return; }
      if (d.hidroSheet !== 'data') return;
      cur = d.data; assetTpl = d.assetTpl || assetTpl; bind();
      subs.forEach(function(fn){ try { fn(cur); } catch (e) { report(e); } });
    });
    document.addEventListener('input', function(ev){
      var e = ev.target;
      var be = e.getAttribute && e.getAttribute('data-bind-entry');
      if (be) { var en = entryOf(e); if (en) post({ hidroSheet: 'entry', op: 'set', kind: en.kind, id: en.id, field: be, value: e.type === 'checkbox' ? e.checked : e.type === 'number' ? Number(e.value) || 0 : e.value }); return; }
      var p = e.getAttribute && e.getAttribute('data-bind'); if (!p) return;
      var v = e.type === 'checkbox' ? e.checked : e.value;
      if (e.type === 'number' || e.hasAttribute('data-num')) v = Number(v) || 0;
      window.hidro.set(p, v);
    });
    document.addEventListener('click', function(ev){
      var t = ev.target.closest ? ev.target : ev.target.parentElement;
      var re = t.closest('[data-roll-entry]'); if (re) { var en = entryOf(re); if (en) post({ hidroSheet: 'entry', op: 'roll', kind: en.kind, id: en.id, shift: ev.shiftKey }); return; }
      var rm = t.closest('[data-remove-entry]'); if (rm) { var en2 = entryOf(rm); if (en2) post({ hidroSheet: 'entry', op: 'remove', kind: en2.kind, id: en2.id }); return; }
      var r = t.closest('[data-roll]');
      if (r) { window.hidro.roll(r.getAttribute('data-roll'), r.getAttribute('data-label') || '', { shift: ev.shiftKey }); return; }
      var p = t.closest('[data-prof]');
      if (p) post({ hidroSheet: 'prof', path: p.getAttribute('data-prof') });
    });
    window.addEventListener('DOMContentLoaded', function(){ post({ hidroSheet: 'ready' }); });
    if (document.readyState !== 'loading') post({ hidroSheet: 'ready' });
  })();`;

  const BASE_CSS = 'html,body{margin:0;min-height:100%;background:transparent;color:#e6edf7;font:13px "Segoe UI",system-ui,sans-serif}*{box-sizing:border-box}';
  const safeScript = (s) => String(s || '').replace(/<\/(script)/gi, '<\\/$1');
  const safeStyle = (s) => String(s || '').replace(/<\/(style)/gi, '<\\/$1');

  function buildDoc(custom, initial = {}) {
    // Os dados e os endereços precisam existir antes do JavaScript do mestre.
    // Escapa '<' para um valor da ficha não poder encerrar esta tag script.
    const seed = JSON.stringify(initial).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${BASE_CSS}</style><style>${safeStyle(custom.css)}</style><script>window.__hidroSheetInitial=${seed};${BOOT}</script></head><body>${String(custom.html || '')}<script>try{\n${safeScript(custom.js)}\n}catch(e){window.parent.postMessage({hidroSheet:'error',message:(e&&e.message)||String(e)},'*')}</script></body></html>`;
  }

  function mount(parent, o) {
    const frame = document.createElement('iframe');
    frame.className = 'sw-custom';
    frame.setAttribute('sandbox', SANDBOX);
    frame.setAttribute('allow', ALLOW);
    frame.setAttribute('allowfullscreen', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    parent.appendChild(frame);
    const rec = { api: null, o, doc: buildDoc(o.custom || {}, { data: o.getData(), assetTpl: o.assetUrl ? o.assetUrl('__X__') : '' }) };
    const api = {
      frame,
      push() {
        if (!frame.contentWindow) return;
        frame.contentWindow.postMessage({ hidroSheet: 'data', data: o.getData(), assetTpl: o.assetUrl ? o.assetUrl('__X__') : '' }, '*');
      },
      destroy() { frames.delete(frame.contentWindow); frame.remove(); },
    };
    rec.api = api;
    frames.set(frame.contentWindow, rec);
    frame.src = CARD_URL;
    return api;
  }

  // itens/habilidades prontos para a ficha: rolagem calculada, ícone em HTML e endereço da imagem
  function decorate(list, kind, assetUrl, rollOf) {
    const I = window.HidroEntryIcons;
    return (list || []).map((e) => {
      const spec = I ? I.rollSpec(e) : '';
      const img = typeof e.icon === 'string' && e.icon.startsWith('img:') && assetUrl ? assetUrl(e.icon.slice(4)) : '';
      return {
        ...JSON.parse(JSON.stringify(e)),
        roll: spec ? (rollOf ? rollOf(spec) : spec) : '',
        canRoll: spec ? 'yes' : '',
        icon: I ? I.html(e.icon, kind, assetUrl) : '',
        iconUrl: img,
        attrName: e.attr || '',
        modSigned: e.mod ? (e.mod > 0 ? '+' : '−') + Math.abs(e.mod) : '',
        qty: kind === 'item' ? (e.qty ?? 1) : '',
      };
    });
  }

  // o que o código do mestre recebe em hidro.data
  function dataFor(c, tpl, assetUrl) {
    const d = window.HidroFormula.derive(c, tpl);
    const bonus = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.bonus]));
    const rollOf = (spec) => { const q = window.HidroFormula.rollRequest(spec, c, tpl, d); return q ? q.formula : spec; };
    return {
      character: JSON.parse(JSON.stringify(c)), vars: d.vars, mod: d.mod, stat: d.stat, skill: bonus(d.skill), save: bonus(d.save),
      items: decorate(c.items, 'item', assetUrl, rollOf), abilities: decorate(c.abilities, 'ability', assetUrl, rollOf),
      template: { attrs: tpl.attrs, skills: tpl.skills, res: tpl.res, fields: tpl.fields, stats: tpl.stats },
    };
  }

  // referência mostrada no editor (aba Ajuda)
  const HELP = `<h4>Ligar a ficha sem JavaScript</h4>
<pre>&lt;input data-bind="name"&gt;                  nome (editável)
&lt;input data-bind="fields.classe"&gt;        campo do modelo
&lt;input type="number" data-bind="attrs.for"&gt;
&lt;b data-text="mod.for" data-signed&gt;&lt;/b&gt;    mostra +3
&lt;b data-text="res.pv.cur"&gt;&lt;/b&gt; / &lt;b data-text="res.pv.max"&gt;&lt;/b&gt;
&lt;i data-bar="res.pv"&gt;&lt;/i&gt;                largura da barra (%)
&lt;button data-roll="check:for"&gt;           teste de atributo
&lt;button data-roll="skill:furtividade"&gt;   perícia (save:des = resistência)
&lt;button data-roll="1d20+{mod_for+prof}" data-label="Ataque"&gt;
&lt;span data-prof="skills.furtividade"&gt;     clique alterna proficiência
                                         (atributo data-level = 0, 1 ou 2)</pre>
<h4>Itens e habilidades (listas)</h4>
<pre>&lt;div data-each="items" data-empty="Mochila vazia"&gt;
  &lt;template&gt;
    &lt;div class="item"&gt;
      {{{icon}}} &lt;b&gt;{{name}}&lt;/b&gt; ×{{qty}} {{tag}}
      &lt;button data-roll-entry&gt;{{roll}}&lt;/button&gt;
      &lt;input type="number" data-bind-entry="qty" value="{{qty}}"&gt;
      &lt;button data-remove-entry&gt;Tirar&lt;/button&gt;
    &lt;/div&gt;
  &lt;/template&gt;
&lt;/div&gt;
data-each="abilities" faz o mesmo com as habilidades.
data-filter="tag=Magia" mostra só as de uma categoria.</pre>
<p>Campos de cada item/habilidade: <code>id name tag details desc dice attr mod modSigned range weight value cost qty equipped roll canRoll iconUrl</code>. <code>{{campo}}</code> escapa o texto; <code>{{{icon}}}</code> põe o ícone (SVG ou imagem).</p>
<h4>JavaScript: objeto hidro</h4>
<pre>hidro.get('attrs.for')          hidro.set('res.pv.cur', 5)
hidro.roll('1d20+{mod_for}', 'Força')   hidro.roll('save:des')
hidro.onData((d) =&gt; { … })       chamado a cada mudança da ficha
hidro.data                      { character, mod, skill, save, stat, vars, items, abilities, template }
hidro.asset('mapa.png')         endereço de uma imagem da campanha

hidro.items.list()              itens da ficha (com roll, icon, iconUrl…)
hidro.items.get(id)
hidro.items.roll(id)            rola no chat (dados + mod. do atributo + bônus)
hidro.items.set(id, 'qty', 3)   muda um campo
hidro.items.remove(id)
hidro.items.add({ name: 'Corda', qty: 1 })
hidro.abilities.…               o mesmo para habilidades
await hidro.catalog()           { items, abilities } do catálogo da campanha
                                (o jogador recebe listas vazias)</pre>
<p>Caminhos de leitura: <code>attrs.* res.pv.cur res.pv.max fields.* skills.* saves.* notes name subtitle</code> e os calculados <code>mod.* skill.* save.* stat.* vars.*</code>. Shift+clique numa rolagem manda só para o mestre. Dentro da ficha vale tudo (fetch, fontes, canvas, áudio…); ela só não alcança o resto da mesa.</p>
<p>Imagens e sons locais precisam estar referenciados pelo mestre no modelo. Chamadas como <code>hidro.asset('brasao.png')</code> liberam esse arquivo para quem usa a ficha. Para nomes montados por código, declare a lista num comentário do HTML, CSS ou JavaScript:</p>
<pre>/* hidro-assets: brasao-1.png, brasao-2.png */</pre>
<p>O endereço e os dados já estão disponíveis quando o seu JavaScript começa. Arquivos de cenas ou fichas alheias continuam protegidos.</p>`;

  window.HidroSheetFrame = { mount, buildDoc, dataFor, decorate, HELP };
})();
