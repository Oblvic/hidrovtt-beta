// Caixa flutuante genérica (arrastar pelo título, redimensionar, trazer para frente).
//   const w = HidroWin.open({ id, title, icon, width, height, onClose }) → { el, body, setTitle, focus, close }
// Abrir de novo o mesmo id só traz a caixa existente para frente.
(function () {
  const wins = new Map();
  window.HidroZ = window.HidroZ || { z: 60, next() { return ++this.z; } };
  let cascade = 0;
  const X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function open(o) {
    const old = wins.get(o.id);
    if (old) { old.focus(); return old; }
    const el = document.createElement('div');
    el.className = 'hw';
    const W = Math.min(o.width || 400, innerWidth - 20), H = Math.min(o.height || 520, innerHeight - 40);
    const side = [...document.querySelectorAll('#toolpanel:not([hidden]), .sidebar, #sb-rail')].map((x) => x.getBoundingClientRect().left).filter((x) => x > innerWidth / 2);
    const right = side.length ? Math.min(...side) - 14 : innerWidth - 40;
    const step = (cascade++ % 6) * 28;
    Object.assign(el.style, { width: W + 'px', height: H + 'px', left: Math.max(60, (o.x != null ? o.x : right - W) - step) + 'px', top: 56 + step + 'px', zIndex: HidroZ.next() });
    el.innerHTML = `<header class="hw-head"><span class="hw-ico">${o.icon || ''}</span><b class="hw-title">${o.title || ''}</b><button class="hw-x" title="Fechar">${X}</button></header><div class="hw-body"></div>`;
    document.body.appendChild(el);
    const api = {
      el, body: el.querySelector('.hw-body'),
      setTitle: (t) => { el.querySelector('.hw-title').textContent = t; },
      focus: () => { el.style.zIndex = HidroZ.next(); },
      close: () => { el.remove(); wins.delete(o.id); if (o.onClose) o.onClose(); },
    };
    el.addEventListener('pointerdown', () => { el.style.zIndex = HidroZ.next(); }, true);
    el.querySelector('.hw-x').onclick = api.close;
    const head = el.querySelector('.hw-head');
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      const move = (ev) => {
        el.style.left = Math.max(-r.width + 80, Math.min(innerWidth - 80, ev.clientX - dx)) + 'px';
        el.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)) + 'px';
      };
      const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); };
      head.addEventListener('pointermove', move);
      head.addEventListener('pointerup', up);
    });
    wins.set(o.id, api);
    return api;
  }
  window.HidroWin = { open, get: (id) => wins.get(id) || null, ids: () => [...wins.keys()] };
})();
