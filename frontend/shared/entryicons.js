// Ícones de itens e habilidades (catálogo e fichas). O campo `icon` guarda a chave de um ícone daqui
// ou "img:arquivo.png" para usar uma imagem da campanha.
(function (root) {
  const P = {
    espada: '<path d="M14.5 4H20v5.5L9 20.5 3.5 15z"/><path d="M5 13l6 6M3 21l3-3"/>',
    machado: '<path d="M14 3l7 7-4 1-4-4z"/><path d="M13 7L4 16l4 4 9-9"/>',
    arco: '<path d="M5 3c8 2 14 8 16 16"/><path d="M5 3l16 16M14 4h6v6"/>',
    adaga: '<path d="M18 3l3 3-9 9-3-3z"/><path d="M8 13l3 3M4 20l4-4"/>',
    cajado: '<path d="M6 21L17 7"/><circle cx="18.5" cy="5.5" r="2.5"/>',
    escudo: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    armadura: '<path d="M8 3h8l3 4-2 3v11H7V10L5 7z"/><path d="M8 3c0 2 2 3 4 3s4-1 4-3"/>',
    elmo: '<path d="M4 15a8 8 0 0 1 16 0v4H4z"/><path d="M12 7v8M8 15h8"/>',
    pocao: '<path d="M9 3h6M10 3v5l-5 8a3 3 0 0 0 3 5h8a3 3 0 0 0 3-5l-5-8V3"/><path d="M7 15h10"/>',
    pergaminho: '<path d="M7 4h11v14a3 3 0 0 1-3 3H6a3 3 0 0 1 0-6h9"/><path d="M7 4a3 3 0 0 0-3 3v1h3"/>',
    livro: '<path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6M20 4v14h-6"/>',
    anel: '<circle cx="12" cy="14" r="6"/><path d="M9 5l3-2 3 2-3 3z"/>',
    gema: '<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18M9 4l3 16 3-16"/>',
    moeda: '<circle cx="12" cy="12" r="8"/><path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/>',
    bolsa: '<path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    chave: '<circle cx="7.5" cy="15.5" r="4"/><path d="M10.5 12.5L20 3M16 7l3 3M14 9l2 2"/>',
    tocha: '<path d="M10 12h4l-1 9h-2z"/><path d="M12 3c3 3 3 5 2 7h-4c-1-2-1-4 2-7z"/>',
    comida: '<path d="M4 13h16a8 8 0 0 1-16 0z"/><path d="M8 9c0-2 2-2 2-4M13 9c0-2 2-2 2-4"/>',
    ferramenta: '<path d="M14 6a4 4 0 0 0 5 5l-9 9-3-3 9-9z"/><path d="M14 6l4-3 3 3-3 4"/>',
    corda: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>',
    fogo: '<path d="M12 3c4 4 6 7 6 11a6 6 0 0 1-12 0c0-3 2-5 3-6 0 3 1 4 3 4 0-3-1-6 0-9z"/>',
    gelo: '<path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10"/><path d="M9 4l3 2 3-2M9 20l3-2 3 2"/>',
    raio: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    cura: '<path d="M12 21C5 15 3 12 3 8.5A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 9 2.5C21 12 19 15 12 21z"/><path d="M12 10v6M9 13h6"/>',
    estrela: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    olho: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    caveira: '<path d="M5 11a7 7 0 0 1 14 0v3l-2 1v4H7v-4l-2-1z"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><path d="M10 19v-2M14 19v-2"/>',
    punho: '<path d="M7 10V7a1.5 1.5 0 0 1 3 0v3M10 9V6a1.5 1.5 0 0 1 3 0v3M13 9V7a1.5 1.5 0 0 1 3 0v4"/><path d="M7 10a2 2 0 0 0-2 2v2a7 7 0 0 0 7 7h1a5 5 0 0 0 5-5v-5"/>',
    asa: '<path d="M3 18c6 0 10-4 12-10 2 3 3 6 6 7-3 3-9 4-18 3z"/>',
    musica: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    escudo2: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/>',
    ponto: '<circle cx="12" cy="12" r="4"/>',
  };
  const NAMES = {
    espada: 'Espada', machado: 'Machado', arco: 'Arco', adaga: 'Adaga', cajado: 'Cajado', escudo: 'Escudo', armadura: 'Armadura', elmo: 'Elmo',
    pocao: 'Poção', pergaminho: 'Pergaminho', livro: 'Livro', anel: 'Anel', gema: 'Gema', moeda: 'Moeda', bolsa: 'Bolsa', chave: 'Chave',
    tocha: 'Tocha', comida: 'Comida', ferramenta: 'Ferramenta', corda: 'Corda', fogo: 'Fogo', gelo: 'Gelo', raio: 'Raio', cura: 'Cura',
    estrela: 'Estrela', olho: 'Olho', caveira: 'Caveira', punho: 'Punho', asa: 'Asa', musica: 'Música', escudo2: 'Proteção', ponto: 'Genérico',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${P[k] || P.ponto}</svg>`;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // ícone pronto para pôr na página; sem ícone escolhido: um padrão por tipo
  function html(icon, kind, assetUrl) {
    if (typeof icon === 'string' && icon.startsWith('img:') && assetUrl) return `<img src="${esc(assetUrl(icon.slice(4)))}" alt="" draggable="false" />`;
    return svg(P[icon] ? icon : kind === 'ability' ? 'estrela' : 'bolsa');
  }
  const valid = (icon) => typeof icon === 'string' && (icon === '' || !!P[icon] || /^img:[^\\/]{1,120}$/.test(icon));
  // rolagem de um item/habilidade: dados + modificador do atributo + bônus
  function rollSpec(e) {
    if (!e || !String(e.dice || '').trim()) return '';
    const parts = [];
    if (e.attr) parts.push('mod_' + e.attr);
    if (Number(e.mod)) parts.push(String(Math.round(Number(e.mod))));
    return String(e.dice).replace(/\s+/g, '') + (parts.length ? `+{${parts.join('+')}}` : '');
  }
  const api = { KEYS: Object.keys(P), NAMES, svg, html, valid, rollSpec };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroEntryIcons = api;
})(typeof window !== 'undefined' ? window : globalThis);
