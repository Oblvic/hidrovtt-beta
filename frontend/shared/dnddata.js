// Leitor da base "dnd-data" (https://github.com/nick-aschenbach/dnd-data), em inglês.
// O HidroVTT NÃO traz esse conteúdo: o mestre baixa a pasta do dnd-data no computador dele e usa
// "Carregar base de dados" na lista Padrão. Aqui só convertemos o formato dela para as listas do jogo.
// Arquivos lidos: items.json, spells.json, classes.json, species.json, backgrounds.json
// (cada entrada: { name, description, properties, publisher, book }).
(function (root) {
  const num = (v) => (v == null || v === '' ? NaN : Number(String(v).replace(',', '.')));
  const ftToM = (ft) => String(Math.round(num(ft) * 0.3 * 10) / 10).replace('.', ',');
  const kg = (lb) => { const n = /^\s*1\/2/.test(String(lb)) ? 0.5 : num(String(lb).replace(/\s*lb\.?/i, '')); return n ? `${String(Math.round(n * 0.45 * 100) / 100).replace('.', ',')} kg` : ''; };
  const metersIn = (s) => String(s || '').replace(/(\d+(?:\.\d+)?)[ -]?(?:feet|foot|ft\.?)(?![a-z])/gi, (_, n) => `${ftToM(n)} m`);
  const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const dice = (s) => { const m = /\d*d\d+(?:\s*[+-]\s*\d+)?/i.exec(String(s || '')); return m ? m[0].replace(/\s+/g, '').toLowerCase() : ''; };
  const json = (s) => { if (s && typeof s === 'object') return s; try { return JSON.parse(s); } catch { return null; } };
  // limpa o texto raspado: propaganda do Roll20, espaços antes de pontuação, caracteres invisíveis
  function clean(s) {
    return String(s || '')
      .replace(/These D&D 5E Free Basic Rules only contain[^]*?available on Roll20\.\s*(?:Check out the Player's Handbook[^!]*!\s*)?/i, '')
      .replace(/[\u2060\u00ad\u200b]/g, '').replace(/\s+([.,;:!?)])/g, '$1').replace(/\(\s+/g, '(').replace(/Rang e:/g, 'Range:')
      .replace(/\s+/g, ' ').trim();
  }

  const DMG = { acid: 'ácido', bludgeoning: 'concussão', cold: 'frio', fire: 'fogo', force: 'força', lightning: 'elétrico', necrotic: 'necrótico', piercing: 'perfurante', poison: 'veneno', psychic: 'psíquico', radiant: 'radiante', slashing: 'cortante', thunder: 'trovejante' };
  const dmg = (s) => String(s || '').split(/[,/]| or /).map((x) => DMG[x.trim().toLowerCase()] || x.trim().toLowerCase()).filter(Boolean).join('/');
  const PROP = { ammunition: 'munição', finesse: 'acuidade', heavy: 'pesada', light: 'leve', loading: 'recarga', reach: 'alcance', special: 'especial', thrown: 'arremesso', 'two-handed': 'duas mãos', versatile: 'versátil', 'stealth disadvantage': 'desvantagem em Furtividade', 'strength requirement': 'exige Força' };
  const props = (s) => String(s || '').split(/,\s*/).map((p) => { const k = p.trim().toLowerCase().replace(/\s*\(.*$/, ''); const x = /\((.*)\)/.exec(p); return k ? (PROP[k] || k) + (x ? ` (${metersIn(x[1])})` : '') : ''; }).filter(Boolean);
  const SCHOOL = { outra: 'outra', abjuration: 'abjuração', conjuration: 'conjuração', divination: 'adivinhação', enchantment: 'encantamento', evocation: 'evocação', illusion: 'ilusão', necromancy: 'necromancia', transmutation: 'transmutação' };
  const RARITY = { common: 'comum', uncommon: 'incomum', rare: 'raro', 'very rare': 'muito raro', legendary: 'lendário', artifact: 'artefato', varies: 'varia' };
  const ABIL = { strength: 'For', dexterity: 'Des', constitution: 'Con', intelligence: 'Int', wisdom: 'Sab', charisma: 'Car' };
  const abil = (s) => ABIL[String(s || '').toLowerCase()] || cap(String(s || ''));
  function castTime(s) {
    s = String(s || '').trim().toLowerCase();
    if (!s) return '';
    return s.replace(/^bonus action/, '1 ação bônus').replace(/^action/, '1 ação').replace(/^reaction.*/, '1 reação').replace(/^1 bonus action/, '1 ação bônus').replace(/^1 action/, '1 ação').replace(/^1 reaction.*/, '1 reação')
      .replace(/(\d+) (minute|hour|round)s?/, (_, n, u) => `${n} ${{ minute: 'minuto', hour: 'hora', round: 'rodada' }[u]}${n === '1' ? '' : 's'}`).slice(0, 30);
  }
  function duration(d) {
    d = String(d || '').trim();
    if (/^instantaneous/i.test(d)) return 'instantânea';
    return d.replace(/^concentration,?\s*/i, '').replace(/^up to /i, 'até ').replace(/until dispelled/i, 'até ser dissipada')
      .replace(/\b(\d+) (round|minute|hour|day|week)s?\b/gi, (_, n, u) => `${n} ${{ round: 'rodada', minute: 'minuto', hour: 'hora', day: 'dia', week: 'semana' }[u.toLowerCase()]}${n === '1' ? '' : 's'}`);
  }

  function weaponIcon(name, type) {
    const n = (name + ' ' + type).toLowerCase();
    if (/bow|crossbow|sling|blowgun|dart|pistol|musket|rifle|firearm/.test(n)) return 'arco';
    if (/axe|halberd|glaive|sickle|scythe/.test(n)) return 'machado';
    if (/dagger|javelin|spear|trident|pike|lance|knife/.test(n)) return 'adaga';
    if (/club|mace|hammer|maul|flail|morningstar|staff/.test(n)) return 'cajado';
    return 'espada';
  }
  function gearIcon(name, type) {
    const n = (name + ' ' + type).toLowerCase();
    if (/potion|vial|flask|elixir|philter|oil of/.test(n)) return 'pocao';
    if (/scroll|parchment/.test(n)) return 'pergaminho';
    if (/book|tome|manual|libram/.test(n)) return 'livro';
    if (/\bring\b/.test(n)) return 'anel';
    if (/staff|wand|rod/.test(n)) return 'cajado';
    if (/helm|hat|circlet|crown/.test(n)) return 'elmo';
    if (/amulet|holy symbol|talisman|periapt|necklace|medallion/.test(n)) return 'estrela';
    if (/instrument|lute|flute|drum|horn|lyre/.test(n)) return 'musica';
    if (/tools|supplies|kit\b/.test(n)) return 'ferramenta';
    if (/rope|chain/.test(n)) return 'corda';
    if (/torch|lamp|lantern|candle/.test(n)) return 'tocha';
    if (/ration|food/.test(n)) return 'comida';
    if (/gem|crystal|orb|stone/.test(n)) return 'gema';
    return 'bolsa';
  }

  const TYPE = { 'wondrous item': 'Item maravilhoso', 'adventuring gear': 'Equipamento', potion: 'Poção', ring: 'Anel', rod: 'Bastão', staff: 'Cajado', wand: 'Varinha', scroll: 'Pergaminho', tool: 'Ferramenta', tools: 'Ferramenta', "artisan's tools": 'Ferramenta', 'gaming set': 'Jogo', 'musical instrument': 'Instrumento', ammunition: 'Munição', mount: 'Montaria', vehicle: 'Veículo', 'trade good': 'Mercadoria', poison: 'Veneno', food: 'Comida', gem: 'Gema', 'spellcasting focus': 'Foco de conjuração', 'equipment pack': 'Pacote', treasure: 'Tesouro', 'firearm': 'Arma de fogo' };
  const tagOf = (type, name) => (/^potion of|^elixir/i.test(name) ? 'Poção' : /^spell scroll/i.test(name) ? 'Pergaminho' : TYPE[String(type).toLowerCase()] || cap(type) || 'Item');
  function item(e) {
    const p = e.properties || {};
    const desc = clean(e.description);
    const type = String(p['Item Type'] || '').trim();
    const lt = type.toLowerCase();
    const rar = String(p['Item Rarity'] || '').toLowerCase();
    const magic = !!RARITY[rar];
    const weapon = /weapon|martial|simple/.test(lt) || !!p.Damage && /weapon/i.test(desc.slice(0, 80));
    const armor = /armor|shield/.test(lt) || p.AC != null;
    const out = { name: String(e.name).trim(), tag: tagOf(type, e.name), details: '', desc, icon: gearIcon(e.name, type), dice: '', attr: '', range: '', weight: '', value: '' };
    const bits = [];
    if (weapon) {
      const isMartial = /martial/i.test(lt + ' ' + (p.Subtype || '') + ' ' + desc.slice(0, 80));
      const ranged = /ranged/i.test(lt) || /ranged weapon/i.test(desc.slice(0, 80));
      out.tag = isMartial ? 'Arma marcial' : /simple/i.test(lt + ' ' + (p.Subtype || '') + ' ' + desc.slice(0, 80)) ? 'Arma simples' : 'Arma';
      out.dice = dice(p.Damage || (/Damage:\s*(\d*d\d+)/i.exec(desc) || [])[1]);
      out.baseWeapon = ((/weapon \(([^)]+)\)/i.exec(type + ' ' + desc.slice(0, 120)) || [])[1] || '').split(/,\s*/).pop().trim().toLowerCase();
      const pr = props(p.Properties);
      out.attr = ranged || pr.some((x) => /^acuidade/.test(x)) ? 'des' : 'for';
      const r = /Range\s*\(?\s*(\d+)\s*\/\s*(\d+)/i.exec(desc);
      if (r) out.range = `${ftToM(r[1])}/${ftToM(r[2])} m`;
      out.icon = weaponIcon(e.name, type);
      bits.push(cap(dmg(p['Damage Type'] || (/Damage:\s*\S+\s+(Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder)/i.exec(desc) || [])[1])), pr.join(', '));
    } else if (armor) {
      out.tag = /shield/.test(lt) || /shield/i.test(e.name) ? 'Escudo' : /light/.test(lt) ? 'Armadura leve' : /medium/.test(lt) ? 'Armadura média' : /heavy/.test(lt) ? 'Armadura pesada' : 'Armadura';
      out.icon = out.tag === 'Escudo' ? 'escudo' : 'armadura';
      const ac = p.AC != null ? p.AC : (/(?:AC|Armor Class)\s*:\s*([0-9+ ]+(?:Dex[^A-Z]*)?)/i.exec(desc) || [])[1];
      const str = (/(?:Minimum Strength|Strength):\s*(?:Str\s*)?(\d+)/i.exec(desc) || [])[1];
      bits.push(ac != null ? `CA ${String(ac).trim().replace(/Dex(terity)? modifier/i, 'Des')}` : '', str ? `For ${str}` : '', /Stealth:\s*Disadvantage|stealth disadvantage/i.test(desc + ' ' + (p.Properties || '')) ? 'desvantagem em Furtividade' : '');
    }
    if (magic) bits.unshift(cap(RARITY[rar]));
    const att = String(p['Requires Attunement'] || '');
    if (/attunement/i.test(att) || /^yes$/i.test(att)) bits.push(/by (.+)$/i.test(att) ? `sintonização (${/by (.+)$/i.exec(att)[1]})` : 'sintonização');
    const w = p.Weight != null ? p.Weight : (/Weight:\s*([\d.\/]+)/i.exec(desc) || [])[1];
    out.weight = w != null ? kg(w) : '';
    const c = /(?:Cost|Price):\s*([\d,.]+)\s*(GP|SP|CP|EP|PP)/i.exec(desc);
    if (c) out.value = `${c[1].replace(',', '')} ${{ gp: 'PO', sp: 'PP', cp: 'PC', ep: 'PE', pp: 'PL' }[c[2].toLowerCase()]}`;
    if (!out.dice) { const h = /\b(\d+d\d+(?:\s*\+\s*\d+)?)\s*(?:hit points|Hit Points)/.exec(desc); if (h) out.dice = dice(h[1]); }
    if (/potion|scroll|ammunition|poison/.test(lt) || /^potion|^scroll/i.test(desc)) out.consumable = true;
    out.details = cut(bits.filter(Boolean).join(' · ') || (/^(?:You|This|These|When|While|A |An |The )/.test(desc) ? desc : desc.replace(/^.*?(Wondrous item|Potion|Ring|Rod|Staff|Wand|Armor|Weapon)[^,]*,\s*\w+(\s+\w+)?\s*/i, '')).split(/(?<=[.!?])\s/)[0], 160);
    out.magic = magic;
    out.meta = { rarity: magic && Object.keys(RARITY).indexOf(rar) < 6 ? Object.keys(RARITY).indexOf(rar) + 1 : 0, attune: /attunement/i.test(att) && !/optional/i.test(att) || /^yes$/i.test(att), magic };
    return out;
  }

  function spell(e) {
    const p = e.properties || {};
    const lvl = Number(p.Level) || 0;
    const rawSchool = String(p.School || '').toLowerCase();
    // "evocation (dragon)", "transmutation (ritual)"… → a escola de verdade; o que não for uma das 8 fica como "Outra"
    const school = Object.keys(SCHOOL).find((k) => rawSchool.includes(k)) || (/^[–-]?$/.test(rawSchool.trim()) ? '' : 'outra');
    const desc = clean(p['data-description'] || e.description);
    const range = String(p.Range || p['data-RangeAoe'] || (/Range:\s*([^:]+?)\s+Components/i.exec(clean(e.description)) || [])[1] || '').trim();
    const dur = p.Duration || (/Duration:\s*(.+?)(?:\s{1}[A-Z][a-z]+ [a-z])/.exec(clean(e.description)) || [])[1] || '';
    const conc = /concentration/i.test(dur);
    const det = [cap(SCHOOL[school] || school), String(p.Components || '').split(/[\s,]+/).filter(Boolean).join(', '), dur ? duration(dur) : '', conc ? 'concentração' : '', p.Ritual || /\britual\b/i.test(String(p['filter-Ritual'] || '')) && !/no/i.test(String(p['filter-Ritual'])) ? 'ritual' : '',
      p.Save ? `resistência de ${abil(p.Save)}` : p['Spell Attack'] ? 'ataque mágico' : '', dmg(p['Damage Type'])].filter(Boolean);
    const icon = /heal|cure/i.test(e.name) || p.Healing ? 'cura' : /fire/i.test(p['Damage Type'] || '') ? 'fogo' : /cold/i.test(p['Damage Type'] || '') ? 'gelo' : /lightning|thunder/i.test(p['Damage Type'] || '') ? 'raio' : school === 'necromancy' ? 'caveira' : school === 'divination' ? 'olho' : school === 'abjuration' ? 'escudo2' : 'estrela';
    const desc2 = [p.Material ? `**Material.** ${clean(p.Material)}` : '', desc, p.Classes ? `**Classes.** ${clean(p.Classes)}` : ''].filter(Boolean).join('\n\n');
    return {
      name: String(e.name).trim(), tag: lvl === 0 ? 'Truque' : `Magia nível ${lvl}`,
      meta: { level: lvl, school: cap(SCHOOL[school] || school), classes: String(p.Classes || '').split(/\s*,\s*/).map((c) => c.trim()).filter((c) => c && c.length < 40), conc, ritual: /ritual/i.test(rawSchool + ' ' + String(p.Ritual || '') + ' ' + String(p['filter-Ritual'] || '')) && !/^no$/i.test(String(p['filter-Ritual'] || '')) }, details: cut(det.join(' · '), 160), desc: desc2, icon,
      dice: dice(p.Damage || p.Healing || (/(\d+d\d+)\s+\w+ damage/.exec(desc) || [])[1]), attr: '',
      range: cut(metersIn(/^self/i.test(range) ? range.replace(/^self/i, 'Pessoal') : /^touch/i.test(range) ? 'Toque' : range), 30),
      cost: castTime(p['Casting Time']),
    };
  }

  function klass(e) {
    const p = e.properties || {};
    const desc = clean(e.description);
    const hd = String(p['Hit Die'] || (/Hit (?:Point )?Di(?:c)?e:?\s*(?:1)?(d\d+)/i.exec(desc) || [])[1] || '').toLowerCase();
    const saves = json(p['data-Saving Throws']);
    const caster = String(p['Caster Progression'] || '').toLowerCase();
    return {
      name: String(e.name).trim(), tag: 'Classe',
      details: cut([hd ? `Dado de vida ${hd}` : '', Array.isArray(saves) && saves.length ? 'Resistências: ' + saves.map(abil).join(', ') : '', { full: 'conjurador completo', half: 'meio-conjurador', third: 'um terço de conjurador', pact: 'magia de pacto' }[caster] || '', p['Subclass Name'] ? `Subclasse: ${p['Subclass Name']}` : ''].filter(Boolean).join(' · ') || cut(desc, 120), 160),
      desc, hitDie: /^d\d+$/.test(hd) ? hd : '',
    };
  }

  function species(e) {
    const p = e.properties || {};
    const asi = json(p['data-Ability Score Increase']);
    const size = { Tiny: 'Minúscula', Small: 'Pequena', Medium: 'Média', Large: 'Grande' }[String(p.Size || '').trim()] || '';
    return {
      name: String(e.name).trim(), tag: size,
      details: cut([asi && typeof asi === 'object' ? Object.entries(asi).map(([k, v]) => `${abil(k)} +${v}`).join(', ') : '', p.Speed ? `${ftToM(p.Speed)} m` : ''].filter(Boolean).join(' · ') || cut(clean(e.description), 120), 160),
      desc: clean(e.description), icon: '',
    };
  }

  function background(e) {
    const desc = clean(e.description);
    const sk = /Skill Proficienc(?:y|ies):?\s*(.+?)(?=\s(?:Tool Proficienc|Languages?\b|Equipment\b|Feat\b|Feature\b|Ability Scores\b))/i.exec(desc);
    const ft = /\bFeat:?\s*(.+?)(?=\s(?:Skill|Tool|Equipment)\b)/i.exec(desc);
    return { name: String(e.name).trim(), tag: '', details: cut([sk ? 'Perícias: ' + sk[1] : '', ft ? 'Talento: ' + ft[1] : ''].filter(Boolean).join(' · ') || desc, 160), desc };
  }

  const FILES = [['item', 'items', item], ['ability', 'spells', spell], ['class', 'classes', klass], ['race', 'species', species], ['background', 'backgrounds', background]];

  // files: { items: [...], spells: [...], ... } (o conteúdo dos .json). Junta repetidos do mesmo livro.
  function converter(files) {
    const lists = {};
    let total = 0;
    for (const [kind, file, conv] of FILES) {
      const arr = Array.isArray(files[file]) ? files[file] : [];
      const seen = new Set();
      lists[kind] = arr.map((e) => {
        if (!e || !e.name) return null;
        const book = cut(e.book || e.publisher || 'dnd-data', 60);
        const key = `${String(e.name).trim().toLowerCase()}|${book.toLowerCase()}`;
        if (seen.has(key)) return null;
        seen.add(key);
        try { const o = conv(e); return o && { ...o, book, api: `dd|${kind}|${key}` }; } catch { return null; }
      }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name) || a.book.localeCompare(b.book));
      if (kind === 'item') {
        const base = {};
        lists.item.forEach((x) => { if (x.dice && !x.magic) base[x.name.toLowerCase()] = x; });
        lists.item.forEach((x) => {
          if (/^Arma/.test(x.tag) && !x.dice) {
            const w = base[x.baseWeapon] || base[(/(?:^|\s)((?:light |heavy |hand )?(?:crossbow|longsword|shortsword|greatsword|greataxe|battleaxe|handaxe|warhammer|maul|dagger|rapier|scimitar|longbow|shortbow|spear|javelin|mace|morningstar|flail|glaive|halberd|pike|trident|whip|club|quarterstaff|sickle|lance|war pick|light hammer|greatclub|sling|dart|blowgun|net))\b/i.exec(x.name) || [])[1]?.toLowerCase()];
            if (w) { x.dice = w.dice; x.attr = x.attr || w.attr; if (!x.range) x.range = w.range; if (x.tag === 'Arma') x.tag = w.tag; }
          }
          delete x.baseWeapon;
        });
      }
      total += lists[kind].length;
    }
    if (!total) throw new Error('Não achei os arquivos do dnd-data (items.json, spells.json, classes.json, species.json, backgrounds.json) nessa pasta.');
    return { source: 'D&D · dnd-data (arquivos do mestre)', fetchedAt: new Date().toISOString(), lists };
  }

  const api = { converter, FILES: FILES.map(([, f]) => f), convert: { item, spell, klass, species, background } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroDndData = api;
})(typeof window !== 'undefined' ? window : globalThis);
