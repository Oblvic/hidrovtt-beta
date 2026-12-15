// Rolagem de dados: "2d6+1d4+3", "d20", "4d6-1".
// Usado pelo servidor (Node) e pela mesa do mestre quando ela está fechada (navegador).
(function (root) {
  const MAX_DICE = 100;
  const MAX_SIDES = 1000;

  // Retorna { formula, parts: [{ dice, sides, rolls, sign, keep?, kept? } | { value, sign }], total } ou null se não entender.
  // "2d20kh1" fica com o maior (vantagem), "2d20kl1" com o menor (desvantagem); kept = índices dos dados que contam.
  function roll(formula, rng = Math.random) {
    const clean = String(formula || '').toLowerCase().replace(/\s+/g, '');
    if (!clean || !/^[+-]?(\d*d\d+(k[hl]\d+)?|\d+)([+-](\d*d\d+(k[hl]\d+)?|\d+))*$/.test(clean)) return null;
    const parts = [];
    let total = 0;
    let diceCount = 0;
    for (const m of clean.matchAll(/([+-]?)(\d*d\d+(?:k[hl]\d+)?|\d+)/g)) {
      const sign = m[1] === '-' ? -1 : 1;
      const term = m[2];
      if (term.includes('d')) {
        const [, n, s, kh, kn] = /^(\d*)d(\d+)(?:k([hl])(\d+))?$/.exec(term);
        const dice = n === '' ? 1 : Number(n);
        const sides = Number(s);
        if (dice < 1 || sides < 2) return null;
        diceCount += dice;
        if (diceCount > MAX_DICE || sides > MAX_SIDES) return null;
        const rolls = Array.from({ length: dice }, () => 1 + Math.floor(rng() * sides));
        const part = { dice, sides, rolls, sign };
        let kept = rolls.map((_, i) => i);
        if (kh) {
          const k = Math.max(1, Math.min(dice, Number(kn)));
          kept = kept.sort((a, b) => (kh === 'h' ? rolls[b] - rolls[a] : rolls[a] - rolls[b]) || a - b).slice(0, k).sort((a, b) => a - b);
          part.keep = kh; part.kept = kept;
        }
        total += sign * kept.reduce((a, i) => a + rolls[i], 0);
        parts.push(part);
      } else {
        if (!Number.isSafeInteger(Number(term))) return null;
        total += sign * Number(term);
        parts.push({ value: Number(term), sign });
      }
    }
    return Number.isSafeInteger(total) ? { formula: clean, parts, total } : null;
  }

  // "/r 1d20+5" ou "/roll 1d20+5 ataque" → { formula, label } ; senão null
  function parseCommand(text) {
    const m = /^\/(?:r|roll|rolar)\s+(\S+)\s*(.*)$/i.exec(String(text || '').trim());
    return m ? { formula: m[1], label: m[2].slice(0, 80) } : null;
  }

  const api = { roll, parseCommand };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroDice = api;
})(typeof window !== 'undefined' ? window : globalThis);
