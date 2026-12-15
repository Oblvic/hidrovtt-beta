// Lista Padrão vinda da Open5e API (https://api.open5e.com/v2), em inglês.
// Junta todos os livros abertos que ela oferece: SRD 5.1 (2014), SRD 5.2 (2024), Kobold Press
// (Tome of Heroes, Deep Magic, Vault of Magic…), Advanced 5th Edition, Tal'Dorei e outros.
// baixar(fetch, aoProgresso) busca tudo e converte para o formato das listas do HidroVTT;
// cada entrada guarda o livro de onde veio (book) para a lista poder filtrar e mostrar.
// O app baixa uma vez (botão "Baixar da Open5e") e guarda no computador; depois funciona sem internet.
(function (root) {
  const API = 'https://api.open5e.com';
  const BASE = API + '/v2';

  // nomes curtos dos livros (chave do documento na Open5e → como aparece na lista)
  const BOOKS = {
    'srd-2014': 'SRD 5.1 (2014)', 'srd-2024': 'SRD 5.2 (2024)',
    'a5e-ag': "A5E · Adventurer's Guide", 'a5e-ddg': "A5E · Dungeon Delver's Guide", 'a5e-gpg': 'A5E · Gate Pass Gazette', 'a5e-mm': 'A5E · Monstrous Menagerie',
    toh: 'Tome of Heroes', deepm: 'Deep Magic', deepmx: 'Deep Magic Extended', vom: 'Vault of Magic', kp: 'Kobold Press', wz: 'Warlock Zine',
    bfrd: 'Black Flag SRD', ccdx: 'Creature Codex', tob: 'Tome of Beasts', 'tob-2023': 'Tome of Beasts (2023)', tob2: 'Tome of Beasts 2', tob3: 'Tome of Beasts 3',
    tdcs: "Tal'Dorei", open5e: 'Open5e', 'open5e-2024': 'Open5e (2024)', core: 'Open5e', 'spells-that-dont-suck': "Spells That Don't Suck",
  };
  const book = (doc) => (doc ? BOOKS[doc.key] || doc.display_name || doc.name || doc.key : '');

  const num = (v) => (v == null || v === '' ? NaN : Number(v));
  const ftToM = (ft) => String(Math.round(num(ft) * 0.3 * 10) / 10).replace('.', ',');
  const kg = (w, unit) => { const n = num(w); if (!n) return ''; const k = /kg/i.test(unit || '') ? n : n * 0.45; return `${String(Math.round(k * 100) / 100).replace('.', ',')} kg`; };
  // preço em PO → maior moeda inteira (0.1 PO = 1 PP, 0.01 PO = 1 PC)
  function price(c) {
    const n = num(c); if (!n) return '';
    if (n >= 1 && Number.isInteger(Math.round(n * 100) / 100)) return `${Math.round(n)} PO`;
    if (Math.round(n * 100) % 10 === 0) return `${Math.round(n * 10)} PP`;
    return `${Math.round(n * 100)} PC`;
  }
  // "120 feet" / "60 ft" / "30-foot cone" → metros, o resto fica como veio
  const metersIn = (s) => String(s || '').replace(/(\d+(?:\.\d+)?)[ -]?(?:feet|foot|ft\.?)(?![a-z])/gi, (_, n) => `${ftToM(n)} m`);
  const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const firstSentence = (s) => { s = String(s || '').replace(/[*_#|]/g, '').replace(/\s+/g, ' ').trim(); const m = /^(.{20,}?[.!?])\s/.exec(s); return m ? m[1] : s; };
  const para = (title, text) => (text ? (title ? `**${title}.** ${String(text).trim()}` : String(text).trim()) : '');
  const join = (parts, sep = '\n\n') => parts.filter(Boolean).join(sep);
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  const DMG = { acid: 'ácido', bludgeoning: 'concussão', cold: 'frio', fire: 'fogo', force: 'força', lightning: 'elétrico', necrotic: 'necrótico', piercing: 'perfurante', poison: 'veneno', psychic: 'psíquico', radiant: 'radiante', slashing: 'cortante', thunder: 'trovejante' };
  const dmgName = (d) => (d ? DMG[String(d.key || d.name || d).toLowerCase()] || String(d.name || d).toLowerCase() : '');
  const PROP = { ammunition: 'munição', finesse: 'acuidade', heavy: 'pesada', light: 'leve', loading: 'recarga', reach: 'alcance', special: 'especial', thrown: 'arremesso', 'two-handed': 'duas mãos', versatile: 'versátil', monk: 'monge', range: 'distância', improvised: 'improvisada', silvered: 'prateada', lance: 'lança', net: 'rede' };
  const SCHOOL = { abjuration: 'abjuração', conjuration: 'conjuração', divination: 'adivinhação', enchantment: 'encantamento', evocation: 'evocação', illusion: 'ilusão', necromancy: 'necromancia', transmutation: 'transmutação' };
  const CAT = {
    'adventuring-gear': 'Equipamento', weapon: 'Arma', armor: 'Armadura', shield: 'Escudo', tools: 'Ferramenta', 'trade-good': 'Mercadoria', poison: 'Veneno',
    'waterborne-vehicle': 'Veículo aquático', 'land-vehicle': 'Veículo', ammunition: 'Munição', wand: 'Varinha', rod: 'Bastão', ring: 'Anel', staff: 'Cajado',
    potion: 'Poção', scroll: 'Pergaminho', 'wondrous-item': 'Item maravilhoso', 'equipment-pack': 'Pacote', 'spellcasting-focus': 'Foco de conjuração',
    'gaming-set': 'Jogo', 'musical-instrument': 'Instrumento', 'mount': 'Montaria', 'tack-and-harness': 'Arreio', food: 'Comida', drink: 'Bebida',
  };
  const RARITY = { common: 'comum', uncommon: 'incomum', rare: 'raro', 'very-rare': 'muito raro', legendary: 'lendário', artifact: 'artefato' };
  const CAST = { action: '1 ação', 'bonus-action': '1 ação bônus', reaction: '1 reação', turn: '1 turno', round: '1 rodada', '1minute': '1 minuto', '5minutes': '5 minutos', '10minutes': '10 minutos', '1hour': '1 hora', '4hours': '4 horas', '7hours': '7 horas', '8hours': '8 horas', '9hours': '9 horas', '12hours': '12 horas', '24hours': '24 horas', '1week': '1 semana' };
  const ABIL = { strength: 'For', dexterity: 'Des', constitution: 'Con', intelligence: 'Int', wisdom: 'Sab', charisma: 'Car', str: 'For', dex: 'Des', con: 'Con', int: 'Int', wis: 'Sab', cha: 'Car' };
  const ABIL_FULL = { Strength: 'For', Dexterity: 'Des', Constitution: 'Con', Intelligence: 'Int', Wisdom: 'Sab', Charisma: 'Car' };
  // "Your Constitution score increases by 2" → "Con +2"
  const asiText = (s) => { const out = []; String(s || '').replace(/(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) score (?:increases|increase) by (\d)/g, (_, a, n) => out.push(`${ABIL_FULL[a]} +${n}`)); if (/each increase by 1/i.test(s)) out.push('todos +1'); return out.join(', '); };
  // durações comuns em português
  const DUR = [[/^instantaneous( or special)?$/i, 'instantânea'], [/^until dispelled( or triggered)?$/i, 'até ser dissipada'], [/^special$/i, 'especial'], [/^permanent$/i, 'permanente']];
  function duration(d) {
    d = String(d || '').trim(); for (const [re, t] of DUR) if (re.test(d)) return t;
    return d.replace(/^up to /i, 'até ').replace(/concentration \+ /i, '').replace(/\b(\d+) (round|minute|hour|day|turn|week|year)s?\b/gi, (_, n, u) => `${n} ${{ round: 'rodada', minute: 'minuto', hour: 'hora', day: 'dia', turn: 'turno', week: 'semana', year: 'ano' }[u.toLowerCase()]}${n === '1' ? '' : 's'}`).replace(/ or /g, ' ou ').replace(/until expended/i, 'até gastar');
  }
  const abil = (s) => ABIL[String(s || '').toLowerCase()] || cap(String(s || ''));
  const dice = (s) => { const m = /\d*d\d+(?:\s*[+-]\s*\d+)?/i.exec(String(s || '')); return m ? m[0].replace(/\s+/g, '').toLowerCase() : ''; };

  function weaponIcon(name) {
    const n = name.toLowerCase();
    if (/bow|crossbow|sling|blowgun|dart|firearm|pistol|musket/.test(n)) return 'arco';
    if (/axe|halberd|glaive|sickle|scythe/.test(n)) return 'machado';
    if (/dagger|javelin|spear|trident|pike|lance|knife/.test(n)) return 'adaga';
    if (/club|mace|hammer|maul|flail|morningstar|staff|greatclub/.test(n)) return 'cajado';
    return 'espada';
  }
  function gearIcon(name, cat) {
    const n = name.toLowerCase();
    if (cat === 'potion' || /potion|vial|flask|oil|acid|antitoxin|holy water|elixir|philter/.test(n)) return 'pocao';
    if (cat === 'scroll' || /scroll|parchment/.test(n)) return 'pergaminho';
    if (/book|tome|manual|libram/.test(n)) return 'livro';
    if (/instrument|lute|flute|drum|horn|lyre|bagpipes|viol|pan flute|shawm|dulcimer/.test(n)) return 'musica';
    if (/helm|hat|circlet|crown/.test(n)) return 'elmo';
    if (/coin|gold|silver|copper|platinum/.test(n)) return 'moeda';
    if (cat === 'ring' || /\bring\b/.test(n)) return 'anel';
    if (cat === 'staff' || cat === 'wand' || cat === 'rod') return 'cajado';
    if (/rope|chain/.test(n)) return 'corda';
    if (/torch|lamp|lantern|candle|tinderbox/.test(n)) return 'tocha';
    if (/ration|food|bread|meat|wine|ale/.test(n)) return 'comida';
    if (/holy symbol|amulet|emblem|reliquary|talisman|periapt|medallion|necklace/.test(n)) return 'estrela';
    if (cat === 'tools' || /kit|tools|supplies|utensils/.test(n)) return 'ferramenta';
    if (/key|lock/.test(n)) return 'chave';
    if (/gem|crystal|orb|stone/.test(n)) return 'gema';
    return 'bolsa';
  }

  // itens e itens mágicos (o alcance das armas vem da lista de armas: ranges)
  function item(e, ranges) {
    const cat = (e.category && e.category.key) || '';
    const w = e.weapon, a = e.armor, magic = !!e.rarity;
    const out = { name: e.name, tag: CAT[cat] || (e.category && e.category.name) || 'Equipamento', details: '', desc: String(e.desc || '').trim(), icon: gearIcon(e.name, cat), dice: '', attr: '', range: '', weight: kg(e.weight, e.weight_unit), value: price(e.cost) };
    const bits = [];
    if (w) {
      const props = (w.properties || []).map((p) => { const k = String((p.property && p.property.name) || '').toLowerCase(); return (PROP[k] || k) + (p.detail ? ` (${metersIn(String(p.detail).replace(/range (\d+)\/(\d+)/i, (_, a, b) => `${ftToM(a)}/${ftToM(b)} m`))})` : ''); }).filter(Boolean);
      const rg = ranges[w.key] || {};
      const ranged = rg.range > 0 && !props.some((p) => /^arremesso/.test(p));
      out.tag = w.is_improvised ? 'Arma improvisada' : w.is_simple ? 'Arma simples' : 'Arma marcial';
      out.dice = dice(w.damage_dice);
      out.attr = ranged || props.some((p) => /^acuidade/.test(p)) ? 'des' : 'for';
      if (rg.range > 0) out.range = rg.long_range > 0 ? `${ftToM(rg.range)}/${ftToM(rg.long_range)} m` : `${ftToM(rg.range)} m`;
      out.icon = weaponIcon(w.name || e.name);
      bits.push(cap(dmgName(w.damage_type)), props.join(', '));
    }
    if (a) {
      const ac = String(a.category || (a.ac_cap_dexmod ? 'medium' : a.ac_add_dexmod ? 'light' : 'heavy')).toLowerCase();
      out.tag = /shield/i.test(a.category || a.name || '') || cat === 'shield' ? 'Escudo' : `Armadura ${{ light: 'leve', medium: 'média', heavy: 'pesada' }[ac] || ''}`.trim();
      out.icon = out.tag === 'Escudo' ? 'escudo' : 'armadura';
      bits.push(`CA ${String(a.ac_display || a.ac_base).replace('Dex modifier', 'Des').replace(/\(max (\d+)\)/, '(máx. $1)')}`, a.strength_score_required ? `For ${a.strength_score_required}` : '', a.grants_stealth_disadvantage ? 'desvantagem em Furtividade' : '');
    }
    if (magic) {
      if (!w && !a) out.tag = CAT[cat] || 'Item mágico';
      bits.unshift(cap(RARITY[e.rarity.key] || String(e.rarity.name || '').toLowerCase()));
      if (e.requires_attunement) bits.push('sintonização' + (e.attunement_detail ? ` (${e.attunement_detail})` : ''));
      if (!out.dice) out.dice = '';
    }
    if (cat === 'potion' || cat === 'poison' || cat === 'ammunition' || cat === 'scroll') out.consumable = true;
    if (!out.dice && !w) { const d = /\b(\d+d\d+(?:\s*\+\s*\d+)?)\b[^.]{0,40}\b(hit points|damage)/i.exec(out.desc); if (d) out.dice = dice(d[1]); }
    out.details = cut(bits.filter(Boolean).join(' · ') || firstSentence(out.desc), 160);
    out.magic = magic;
    out.meta = { rarity: magic ? ({ common: 1, uncommon: 2, rare: 3, 'very-rare': 4, 'very rare': 4, legendary: 5, artifact: 6 })[e.rarity.key] || 0 : 0, attune: !!e.requires_attunement, magic };
    return out;
  }

  function spellIcon(s, school) {
    const t = (s.damage_types || []).map((d) => String(d).toLowerCase());
    if (/cure|heal|restor|revivify|resurrect/i.test(s.name)) return 'cura';
    if (t.includes('fire')) return 'fogo';
    if (t.includes('cold')) return 'gelo';
    if (t.includes('lightning') || t.includes('thunder')) return 'raio';
    if (school === 'necromancy') return 'caveira';
    if (school === 'divination') return 'olho';
    if (school === 'abjuration') return 'escudo2';
    return 'estrela';
  }
  // magia → Habilidade
  function spell(s) {
    const comp = [s.verbal && 'V', s.somatic && 'S', s.material && 'M'].filter(Boolean).join(', ');
    const lvl = Number(s.level) || 0;
    const schoolKey = String((s.school && (s.school.key || s.school.name)) || '').toLowerCase();
    const range = s.range_text || (s.range ? `${s.range} feet` : '');
    const det = [cap(SCHOOL[schoolKey] || schoolKey), comp, s.duration ? duration(s.duration) : '', s.concentration ? 'concentração' : '', s.ritual ? 'ritual' : '',
      s.saving_throw_ability ? `resistência de ${abil(s.saving_throw_ability)}` : s.attack_roll ? 'ataque mágico' : '', (s.damage_types || []).map(dmgName).join('/')].filter(Boolean);
    const classes = (s.classes || []).map((c) => c.name).filter(Boolean);
    return {
      name: s.name, tag: lvl === 0 ? 'Truque' : `Magia nível ${lvl}`,
      meta: { level: lvl, school: cap(SCHOOL[schoolKey] || schoolKey), classes, conc: !!s.concentration, ritual: !!s.ritual },
      details: cut(det.join(' · '), 160),
      desc: join([
        s.material && s.material_specified ? para('Material', s.material_specified) : '',
        String(s.desc || '').trim(),
        s.higher_level ? para('Em níveis maiores', s.higher_level) : '',
        classes.length ? para('Classes', classes.join(', ')) : '',
      ]),
      icon: spellIcon(s, schoolKey), dice: dice(s.damage_roll), attr: '', range: cut(metersIn(range === 'Self' ? 'Pessoal' : range === 'Touch' ? 'Toque' : range), 30),
      cost: s.reaction_condition ? '1 reação' : CAST[s.casting_time] || cut(String(s.casting_time || ''), 30),
    };
  }

  // espécie (raça) e sub-raça
  function species(r) {
    const traits = r.traits || [];
    const find = (re) => traits.find((t) => re.test(t.name || ''));
    const asi = find(/ability score/i), spd = find(/^speed$/i) || traits.find((t) => t.type === 'SPEED'), size = find(/^size$/i) || traits.find((t) => t.type === 'SIZE');
    const speedM = spd && /(\d+)\s*(feet|ft)/i.exec(spd.desc || '');
    const sizeName = size && /\b(Tiny|Small|Medium|Large)\b/.exec(size.desc || '');
    const other = traits.filter((t) => t !== asi && t !== spd && t !== size && !/^(age|alignment|languages?)$/i.test(t.name)).map((t) => t.name);
    return {
      name: r.name,
      tag: r.subspecies_of ? cut(`Sub-raça de ${r.subspecies_of.name}`, 30) : sizeName ? { Tiny: 'Minúscula', Small: 'Pequena', Medium: 'Média', Large: 'Grande' }[sizeName[1]] : '',
      details: cut([asi ? asiText(asi.desc) || cut(asi.desc, 50) : '', speedM ? `${ftToM(speedM[1])} m` : '', other.join(', ')].filter(Boolean).join(' · '), 160),
      desc: join([String(r.desc || '').trim(), ...traits.map((t) => para(t.name, t.desc))]),
      icon: '',
      meta: { sub: !!r.subspecies_of, parent: r.subspecies_of ? r.subspecies_of.name : '' },
    };
  }

  // classe e subclasse (a subclasse herda o dado de vida da classe)
  function klass(c, hitDice) {
    const hd = String(c.hit_dice || (c.subclass_of && hitDice[c.subclass_of.key]) || '').toLowerCase();
    const lvl = (f) => Math.min(...(f.gained_at || []).map((g) => g.level).filter((n) => n > 0).concat([99]));
    const feats = (c.features || []).filter((f) => f.name && f.feature_type !== 'PROFICIENCY_BONUS' && !/^(spell slots|cantrips known|spells known)/i.test(f.name)).sort((a, b) => lvl(a) - lvl(b));
    const CT = { FULL: 'conjurador completo', HALF: 'meio-conjurador', PACT: 'magia de pacto', THIRD: 'um terço de conjurador' };
    const hp = c.hit_points || {};
    return {
      name: c.name,
      tag: c.subclass_of ? cut(`Subclasse de ${c.subclass_of.name}`, 30) : 'Classe',
      details: cut([hd ? `Dado de vida ${hd}` : '', (c.saving_throws || []).length ? 'Resistências: ' + c.saving_throws.map((s) => abil(s.name)).join(', ') : '', CT[c.caster_type] || ''].filter(Boolean).join(' · '), 160),
      desc: join([
        String(c.desc || '').trim(),
        hp.hit_points_at_1st_level ? para('Pontos de vida no 1º nível', hp.hit_points_at_1st_level) : '',
        hp.hit_points_at_higher_levels ? para('Nos níveis seguintes', hp.hit_points_at_higher_levels) : '',
        ...feats.map((f) => para(`${lvl(f) < 99 ? `Nível ${lvl(f)} · ` : ''}${f.name}`, f.desc)),
      ]),
      hitDie: /^d\d+$/.test(hd) ? hd : '',
      meta: { sub: !!c.subclass_of, parent: c.subclass_of ? c.subclass_of.name : '', caster: { FULL: 'Completo', HALF: 'Meio', PACT: 'Pacto', THIRD: 'Um terço' }[c.caster_type] || '' },
    };
  }

  // antecedente
  function background(b) {
    const ben = b.benefits || [];
    const pick = (type) => ben.filter((x) => x.type === type).map((x) => cut(x.desc, 60)).join(', ');
    const BT = { ability_score: 'Atributos', skill_proficiency: 'Perícias', tool_proficiency: 'Ferramentas', language: 'Línguas', equipment: 'Equipamento', feat: 'Talento', feature: 'Característica', suggested_characteristics: 'Características sugeridas', adventures_and_advancement: 'Aventuras e avanço', connection_and_memento: 'Conexão e lembrança' };
    return {
      name: b.name, tag: '',
      details: cut([pick('skill_proficiency') && 'Perícias: ' + pick('skill_proficiency'), pick('tool_proficiency') && 'Ferramenta: ' + pick('tool_proficiency'), pick('feat') && 'Talento: ' + pick('feat')].filter(Boolean).join(' · '), 160),
      desc: join([String(b.desc || '').trim(), ...ben.map((x) => para(x.name || BT[x.type] || '', x.desc))]),
    };
  }

  // talento → Origem
  function feat(f) {
    const T = { general: 'Talento geral', origin: 'Talento de origem', 'fighting style': 'Estilo de luta', 'epic boon': 'Dádiva épica' };
    const ben = (f.benefits || []).map((x) => '- ' + String(x.desc || '').trim()).join('\n');
    return {
      name: f.name, tag: T[String(f.type || '').toLowerCase()] || 'Talento',
      details: cut(f.prerequisite ? `Pré-requisito: ${f.prerequisite}` : firstSentence(!f.desc || /following benefits?[.:]?$/i.test(f.desc.trim()) ? (f.benefits && f.benefits[0] && f.benefits[0].desc) || f.desc : f.desc), 160),
      desc: join([String(f.desc || '').trim(), ben], '\n\n'),
    };
  }

  const language = (l) => ({
    name: l.name, tag: l.is_secret ? 'Secreta' : l.is_exotic ? 'Exótica' : 'Comum',
    details: cut([String(l.desc || '').replace(/^Typical speakers (are|include) /i, 'Falada por ').replace(/\.$/, ''), l.script_language && typeof l.script_language === 'string' ? `escrita ${cap(l.script_language)}` : ''].filter(Boolean).join(' · '), 160),
    desc: String(l.desc || '').trim(),
  });

  // proficiências: categorias de armadura e arma, cada arma e cada ferramenta (a Open5e não tem uma lista própria)
  function proficiencies(items, weapons) {
    const out = [];
    const add = (name, tag, bk, desc) => out.push({ name: String(name).replace(/\s*\(\d+\s*[GSCgsc]P\)$/, ''), tag, details: { Armadura: 'Proficiência com armadura', Arma: 'Proficiência com arma', Ferramenta: 'Proficiência com ferramenta', Veículo: 'Proficiência com veículo' }[tag] || '', desc: desc || '', book: bk });
    const srd = 'SRD 5.1 (2014)';
    [['Light Armor', 'Armaduras leves'], ['Medium Armor', 'Armaduras médias'], ['Heavy Armor', 'Armaduras pesadas'], ['Shields', 'Escudos']].forEach(([n, d]) => add(n, 'Armadura', srd, d));
    [['Simple Weapons', 'Todas as armas simples'], ['Martial Weapons', 'Todas as armas marciais']].forEach(([n, d]) => add(n, 'Arma', srd, d));
    weapons.forEach((w) => { if (!w.is_improvised) add(w.name, 'Arma', book(w.document), w.is_simple ? 'Arma simples' : 'Arma marcial'); });
    items.forEach((i) => {
      const k = (i.category && i.category.key) || '';
      if (k === 'tools' || k === 'gaming-set' || k === 'musical-instrument' || /tools|supplies|kit|utensils/i.test(i.name) && k === 'tools') add(i.name, 'Ferramenta', book(i.document), String(i.desc || '').trim());
      if (/vehicle/.test(k)) add(i.name, 'Veículo', book(i.document));
    });
    return out;
  }

  // tipo do HidroVTT, caminho na API, quantos por página
  const LISTS = [
    ['item', 'items', 100, 'itens'],
    ['item', 'magicitems', 100, 'itens mágicos'],
    ['weapons', 'weapons', 100, 'armas'],
    ['ability', 'spells', 100, 'magias'],
    ['race', 'species', 50, 'raças'],
    ['class', 'classes', 10, 'classes'],
    ['background', 'backgrounds', 50, 'antecedentes'],
    ['origin', 'feats', 100, 'talentos'],
    ['language', 'languages', 100, 'línguas'],
  ];

  // baixa tudo (páginas seguindo "next", 4 listas ao mesmo tempo); aoProgresso({ etapa, feitos, total })
  async function baixar(fetchFn, aoProgresso) {
    const f = fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) throw new Error('Sem acesso à internet neste ambiente.');
    const get = async (url) => {
      for (let i = 0; i < 4; i++) {
        try { const r = await f(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); }
        catch (e) { if (i === 3) throw new Error(`Não consegui falar com a Open5e (${e.message}). Confira a internet e tente de novo.`); await new Promise((res) => setTimeout(res, 800 * (i + 1))); }
      }
    };
    const raw = {};
    let pages = 0, total = 0;
    const one = async ([, ep, limit, etapa]) => {
      let url = `${BASE}/${ep}/?limit=${limit}&format=json`;
      raw[ep] = [];
      let first = true;
      while (url) {
        const d = await get(url);
        if (!d || !Array.isArray(d.results)) throw new Error(`A Open5e respondeu algo inesperado em ${etapa}.`);
        if (first) { total += Math.max(1, Math.ceil((d.count || d.results.length) / limit)); first = false; }
        raw[ep].push(...d.results);
        pages++;
        if (aoProgresso) aoProgresso({ etapa, feitos: pages, total: Math.max(total, pages) });
        url = d.next ? String(d.next).replace(/^http:/, 'https:') : '';
        if (url && url.indexOf(API) !== 0) throw new Error('A Open5e mandou um endereço estranho; parei por segurança.');
      }
    };
    const queue = LISTS.slice();
    await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));

    const ranges = {};
    raw.weapons.forEach((w) => { ranges[w.key] = { range: num(w.range) || 0, long_range: num(w.long_range) || 0 }; });
    const hitDice = {};
    raw.classes.forEach((c) => { if (c.hit_dice) hitDice[c.key] = c.hit_dice; });
    const tag = (conv) => (e) => { const o = conv(e); return o && { ...o, api: e.key, book: book(e.document) }; };
    const sort = (l) => l.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name) || a.book.localeCompare(b.book));
    const lists = {
      item: sort([...raw.items.map(tag((e) => item(e, ranges))), ...raw.magicitems.map(tag((e) => item(e, ranges)))]),
      ability: sort(raw.spells.map(tag(spell))),
      race: sort(raw.species.map(tag(species))),
      class: sort(raw.classes.map(tag((c) => klass(c, hitDice)))),
      background: sort(raw.backgrounds.map(tag(background))),
      origin: sort(raw.feats.map(tag(feat))),
      language: sort(raw.languages.map(tag(language))),
      proficiency: sort(proficiencies(raw.items, raw.weapons).map((p, i) => ({ ...p, api: `prof-${p.tag}-${p.name}-${p.book}`.toLowerCase() }))).filter((p, i, a) => !i || p.name !== a[i - 1].name || p.tag !== a[i - 1].tag),
    };
    return { source: 'Open5e (api.open5e.com) · SRD 5.1, SRD 5.2 e livros abertos (OGL / CC-BY)', fetchedAt: new Date().toISOString(), lists };
  }

  const api = { baixar, convert: { item, spell, species, klass, background, feat, language, proficiencies }, BOOKS, API };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroOpen5e = api;
})(typeof window !== 'undefined' ? window : globalThis);
