// Lista Padrão do HidroVTT (filtro "Padrão" das listas): NÃO vem escrita no código. O mestre baixa da
// Open5e (shared/open5eapi.js) e/ou carrega os arquivos do dnd-data que tem no computador (shared/dnddata.js);
// fica guardada no computador (storage.saveBaseSource). Aqui só ficam a lista carregada e a junção com o
// que o mestre criou (Custom). Entradas padrão têm builtin: true, id "srd-…", fonte e book (livro).
(function (root) {
  const KINDS = ['item', 'ability', 'race', 'background', 'class', 'language', 'proficiency', 'origin'];
  let BASE = Object.fromEntries(KINDS.map((k) => [k, []]));
  let META = { sources: {} };
  // recebe o que o storage guardou ({ sources: { open5e: { label, fetchedAt, count } }, lists: { item: [...], … } })
  function set(data) {
    const lists = (data && data.lists) || {};
    BASE = Object.fromEntries(KINDS.map((k) => [k, (lists[k] || []).map((e) => Object.freeze({ ...e, builtin: true, shared: true }))]));
    META = { sources: (data && data.sources) || {} };
  }
  // livros de uma lista, agrupados por fonte: [{ fonte, label, books: [{ name, n }] }]
  function books(kind) {
    const by = {};
    for (const e of BASE[kind] || []) { const f = (by[e.fonte || 'legado'] = by[e.fonte || 'legado'] || {}); f[e.book || '—'] = (f[e.book || '—'] || 0) + 1; }
    return Object.entries(by).map(([fonte, b]) => ({ fonte, label: (META.sources[fonte] && META.sources[fonte].label) || fonte, books: Object.entries(b).map(([name, n]) => ({ name, n })).sort((x, y) => x.name.localeCompare(y.name)) }));
  }
  const isBase = (id) => typeof id === 'string' && id.startsWith('srd-');
  // lista do mestre (Custom) + a padrão; a do mestre vem primeiro e esconde a padrão de mesmo nome
  function merge(kind, custom, base) {
    const mine = custom || [];
    const names = new Set(mine.map((e) => String(e.name).toLocaleLowerCase('pt-BR')));
    const std = base ? ((base.lists || base)[kind] || []).map((e) => ({ ...e, builtin: true, shared: true })) : BASE[kind] || [];
    return mine.concat(std.filter((e) => !names.has(String(e.name).toLocaleLowerCase('pt-BR'))));
  }
  const api = { KINDS, set, merge, isBase, books, get BASE() { return BASE; }, get META() { return META; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroCatalogBase = api;
})(typeof window !== 'undefined' ? window : globalThis);
