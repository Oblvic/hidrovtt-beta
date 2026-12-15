// Chat da mesa (mestre e jogadores): mensagens, rolagens, modos e caixa de escrever.
// Precisa de chatfmt.js e dice.js. Usa os elementos com estes ids na página:
//   #log  #modes  #mode-ink  #to-row  #to  #field  #attach  #attach-img  #attach-size  #attach-x
//   #say  #send  #img-btn  #img-file  #roll-btn  #lightbox
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hhmm = (t) => new Date(t || Date.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const initial = (name) => (String(name || '?').trim()[0] || '?').toUpperCase();
  const MODES = ['public', 'private', 'gm'];
  const ICON = {
    private: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    gm: '<svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>',
  };
  const PLACEHOLDER = { public: 'Mensagem para todos ou /r 2d6+3', private: 'Mensagem privada ou /r 1d20', gm: 'Só o mestre vê · ex.: /r 1d20 Percepção' };

  /* ---------- cartão de rolagem ---------- */
  // Dado grande (hexágono) com o total; ao lado o nome, o modo (vantagem/desvantagem), a conta e cada dado.
  // Vantagem/desvantagem: os dois d20 rolam "por baixo dos panos"; o cartão mostra só o que valeu.
  function rollHTML(roll) {
    const d20s = roll.parts.filter((p) => p.rolls && p.sides === 20).flatMap((p) => p.rolls.filter((_, i) => !p.kept || p.kept.includes(i)));
    const state = d20s.includes(20) ? 'crit' : d20s.includes(1) ? 'fumble' : '';
    let label = String(roll.label || 'Rolagem');
    let modeTag = '';
    const mm = /\s*·\s*(vantagem|desvantagem)\s*$/i.exec(label);
    if (mm) { label = label.slice(0, mm.index); modeTag = mm[1].toLowerCase(); }
    if (!modeTag) { const k = roll.parts.find((p) => p.keep); if (k) modeTag = k.keep === 'h' ? 'vantagem' : 'desvantagem'; }
    // conta curta: só os dados que valeram e os números somados (a fórmula fica no "title")
    const calc = roll.parts.map((p, i) => {
      const sign = i === 0 && p.sign >= 0 ? '' : `<i>${p.sign < 0 ? '−' : '+'}</i>`;
      if (!p.rolls) return `${sign}<span class="n">${p.value}</span>`;
      const kept = p.kept ? p.rolls.filter((_, k) => p.kept.includes(k)) : p.rolls;
      return sign + kept.map((r) => `<span class="d${r === p.sides ? ' hi' : r === 1 ? ' lo' : ''}">${r}</span>`).join('<i>+</i>');
    }).join('');
    const flag = state === 'crit' ? '<span class="rc-state crit">Crítico</span>' : state === 'fumble' ? '<span class="rc-state fumble">Falha completa</span>' : '';
    const mode = modeTag ? `<span class="rc-mode ${modeTag === 'vantagem' ? 'adv' : 'dis'}" title="${modeTag === 'vantagem' ? 'Vantagem: dois d20, valeu o maior' : 'Desvantagem: dois d20, valeu o menor'}">${modeTag === 'vantagem' ? '▲' : '▼'}</span>` : '';
    return `<div class="rc ${state}" title="${esc(roll.formula)}">
      <div class="rc-die"><svg viewBox="0 0 60 66" aria-hidden="true"><path class="hx" d="M30 2l26 15v32L30 64 4 49V17z"/><path class="fc" d="M30 2v14M56 17l-12 6M4 17l12 6M30 64V50M4 49l12-6M56 49l-12-6M16 23h28L30 50z"/></svg><b>${roll.total}</b></div>
      <div class="rc-main">
        <span class="rc-label">${esc(label)}</span>
        <div class="rc-line">${mode}<span class="rc-calc">${calc}</span>${flag}</div>
      </div>
    </div>`;
  }
  // aviso da ficha com cartão próprio ("título|detalhe · detalhe"): descanso, teste contra a morte…
  const EV_ICON = {
    long: '<svg viewBox="0 0 24 24"><path d="M12 3L2.5 20.5h19z"/><path d="M12 3v17.5M12 11l-3.6 9.5M12 11l3.6 9.5"/></svg>',
    short: '<svg viewBox="0 0 24 24"><path d="M12 2.5c.6 3-2.6 4.6-2.6 7.6 0 1.5 1 2.6 2.3 2.6-1.6-2.4 1.5-3.9 1.7-6.2 2.6 1.8 4.1 4.4 4.1 7a5.5 5.5 0 0 1-11 0c0-1.5.5-2.9 1.4-4C7.3 4.8 10.4 3.6 12 2.5z"/><path d="M4 21l16-3M4 18l16 3"/></svg>',
    event: '<svg viewBox="0 0 48 48"><path fill="currentColor" stroke="none" d="M24 4C13.5 4 6 11.2 6 20.5c0 5.6 2.6 9.7 6.5 12.2V39a3 3 0 0 0 3 3h3v-4h3v4h5v-4h3v4h3a3 3 0 0 0 3-3v-6.3c3.9-2.5 6.5-6.6 6.5-12.2C42 11.2 34.5 4 24 4zM17 18.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM31 18.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z"/></svg>',
  };
  function eventHTML(m) {
    const [title, rest = ''] = String(m.text).split('|');
    const kind = m.kind === 'rest' ? (/longo/i.test(title) ? 'long' : 'short') : 'event';
    const tone = /crítico/i.test(title) ? ' good' : /falha/i.test(title) ? ' bad' : '';
    const items = rest.split(' · ').map((x) => x.trim()).filter(Boolean);
    return `<div class="ev ev-${kind}${tone}"><span class="ev-ico">${EV_ICON[kind]}</span><div class="ev-main"><b>${esc(title)}</b>${items.length ? `<small>${items.map(esc).join(' · ')}</small>` : ''}</div></div>`;
  }

  function create(o) {
    let current = 'public';
    let unread = 0;
    let attached = null;
    let last = null; // agrupa mensagens seguidas da mesma pessoa
    const log = $('#log');
    const say = $('#say');

    function scrollEnd() { log.scrollTop = log.scrollHeight; }
    function clearUnread() { unread = 0; o.onUnread && o.onUnread(0); }

    function add(m) {
      const li = document.createElement('li');
      if (m.system) { li.className = 'sys'; li.textContent = m.text; last = null; }
      else {
        const md = m.mode === 'private' || m.mode === 'gm' ? m.mode : 'public';
        const at = m.at || Date.now();
        const key = `${m.from}|${md}|${m.toName || ''}`;
        const cont = last && last.key === key && at - last.at < 5 * 60 * 1000 && !m.roll && !last.roll;
        li.className = `msg ${md}${cont ? ' cont' : ''}`;
        li.style.setProperty('--c', m.color || o.gmColor || '#5ab4ff');
        const tag = md === 'private' ? `<span class="mtag">${ICON.private}${m.toName ? 'para ' + esc(m.toName) : 'privado'}</span>`
          : md === 'gm' ? `<span class="mtag">${ICON.gm}só mestre</span>` : '';
        let body = '';
        if (m.image) body += `<img class="chat-img" src="${esc(m.image)}" alt="Imagem enviada por ${esc(m.from)}" />`;
        if (m.roll) body += rollHTML(m.roll);
        else if (m.kind && m.text) body += eventHTML(m);
        else if (m.text) body += `<div class="bubble">${HidroChat.format(m.text)}</div>`;
        const por = m.portrait && o.assetUrl ? o.assetUrl(m.portrait) : '';
        li.innerHTML = `<span class="avatar${por ? ' por' : ''}">${por ? `<img src="${esc(por)}" alt="" />` : esc(initial(m.from))}</span>
          <div class="msg-head"><b>${esc(m.from)}</b>${m.player ? `<span class="who">[${esc(m.player)}]</span>` : ''}${tag}<time>${hhmm(at)}</time></div>
          <div class="msg-body" data-time="${hhmm(at)}">${body}</div>`;
        last = { key, at, roll: !!m.roll };
      }
      log.appendChild(li);
      if (o.onAdd) o.onAdd(m);
      if (o.isVisible()) scrollEnd();
      else if (!m.system) { unread++; o.onUnread && o.onUnread(unread); }
    }

    // imagem amplia; spoiler revela
    log.addEventListener('click', (e) => {
      const img = e.target.closest('.chat-img');
      if (img) { $('#lightbox img').src = img.src; $('#lightbox').hidden = false; return; }
      const sp = e.target.closest('.spoiler');
      if (sp) sp.classList.toggle('open');
    });
    $('#lightbox').onclick = () => ($('#lightbox').hidden = true);

    function setMode(m, focus = true) {
      current = m;
      $$('#modes .mode').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
      $('#mode-ink').style.transform = `translateX(${MODES.indexOf(m) * 100}%)`;
      $('.composer').dataset.mode = m;
      $('#to-row').hidden = m !== 'private';
      say.placeholder = PLACEHOLDER[m];
      if (m === 'private') refreshRecipients();
      if (focus) say.focus();
    }
    $$('#modes .mode').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));

    // privado: qualquer um conectado, menos você
    function refreshRecipients() {
      const sel = $('#to');
      const prev = sel.value;
      const online = o.online();
      const me = o.myId();
      const list = online ? o.players().filter((p) => p.id && p.id !== me && !p.pending) : [];
      sel.innerHTML = list.length
        ? list.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.player && p.player !== p.name ? ` [${esc(p.player)}]` : ''}</option>`).join('')
        : `<option value="">${online ? 'Ninguém conectado' : 'Mesa fechada'}</option>`;
      sel.disabled = !list.length;
      if (list.some((p) => p.id === prev)) sel.value = prev;
    }

    /* imagem anexada */
    async function attachFile(file) {
      if (!file) return;
      try {
        attached = await HidroChat.shrinkImage(file);
        $('#attach-img').src = attached;
        $('#attach-size').textContent = `${Math.round((attached.length * 0.75) / 1024)} KB · ${file.name || 'colada'}`;
        $('#attach').hidden = false;
        say.focus();
      } catch (e) { o.note(String(e.message || e)); }
    }
    function clearAttach() { attached = null; $('#attach').hidden = true; $('#attach-img').removeAttribute('src'); $('#img-file').value = ''; }
    $('#img-btn').onclick = () => $('#img-file').click();
    $('#img-file').onchange = (e) => attachFile(e.target.files[0]);
    $('#attach-x').onclick = clearAttach;
    say.addEventListener('paste', (e) => {
      const item = [...((e.clipboardData || {}).items || [])].find((it) => it.type.startsWith('image/'));
      if (item) { e.preventDefault(); attachFile(item.getAsFile()); }
    });
    const field = $('#field');
    field.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); field.classList.add('dragover'); } });
    field.addEventListener('dragleave', (e) => { if (!field.contains(e.relatedTarget)) field.classList.remove('dragover'); });
    field.addEventListener('drop', (e) => { e.preventDefault(); field.classList.remove('dragover'); attachFile(e.dataTransfer.files[0]); });

    /* ferramentas de texto */
    $$('.toolbar [data-wrap]').forEach((b) => { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => HidroChat.wrap(say, b.dataset.wrap); });
    function grow() { say.style.height = '40px'; say.style.height = Math.min(140, say.scrollHeight) + 'px'; }
    say.addEventListener('input', grow);
    $('#roll-btn').onclick = () => {
      if (!/^\/r\b/i.test(say.value)) say.value = '/r ' + say.value.replace(/^\s+/, '');
      say.focus(); say.setSelectionRange(say.value.length, say.value.length); grow();
    };

    // Aberta: o servidor rola e entrega a quem deve ver. Fechada (só o mestre): fica só aqui.
    // meta (opcional): { as: id do personagem, ref: código para achar o resultado, speaker: { from, color, portrait } (mesa fechada) }
    function post(text, image, force, meta) {
      meta = meta || {};
      text = String(text || '').trim();
      if (!text && !image) return false;
      const mode = force === 'gm' || force === 'public' ? force : current; // rolagens da ficha escolhem o modo
      if (mode === 'private' && !$('#to').value) { o.note('Escolha para quem é a mensagem privada'); return false; }
      if (o.online()) { o.emit({ text, image: image || undefined, mode, to: mode === 'private' ? $('#to').value : undefined, as: meta.as, ref: meta.ref, kind: meta.kind }); return true; }
      if (o.allowLocal === false) { o.note('Aguarde a reconexão para enviar a mensagem.'); return false; }
      const base = { ...o.local(), mode: mode === 'gm' ? 'gm' : 'public', at: Date.now() };
      if (meta.speaker) Object.assign(base, meta.speaker, { as: meta.as, player: 'Mestre' });
      if (meta.ref) base.ref = meta.ref;
      if (meta.kind) base.kind = meta.kind;
      const cmd = image ? null : HidroDice.parseCommand(text);
      if (cmd) {
        const r = HidroDice.roll(cmd.formula);
        if (!r) { add({ system: true, text: `Não entendi a rolagem "${cmd.formula}". Exemplo: /r 1d20+5` }); return false; }
        add({ ...base, roll: { ...r, label: cmd.label } });
      } else add({ ...base, text, image });
      return true;
    }
    function send() { if (post(say.value, attached)) { say.value = ''; clearAttach(); grow(); } }
    $('#send').onclick = send;
    say.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'i')) { e.preventDefault(); HidroChat.wrap(say, e.key === 'b' ? '**' : '*'); }
    });

    setMode('public', false);
    return { add, post, setMode, refreshRecipients, scrollEnd, clearUnread, get mode() { return current; } };
  }

  // item da lista de jogadores: ● Personagem [Jogador]
  function playerItem(p, meId) {
    const sub = p.role === 'Mestre' ? 'mestre' : p.pending ? 'escolhendo…' : p.role === 'Espectador' ? 'espectador' : '';
    const pl = p.player && p.player !== p.name ? ` <i class="pl">[${esc(p.player)}]</i>` : '';
    return `<li${p.id && p.id === meId ? ' class="me"' : ''}><span class="orb" style="--c:${esc(p.color || '#888')}"></span><span class="nm">${esc(p.name)}${pl}</span><small>${sub}</small></li>`;
  }

  window.HidroChatUI = { create, rollHTML, playerItem };
})();
