// Paredes, visão e névoa de guerra. Compartilhado pelo servidor e pelas duas mesas,
// para que todos calculem exatamente a mesma coisa.
//
// Parede da cena: { id, x1, y1, x2, y2, kind, open, locked, secret, seen }
//   wall         bloqueia visão e movimento
//   translucent  parede translúcida: bloqueia só o movimento (dá para ver o que tem do outro lado)
//   temp         parede temporária: bloqueia os dois até algum token com visão enxergá-la; aí some (seen)
//   window       bloqueia só o movimento (ocupa um quadrado, como a porta)
//   door         bloqueia os dois enquanto fechada
// Porta e janela ocupam um quadrado da grade (atravessam pelo meio); a parede dentro do quadrado some
// e as paredes em volta se ligam nelas.
// Token com visão: { vision: true, sight: quadrados (0 = sem limite) }
// Névoa: scene.fog = { enabled, mode: 'radius' | 'dynamic', time, nightBase, duskBase, explored, dims }
//   radius   cada token enxerga até o alcance dele (limite fixo)
//   dynamic  enxerga tudo o que está em linha de visão, até as paredes
// Período (time): 'day' | 'dusk' | 'night'
//   day    cores normais; vale o modo escolhido (alcance ou dinâmica); luzes só enfeitam
//   dusk   entardecer: alcance obrigatório, base duskBase quadrados ao redor (padrão 6), cinza parcial
//   night  noite: alcance obrigatório, base nightBase quadrados ao redor (padrão 1), mapa todo em cinza
//   No escuro, cada token enxerga o maior entre o alcance base e a visão no escuro dele (darkvision),
//   e também tudo o que estiver iluminado por uma luz e em linha de visão (de qualquer distância).
// Luz: scene.lights = [{ id, name, x, y, bright, dim, color, anim, on }] (raios em quadrados);
//   o token também pode carregar uma luz: token.light = { bright, dim, color, anim }.
//   explored = o que já foi visto, em sub-quadrados (RES × RES por quadrado), codificado em trechos
(function (root) {
  const EPS = 1e-9;
  const RES = 4; // sub-quadrados por lado de quadrado na memória da névoa
  const TAU = Math.PI * 2;

  const blocksSight = (w) => w.kind === 'wall' || (w.kind === 'door' && !w.open) || (w.kind === 'temp' && !w.seen);
  const blocksMove = (w) => w.kind === 'wall' || w.kind === 'window' || w.kind === 'translucent' || (w.kind === 'door' && !w.open) || (w.kind === 'temp' && !w.seen);
  const isOpening = (w) => w.kind === 'door' || w.kind === 'window';
  const sizeOf = (sc) => ({ W: sc.cols * sc.cell, H: sc.rows * sc.cell });
  const near = (ax, ay, bx, by) => Math.abs(ax - bx) < 0.5 && Math.abs(ay - by) < 0.5;

  // Interseção do raio (o + t·d, t > 0) com o segmento a→b. Devolve t ou null.
  function rayHit(ox, oy, dx, dy, ax, ay, bx, by) {
    const sx = bx - ax, sy = by - ay;
    const den = dx * sy - dy * sx;
    if (Math.abs(den) < EPS) return null;
    const t = ((ax - ox) * sy - (ay - oy) * sx) / den;
    const u = ((ax - ox) * dy - (ay - oy) * dx) / den;
    return t > EPS && u >= -EPS && u <= 1 + EPS ? t : null;
  }

  // Parâmetros da interseção dos segmentos a→b (t) e c→d (u); null se paralelos.
  function segParams(ax, ay, bx, by, cx, cy, dx, dy) {
    const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < EPS) return null;
    return { t: ((cx - ax) * sy - (cy - ay) * sx) / den, u: ((cx - ax) * ry - (cy - ay) * rx) / den };
  }

  // Polígono do que se enxerga a partir de (ox, oy): lança raios para cada ponta de parede.
  function polygon(scene, ox, oy) {
    const { W, H } = sizeOf(scene);
    const segs = [[0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]];
    for (const w of scene.walls || []) if (blocksSight(w)) segs.push([w.x1, w.y1, w.x2, w.y2]);
    const angles = [];
    const seen = new Set();
    for (const s of segs) {
      for (const [px, py] of [[s[0], s[1]], [s[2], s[3]]]) {
        const k = px + ',' + py;
        if (seen.has(k)) continue;
        seen.add(k);
        const a = Math.atan2(py - oy, px - ox);
        angles.push(a - 1e-4, a, a + 1e-4);
      }
    }
    angles.sort((a, b) => a - b);
    const pts = [];
    for (const a of angles) {
      const dx = Math.cos(a), dy = Math.sin(a);
      let best = Infinity;
      for (const s of segs) {
        const t = rayHit(ox, oy, dx, dy, s[0], s[1], s[2], s[3]);
        if (t !== null && t < best) best = t;
      }
      if (best < Infinity) pts.push([ox + dx * best, oy + dy * best]);
    }
    return pts;
  }

  function inPoly(pts, x, y) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  const dynamic = (scene) => !!(scene.fog && scene.fog.mode === 'dynamic');
  const periodOf = (scene) => (scene && scene.fog && (scene.fog.time === 'dusk' || scene.fog.time === 'night') ? scene.fog.time : 'day');
  const isDark = (scene) => periodOf(scene) !== 'day';
  const num = (v, min, max, def) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(max, Math.max(min, Number(v))) : def);
  // alcance base no escuro, em quadrados ao redor do token
  const baseRange = (scene) => (periodOf(scene) === 'night' ? num(scene.fog.nightBase, 0, 50, 1) : periodOf(scene) === 'dusk' ? num(scene.fog.duskBase, 0, 50, 6) : 0);
  // alcance da visão em pixels. De dia: o do token (ou só as paredes no modo dinâmico).
  // No escuro: "N quadrados ao redor" = o próprio quadrado + N anéis (inclui as diagonais).
  const radiusOf = (scene, t) => {
    if (isDark(scene)) return Math.max(baseRange(scene), num(t.darkvision, 0, 200, 0)) * scene.cell + scene.cell / 2;
    return !dynamic(scene) && t.sight > 0 ? t.sight * scene.cell : Infinity;
  };

  // Luzes prontas (raios em quadrados: claro / penumbra)
  // intensity: força do brilho (0,1–1); animação: anim + period (s por ciclo), amp (força, 0–1) e off (s apagada, no piscar)
  const LIGHT_PRESETS = {
    vela: { name: 'Vela', bright: 0.5, dim: 1, color: '#ffb35c', intensity: 0.7, anim: 'flicker', period: 1.8, amp: 0.45, off: 0.2 },
    tocha: { name: 'Tocha', bright: 4, dim: 8, color: '#ff9a3c', intensity: 0.8, anim: 'flicker', period: 2.6, amp: 0.4, off: 0.2 },
    lanterna: { name: 'Lanterna', bright: 6, dim: 12, color: '#ffd88a', intensity: 0.7, anim: 'none', period: 3, amp: 0.3, off: 0.2 },
    fogueira: { name: 'Fogueira', bright: 4, dim: 8, color: '#ff7a2e', intensity: 0.85, anim: 'flicker', period: 3.4, amp: 0.5, off: 0.2 },
    magica: { name: 'Luz mágica', bright: 4, dim: 8, color: '#8ec5ff', intensity: 0.75, anim: 'pulse', period: 3.2, amp: 0.45, off: 0.2 },
  };
  const LIGHT_DEFAULTS = { intensity: 0.8, anim: 'none', period: 2.5, amp: 0.5, off: 0.25 };
  // Luzes acesas da cena (as colocadas e as carregadas pelos tokens), já com o polígono que iluminam.
  function lights(scene, at) {
    const c = scene.cell;
    const out = [];
    for (const l of scene.lights || []) {
      if (l.on === false || !(l.dim > 0)) continue;
      out.push({ ...LIGHT_DEFAULTS, ...l, id: l.id, x: l.x, y: l.y, r: l.dim * c, rb: Math.min(l.bright, l.dim) * c, pts: polygon(scene, l.x, l.y) });
    }
    for (const t of scene.tokens || []) {
      const L = t.light;
      if (!L || !(L.dim > 0)) continue;
      const p = (at && at(t)) || t;
      out.push({ ...LIGHT_DEFAULTS, ...L, id: 'tok:' + t.id, token: t.id, x: p.x, y: p.y, r: L.dim * c, rb: Math.min(L.bright, L.dim) * c, pts: polygon(scene, p.x, p.y) });
    }
    return out;
  }
  const litBy = (ls, x, y) => ls.some((l) => Math.hypot(x - l.x, y - l.y) <= l.r && inPoly(l.pts, x, y));

  // Tokens cuja visão vale para quem está olhando.
  //   viewer = { gm: true } → todos os tokens com visão
  //   viewer = { owns(token) } → os tokens do jogador; sem nenhum, a visão do grupo todo
  function viewTokens(scene, viewer) {
    const all = (scene.tokens || []).filter((t) => t.vision);
    if (!viewer || viewer.gm) return all;
    const mine = all.filter((t) => viewer.owns && viewer.owns(t));
    return mine.length ? mine : all;
  }

  // Áreas visíveis agora: [{ x, y, r, pts }] (+ vs.lights no escuro). at(token) troca a posição usada (ex.: arrasto).
  function views(scene, viewer, at) {
    const vs = viewTokens(scene, viewer).map((t) => {
      const p = (at && at(t)) || t;
      return { x: p.x, y: p.y, r: radiusOf(scene, t), pts: polygon(scene, p.x, p.y) };
    });
    vs.lights = isDark(scene) ? lights(scene, at) : [];
    return vs;
  }
  // ponto visível pela vista v: em linha de visão e (dentro do alcance ou iluminado)
  const covers = (v, ls, x, y) => inPoly(v.pts, x, y) && (Math.hypot(x - v.x, y - v.y) <= v.r || (ls.length > 0 && litBy(ls, x, y)));
  function sees(vs, x, y) {
    const ls = vs.lights || [];
    return vs.some((v) => covers(v, ls, x, y));
  }

  // Movimento de a até b atravessa parede, janela ou porta fechada?
  // Cruzar o meio de uma parede bloqueia. Passar raspando na ponta solta de uma parede (na diagonal)
  // é permitido; num canto onde paredes se encontram, só bloqueia se o caminho entrar do outro lado.
  function blocked(scene, a, b) {
    const ws = (scene.walls || []).filter(blocksMove);
    const corners = [];
    for (const w of ws) {
      const r = segParams(a.x, a.y, b.x, b.y, w.x1, w.y1, w.x2, w.y2);
      if (!r || r.t < 1e-6 || r.t > 1 + 1e-6 || r.u < -1e-6 || r.u > 1 + 1e-6) continue; // paralelo, longe ou saindo de cima da linha
      if (r.u > 1e-6 && r.u < 1 - 1e-6) return true; // atravessa o meio
      corners.push(r.u < 0.5 ? [w.x1, w.y1] : [w.x2, w.y2]);
    }
    const norm = (x) => ((x % TAU) + TAU) % TAU;
    for (const [vx, vy] of corners) {
      // direções das paredes que saem deste ponto
      const rays = [];
      for (const w of ws) {
        if (near(w.x1, w.y1, vx, vy)) rays.push(Math.atan2(w.y2 - vy, w.x2 - vx));
        else if (near(w.x2, w.y2, vx, vy)) rays.push(Math.atan2(w.y1 - vy, w.x1 - vx));
        else {
          const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
          const cross = ((w.x2 - w.x1) * (vy - w.y1) - (w.y2 - w.y1) * (vx - w.x1)) / len;
          const dot = ((vx - w.x1) * (w.x2 - w.x1) + (vy - w.y1) * (w.y2 - w.y1)) / (len * len);
          if (Math.abs(cross) < 0.5 && dot > 0 && dot < 1) rays.push(Math.atan2(w.y1 - vy, w.x1 - vx), Math.atan2(w.y2 - vy, w.x2 - vx));
        }
      }
      if (rays.length < 2) continue; // ponta solta
      const from = Math.atan2(a.y - vy, a.x - vx);
      const span = norm(Math.atan2(b.y - vy, b.x - vx) - from);
      const between = rays.filter((r) => { const d = norm(r - from); return d > 1e-9 && d < span - 1e-9; }).length;
      if (between > 0 && between < rays.length) return true; // começo e fim ficam em lados diferentes das paredes
    }
    return false;
  }

  /* ---------- memória do que já foi explorado ---------- */
  // RES × RES sub-quadrados por quadrado; guardado como trechos alternados (vazio, explorado, ...) em base 36.
  const dimsOf = (scene) => `${scene.cols}x${scene.rows}@${RES}`;
  function bits(scene) {
    const fog = scene.fog || {};
    const n = scene.cols * RES * scene.rows * RES;
    const out = new Uint8Array(n);
    if (fog.dims !== dimsOf(scene) || typeof fog.explored !== 'string' || !fog.explored) return out;
    let i = 0, v = 0;
    for (const part of fog.explored.split('.')) {
      const run = parseInt(part, 36) || 0;
      if (v) out.fill(1, i, Math.min(n, i + run));
      i += run; v ^= 1;
      if (i >= n) break;
    }
    return out;
  }
  function pack(scene, b) {
    const runs = [];
    let v = 0, run = 0;
    for (let i = 0; i < b.length; i++) {
      if (b[i] === v) run++;
      else { runs.push(run.toString(36)); v = b[i]; run = 1; }
    }
    if (v) runs.push(run.toString(36)); // o último trecho vazio não precisa ser guardado
    scene.fog = { ...(scene.fog || {}), explored: runs.join('.').replace(/^0$/, ''), dims: dimsOf(scene) };
  }

  // Paredes temporárias que algum token com visão enxerga somem (seen = true).
  // Uma parede é vista se um ponto colado nela, do lado do token, está no campo de visão dele.
  // Repete porque uma parede que some pode revelar outra atrás. Devolve true se alguma sumiu.
  function revealTemp(scene) {
    let any = false;
    for (let round = 0; round < 8; round++) {
      const temps = (scene.walls || []).filter((w) => w.kind === 'temp' && !w.seen);
      if (!temps.length) break;
      const vs = views(scene, { gm: true });
      if (!vs.length) break;
      const found = temps.filter((w) => {
        const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
        const nx = -(w.y2 - w.y1) / len, ny = (w.x2 - w.x1) / len;
        return vs.some((v) => {
          const side = Math.sign((v.x - w.x1) * nx + (v.y - w.y1) * ny) || 1; // lado em que o token está
          return [0.1, 0.3, 0.5, 0.7, 0.9].some((t) => {
            const x = w.x1 + (w.x2 - w.x1) * t + nx * side * 2, y = w.y1 + (w.y2 - w.y1) * t + ny * side * 2;
            return covers(v, vs.lights || [], x, y);
          });
        });
      });
      if (!found.length) break;
      found.forEach((w) => { w.seen = true; });
      any = true;
    }
    return any;
  }

  // Marca como explorado o que os tokens com visão enxergam agora. Devolve true se mudou algo.
  // Antes, some com as paredes temporárias que já foram vistas. Varre linha por linha (rápido mesmo em mapas grandes).
  function explore(scene) {
    if (!scene) return false;
    const revealed = revealTemp(scene);
    if (!scene.fog || !scene.fog.enabled) return revealed;
    const vs = views(scene, { gm: true });
    if (!vs.length) return revealed;
    const b = bits(scene);
    const s = scene.cell / RES;
    const gw = scene.cols * RES, gh = scene.rows * RES;
    let changed = scene.fog.dims !== dimsOf(scene);
    const ls = vs.lights || [];
    for (const v of vs) {
      // linhas a varrer: dentro do polígono do token e perto do alcance dele ou de alguma luz
      let pMinY = Infinity, pMaxY = -Infinity;
      for (const p of v.pts) { pMinY = Math.min(pMinY, p[1]); pMaxY = Math.max(pMaxY, p[1]); }
      const spans = [[v.y - v.r, v.y + v.r], ...ls.map((l) => [l.y - l.r, l.y + l.r])];
      const minY = Math.max(pMinY, Math.min(...spans.map((q) => q[0]))), maxY = Math.min(pMaxY, Math.max(...spans.map((q) => q[1])));
      const y0 = Math.max(0, Math.floor(minY / s)), y1 = Math.min(gh - 1, Math.ceil(maxY / s));
      for (let gy = y0; gy <= y1; gy++) {
        const y = (gy + 0.5) * s;
        // visível nesta linha = linha de visão do token ∩ (alcance do token ∪ áreas iluminadas)
        const reach = [circleIv(v.x, v.r, y - v.y)];
        for (const l of ls) reach.push(...intersectIv(rowIv(l.pts, y), [circleIv(l.x, l.r, y - l.y)]));
        const iv = intersectIv(rowIv(v.pts, y), unionIv(reach));
        for (const [a, c] of iv) {
          const gx0 = Math.max(0, Math.ceil(a / s - 0.5)), gx1 = Math.min(gw - 1, Math.floor(c / s - 0.5));
          for (let gx = gx0; gx <= gx1; gx++) {
            const i = gy * gw + gx;
            if (!b[i]) { b[i] = 1; changed = true; }
          }
        }
      }
    }
    if (changed) pack(scene, b);
    return changed || revealed;
  }

  /* ---------- intervalos numa linha horizontal (para varrer a névoa) ---------- */
  function rowIv(pts, y) {
    const xs = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y)) xs.push(xi + ((y - yi) * (xj - xi)) / (yj - yi));
    }
    xs.sort((p, q) => p - q);
    const out = [];
    for (let k = 0; k + 1 < xs.length; k += 2) out.push([xs[k], xs[k + 1]]);
    return out;
  }
  function circleIv(cx, r, dy) {
    if (r === Infinity) return [-Infinity, Infinity];
    if (Math.abs(dy) > r) return [0, -1]; // vazio
    const h = Math.sqrt(r * r - dy * dy);
    return [cx - h, cx + h];
  }
  function intersectIv(A, B) {
    const out = [];
    for (const [a0, a1] of A) for (const [b0, b1] of B) { const lo = Math.max(a0, b0), hi = Math.min(a1, b1); if (lo < hi) out.push([lo, hi]); }
    return out;
  }
  function unionIv(list) {
    const xs = list.filter(([a, b]) => a < b).sort((p, q) => p[0] - q[0]);
    const out = [];
    for (const iv of xs) { const last = out[out.length - 1]; if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]); else out.push([iv[0], iv[1]]); }
    return out;
  }

  // Revela (on = true) ou esconde um retângulo em pixels da cena; null = a cena toda.
  function paint(scene, rect, on) {
    const b = bits(scene);
    const s = scene.cell / RES;
    const gw = scene.cols * RES, gh = scene.rows * RES;
    const x0 = rect ? Math.max(0, Math.floor(rect.x / s)) : 0;
    const y0 = rect ? Math.max(0, Math.floor(rect.y / s)) : 0;
    const x1 = rect ? Math.min(gw - 1, Math.ceil((rect.x + rect.w) / s) - 1) : gw - 1;
    const y1 = rect ? Math.min(gh - 1, Math.ceil((rect.y + rect.h) / s) - 1) : gh - 1;
    for (let gy = y0; gy <= y1; gy++) b.fill(on ? 1 : 0, gy * gw + x0, gy * gw + x1 + 1);
    pack(scene, b);
  }

  /* ---------- portas e janelas: ocupam um quadrado da grade ---------- */
  // A porta atravessa o quadrado pelo meio (na horizontal ou na vertical). A parede que estiver dentro
  // do quadrado some; as paredes em volta se ligam nas pontas da porta. A porta guarda o que tirou
  // (fill) e as ligações que criou (links), para devolver tudo igual quando for apagada.
  function cellAt(scene, p) {
    const c = scene.cell, ox = scene.gridOffX || 0, oy = scene.gridOffY || 0;
    const gx = Math.floor((p.x - ox) / c), gy = Math.floor((p.y - oy) / c);
    return { gx, gy, c, x0: gx * c + ox, y0: gy * c + oy };
  }
  // trecho [t0, t1] do segmento dentro do retângulo (fechado), ou null
  function clipRect(w, x0, y0, x1, y1) {
    let t0 = 0, t1 = 1;
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
    for (const [p, q] of [[-dx, w.x1 - x0], [dx, x1 - w.x1], [-dy, w.y1 - y0], [dy, y1 - w.y1]]) {
      if (Math.abs(p) < EPS) { if (q < -0.5) return null; continue; }
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    }
    return t1 - t0 > EPS ? [t0, t1] : null;
  }
  const crosses = (w, ax, ay, bx, by) => { const r = segParams(ax, ay, bx, by, w.x1, w.y1, w.x2, w.y2); return !!r && r.t >= -1e-6 && r.t <= 1 + 1e-6 && r.u >= -1e-6 && r.u <= 1 + 1e-6; };
  // Direção da porta: segue as paredes que chegam dos lados (esquerda/direita = horizontal,
  // cima/baixo = vertical); depois a parede de dentro do quadrado; senão, a preferida.
  function orientAt(scene, cell, prefer) {
    const ws = (scene.walls || []).filter((w) => w.kind === 'wall');
    const { x0, y0, c } = cell, q = c / 4;
    const hit = (ax, ay, bx, by) => (ws.some((w) => crosses(w, ax, ay, bx, by)) ? 1 : 0);
    const h = hit(x0 - q, y0, x0 - q, y0 + c) + hit(x0 + c + q, y0, x0 + c + q, y0 + c);
    const v = hit(x0, y0 - q, x0 + c, y0 - q) + hit(x0, y0 + c + q, x0 + c, y0 + c + q);
    if (h !== v) return { orient: h > v ? 'h' : 'v', auto: true };
    let lh = 0, lv = 0;
    for (const w of ws) {
      const r = clipRect(w, x0 + 0.5, y0 + 0.5, x0 + c - 0.5, y0 + c - 0.5);
      if (!r) continue;
      lh += Math.abs((w.x2 - w.x1) * (r[1] - r[0])); lv += Math.abs((w.y2 - w.y1) * (r[1] - r[0]));
    }
    if (Math.abs(lh - lv) > 1) return { orient: lh > lv ? 'h' : 'v', auto: true };
    return { orient: prefer || 'h', auto: false };
  }
  const openingIn = (scene, cell) => (scene.walls || []).find((w) => isOpening(w) &&
    (w.x1 + w.x2) / 2 > cell.x0 + 0.5 && (w.x1 + w.x2) / 2 < cell.x0 + cell.c - 0.5 && (w.y1 + w.y2) / 2 > cell.y0 + 0.5 && (w.y1 + w.y2) / 2 < cell.y0 + cell.c - 0.5);
  // Ângulo da porta em graus (0 = horizontal, 90 = vertical; 180/270 trocam o lado da dobradiça).
  // Aceita 'h' / 'v' ou um número.
  const angleOf = (orient) => (orient === 'h' ? 0 : orient === 'v' ? 90 : ((Math.round(Number(orient) || 0) % 360) + 360) % 360);
  // ângulo de uma porta/janela já colocada (as antigas não tinham rot: deduz da linha)
  const rotOf = (w) => (Number.isFinite(w.rot) ? w.rot : ((Math.round((Math.atan2(w.y2 - w.y1, w.x2 - w.x1) * 180) / Math.PI) % 360) + 360) % 360);
  // O que aconteceria ao colocar (para a prévia): { door, cuts, links, joins }
  function planCell(scene, cell, orient) {
    const { x0, y0, c } = cell, x1 = x0 + c, y1 = y0 + c, cx = x0 + c / 2, cy = y0 + c / 2;
    const deg = angleOf(orient);
    const rad = (deg * Math.PI) / 180;
    const hx = Math.round(Math.cos(rad) * (c / 2) * 1000) / 1000, hy = Math.round(Math.sin(rad) * (c / 2) * 1000) / 1000;
    const door = { x1: Math.round(cx - hx), y1: Math.round(cy - hy), x2: Math.round(cx + hx), y2: Math.round(cy + hy), rot: deg };
    orient = deg % 180 === 0 ? 'h' : deg % 180 === 90 ? 'v' : null; // batentes só valem para porta reta
    const ends = [[door.x1, door.y1], [door.x2, door.y2]];
    const cuts = []; // { w, t0, t1 }
    for (const w of scene.walls || []) {
      if (w.kind !== 'wall') continue;
      const r = clipRect(w, x0, y0, x1, y1);
      if (!r) continue;
      const ax = w.x1 + (w.x2 - w.x1) * r[0], ay = w.y1 + (w.y2 - w.y1) * r[0];
      const bx = w.x1 + (w.x2 - w.x1) * r[1], by = w.y1 + (w.y2 - w.y1) * r[1];
      if (Math.hypot(bx - ax, by - ay) < 0.5) continue;
      // parede no lado do quadrado que a porta encosta (batente): fica
      if (orient === 'h' && ((Math.abs(ax - x0) < 0.5 && Math.abs(bx - x0) < 0.5) || (Math.abs(ax - x1) < 0.5 && Math.abs(bx - x1) < 0.5))) continue;
      if (orient === 'v' && ((Math.abs(ay - y0) < 0.5 && Math.abs(by - y0) < 0.5) || (Math.abs(ay - y1) < 0.5 && Math.abs(by - y1) < 0.5))) continue;
      cuts.push({ w, t0: r[0], t1: r[1], a: [ax, ay], b: [bx, by] });
    }
    // pontas cortadas se ligam na ponta da porta mais perto
    const links = [];
    for (const k of cuts) {
      for (const [p, t] of [[k.a, k.t0], [k.b, k.t1]]) {
        if (t <= 1e-6 || t >= 1 - 1e-6) continue; // era a ponta da própria parede: não sobra pedaço para ligar
        const e = ends.reduce((m, q) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(m[0] - p[0], m[1] - p[1]) ? q : m));
        if (Math.hypot(e[0] - p[0], e[1] - p[1]) > 0.5 && !links.some((l) => near(l[0], l[1], p[0], p[1]))) links.push([p[0], p[1], e[0], e[1]]);
      }
    }
    // paredes que já chegam nas pontas da porta (ligadas sem precisar de nada)
    const touching = (scene.walls || []).some((w) => w.kind === 'wall' && !cuts.some((k) => k.w === w) &&
      ends.some(([x, y]) => near(w.x1, w.y1, x, y) || near(w.x2, w.y2, x, y) || (crosses(w, x - 0.5, y - 0.5, x + 0.5, y + 0.5))));
    return { door, cuts, links, joins: cuts.length > 0 || touching };
  }
  // Coloca porta/janela no quadrado. Devolve { wall, joined } ou null se já existe igual ali.
  function placeInCell(scene, cell, kind, orient, makeId) {
    scene.walls = scene.walls || [];
    const old = openingIn(scene, cell);
    if (old) {
      const same = old.kind === kind && rotOf(old) === angleOf(orient);
      if (same) return null;
      removeOpening(scene, old, makeId); // trocar porta ↔ janela, ou girar
    }
    const plan = planCell(scene, cell, orient);
    const fill = [];
    for (const k of plan.cuts) {
      const w = k.w;
      scene.walls.splice(scene.walls.indexOf(w), 1);
      const at = (t) => [w.x1 + (w.x2 - w.x1) * t, w.y1 + (w.y2 - w.y1) * t];
      const [ax, ay] = at(k.t0), [bx, by] = at(k.t1);
      fill.push([ax, ay, bx, by].map((v) => Math.round(v)));
      let keepId = true;
      if (Math.hypot(ax - w.x1, ay - w.y1) > 0.5) { scene.walls.push({ id: w.id, kind: 'wall', x1: w.x1, y1: w.y1, x2: Math.round(ax), y2: Math.round(ay) }); keepId = false; }
      if (Math.hypot(w.x2 - bx, w.y2 - by) > 0.5) scene.walls.push({ id: keepId ? w.id : makeId('parede'), kind: 'wall', x1: Math.round(bx), y1: Math.round(by), x2: w.x2, y2: w.y2 });
    }
    const links = plan.links.map(([x1, y1, x2, y2]) => {
      const id = makeId('parede');
      scene.walls.push({ id, kind: 'wall', x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2) });
      return id;
    });
    const d = plan.door;
    const wall = { id: makeId(kind === 'door' ? 'porta' : 'janela'), kind, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, rot: d.rot, fill, links };
    if (kind === 'door') Object.assign(wall, { name: '', open: false, locked: false, secret: false });
    scene.walls.push(wall);
    return { wall, joined: plan.joins };
  }
  // Gira uma porta/janela já colocada (mantém id, nome e estado). Devolve a porta girada.
  function rotateOpening(scene, w, deg, makeId) {
    const cell = cellAt(scene, { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 });
    const keep = { id: w.id, name: w.name, open: w.open, locked: w.locked, secret: w.secret };
    removeOpening(scene, w, makeId);
    const res = placeInCell(scene, cell, w.kind, deg, makeId);
    for (const k of Object.keys(keep)) if (keep[k] !== undefined) res.wall[k] = keep[k];
    return res.wall;
  }
  // Apaga a porta/janela e devolve a parede que estava no quadrado. Devolve 'restored' ou 'removed'.
  function removeOpening(scene, w, makeId) {
    const walls = scene.walls || [];
    walls.splice(walls.indexOf(w), 1);
    for (const id of w.links || []) { const i = walls.findIndex((x) => x.id === id); if (i >= 0) walls.splice(i, 1); }
    const back = (w.fill || []).map(([x1, y1, x2, y2]) => {
      const piece = { id: makeId ? makeId('parede') : `parede-${Math.random().toString(36).slice(2, 8)}`, kind: 'wall', x1, y1, x2, y2 };
      walls.push(piece);
      return piece;
    });
    for (const piece of back) if (walls.includes(piece)) mergeLine(scene, piece);
    return back.length ? 'restored' : 'removed';
  }
  // Junta a parede w com as paredes alinhadas que encostam nela (onde só elas se encontram)
  function mergeLine(scene, w) {
    const walls = scene.walls;
    let merged = true;
    while (merged) {
      merged = false;
      for (const o of walls) {
        if (o === w || o.kind !== 'wall') continue;
        const cross = (w.x2 - w.x1) * (o.y2 - o.y1) - (w.y2 - w.y1) * (o.x2 - o.x1);
        const onLine = Math.abs((w.x2 - w.x1) * (o.y1 - w.y1) - (w.y2 - w.y1) * (o.x1 - w.x1)) < 0.5 * Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
        if (Math.abs(cross) > 0.5 || !onLine) continue;
        const shared = [[w.x1, w.y1], [w.x2, w.y2]].find(([x, y]) => near(o.x1, o.y1, x, y) || near(o.x2, o.y2, x, y));
        if (!shared) continue;
        // não junta se outra parede também sai deste ponto (é um cruzamento)
        const others = walls.filter((q) => q !== w && q !== o && (near(q.x1, q.y1, shared[0], shared[1]) || near(q.x2, q.y2, shared[0], shared[1])));
        if (others.length) continue;
        const pts = [[w.x1, w.y1], [w.x2, w.y2], [o.x1, o.y1], [o.x2, o.y2]].filter(([x, y]) => !near(x, y, shared[0], shared[1]));
        [w.x1, w.y1] = pts[0]; [w.x2, w.y2] = pts[1];
        walls.splice(walls.indexOf(o), 1);
        merged = true;
        break;
      }
    }
  }

  const api = { RES, LIGHT_PRESETS, LIGHT_DEFAULTS, periodOf, isDark, baseRange, lights, revealTemp, blocksSight, blocksMove, isOpening, polygon, inPoly, viewTokens, views, sees, blocked, bits, explore, paint, radiusOf, cellAt, orientAt, planCell, placeInCell, rotateOpening, rotOf, removeOpening };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroVision = api;
})(typeof window !== 'undefined' ? window : globalThis);
