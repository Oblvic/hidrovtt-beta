// Barra de atalhos (teclas 1..9 e 0) com lixeira. Usada pela mesa do mestre e pela do jogador.
// Elementos: #hotbar #slots #trash #hk-pop #hk-num #hk-name #hk-cmd #hk-cancel #hk-save #tip
//   HidroHotbar.create({ get: () => lista, save: () => {}, run: (texto) => {}, note: (msg) => {} })
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

  function create(o) {
    let deleting = false;
    let dragFrom = null;
    let editing = null;
    const list = () => o.get();

    function render() {
      const hb = list();
      $('#slots').innerHTML = KEYS.map((k, i) => {
        const h = hb[i];
        const tip = deleting ? (h ? 'Clique para excluir' : '') : h ? (h.name ? h.name + ' · ' : '') + h.command + ' · botão direito edita' : 'Clique para criar um atalho';
        return `<button class="slot${h ? '' : ' empty'}" data-i="${i}" ${h ? 'draggable="true"' : ''} ${tip ? `data-tip="${esc(tip)}"` : ''}>
          <span class="lbl">${h ? esc(h.name || h.command) : '+'}</span><span class="num">${k}</span></button>`;
      }).join('');
      $$('.slot').forEach((s) => {
        const i = Number(s.dataset.i);
        s.onclick = () => {
          if (deleting) { if (list()[i]) clear(i); return; }
          list()[i] ? run(i) : edit(i, s);
        };
        s.oncontextmenu = (e) => { e.preventDefault(); if (!deleting) edit(i, s); };
        // arrastar: solta em outro quadrado para trocar, ou na lixeira para excluir
        s.ondragstart = (e) => { dragFrom = i; s.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); $('#tip').hidden = true; };
        s.ondragend = () => { dragFrom = null; $$('.slot').forEach((x) => x.classList.remove('dragging', 'drop')); $('#trash').classList.remove('over'); };
        s.ondragover = (e) => { if (dragFrom != null && dragFrom !== i) { e.preventDefault(); s.classList.add('drop'); } };
        s.ondragleave = () => s.classList.remove('drop');
        s.ondrop = (e) => {
          e.preventDefault();
          if (dragFrom == null || dragFrom === i) return;
          const hb = list();
          [hb[i], hb[dragFrom]] = [hb[dragFrom], hb[i]];
          dragFrom = null; o.save(); render();
        };
      });
      $('#hotbar').classList.toggle('deleting', deleting);
    }
    function clear(i) {
      const h = list()[i];
      list()[i] = null;
      o.save(); render();
      o.note(`Atalho ${KEYS[i]}${h && h.name ? ` (${h.name})` : ''} excluído`);
      if (deleting && !list().some(Boolean)) setDeleting(false);
    }
    function setDeleting(on) {
      deleting = on;
      closePop();
      $('#trash').dataset.tip = on ? 'Terminar (Esc)' : 'Excluir atalhos: arraste um atalho até aqui, ou clique e depois escolha os atalhos';
      render();
    }
    const trash = $('#trash');
    trash.onclick = () => {
      if (!deleting && !list().some(Boolean)) return o.note('Não há atalhos para excluir');
      setDeleting(!deleting);
    };
    trash.ondragover = (e) => { if (dragFrom != null) { e.preventDefault(); trash.classList.add('over'); } };
    trash.ondragleave = () => trash.classList.remove('over');
    trash.ondrop = (e) => { e.preventDefault(); trash.classList.remove('over'); if (dragFrom != null) { const i = dragFrom; dragFrom = null; clear(i); } };

    function run(i) {
      const h = list()[i];
      if (!h) return;
      const slot = $(`.slot[data-i="${i}"]`);
      slot.classList.add('fired'); setTimeout(() => slot.classList.remove('fired'), 140);
      const cmd = HidroDice.parseCommand(h.command);
      o.run(cmd && !cmd.label && h.name ? `${h.command} ${h.name}` : h.command, h, KEYS[i]);
    }
    function edit(i, el) {
      editing = i;
      const h = list()[i] || { name: '', command: '' };
      $('#hk-num').textContent = KEYS[i];
      $('#hk-name').value = h.name;
      $('#hk-cmd').value = h.command;
      const pop = $('#hk-pop');
      pop.hidden = false;
      const r = el.getBoundingClientRect();
      pop.style.left = Math.min(innerWidth - pop.offsetWidth - 12, Math.max(12, r.left + r.width / 2 - pop.offsetWidth / 2)) + 'px';
      pop.style.top = r.top - pop.offsetHeight - 10 + 'px';
      $('#hk-name').focus();
    }
    function closePop() { $('#hk-pop').hidden = true; editing = null; }
    $('#hk-cancel').onclick = closePop;
    $('#hk-save').onclick = () => {
      const command = $('#hk-cmd').value.trim();
      list()[editing] = command ? { name: $('#hk-name').value.trim().slice(0, 30), command: command.slice(0, 300) } : null;
      o.save(); render(); closePop();
    };
    $('#hk-pop').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#hk-save').click(); if (e.key === 'Escape') closePop(); });

    // fecha o que estiver aberto (para o Esc); devolve true se fechou algo
    function closeAll() {
      let closed = false;
      if (deleting) { setDeleting(false); closed = true; }
      if (!$('#hk-pop').hidden) { closePop(); closed = true; }
      return closed;
    }
    return { render, run, closeAll, isDragging: () => dragFrom != null, key: (k) => KEYS.indexOf(k) };
  }

  window.HidroHotbar = { create, KEYS };
})();
