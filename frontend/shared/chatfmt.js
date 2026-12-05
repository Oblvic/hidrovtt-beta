// Formatação simples do chat (usada pela mesa do mestre e pela página do jogador).
//   **negrito**   *itálico*   ~~riscado~~   `código`   ||spoiler||
// O texto é escapado antes; só essas marcas viram HTML.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function format(text) {
    const codes = [];
    let s = esc(text).replace(/`([^`\n]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
    s = s
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
      .replace(/\|\|([^|\n]+)\|\|/g, '<span class="spoiler" title="Clique para ver">$1</span>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
  }

  // Envolve a seleção do campo com uma marca (ou tira, se já estiver marcada)
  function wrap(field, mark) {
    const { selectionStart: a, selectionEnd: b, value: v } = field;
    const sel = v.slice(a, b);
    const before = v.slice(a - mark.length, a), after = v.slice(b, b + mark.length);
    if (before === mark && after === mark) {
      field.value = v.slice(0, a - mark.length) + sel + v.slice(b + mark.length);
      field.setSelectionRange(a - mark.length, b - mark.length);
    } else {
      field.value = v.slice(0, a) + mark + sel + mark + v.slice(b);
      field.setSelectionRange(a + mark.length, b + mark.length);
    }
    field.focus();
    field.dispatchEvent(new Event('input'));
  }

  // Reduz a imagem (lado maior até 1280px) para não pesar no chat
  function shrinkImage(file, max = 1280) {
    return new Promise((resolve, reject) => {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return reject(new Error('Use uma imagem PNG, JPG, WEBP ou GIF.'));
      if (file.type === 'image/gif' && file.size < 2.2e6) { // GIF pequeno vai como está (mantém a animação)
        const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const out = c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85);
        resolve(out.length > 3e6 ? c.toDataURL('image/jpeg', 0.75) : out);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não consegui abrir essa imagem.')); };
      img.src = url;
    });
  }

  window.HidroChat = { format, wrap, shrinkImage, esc };
})();
