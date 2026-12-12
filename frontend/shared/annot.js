// Moldes de área de efeito, desenhos e régua: geometria compartilhada pelas duas mesas.
//
// scene.templates = [{ id, shape, x, y, dx, dy, color, owner }]
//   shape: 'circle' (raio) | 'cone' (53°, largura = comprimento) | 'line' (1 quadrado de largura) | 'square' (cubo, a partir do canto)
//   x, y = origem; dx, dy = até onde foi arrastado (define tamanho e direção)
// scene.drawings = [{ id, kind, pts, color, width, fill, text, size, gmOnly, owner }]
//   kind: 'free' (traço livre) | 'line' | 'rect' | 'ellipse' | 'text'; pts = [[x, y], ...]
//
// Quadrados atingidos: o centro do quadrado está dentro do molde (regra comum de D&D 5e).
(function (root) {
  const CONE_HALF = Math.atan(0.5); // cone de D&D: largura no fim = comprimento (~53°)
  const SHAPES = ['circle', 'cone', 'line', 'square'];
  const SHAPE_NAMES = { circle: 'Círculo', cone: 'Cone', line: 'Linha', square: 'Quadrado' };

  const off = (sc) => ({ ox: sc.gridOffX || 0, oy: sc.gridOffY || 0, c: sc.cell });
  // tamanho do molde em quadrados (sempre um número inteiro, mínimo 1)
  function sizeOf(sc, t) { return Math.max(1, Math.round(Math.hypot(t.dx, t.dy) / sc.cell)); }
  const angleOf = (t) => Math.atan2(t.dy, t.dx);

  // origem encaixada no canto da grade (free = onde clicou)
  function snapOrigin(sc, p, free) {
    if (free) return { x: Math.round(p.x), y: Math.round(p.y) };
    const { ox, oy, c } = off(sc);
    return { x: Math.round((p.x - ox) / c) * c + ox, y: Math.round((p.y - oy) / c) * c + oy };
  }
  // vetor do arrasto: comprimento encaixado em quadrados inteiros; snap45 = direção de 45 em 45°
  function snapVector(sc, o, p, snap45) {
    let a = Math.atan2(p.y - o.y, p.x - o.x);
    if (snap45) a = Math.round(a / (Math.PI / 4)) * (Math.PI / 4);
    const n = Math.max(1, Math.round(Math.hypot(p.x - o.x, p.y - o.y) / sc.cell));
    return { dx: Math.round(Math.cos(a) * n * sc.cell), dy: Math.round(Math.sin(a) * n * sc.cell), n };
  }

  // o ponto está dentro do molde?
  function contains(sc, t, px, py) {
    const n = sizeOf(sc, t), c = sc.cell, L = n * c, e = 0.01 * c;
    const vx = px - t.x, vy = py - t.y;
    if (t.shape === 'circle') return Math.hypot(vx, vy) <= L + e;
    if (t.shape === 'square') {
      const sx = t.dx >= 0 ? 1 : -1, sy = t.dy >= 0 ? 1 : -1;
      const ux = vx * sx, uy = vy * sy;
      return ux >= -e && uy >= -e && ux <= L + e && uy <= L + e;
    }
    const a = angleOf(t), ca = Math.cos(a), sa = Math.sin(a);
    const along = vx * ca + vy * sa, across = -vx * sa + vy * ca;
    if (t.shape === 'line') return along >= -e && along <= L + e && Math.abs(across) <= c / 2 + e;
    if (t.shape === 'cone') {
      if (along <= 0) return false;
      const d = Math.hypot(vx, vy);
      return d <= L + e && Math.abs(Math.atan2(across, along)) <= CONE_HALF + 1e-6;
    }
    return false;
  }
  // contorno do molde (pontos)
  function outline(sc, t) {
    const n = sizeOf(sc, t), c = sc.cell, L = n * c;
    if (t.shape === 'circle') return { circle: { cx: t.x, cy: t.y, r: L } };
    if (t.shape === 'square') {
      const sx = t.dx >= 0 ? 1 : -1, sy = t.dy >= 0 ? 1 : -1;
      return { pts: [[t.x, t.y], [t.x + sx * L, t.y], [t.x + sx * L, t.y + sy * L], [t.x, t.y + sy * L]] };
    }
    const a = angleOf(t), ca = Math.cos(a), sa = Math.sin(a);
    if (t.shape === 'line') {
      const hx = -sa * c / 2, hy = ca * c / 2;
      return { pts: [[t.x + hx, t.y + hy], [t.x + ca * L + hx, t.y + sa * L + hy], [t.x + ca * L - hx, t.y + sa * L - hy], [t.x - hx, t.y - hy]] };
    }
    // cone: dois lados retos e o arco
    const pts = [[t.x, t.y]];
    for (let k = 0; k <= 16; k++) {
      const b = a - CONE_HALF + (2 * CONE_HALF * k) / 16;
      pts.push([t.x + Math.cos(b) * L, t.y + Math.sin(b) * L]);
    }
    return { pts };
  }
  // quadrados atingidos: [[gx, gy], ...]
  function cells(sc, t) {
    const n = sizeOf(sc, t), { ox, oy, c } = off(sc), L = n * c + c;
    const gx0 = Math.floor((t.x - L - ox) / c), gx1 = Math.ceil((t.x + L - ox) / c);
    const gy0 = Math.floor((t.y - L - oy) / c), gy1 = Math.ceil((t.y + L - oy) / c);
    const out = [];
    for (let gy = Math.max(0, gy0); gy <= Math.min(sc.rows - 1, gy1); gy++)
      for (let gx = Math.max(0, gx0); gx <= Math.min(sc.cols - 1, gx1); gx++)
        if (contains(sc, t, ox + (gx + 0.5) * c, oy + (gy + 0.5) * c)) out.push([gx, gy]);
    return out;
  }
  const fmtNum = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  // "4 q · 6 m"
  function distLabel(sc, n) {
    const q = `${n} ${n === 1 ? 'quadrado' : 'quadrados'}`;
    return sc.gridDist ? `${q} · ${fmtNum(n * sc.gridDist)} ${sc.gridUnit || ''}`.trim() : q;
  }
  function templateLabel(sc, t) {
    const n = sizeOf(sc, t);
    const what = t.shape === 'circle' ? 'raio' : t.shape === 'square' ? 'lado' : 'comprimento';
    return `${SHAPE_NAMES[t.shape] || ''} · ${what} ${distLabel(sc, n)}`;
  }

  /* ---------- régua ---------- */
  // ponto da régua: centro do quadrado (free = onde está o mouse)
  function snapCenter(sc, p, free) {
    if (free) return { x: Math.round(p.x), y: Math.round(p.y) };
    const { ox, oy, c } = off(sc);
    return { x: Math.floor((p.x - ox) / c) * c + c / 2 + ox, y: Math.floor((p.y - oy) / c) * c + c / 2 + oy };
  }
  // quadrados de a até b (diagonal conta como 1)
  function steps(sc, a, b) {
    const c = sc.cell;
    return Math.max(Math.abs(Math.round((b.x - a.x) / c)), Math.abs(Math.round((b.y - a.y) / c)));
  }
  // quadrados entre os quadrados onde estão a e b (pontas livres, seguindo o mouse; diagonal conta como 1)
  function cellSteps(sc, a, b) {
    const { ox, oy, c } = off(sc);
    const g = (v, o) => Math.floor((v - o) / c);
    return Math.max(Math.abs(g(b.x, ox) - g(a.x, ox)), Math.abs(g(b.y, oy) - g(a.y, oy)));
  }
  // quadrados por onde a régua passa (para destacar)
  function pathCells(sc, a, b) {
    const { ox, oy, c } = off(sc);
    const n = Math.max(1, steps(sc, a, b));
    const seen = new Set(), out = [];
    for (let k = 0; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n, y = a.y + ((b.y - a.y) * k) / n;
      const gx = Math.floor((x - ox) / c), gy = Math.floor((y - oy) / c);
      const key = gx + ',' + gy;
      if (!seen.has(key)) { seen.add(key); out.push([gx, gy]); }
    }
    return out;
  }

  /* ---------- desenhos ---------- */
  function drawingBox(d) {
    const xs = d.pts.map((p) => p[0]), ys = d.pts.map((p) => p[1]);
    if (d.kind === 'text') {
      const s = d.size || 24, w = String(d.text || '').length * s * 0.56;
      return { x0: d.pts[0][0], y0: d.pts[0][1] - s, x1: d.pts[0][0] + w, y1: d.pts[0][1] + s * 0.3 };
    }
    const pad = (d.width || 3) / 2;
    return { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad };
  }
  // simplifica o traço livre (tira pontos quase em linha) para não guardar milhares de pontos
  function simplify(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = [pts[0]];
    let last = pts[0];
    for (let i = 1; i < pts.length - 1; i++) if (Math.hypot(pts[i][0] - last[0], pts[i][1] - last[1]) >= tol) { keep.push(pts[i]); last = pts[i]; }
    keep.push(pts[pts.length - 1]);
    return keep;
  }

  const api = { SHAPES, SHAPE_NAMES, CONE_HALF, sizeOf, snapOrigin, snapVector, contains, outline, cells, distLabel, templateLabel, snapCenter, steps, cellSteps, pathCells, drawingBox, simplify, fmtNum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroAnnot = api;
})(typeof window !== 'undefined' ? window : globalThis);
