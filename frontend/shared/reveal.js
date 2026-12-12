// Janela que mostra o que um gatilho revelou: imagem, cartão HTML/CSS do mestre ou efeito sonoro.
// O cartão (HTML, CSS e JavaScript do mestre) roda em shared/card.html, numa moldura sem
// allow-same-origin: liberdade total dentro do cartão (scripts, fetch, workers, iframes, modais,
// formulários, tela cheia...), mas com origem opaca, então ele não alcança a página da mesa
// (login do jogador, socket, API do Electron). O localStorage do cartão é guardado aqui, por cartão.
//
//   HidroReveal.show(efeito, { asset: (arquivo) => endereço, viewer, gm, onError })
//   HidroReveal.mount(elemento, efeito, opções) → moldura do cartão (usada também na pré-visualização)
(function () {
  const CARD_URL = new URL('card.html', (document.currentScript && document.currentScript.src) || location.href).href;
  const frames = new Map(); // contentWindow → { frame, doc, opts }
  window.addEventListener('message', (ev) => {
    const f = frames.get(ev.source);
    const d = ev.data;
    if (!f || !d || typeof d !== 'object') return;
    if (d.hidroCard === 'ready') {
      ev.source.postMessage({ hidroCard: 'doc', doc: f.doc, store: readStore(f.key) }, '*');
      setTimeout(() => { try { f.frame.focus(); } catch {} }, 60); // teclado já vai para o cartão
    } else if (d.hidroCard === 'store') writeStore(f.key, d.data);
    else if (d.hidroCard === 'size') {
      if (f.fixed) return; // altura escolhida pelo mestre: não segue o conteúdo
      const h = Math.max(20, Math.min(window.innerHeight * 0.72, (Number(d.h) || 0) + 4));
      f.frame.style.height = h + 'px';
    } else if (d.hidroCard === 'close') { if (f.opts.onClose) f.opts.onClose(); }
    else if (d.hidroCard === 'error') { if (f.opts.onError) f.opts.onError(String(d.msg || '').slice(0, 300), d.kind); }
  });
  // localStorage do cartão: guardado na página de quem vê, separado por cartão (área + título)
  const storeKey = (e) => { let h = 0; for (const ch of `${e.from || ''}|${e.title || ''}`) h = (h * 31 + ch.charCodeAt(0)) | 0; return 'hidro.cardStore.' + (h >>> 0).toString(36); };
  function readStore(k) { try { const v = JSON.parse(localStorage.getItem(k) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
  function writeStore(k, data) {
    try { const s = JSON.stringify(data && typeof data === 'object' ? data : {}); if (s.length < 2e6) localStorage.setItem(k, s); } catch {}
  }
  // Tudo liberado menos allow-same-origin (que daria ao cartão acesso à página da mesa)
  const SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads allow-presentation allow-orientation-lock';
  const ALLOW = 'fullscreen; autoplay; clipboard-read; clipboard-write; gamepad; screen-wake-lock; picture-in-picture; web-share; accelerometer; gyroscope';
  function mount(parent, e, opts = {}) {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', SANDBOX);
    frame.setAttribute('allow', ALLOW);
    frame.setAttribute('allowfullscreen', '');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    const fixed = Math.round(Number(e.height) || 0);
    // altura fixa (com rolagem dentro do cartão se o conteúdo passar) ou automática
    frame.style.height = fixed > 0 ? `min(${fixed}px, calc(100vh - 170px))` : '60px';
    const doc = window.HidroTriggers.cardDoc(e, opts.asset || ((f) => f), { viewer: opts.viewer || '', gm: !!opts.gm });
    parent.appendChild(frame);
    frames.set(frame.contentWindow, { frame, doc, opts, fixed: fixed > 0, key: storeKey(e) });
    frame.src = CARD_URL;
    return frame;
  }
  function unmountIn(el) {
    el.querySelectorAll('iframe').forEach((fr) => { for (const [w, f] of frames) if (f.frame === fr) frames.delete(w); });
  }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const queue = [];
  let open = null;

  function ensure() {
    let el = document.getElementById('reveal');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'reveal';
    el.className = 'reveal';
    el.hidden = true;
    el.innerHTML = `<div class="reveal-box" role="dialog">
        <header><span class="reveal-from"></span><b class="reveal-title"></b><button class="reveal-x" title="Fechar (Esc)"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
        <div class="reveal-body"></div>
        <footer><span class="reveal-more"></span><button class="btn primary reveal-ok">Fechar</button></footer>
      </div>`;
    document.body.appendChild(el);
    el.addEventListener('mousedown', (e) => { if (e.target === el) close(); });
    el.querySelector('.reveal-x').onclick = close;
    el.querySelector('.reveal-ok').onclick = close;
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.hidden) { e.stopImmediatePropagation(); close(); } }, true);
    return el;
  }
  function close() {
    const el = ensure();
    el.hidden = true;
    unmountIn(el);
    el.querySelector('.reveal-body').innerHTML = '';
    open = null;
    if (queue.length) setTimeout(next, 120);
  }
  function next() {
    const item = queue.shift();
    if (!item) return;
    open = item;
    const { e, asset } = item;
    item.opts = item.opts || {};
    const el = ensure();
    el.querySelector('.reveal-from').textContent = e.from || '';
    el.querySelector('.reveal-title').textContent = e.title || (e.type === 'image' ? 'Imagem' : '');
    el.querySelector('.reveal-more').textContent = queue.length ? `+${queue.length} na fila` : '';
    const body = el.querySelector('.reveal-body');
    const box = el.querySelector('.reveal-box');
    if (e.type === 'image') {
      box.style.width = '';
      box.classList.remove('card');
      body.innerHTML = `<img src="${esc(asset(e.asset))}" alt="" />${e.caption ? `<p class="reveal-cap">${esc(e.caption)}</p>` : ''}`;
    } else {
      box.classList.add('card');
      box.style.width = `min(${Number(e.width) || 520}px, calc(100vw - 48px))`;
      unmountIn(el);
      body.innerHTML = '';
      mount(body, e, { ...item.opts, asset, onClose: close });
    }
    el.hidden = false;
  }
  function show(e, opts) {
    const { asset } = opts;
    if (e.type === 'sfx') {
      const a = new Audio(asset(e.asset));
      a.volume = Math.max(0, Math.min(1, e.volume ?? 0.8));
      a.play().catch(() => {});
      return;
    }
    if (e.type !== 'image' && e.type !== 'html') return;
    queue.push({ e, asset, opts });
    if (!open) next();
    else ensure().querySelector('.reveal-more').textContent = `+${queue.length} na fila`;
  }
  window.HidroReveal = { show, close, mount };
})();
