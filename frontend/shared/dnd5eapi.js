// Fonte em português: D&D 5e API (https://www.dnd5eapi.co, docs.dnd5eapi.co), SRD 5.1, pedindo ?lang=pt-BR.
// A tradução deles cobre raças, línguas, o antecedente Acólito e o talento Imobilizador; o resto (itens,
// magias, classes) só existe em inglês e já vem da Open5e, então aqui só baixamos o que está traduzido.
// baixar(fetch, aoProgresso) → { fetchedAt, lists: { race, language, background, origin } }
(function (root) {
  const API = 'https://www.dnd5eapi.co';
  const BASE = API + '/api/2014';
  const LANG = 'pt-BR';
  const BOOK = 'SRD 5.1 (português)';

  const allText = (desc) => (Array.isArray(desc) ? desc.join('\n\n') : String(desc || '')).trim();
  const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const ABBR = { str: 'For', dex: 'Des', con: 'Con', int: 'Int', wis: 'Sab', cha: 'Car' };
  const meters = (v) => { const n = Number(v); if (!n) return ''; const m = n > 15 ? Math.round(n * 0.3 * 10) / 10 : n; return `${String(m).replace('.', ',')} m`; };
  const para = (title, text) => (text ? `**${title}.** ${String(text).trim()}` : '');

  function race(r) {
    const asi = (r.ability_bonuses || []).map((b) => `${ABBR[b.ability_score && b.ability_score.index] || (b.ability_score && b.ability_score.name)} +${b.bonus}`).join(', ');
    const traits = (r.traits || []).map((t) => t.name);
    return {
      name: r.name, tag: r.size || '',
      details: cut([asi, meters(r.speed), traits.join(', ')].filter(Boolean).join(' · '), 160),
      desc: [para('Aumento no valor de habilidade', asi), para('Deslocamento', meters(r.speed)), para('Tendência', r.alignment), para('Idade', r.age), para('Tamanho', r.size_description), para('Idiomas', r.language_desc), traits.length ? para('Traços', traits.join(', ')) : '', (r.subraces || []).length ? para('Sub-raças', r.subraces.map((s) => s.name).join(', ')) : ''].filter(Boolean).join('\n\n'),
      meta: { sub: false },
    };
  }
  const language = (l) => ({
    name: l.name, tag: l.type === 'Exotic' ? 'Exótica' : 'Comum',
    details: cut([(l.typical_speakers || []).length ? 'Falada por ' + l.typical_speakers.join(', ') : '', l.script ? `escrita ${l.script}` : ''].filter(Boolean).join(' · '), 160),
    desc: allText(l.desc),
  });
  function background(b) {
    const skills = (b.starting_proficiencies || []).map((p) => String(p.name).replace(/^Perícia:\s*|^Skill:\s*/, ''));
    const eq = (b.starting_equipment || []).map((x) => `${x.quantity > 1 ? x.quantity + '× ' : ''}${x.equipment && x.equipment.name}`);
    return {
      name: b.name, tag: '',
      details: cut([skills.length ? 'Perícias: ' + skills.join(', ') : '', b.feature ? 'Característica: ' + b.feature.name : ''].filter(Boolean).join(' · '), 160),
      desc: [skills.length ? para('Perícias', skills.join(', ')) : '', b.language_options ? para('Idiomas', `${b.language_options.choose} à sua escolha`) : '', eq.length ? para('Equipamento', eq.join(', ')) : '', b.feature ? para(b.feature.name, allText(b.feature.desc)) : ''].filter(Boolean).join('\n\n'),
    };
  }
  function feat(f) {
    const pre = (f.prerequisites || []).map((p) => (p.ability_score ? `${ABBR[p.ability_score.index] || p.ability_score.name} ${p.minimum_score}` : '')).filter(Boolean).join(', ');
    return { name: f.name, tag: 'Talento', details: cut(pre ? `Pré-requisito: ${pre}` : (f.desc || [])[0], 160), desc: allText(f.desc) };
  }

  const LISTS = [['race', 'races', race, 'raças'], ['language', 'languages', language, 'línguas'], ['background', 'backgrounds', background, 'antecedentes'], ['origin', 'feats', feat, 'talentos']];

  async function baixar(fetchFn, aoProgresso) {
    const f = fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) throw new Error('Sem acesso à internet neste ambiente.');
    const get = async (url) => {
      for (let i = 0; i < 3; i++) {
        try { const r = await f(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); }
        catch (e) { if (i === 2) throw new Error(`Não consegui falar com a D&D 5e API (${e.message}). Confira a internet e tente de novo.`); await new Promise((res) => setTimeout(res, 600 * (i + 1))); }
      }
    };
    const lists = {};
    let feitos = 0, total = 0;
    for (const [kind, ep, conv, etapa] of LISTS) {
      const idx = ((await get(`${BASE}/${ep}?lang=${LANG}`)) || {}).results || [];
      total += idx.length;
      const out = [];
      const queue = idx.slice();
      await Promise.all(Array.from({ length: Math.min(6, queue.length || 1) }, async () => {
        while (queue.length) {
          const it = queue.shift();
          if (!it || !/^[a-z0-9-]+$/.test(String(it.index || ''))) continue;
          const d = await get(`${BASE}/${ep}/${it.index}?lang=${LANG}`);
          const e = d && d.name ? conv(d) : null;
          if (e) out.push({ ...e, book: BOOK, api: `${ep}/${it.index}` });
          feitos++;
          if (aoProgresso) aoProgresso({ etapa, feitos, total });
        }
      }));
      lists[kind] = out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }
    return { source: 'D&D 5e API (dnd5eapi.co) · SRD 5.1 em português', fetchedAt: new Date().toISOString(), lists };
  }

  const api = { baixar, convert: { race, language, background, feat }, API, LANG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroDnd5eApi = api;
})(typeof window !== 'undefined' ? window : globalThis);
