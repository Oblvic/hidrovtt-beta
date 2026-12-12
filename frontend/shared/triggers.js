// Áreas de gatilho (Ativos › Interativos). Compartilhado pelo servidor e pelas duas mesas.
//
// scene.triggers = [{
//   id, name, x, y, w, h,             área em pixels da cena (encaixada nos quadrados)
//   on,                               ligado?
//   when: 'enter' (token passa por cima) | 'click' | 'both' (clique ou passar por cima) | 'leave'
//   who: 'players' | 'any'            'players' = só tokens com dono (de jogador); 'any' = inclui NPCs
//   repeat: 'once' | 'perPlayer' | 'always'
//   audience: 'self' | 'all'          quem vê imagens, cartões, efeitos e mensagens "para quem ativou"
//   near,                             clicar: exige um token do jogador dentro da área ou a 1 quadrado dela
//   visible, icon, label,             aparece para os jogadores (com ícone e rótulo)?
//   used, usedBy: [ids],              já disparou (uma vez / uma vez por jogador)
//   actions: [...]                    executadas em ordem
// }]
// Ações:
//   { type: 'door', target, op: 'open'|'close'|'toggle' }    { type: 'light', target, op: 'on'|'off'|'toggle' }
//   { type: 'sound', target, op: 'play'|'stop' }             { type: 'sfx', asset, volume }
//   { type: 'image', asset, title, caption }                 { type: 'html', title, html, css, js, width, height (0 = automática) }
//   { type: 'chat', text, to: 'all'|'self'|'gm' }            { type: 'reveal' }
//   { type: 'teleport', x, y }
//
// run() muda a cena (portas, luzes, sons, névoa, posição) e devolve os "efeitos" que cada lado mostra:
//   { changed, moved: [{ id, x, y }], effects: [{ type: 'image'|'html'|'sfx'|'chat', audience, ... }] }
(function (root) {
  const V = typeof module !== 'undefined' && module.exports ? require('./vision') : root.HidroVision;

  const inside = (t, p) => p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h;
  // pode disparar agora para esta pessoa? actor = { playerId } (jogador) ou { gm: true }
  function armed(t, actor) {
    if (!t.on) return false;
    if (t.repeat === 'once' && t.used) return false;
    if (t.repeat === 'perPlayer' && actor && actor.playerId && (t.usedBy || []).includes(actor.playerId)) return false;
    return true;
  }
  // DEMO (remover junto com o botão): o token de teste conta como token de jogador
  const countsToken = (t, token) => t.who === 'any' || !!(token && (token.owner || /^demo-/.test(token.id)));

  // Gatilhos de entrar/sair disparados por um token que andou de a até b
  function onMove(scene, token, a, b, actor) {
    return (scene.triggers || []).filter((t) => {
      if (t.when !== 'enter' && t.when !== 'both' && t.when !== 'leave') return false;
      if (!countsToken(t, token) || !armed(t, actor)) return false;
      const was = inside(t, a), is = inside(t, b);
      return t.when === 'leave' ? was && !is : !was && is;
    });
  }
  // Gatilhos de clique no ponto p. mine = tokens do jogador (para a regra "precisa estar perto")
  function onClick(scene, p, actor, mine) {
    const c = scene.cell;
    return (scene.triggers || []).filter((t) => {
      if ((t.when !== 'click' && t.when !== 'both') || !inside(t, p) || !armed(t, actor)) return false;
      if (actor && actor.gm) return true;
      if (t.near === false) return true;
      const grown = { x: t.x - c, y: t.y - c, w: t.w + 2 * c, h: t.h + 2 * c };
      return (mine || []).some((k) => inside(grown, k));
    });
  }

  // Executa as ações. ctx = { actor, token } (token que ativou, se houver)
  function run(scene, t, ctx = {}) {
    const out = { changed: false, moved: [], effects: [] };
    const audience = t.audience === 'all' ? 'all' : 'self';
    for (const a of t.actions || []) {
      if (a.type === 'door') {
        const w = (scene.walls || []).find((x) => x.id === a.target && x.kind === 'door');
        if (!w) continue;
        const open = a.op === 'open' ? true : a.op === 'close' ? false : !w.open;
        if (w.open !== open) { w.open = open; out.changed = true; }
      } else if (a.type === 'light') {
        const l = (scene.lights || []).find((x) => x.id === a.target);
        if (!l) continue;
        const on = a.op === 'on' ? true : a.op === 'off' ? false : l.on === false;
        if ((l.on !== false) !== on) { l.on = on; out.changed = true; }
      } else if (a.type === 'sound') {
        const s = (scene.sounds || []).find((x) => x.id === a.target);
        if (!s) continue;
        if (a.op === 'stop') { if (s.playing) { s.playing = false; out.changed = true; } }
        else { s.playing = true; s.at = Date.now(); out.changed = true; }
      } else if (a.type === 'reveal') {
        V.paint(scene, { x: t.x, y: t.y, w: t.w, h: t.h }, true);
        out.changed = true;
      } else if (a.type === 'teleport') {
        const tok = ctx.token && (scene.tokens || []).find((k) => k.id === ctx.token.id);
        if (!tok || !Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
        tok.x = Math.round(a.x); tok.y = Math.round(a.y);
        out.moved.push({ id: tok.id, x: tok.x, y: tok.y });
        out.changed = true;
      } else if (a.type === 'chat') {
        if (String(a.text || '').trim()) out.effects.push({ type: 'chat', text: String(a.text).slice(0, 500), audience: a.to === 'gm' ? 'gm' : a.to === 'self' ? 'self' : 'all' });
      } else if (a.type === 'image') {
        if (a.asset) out.effects.push({ type: 'image', asset: a.asset, title: a.title || '', caption: a.caption || '', audience });
      } else if (a.type === 'html') {
        out.effects.push({ type: 'html', title: a.title || '', html: a.html || '', css: a.css || '', js: a.js || '', width: a.width || 520, height: a.height || 0, audience });
      } else if (a.type === 'sfx') {
        if (a.asset) out.effects.push({ type: 'sfx', asset: a.asset, volume: a.volume ?? 0.8, audience });
      }
    }
    // marca o uso
    if (t.repeat === 'once') { t.used = true; out.changed = true; }
    if (t.repeat === 'perPlayer' && ctx.actor && ctx.actor.playerId) {
      t.usedBy = [...new Set([...(t.usedBy || []), ctx.actor.playerId])].slice(-1000);
      out.changed = true;
    }
    if (out.changed) V.explore(scene);
    return out;
  }

  // Arquivos que um efeito usa (para o servidor liberar só para quem recebe)
  function effectAssets(e) {
    if (e.type === 'image' || e.type === 'sfx') return [e.asset];
    if (e.type === 'html') return [...String(e.html || '').matchAll(/\{\{\s*img:([a-z0-9][a-z0-9-]{0,80}\.(?:png|jpg|webp|gif))\s*\}\}/g)].map((m) => m[1]);
    return [];
  }
  // Troca {{img:arquivo.png}} pelo endereço da imagem
  const fillHtml = (html, url) => String(html || '').replace(/\{\{\s*img:([a-z0-9][a-z0-9-]{0,80}\.(?:png|jpg|webp|gif))\s*\}\}/g, (_, f) => url(f));
  // ── Cartão HTML/CSS/JS do mestre ─────────────────────────────────────────────
  // Roda dentro de shared/card.html (sandbox de origem opaca, sem outras restrições).
  // O mestre pode escrever um trecho de HTML ou uma página completa (<!DOCTYPE html>...).
  // Antes de tudo entra este script, que cria a API `hidro` e cobre o que a origem opaca não tem:
  //   hidro.info { title, trigger, viewer, gm }   hidro.close()   hidro.resize()
  //   hidro.asset('arquivo.png') → endereço da imagem/som dos Ativos
  //   localStorage (guardado por cartão, no app de quem vê), sessionStorage e document.cookie simulados
  // Erros, console.error, bloqueios e arquivos que não carregaram são avisados ao mestre.
  /* eslint-disable */
  function cardBoot(cfg) {
    var P = window.parent;
    function post(m) { try { P.postMessage(m, '*'); } catch (e) {} }
    function makeStorage(data, persist) {
      var save = function () { if (persist) post({ hidroCard: 'store', data: data }); };
      var has = function (k) { return Object.prototype.hasOwnProperty.call(data, k); };
      var api = {
        getItem: function (k) { k = String(k); return has(k) ? data[k] : null; },
        setItem: function (k, v) { data[String(k)] = String(v); save(); },
        removeItem: function (k) { delete data[String(k)]; save(); },
        clear: function () { for (var k in data) delete data[k]; save(); },
        key: function (i) { var ks = Object.keys(data); return i < ks.length ? ks[i] : null; },
      };
      Object.defineProperty(api, 'length', { get: function () { return Object.keys(data).length; }, configurable: true });
      return new Proxy(api, {
        get: function (t, p) { if (p in t) return t[p]; return typeof p === 'string' && has(p) ? data[p] : undefined; },
        set: function (t, p, v) { if (p in t) return true; api.setItem(p, v); return true; },
        deleteProperty: function (t, p) { api.removeItem(p); return true; },
        has: function (t, p) { return p in t || has(p); },
        ownKeys: function () { return Object.keys(data); },
        getOwnPropertyDescriptor: function (t, p) { return has(p) ? { value: data[p], writable: true, enumerable: true, configurable: true } : undefined; },
      });
    }
    function shim(name, value) {
      try { window[name].length; } catch (e) { try { Object.defineProperty(window, name, { value: value, configurable: true }); } catch (e2) {} }
    }
    shim('localStorage', makeStorage(window.__hidroStore || {}, true));
    shim('sessionStorage', makeStorage({}, false));
    try { document.cookie; } catch (e) {
      var jar = {};
      try {
        Object.defineProperty(document, 'cookie', {
          configurable: true,
          get: function () { return Object.keys(jar).map(function (k) { return k + '=' + jar[k]; }).join('; '); },
          set: function (v) { var kv = String(v).split(';')[0]; var i = kv.indexOf('='); if (i > 0) jar[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); },
        });
      } catch (e2) {}
    }
    var sent = 0;
    function report(kind, msg) { if (sent++ < 15) post({ hidroCard: 'error', kind: kind, msg: String(msg).slice(0, 300) }); }
    window.addEventListener('error', function (ev) {
      var el = ev.target;
      if (el && el !== window && el.tagName) { report('load', 'Não carregou: ' + (el.src || el.href || el.tagName.toLowerCase())); return; }
      report('error', (ev.message || 'erro') + (ev.lineno ? ' (linha ' + ev.lineno + ')' : ''));
    }, true);
    window.addEventListener('unhandledrejection', function (ev) { var r = ev.reason; report('error', 'Promise rejeitada: ' + (r && r.message ? r.message : r)); });
    document.addEventListener('securitypolicyviolation', function (ev) { report('blocked', 'Bloqueado: ' + (ev.blockedURI || '?') + ' (' + ev.effectiveDirective + ')'); });
    var ce = console.error;
    console.error = function () { report('console', 'console.error: ' + Array.prototype.map.call(arguments, function (a) { return a && a.message ? a.message : String(a); }).join(' ')); return ce.apply(console, arguments); };
    // Esc fecha a janela, a não ser que o script do cartão use a tecla (preventDefault)
    window.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') setTimeout(function () { if (!ev.defaultPrevented) window.hidro.close(); }, 0); });
    function size() {
      var b = document.body;
      if (!b) return;
      var h = Math.max(b.getBoundingClientRect().height, b.scrollHeight);
      if (h < 30) h = 420; // conteúdo todo em position/vh: sem altura natural (use a altura fixa no editor)
      post({ hidroCard: 'size', h: Math.ceil(h) });
    }
    window.hidro = {
      info: cfg.info,
      close: function () { post({ hidroCard: 'close' }); },
      resize: size,
      asset: function (f) { return cfg.base.split('__HIDRO_FILE__').join(encodeURIComponent(String(f))); },
    };
    window.addEventListener('load', function () {
      size();
      if (window.ResizeObserver) { var ro = new ResizeObserver(size); ro.observe(document.documentElement); if (document.body) ro.observe(document.body); }
      setTimeout(size, 300);
    });
  }
  /* eslint-enable */
  const isFullDoc = (html) => /<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i.test(html);
  function cardDoc(e, url, info) {
    const css = fillHtml(e.css, url).replace(/<\/style/gi, '<\\/style');
    const js = String(e.js || '').replace(/<\/script/gi, '<\\/script');
    const html = fillHtml(e.html, url);
    const cfg = { base: url('__HIDRO_FILE__'), info: Object.assign({ title: e.title || '', trigger: e.from || '', viewer: '', gm: false }, info || {}) };
    const boot = `<script>(${cardBoot.toString()})(${JSON.stringify(cfg).replace(/</g, '\\u003c')});<\/script>`;
    const style = css.trim() ? `<style>${css}</style>` : '';
    const script = js.trim() ? `<script>${js}\n<\/script>` : '';
    if (!isFullDoc(html)) {
      // trecho de HTML: só uns padrões fracos (:where = especificidade zero; qualquer CSS do mestre ganha)
      return `<!DOCTYPE html><html><head><meta charset="utf-8">${boot}<style>:where(html,body){margin:0;padding:0;background:transparent;color:#e6edf7;font:14px/1.5 'Segoe UI',system-ui,sans-serif}:where(body){display:flow-root}</style>${style}</head><body>${html}${script}</body></html>`;
    }
    // página completa do mestre: entra só a API no começo do <head>, o CSS no fim do <head> e o JS no fim do <body>
    let d = html;
    if (/<head[^>]*>/i.test(d)) d = d.replace(/<head[^>]*>/i, (m) => m + boot);
    else if (/<html[^>]*>/i.test(d)) d = d.replace(/<html[^>]*>/i, (m) => `${m}<head>${boot}</head>`);
    else if (/<!doctype[^>]*>/i.test(d)) d = d.replace(/<!doctype[^>]*>/i, (m) => m + boot);
    else d = boot + d;
    if (style) d = /<\/head>/i.test(d) ? d.replace(/<\/head>/i, (m) => style + m) : d.replace(boot, () => boot + style);
    if (script) { const i = d.search(/<\/body>(?![\s\S]*<\/body>)/i); d = i >= 0 ? d.slice(0, i) + script + d.slice(i) : d + script; }
    return d;
  }


  const api = { inside, armed, onMove, onClick, run, effectAssets, fillHtml, cardDoc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroTriggers = api;
})(typeof window !== 'undefined' ? window : globalThis);
