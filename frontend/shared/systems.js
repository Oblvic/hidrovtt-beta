// Sistemas de RPG que o "Criar campanha" oferece e o que o HidroVTT tem para cada um.
// Suporte completo (ficha padrão de D&D, listas Padrão, APIs e base de dados): só D&D 5e e o sistema próprio
// (qualquer nome fora da lista). Nos outros o mestre monta a ficha e as listas à mão.
(function (root) {
  const SYSTEMS = [
    ['Fantasia', ['D&D 5e (2014)', 'D&D 5e (2024)', 'Pathfinder 2e', 'Pathfinder 1e', 'Tormenta20', 'Old Dragon 2e', 'Daggerheart', '13th Age', 'Dungeon World', 'Warhammer Fantasy Roleplay 4e']],
    ['Horror e Investigação', ['Ordem Paranormal', 'Call of Cthulhu 7e', 'Vampiro: A Máscara 5e', 'Lobisomem: O Apocalipse 5e', 'Kult: Divinity Lost', 'Mothership']],
    ['Ficção científica', ['Starfinder', 'Cyberpunk RED', 'Shadowrun 6e', 'Star Wars (FFG / Genesys)', 'Alien RPG', 'Lancer']],
    ['Genéricos e outros', ['Savage Worlds', 'GURPS 4e', 'Fate', '3D&T Victory', 'Mutants & Masterminds 3e', 'Blades in the Dark', 'Cypher System']],
  ];
  const KNOWN = new Set(SYSTEMS.flatMap(([, l]) => l));
  const isDnd = (s) => /^D&D\b/i.test(String(s || '').trim());
  // true = D&D 5e, sistema próprio (nome fora da lista) ou campanha antiga sem sistema
  const completo = (s) => { s = String(s || '').trim(); return !s || isDnd(s) || !KNOWN.has(s); };
  const api = { SYSTEMS, KNOWN, isDnd, completo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroSystems = api;
})(typeof window !== 'undefined' ? window : globalThis);
