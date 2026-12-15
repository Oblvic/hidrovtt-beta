// Fichas: núcleo compartilhado (charcore), API da ficha custom (documentação x código) e servidor (sheet:ops/roll/catalog).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const vm = require('node:vm');
global.WebSocket = require('ws');
const io = require(path.join(path.dirname(require.resolve('socket.io/package.json')), 'client-dist/socket.io.js'));
const { HostServer } = require('../backend/server');
const storage = require('../backend/storage');
const dice = require('../frontend/shared/dice');
const CC = require('../frontend/shared/charcore');
const DEF = require('../frontend/shared/sheetdefault');
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ack = (socket, event, data) => socket.timeout(3000).emitWithAck(event, data);
const TPL = storage.cleanSheet(JSON.parse(JSON.stringify(DEF.DEFAULT)));

const kael = () => ({
  id: 'kael', name: 'Kael', attrs: { for: 16, des: 14 }, fields: { nivel: 5, defesa: 16 }, skills: { atletismo: 1 },
  res: { pv: { cur: 20, max: 22 } },
  items: [
    { id: 'i1', name: 'Poção', consumable: true, qty: 2, dice: '2d4', mod: 2 },
    { id: 'i2', name: 'Varinha', chargesMax: 3, charges: 1, dice: '1d6' },
    { id: 'i3', name: 'Espada', dice: '1d8', attr: 'for', mod: 1, qty: 1 },
  ],
  abilities: [{ id: 'a1', name: 'Golpe divino', resource: 'pv', resourceCost: 5, usesMax: 2, uses: 2, dice: '2d8' }],
});

/* ======================= núcleo ======================= */
test('charcore: contrato v2 e esquema do sistema', () => {
  const v = CC.view(kael(), TPL, { role: 'jogador', assetUrl: (f) => `/a/${f}` });
  assert.equal(v.version, 2);
  assert.equal(v.level, 5);
  assert.equal(v.ac, 16);
  assert.deepEqual(v.hp, { current: 20, max: 22 });
  assert.deepEqual([v.attributes.for.value, v.attributes.for.mod, v.attributes.for.modText, v.attributes.for.roll], [16, 3, '+3', '1d20+3']);
  assert.equal(v.skills.atletismo.bonus, 6);
  assert.equal(v.initiative.roll, '1d20+2');
  assert.equal(v.gmNotes, undefined, 'jogador não recebe notas do mestre');
  const espada = v.items.find((i) => i.id === 'i3');
  assert.equal(espada.roll, '1d8+4');
  assert.deepEqual(espada.actions, ['use', 'equip', 'remove', 'roll']);
  assert.deepEqual(v.items.find((i) => i.id === 'i2').charges, { current: 1, max: 3 });
  assert.deepEqual(v.abilities[0].resource, { key: 'pv', name: 'Pontos de vida', amount: 5 });
  const s = CC.schema(TPL);
  assert.equal(s.attributes.length, 6);
  assert.equal(s.roles.hp, 'pv');
  assert.ok(s.stats.every((x) => x.calculated));
});

test('charcore: editar por caminho, atalhos, lote atômico, calculados e permissões', () => {
  let r = CC.apply(kael(), TPL, [{ op: 'set', path: 'attributes.for', value: 18 }, { op: 'set', path: 'hp.current', value: 7 }, { op: 'update', values: { name: 'Alaric', level: 6, 'fields.classe': 'Mago' } }], { role: 'jogador' });
  assert.equal(r.ok, true);
  assert.deepEqual([r.character.attrs.for, r.character.res.pv.cur, r.character.name, r.character.fields.nivel, r.character.fields.classe], [18, 7, 'Alaric', 6, 'Mago']);
  const err = (ops, role = 'jogador') => CC.apply(kael(), TPL, ops, { role }).error;
  assert.equal(err([{ op: 'set', path: 'attributes.for.mod', value: 1 }]).code, 'calculado');
  assert.equal(err([{ op: 'set', path: 'stats.prof', value: 9 }]).code, 'calculado');
  assert.equal(err([{ op: 'set', path: 'initiative', value: 9 }]).code, 'calculado');
  assert.equal(err([{ op: 'set', path: 'attributes.sorte', value: 1 }]).code, 'caminho_invalido');
  assert.equal(err([{ op: 'set', path: 'attributes.for', value: 'muito' }]).code, 'valor_invalido');
  assert.equal(err([{ op: 'set', path: 'gmNotes', value: 'x' }]).code, 'permissao');
  assert.equal(err([{ op: 'set', path: 'color', value: '#ff0000' }]).code, 'permissao');
  assert.equal(err([{ op: 'set', path: 'name', value: 'x' }], 'observador').code, 'permissao');
  assert.equal(CC.apply(kael(), TPL, [{ op: 'set', path: 'gmNotes', value: 'x' }], { role: 'mestre' }).ok, true);
  // lote: a segunda falha, a primeira não vale
  r = CC.apply(kael(), TPL, [{ op: 'set', path: 'name', value: 'Novo' }, { op: 'set', path: 'nada.aqui', value: 1 }], { role: 'jogador' });
  assert.equal(r.ok, false);
  // compatibilidade com caminhos da v1
  assert.equal(CC.apply(kael(), TPL, [{ op: 'set', path: 'res.pv.cur', value: 3 }], { role: 'jogador' }).character.res.pv.cur, 3);
});

test('charcore: usar itens e habilidades, catálogo e transferência de regras', () => {
  let r = CC.apply(kael(), TPL, [{ op: 'item.use', id: 'i1' }, { op: 'item.use', id: 'i2' }, { op: 'ability.use', id: 'a1' }], { role: 'jogador' });
  assert.equal(r.ok, true);
  const c = r.character;
  assert.equal(c.items[0].qty, 1, 'consumível gasta 1');
  assert.equal(c.items[1].charges, 0, 'carga gasta');
  assert.equal(c.abilities[0].uses, 1);
  assert.equal(c.res.pv.cur, 15, 'recurso gasto');
  assert.deepEqual(r.rolls.map((x) => x.spec), ['item:i1', 'item:i2', 'ability:a1']);
  assert.equal(CC.apply(c, TPL, [{ op: 'item.use', id: 'i2' }], { role: 'jogador' }).error.code, 'sem_cargas');
  const low = { ...c, res: { pv: { cur: 2, max: 22 } } };
  assert.equal(CC.apply(low, TPL, [{ op: 'ability.use', id: 'a1' }], { role: 'jogador' }).error.code, 'recurso_insuficiente');
  r = CC.apply(c, TPL, [{ op: 'ability.use', id: 'a1' }], { role: 'jogador' });
  assert.equal(CC.apply(r.character, TPL, [{ op: 'ability.use', id: 'a1' }], { role: 'jogador' }).error.code, 'sem_usos');
  assert.equal(CC.apply(r.character, TPL, [{ op: 'ability.restore', id: 'a1' }], { role: 'jogador' }).character.abilities[0].uses, 2);
  // catálogo: o jogador só pega o que recebeu; o mesmo item soma na quantidade
  const catalog = { item: [{ id: 'corda', name: 'Corda', chargesMax: 0 }] };
  assert.equal(CC.apply(kael(), TPL, [{ op: 'item.add', catalogId: 'segredo' }], { role: 'jogador', catalog }).error.code, 'catalogo');
  r = CC.apply(kael(), TPL, [{ op: 'item.add', catalogId: 'corda' }, { op: 'item.add', catalogId: 'corda', quantity: 2 }], { role: 'jogador', catalog });
  const corda = r.character.items.filter((i) => i.src === 'corda');
  assert.equal(corda.length, 1);
  assert.equal(corda[0].qty, 3);
  // o mestre pode proibir criar entradas livres
  const strict = { ...TPL, rules: { ...TPL.rules, playerEntries: false } };
  assert.equal(CC.apply(kael(), strict, [{ op: 'item.add', entry: { name: 'Inventado' } }], { role: 'jogador' }).error.code, 'permissao');
  assert.equal(CC.apply(kael(), strict, [{ op: 'item.add', entry: { name: 'Do mestre' } }], { role: 'mestre' }).ok, true);
});

test('charcore: rolagens pelas regras, vantagem e diferença para sincronizar a ficha nativa', () => {
  const k = kael();
  assert.deepEqual(CC.roll('check:for', k, TPL, { advantage: true }), { ok: true, formula: '2d20kh1+3', label: 'Força (teste) · vantagem' });
  assert.equal(CC.roll('skill:atletismo', k, TPL, { disadvantage: true }).formula, '2d20kl1+6');
  assert.equal(CC.roll('item:i3', k, TPL).formula, '1d8+4');
  assert.equal(CC.roll('initiative', k, TPL).formula, '1d20+2');
  assert.equal(CC.roll('check:sorte', k, TPL).error.code, 'caminho_invalido');
  assert.equal(CC.roll('item:nada', k, TPL).error.code, 'nao_encontrado');
  assert.equal(CC.roll('item:i3', k, TPL, { advantage: true }).error.code, 'valor_invalido', 'vantagem só com d20');
  // dados com "manter o maior/menor"
  const adv = dice.roll('2d20kh1+3', (() => { const s = [0.1, 0.9]; return () => s.shift(); })());
  assert.equal(adv.total, 19 + 3);
  assert.deepEqual(adv.parts[0].kept, [1]);
  assert.equal(dice.roll('2d20kl1', (() => { const s = [0.1, 0.9]; return () => s.shift(); })()).total, 3);
  // diff + apply = a mesma ficha
  const next = JSON.parse(JSON.stringify(k));
  next.attrs.for = 10; next.res.pv.cur = 1; next.items.reverse(); next.items[0].name = 'Lâmina'; next.items.push({ id: 'i9', name: 'Nova', qty: 1 });
  next.abilities = [];
  const r = CC.apply(k, TPL, CC.diff(k, next, TPL), { role: 'jogador' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.character.items.map((i) => i.name), next.items.map((i) => i.name));
  assert.equal(r.character.abilities.length, 0);
  assert.equal(r.character.attrs.for, 10);
});

test('charcore: sistema próprio, sem atributos de D&D', () => {
  const tpl = storage.cleanSheet({
    ...JSON.parse(JSON.stringify(DEF.DEFAULT)),
    attrs: [{ key: 'corpo', name: 'Corpo', abbr: 'COR', def: 2 }, { key: 'mente', name: 'Mente', abbr: 'MEN', def: 2 }],
    skills: [{ key: 'luta', name: 'Luta', attr: 'corpo' }],
    res: [{ key: 'sanidade', name: 'Sanidade', max: 50, color: '#a080ff' }],
    fields: [{ key: 'arquetipo', name: 'Arquétipo', type: 'text' }],
    stats: [],
    rules: { mod: 'v', check: '{score}d6', skill: '{mod+lv}d6', save: '1d6', saves: false },
    roles: { hp: 'sanidade' },
  });
  const c = { id: 'x', name: 'Ana', attrs: { corpo: 3 }, skills: { luta: 2 } };
  const v = CC.view(c, tpl);
  assert.deepEqual(Object.keys(v.attributes), ['corpo', 'mente']);
  assert.deepEqual(v.saves, {});
  assert.deepEqual(v.hp, { current: 50, max: 50 });
  assert.equal(v.level, null);
  assert.equal(CC.roll('check:corpo', c, tpl).formula, '3d6');
  assert.equal(CC.roll('skill:luta', c, tpl).formula, '5d6');
  const r = CC.apply(c, tpl, [{ op: 'set', path: 'hp.current', value: 30 }, { op: 'set', path: 'fields.arquetipo', value: 'Detetive' }], { role: 'jogador' });
  assert.deepEqual([r.character.res.sanidade.cur, r.character.fields.arquetipo], [30, 'Detetive']);
  assert.equal(CC.apply(c, tpl, [{ op: 'set', path: 'level', value: 3 }], { role: 'jogador' }).error.code, 'caminho_invalido');
});

/* ======================= documentação x código ======================= */
function loadSdk() {
  // carrega sheetframe.js num navegador de mentira e executa o SDK que vai para dentro da ficha
  const sent = [];
  const listeners = {};
  const doc = { addEventListener() {}, readyState: 'loading', querySelectorAll: () => [], documentElement: { toggleAttribute() {} }, currentScript: { src: 'http://x/shared/sheetframe.js' } };
  const win = { parent: { postMessage: (m) => sent.push(m) }, addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); }, location: { href: 'http://x/', origin: 'http://x' } };
  const ctx = { window: win, document: doc, console: { log() {}, info() {}, warn() {}, error() {} }, crypto: { getRandomValues: (a) => a }, location: win.location, setTimeout, clearTimeout, Promise, URL };
  win.window = win;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../frontend/shared/sheetframe.js'), 'utf8'), ctx);
  const src = win.HidroSheetFrame.sdkSource();
  const state = { view: CC.view(kael(), TPL), legacy: {}, perms: CC.perms('jogador'), schema: CC.schema(TPL), online: true, preview: false, seq: 1 };
  const ctx2 = { window: { parent: win.parent, addEventListener() {} }, document: doc, console: ctx.console, setTimeout, clearTimeout, Promise };
  ctx2.window.window = ctx2.window;
  vm.createContext(ctx2);
  vm.runInContext(`(${src})(${JSON.stringify({ token: 't', state })})`, ctx2);
  return { HidroVTT: ctx2.window.HidroVTT, hidro: ctx2.window.hidro, sent };
}

test('documentação: a ajuda do editor é a mesma do docs e todo método citado existe', () => {
  const guide = fs.readFileSync(path.join(__dirname, '../docs/FICHAS-CUSTOM.md'), 'utf8');
  const ref = fs.readFileSync(path.join(__dirname, '../docs/FICHAS-CUSTOM-REFERENCIA.md'), 'utf8');
  const help = require('../frontend/shared/sheethelp');
  assert.equal(help.md, guide, 'rode "npm run docs" depois de mudar docs/FICHAS-CUSTOM.md');
  assert.equal(help.ref, ref, 'rode "npm run docs" depois de mudar docs/FICHAS-CUSTOM-REFERENCIA.md');
  const { HidroVTT, hidro } = loadSdk();
  const vtt = HidroVTT.conectar({});
  const md = guide + '\n' + ref; // o guia e a referência só podem citar o que existe
  const refs = new Set([...md.matchAll(/\bvtt\.((?:[a-zA-Z]+\.)*[a-zA-Z]+)/g)].map((m) => m[1]));
  assert.ok(refs.size > 40, 'a documentação cita os métodos');
  const missing = [...refs].filter((r) => r.split('.').reduce((t, p) => (t == null ? t : t[p]), vtt) === undefined);
  assert.deepEqual(missing, [], 'métodos citados na documentação que não existem na API');
  assert.equal(HidroVTT.versao, 2);
  assert.equal(typeof HidroVTT.Erro, 'function');
  for (const k of ['get', 'set', 'roll', 'onData', 'asset', 'items', 'abilities', 'catalog']) assert.ok(hidro[k], `compatibilidade v1: hidro.${k}`);
  // os dados já estão disponíveis antes de a mesa responder
  assert.equal(vtt.dados.name, 'Kael');
  assert.equal(vtt.entrada.ler('attributes.for.mod'), 3);
});

test('documentação: uso incorreto dá erro claro em vez de falhar em silêncio', async () => {
  const { HidroVTT, sent } = loadSdk();
  const vtt = HidroVTT.conectar({});
  await assert.rejects(vtt.saida.rolar(123), (e) => e.code === 'uso_incorreto' && /check:for/.test(e.message));
  await assert.rejects(vtt.saida.item.add({ name: 'x' }), (e) => e.code === 'uso_incorreto' && /create/.test(e.message));
  await assert.rejects(vtt.saida.character.set(5, 1), (e) => e.code === 'uso_incorreto');
  vtt.saida.character.set('hp.current', 3).catch(() => {});
  const req = sent.find((m) => m.t === 'req');
  assert.deepEqual(JSON.parse(JSON.stringify([req.m, req.a.ops[0]])), ['ops', { op: 'set', path: 'hp.current', value: 3 }]);
  assert.equal(req.ch, 't', 'toda mensagem leva o token do canal');
});

/* ======================= servidor ======================= */
async function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hidrovtt-test-'));
  storage.setDataDir(dir);
  const world = storage.createWorld({ name: 'Fichas' });
  const host = new HostServer();
  const probe = net.createServer();
  await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  await host.start({ worldId: world.id, port });
  const clients = [];
  t.after(async () => { clients.forEach((s) => s.disconnect()); await host.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const connect = async () => {
    const s = io(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, forceNew: true });
    clients.push(s);
    await new Promise((resolve, reject) => { s.once('connect', resolve); s.once('connect_error', reject); });
    return s;
  };
  const join = async (data) => { const socket = await connect(); return { socket, ...(await ack(socket, 'player:join', data)) }; };
  return { host, world, port, join };
}

test('servidor: a ficha custom do jogador edita, rola e usa pelas regras, só na ficha dele', async (t) => {
  const f = await fixture(t);
  const id = f.world.id;
  const dani = storage.registerPlayer(id, 'Dani');
  const bia = storage.registerPlayer(id, 'Bia');
  const por = storage.addAsset(id, { name: 'kael.png', data: png });
  storage.saveComp(id, 'character', { ...kael(), players: [dani.id], gmNotes: 'segredo', portrait: por.file, color: '#e8b84a' });
  storage.saveComp(id, 'character', { id: 'mira', name: 'Mira', players: [bia.id] });
  storage.saveComp(id, 'item', { id: 'corda', name: 'Corda', shared: true });
  storage.saveComp(id, 'item', { id: 'segredo', name: 'Artefato', shared: false });
  f.host.compChanged('character');
  const gm = await f.join({ gmKey: f.host.gmKey });
  const p1 = await f.join({ name: 'Dani' });
  const p2 = await f.join({ name: 'Bia' });
  assert.equal((await ack(p1.socket, 'player:setup', { character: 'kael' })).ok, true);
  assert.equal((await ack(p2.socket, 'player:setup', { character: 'mira' })).ok, true);
  const rev0 = storage.getWorld(id).characters.find((c) => c.id === 'kael').rev;

  // editar: grava, sobe a revisão, preserva o que o jogador não pode mexer e avisa o mestre
  const gmSaw = new Promise((r) => gm.socket.once('gm:character', r));
  let r = await ack(p1.socket, 'sheet:ops', { id: 'kael', ops: [{ op: 'set', path: 'attributes.for', value: 18 }, { op: 'set', path: 'hp.current', value: 9 }] });
  assert.equal(r.ok, true);
  assert.equal(r.character.gmNotes, undefined);
  const saved = storage.getWorld(id).characters.find((c) => c.id === 'kael');
  assert.deepEqual([saved.attrs.for, saved.res.pv.cur, saved.gmNotes, saved.rev], [18, 9, 'segredo', rev0 + 1]);
  assert.equal((await gmSaw).attrs.for, 18);
  // não pode: ficha de outro, calculado, cor, notas do mestre
  assert.equal((await ack(p1.socket, 'sheet:ops', { id: 'mira', ops: [{ op: 'set', path: 'name', value: 'x' }] })).error.code, 'permissao');
  assert.equal((await ack(p1.socket, 'sheet:ops', { ops: [{ op: 'set', path: 'attributes.for.mod', value: 9 }] })).error.code, 'calculado');
  assert.equal((await ack(p1.socket, 'sheet:ops', { ops: [{ op: 'set', path: 'color', value: '#000000' }] })).error.code, 'permissao');
  assert.equal((await ack(gm.socket, 'sheet:ops', { ops: [{ op: 'set', path: 'name', value: 'x' }] })).error.code, 'permissao', 'o mestre grava pela mesa, não por aqui');

  // catálogo: só o compartilhado; pegar do catálogo dá uma cópia na ficha
  const cat = await ack(p1.socket, 'sheet:catalog', null);
  assert.deepEqual(cat.items.filter((i) => !i.builtin).map((i) => i.id), ['corda']);
  // lista Padrão (Open5e / dnd-data) vale para todos; ao jogador vai a descrição resumida
  storage.saveBaseSource('open5e', { fetchedAt: '2026-12-14', lists: { item: [{ api: 'srd_dagger', name: 'Dagger', tag: 'Arma simples', dice: '1d4', attr: 'des', book: 'SRD 5.1 (2014)', desc: 'x'.repeat(3000) }] } });
  const cat2 = await ack(p1.socket, 'sheet:catalog', null);
  const dag = cat2.items.find((i) => i.name === 'Dagger' && i.builtin);
  assert.ok(dag && dag.id.startsWith('srd-') && dag.book === 'SRD 5.1 (2014)', 'a lista padrão vem para todos, com o livro');
  assert.ok(dag.desc.length <= 600, 'descrição resumida para o jogador');
  r = await ack(p1.socket, 'sheet:ops', { ops: [{ op: 'item.add', catalogId: dag.id }] });
  assert.equal(r.ok, true, 'o jogador pega da lista padrão');
  assert.equal(r.character.items.at(-1).desc.length, 3000, 'na ficha vai a descrição inteira');
  assert.equal(r.character.items.at(-1).name, 'Dagger');
  assert.equal(cat.items[0].shared, true, 'como na 0.18.1, a marca vem junto');
  assert.equal((await ack(p1.socket, 'sheet:ops', { ops: [{ op: 'item.add', catalogId: 'segredo' }] })).error.code, 'catalogo');
  r = await ack(p1.socket, 'sheet:ops', { ops: [{ op: 'item.add', catalogId: 'corda' }] });
  assert.equal(r.character.items.at(-1).src, 'corda');
  assert.equal(storage.getWorld(id).items.length, 2, 'não criou item novo no catálogo');

  // rolar: fórmula pelas regras, em nome do personagem, com retrato; o resultado volta
  const seen = [];
  p2.socket.on('chat', (m) => seen.push(m));
  r = await ack(p1.socket, 'sheet:roll', { spec: 'check:for', options: { advantage: true } });
  assert.equal(r.ok, true);
  assert.equal(r.roll.formula, '2d20kh1+4');
  await delay(60);
  const msg = seen.find((m) => m.roll);
  assert.deepEqual([msg.from, msg.as, msg.portrait, msg.player], ['Kael', 'kael', por.file, 'Dani']);
  // só mestre: a outra jogadora não vê
  seen.length = 0;
  await ack(p1.socket, 'sheet:roll', { spec: 'skill:atletismo', options: { mode: 'mestre' } });
  await delay(60);
  assert.equal(seen.length, 0);
  assert.equal((await ack(p1.socket, 'sheet:roll', { spec: 'check:sorte' })).error.code, 'caminho_invalido');

  // usar: o servidor gasta e rola sozinho
  r = await ack(p1.socket, 'sheet:ops', { ops: [{ op: 'item.use', id: 'i2' }] });
  assert.deepEqual(r.results[0], { ok: true, consumed: 'charge', charges: 0, quantity: 1 });
  await delay(60);
  assert.ok(seen.some((m) => m.roll && m.as === 'kael' && m.roll.label === 'Varinha'));
  assert.equal((await ack(p1.socket, 'sheet:ops', { ops: [{ op: 'item.use', id: 'i2' }] })).error.code, 'sem_cargas');

  // chat "como personagem": jogador não fala como a ficha de outro; o mestre fala como qualquer uma
  seen.length = 0;
  p1.socket.emit('chat', { text: '/r 1d20 teste', as: 'mira' });
  gm.socket.emit('chat', { text: 'Olá', as: 'mira', ref: 'abc' });
  await delay(80);
  assert.equal(seen.find((m) => m.roll).as, undefined);
  assert.deepEqual(['from', 'as', 'ref'].map((k) => seen.find((m) => m.text).ref && seen.find((m) => m.text)[k]), ['Mira', 'mira', 'abc']);

  // retrato que apareceu em mensagem pública fica liberado para quem viu
  const img = await fetch(`http://127.0.0.1:${f.port}/campaign/asset/${por.file}?session=${p2.assetToken}`);
  assert.equal(img.status, 200);
  await img.arrayBuffer();
});

test('servidor: mestre e jogador na mesma ficha sincronizam e não apagam a edição um do outro', async (t) => {
  const f = await fixture(t);
  const id = f.world.id;
  const dani = storage.registerPlayer(id, 'Dani');
  storage.saveComp(id, 'character', { ...kael(), players: [dani.id] });
  f.host.compChanged('character');
  const gm = await f.join({ gmKey: f.host.gmKey });
  const a = await f.join({ name: 'Dani' });
  assert.equal((await ack(a.socket, 'player:setup', { character: 'kael' })).ok, true);
  // a ficha é de um jogador por vez
  const b = await f.join({ name: 'Bia' });
  assert.equal((await ack(b.socket, 'player:setup', { character: 'kael' })).ok, false);
  // jogador muda; o mestre recebe a versão nova (é a cópia que a mesa dele usa)
  const gmCopy = new Promise((r) => gm.socket.once('gm:character', r));
  await ack(a.socket, 'sheet:ops', { ops: [{ op: 'set', path: 'attributes.des', value: 8 }] });
  const fresh = await gmCopy;
  // o mestre edita outro campo a partir da cópia recebida (como a mesa faz pelo IPC) e o jogador recebe
  const got = new Promise((r) => a.socket.once('sheet', r));
  storage.saveComp(id, 'character', { ...fresh, fields: { ...fresh.fields, classe: 'Bardo' } });
  f.host.compChanged('character');
  const pushed = await got;
  assert.deepEqual([pushed.character.attrs.des, pushed.character.fields.classe], [8, 'Bardo']);
  assert.equal(pushed.character.gmNotes, undefined);
  // duas edições do jogador seguidas em campos diferentes, sem esperar: as duas valem
  await Promise.all([
    ack(a.socket, 'sheet:ops', { ops: [{ op: 'set', path: 'hp.current', value: 4 }] }),
    ack(a.socket, 'sheet:ops', { ops: [{ op: 'set', path: 'fields.origem', value: 'Elfo' }] }),
  ]);
  const c = storage.getWorld(id).characters.find((x) => x.id === 'kael');
  assert.deepEqual([c.attrs.des, c.fields.classe, c.res.pv.cur, c.fields.origem], [8, 'Bardo', 4, 'Elfo']);
});

test('ficha padrão 0.20: descanso, testes contra a morte, inspiração e troca automática do modelo antigo', () => {
  const C = require('../frontend/shared/charcore');
  const S = require('../frontend/shared/sheetdefault');
  const storage = require('../backend/storage');
  const D = S.DEFAULT;
  // recursos "vazios" começam em 0
  const v0 = C.view({ name: 'K' }, D);
  assert.deepEqual(v0.deathSaves, { successes: 0, failures: 0 });
  assert.equal(v0.inspiration, false);
  // descanso curto recarrega só o que recarrega em descanso curto
  const c = { name: 'K', fields: { nivel: 4 }, res: { pv: { cur: 3, max: 30 }, dv: { cur: 0, max: 4 }, morte_falha: { cur: 2, max: 3 } },
    abilities: [{ id: 'a', name: 'Fúria', usesMax: 2, uses: 0, recharge: 'descanso longo' }, { id: 'b', name: 'Ki', usesMax: 3, uses: 0, recharge: 'descanso curto' }] };
  let r = C.apply(c, D, [{ op: 'rest', kind: 'short' }], { role: 'jogador' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.character.abilities.map((a) => a.uses), [0, 3]);
  assert.equal(r.character.res.pv.cur, 3);
  // descanso longo: vida cheia, metade dos dados de vida, zera os testes contra a morte, recarrega tudo, anuncia no chat
  r = C.apply(c, D, [{ op: 'rest', kind: 'long' }], { role: 'jogador' });
  assert.equal(r.character.res.pv.cur, 30);
  assert.equal(r.character.res.dv.cur, 4); // descanso longo devolve todos os dados de vida
  assert.equal(r.character.res.morte_falha.cur, 0);
  assert.deepEqual(r.character.abilities.map((a) => a.uses), [2, 3]);
  assert.match(r.announce[0].text, /Descanso longo/); assert.equal(r.announce[0].kind, 'rest');
  assert.equal(C.apply(c, D, [{ op: 'rest', kind: 'soneca' }], { role: 'jogador' }).error.code, 'valor_invalido');
  assert.equal(C.apply(c, D, [{ op: 'rest', kind: 'long' }], { role: 'observador' }).error.code, 'permissao');
  // o modelo padrão antigo (sem mudanças) vira o novo, mantendo o que o mestre configurou
  const old = {
    attrs: D.attrs, skills: D.skills, stats: D.stats.slice(0, 2), rules: D.rules,
    res: [{ key: 'pv', name: 'Vida', max: 12, color: '#ff0000' }, { key: 'criticos', name: 'Acertos críticos', max: 5, color: '#ff5a5a' }],
    fields: [{ key: 'classe', name: 'Classe', type: 'text' }, { key: 'nivel', name: 'Nível', type: 'number' }, { key: 'defesa', name: 'CA', type: 'number' }, { key: 'desloc', name: 'Deslocamento', type: 'text' }],
    roles: { hp: 'pv', level: 'nivel', ac: 'defesa', speed: 'desloc', initiative: 'iniciativa' },
    layout: { w: 800, h: 548, theme: {}, blocks: S.PREV_LAYOUT.map(([id, type, x, y, w, h]) => ({ id, type, x, y, w, h, p: {} })) },
  };
  const up = storage.cleanSheet(old);
  assert.equal(up.layout.h, D.layout.h);
  assert.equal(up.layout.ornate, true);
  assert.ok(up.layout.blocks.some((b) => b.type === 'death'));
  assert.equal(up.res.find((x) => x.key === 'pv').name, 'Vida');
  assert.ok(up.res.some((x) => x.key === 'criticos'));
  assert.equal(up.res.find((x) => x.key === 'morte_ok').empty, true);
  assert.equal(up.roles.hitDice, 'dv');
  // um layout mexido pelo mestre fica como está
  const moved = structuredClone(old); moved.layout.blocks[0].x = 40;
  assert.equal(storage.cleanSheet(moved).layout.blocks.length, S.PREV_LAYOUT.length);
});

test('0.21: teste contra a morte pelo d20, espaços de magia, catálogos de características e migração da 0.20', () => {
  const C = require('../frontend/shared/charcore');
  const S = require('../frontend/shared/sheetdefault');
  const D = S.DEFAULT;
  let c = { name: 'K', res: { pv: { cur: 0, max: 20 }, magia1: { cur: 0, max: 4 }, magia2: { cur: 1, max: 3 } } };
  const mark = (total) => { const r = C.apply(c, D, [{ op: 'death.mark', total }], { role: 'jogador' }); assert.equal(r.ok, true); c = r.character; return r; };
  assert.equal(mark(10).announce.length, 0); assert.equal(c.res.morte_ok.cur, 1);   // 10 ou mais: sucesso, sem aviso extra
  assert.equal(mark(9).announce.length, 0); assert.equal(c.res.morte_falha.cur, 1); // abaixo de 10: falha, sem aviso extra
  assert.match(mark(1).announce[0].text, /Falha completa/);       // 1 natural: duas falhas, com aviso
  assert.equal(c.res.morte_falha.cur, 3);
  assert.match(mark(20).announce[0].text, /Crítico/);             // 20 natural: volta com 1 PV e zera
  assert.equal(c.res.pv.cur, 1); assert.equal(c.res.morte_falha.cur, 0);
  const r = C.apply(c, D, [{ op: 'rest', kind: 'long' }], { role: 'jogador' });
  assert.equal(r.character.res.magia1.cur, 4); assert.equal(r.character.res.magia2.cur, 3);
  assert.match(r.announce[0].text, /Espaços de magia/);
  // catálogos novos são guardados e limpos pelo storage
  const os2 = require('node:os'), fs2 = require('node:fs'), path2 = require('node:path');
  const dir = fs2.mkdtempSync(path2.join(os2.tmpdir(), 'hv-traits-'));
  storage.setDataDir(dir);
  const w = storage.createWorld({ name: 'T' });
  const cls = storage.saveComp(w.id, 'class', { name: 'Guerreiro', hitDie: 'd10', evil: 1 });
  assert.equal(cls.hitDie, 'd10'); assert.equal(cls.shared, true); assert.equal(cls.evil, undefined);
  storage.saveComp(w.id, 'language', { name: 'Élfico' });
  const again = storage.getWorld(w.id);
  assert.deepEqual(again.classes.map((x) => x.name), ['Guerreiro']);
  assert.deepEqual(again.languages.map((x) => x.name), ['Élfico']);
  assert.equal(again.sheet.layout.blocks.some((b) => b.type === 'traits'), true);
  // o padrão da 0.20, sem mudanças, passa para o novo
  const old = structuredClone(D);
  old.layout.blocks = [['b1', 'title', 20, 20, 520, 70], ...S.LAYOUT_020].map(([id, type, x, y, ww, h]) => ({ id, type, x, y, w: ww, h, p: {} }));
  old.res = D.res.filter((x) => !/^magia/.test(x.key));
  const up = storage.cleanSheet(old);
  assert.ok(up.layout.blocks.some((b) => b.type === 'traits'));
  assert.ok(!up.layout.blocks.some((b) => b.type === 'slots'));
  assert.ok(up.res.some((x) => x.key === 'magia9'));
  // o padrão da 0.21 (com o quadro de espaços de magia) também passa para o novo
  const old21 = structuredClone(D);
  old21.layout.blocks = [['b1', 'title', 20, 20, 470, 70], ...S.LAYOUT_020.filter(([id]) => !/^b(1[6-9]|2[0-2])$/.test(id)), ['b16', 'traits', 554, 422, 290, 712], ['b23', 'slots', 20, 1022, 520, 112]].map(([id, type, x, y, ww, h]) => ({ id, type, x, y, w: ww, h, p: {} }));
  assert.ok(!storage.cleanSheet(old21).layout.blocks.some((b) => b.type === 'slots'));
  fs2.rmSync(dir, { recursive: true, force: true });
});

test('0.22: bônus extra e vantagem/desvantagem na rolagem do atributo', () => {
  const C = require('../frontend/shared/charcore');
  const D = require('../frontend/shared/sheetdefault').DEFAULT;
  const c = { name: 'K', attrs: { for: 16 } };
  assert.equal(C.roll('check:for', c, D, { bonus: 2 }).formula, '1d20+3+2');
  assert.equal(C.roll('check:for', c, D, { advantage: true, bonus: -1 }).formula, '2d20kh1+3-1');
  assert.equal(C.roll('check:for', c, D, { disadvantage: true }).formula, '2d20kl1+3');
});

test('0.22.1: API das fichas custom — características, dado de vida, XP e espaços de magia', () => {
  const C = require('../frontend/shared/charcore');
  const D = require('../frontend/shared/sheetdefault').DEFAULT;
  const c = { name: 'K', fields: { nivel: 3, classe: 'Paladino', dado_vida: 'd10' }, res: { magia1: { cur: 2, max: 4 } } };
  const v = C.view(c, D);
  assert.deepEqual(v.traits.find((t) => t.field === 'classe').values, ['Paladino']);
  assert.equal(v.hitDice.die, 'd10');
  assert.equal(v.xpNext, 2700);
  assert.deepEqual(v.spellSlots, [{ level: 1, key: 'magia1', current: 2, max: 4 }]);
  const r = C.apply(c, D, [{ op: 'trait.add', field: 'classe', name: 'Mago' }, { op: 'trait.add', field: 'classe', name: 'mago' }, { op: 'trait.remove', field: 'classe', name: 'PALADINO' }], { role: 'jogador' });
  assert.equal(r.ok, true);
  assert.equal(r.character.fields.classe, 'Mago');
  assert.equal(C.apply(c, D, [{ op: 'trait.add', field: 'nivel', name: 'x' }], { role: 'jogador' }).error.code, 'caminho_invalido');
  assert.equal(C.apply(c, D, [{ op: 'trait.remove', field: 'classe', name: 'Bardo' }], { role: 'jogador' }).error.code, 'nao_encontrado');
});

test('0.24: lista Padrão da Open5e e da pasta do dnd-data, com livros', async () => {
  const O = require('../frontend/shared/open5eapi');
  const DD = require('../frontend/shared/dnddata');
  const B = require('../frontend/shared/catalogbase');
  const doc = (key, name) => ({ key, name, type: 'SOURCE', display_name: name, publisher: { name: 'X', key: 'x' } });
  // conversão (formato dos serializers da Open5e v2)
  const ranges = { srd_shortbow: { range: 80, long_range: 320 } };
  const bow = O.convert.item({ key: 'srd_shortbow', name: 'Shortbow', desc: 'A shortbow', category: { key: 'weapon', name: 'Weapon' }, weight: '2.000', weight_unit: 'lb', cost: '25.00', document: doc('srd-2014'),
    weapon: { key: 'srd_shortbow', name: 'Shortbow', damage_dice: '1d6', damage_type: { name: 'Piercing', key: 'piercing' }, is_simple: true, is_improvised: false, properties: [{ property: { name: 'Ammunition' }, detail: 'range 80/320' }, { property: { name: 'Two-Handed' }, detail: null }] } }, ranges);
  assert.deepEqual([bow.tag, bow.dice, bow.attr, bow.range, bow.value, bow.weight, bow.icon], ['Arma simples', '1d6', 'des', '24/96 m', '25 PO', '0,9 kg', 'arco']);
  assert.equal(bow.details, 'Perfurante · munição (24/96 m), duas mãos');
  const mail = O.convert.item({ name: 'Chain Mail', category: { key: 'armor' }, cost: '75.00', armor: { name: 'Chain Mail', ac_base: 16, ac_display: '16', ac_add_dexmod: false, ac_cap_dexmod: null, strength_score_required: 13, grants_stealth_disadvantage: true } }, {});
  assert.deepEqual([mail.tag, mail.details], ['Armadura pesada', 'CA 16 · For 13 · desvantagem em Furtividade']);
  const bag = O.convert.item({ name: 'Bag of Holding', desc: 'Big bag.', category: { key: 'wondrous-item' }, rarity: { key: 'uncommon', name: 'Uncommon' }, requires_attunement: false }, {});
  assert.deepEqual([bag.tag, bag.details, bag.magic], ['Item maravilhoso', 'Incomum', true]);
  assert.equal(O.convert.item({ name: 'Rope', cost: '0.10' }, {}).value, '1 PP');
  const fb = O.convert.spell({ name: 'Fireball', level: 3, school: { key: 'evocation' }, verbal: true, somatic: true, material: true, material_specified: 'bat guano', duration: 'instantaneous', range_text: '150 feet', casting_time: 'action', damage_roll: '8d6', damage_types: ['fire'], saving_throw_ability: 'dexterity', desc: 'Boom.', higher_level: 'More.', classes: [{ name: 'Wizard' }] });
  assert.deepEqual([fb.tag, fb.dice, fb.range, fb.cost, fb.icon], ['Magia nível 3', '8d6', '45 m', '1 ação', 'fogo']);
  assert.equal(fb.details, 'Evocação · V, S, M · instantânea · resistência de Des · fogo');
  assert.match(fb.desc, /\*\*Material\.\*\* bat guano[\s\S]*Boom\.[\s\S]*\*\*Em níveis maiores\.\*\* More\.[\s\S]*Wizard/);
  const dw = O.convert.species({ name: 'Dwarf', desc: 'Short.', traits: [{ name: 'Ability Score Increase', desc: 'Your Constitution score increases by 2.' }, { name: 'Speed', desc: 'Your base walking speed is 25 feet.' }, { name: 'Size', desc: 'Your size is Medium.' }, { name: 'Darkvision', desc: 'See.' }] });
  assert.deepEqual([dw.tag, dw.details], ['Média', 'Con +2 · 7,5 m · Darkvision']);
  assert.match(dw.desc, /\*\*Darkvision\.\*\* See\./);
  const wiz = O.convert.klass({ name: 'Wizard', hit_dice: 'D6', saving_throws: [{ name: 'int' }, { name: 'wis' }], caster_type: 'FULL', features: [{ name: 'Spellcasting', desc: 'Cast.', gained_at: [{ level: 1 }] }, { name: 'Ability Score Improvement', desc: 'ASI.', gained_at: [{ level: 4 }, { level: 8 }] }] }, {});
  assert.deepEqual([wiz.hitDie, wiz.details], ['d6', 'Dado de vida d6 · Resistências: Int, Sab · conjurador completo']);
  assert.match(wiz.desc, /\*\*Nível 1 · Spellcasting\.\*\* Cast\.[\s\S]*\*\*Nível 4 · Ability Score Improvement\.\*\*/);
  assert.equal(O.convert.klass({ name: 'School of Evocation', subclass_of: { key: 'srd_wizard', name: 'Wizard' }, features: [] }, { srd_wizard: 'D6' }).hitDie, 'd6', 'subclasse herda o dado de vida');
  assert.equal(O.convert.feat({ name: 'Alert', type: 'Origin', desc: 'You gain the following benefits.', benefits: [{ desc: 'Add PB to Initiative.' }] }).details, 'Add PB to Initiative.');
  // download: segue as páginas ("next"), junta as listas e marca o livro
  const DB = {
    items: [{ key: 'srd_shortbow', name: 'Shortbow', category: { key: 'weapon' }, document: doc('srd-2014'), weapon: { key: 'srd_shortbow', name: 'Shortbow', damage_dice: '1d6', is_simple: true, properties: [] } }, { key: 'srd_lute', name: 'Lute', category: { key: 'musical-instrument' }, document: doc('srd-2014') }],
    magicitems: [{ key: 'vom_x', name: 'Odd Ring', category: { key: 'ring' }, rarity: { key: 'rare' }, document: doc('vom', 'Vault of Magic') }],
    weapons: [{ key: 'srd_shortbow', name: 'Shortbow', range: 80, long_range: 320, is_simple: true, document: doc('srd-2014') }],
    spells: Array.from({ length: 250 }, (_, i) => ({ key: 'deepm_s' + i, name: 'Spell ' + i, level: i % 10, document: doc('deepm') })),
    species: [], classes: [{ key: 'srd_wizard', name: 'Wizard', hit_dice: 'D6', document: doc('srd-2014') }], backgrounds: [], feats: [],
    languages: [{ key: 'draconic', name: 'Draconic', is_exotic: true, desc: 'Typical speakers include dragons.', document: doc('core') }],
  };
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    const u = new URL(url); const ep = u.pathname.split('/')[2]; const lim = +u.searchParams.get('limit'); const pg = +(u.searchParams.get('page') || 1);
    const all = DB[ep] || [];
    return { ok: true, json: async () => ({ count: all.length, next: pg * lim < all.length ? `https://api.open5e.com/v2/${ep}/?limit=${lim}&page=${pg + 1}` : null, results: all.slice((pg - 1) * lim, pg * lim) }) };
  };
  const prog = [];
  const data = await O.baixar(fetchFn, (p) => prog.push(p));
  assert.ok(urls.every((u) => u.startsWith('https://api.open5e.com/v2/')));
  assert.equal(urls.filter((u) => u.includes('/spells/')).length, 3, '250 magias = 3 páginas de 100');
  assert.equal(data.lists.ability.length, 250);
  assert.deepEqual(data.lists.item.map((e) => [e.name, e.book]), [['Lute', 'SRD 5.1 (2014)'], ['Odd Ring', 'Vault of Magic'], ['Shortbow', 'SRD 5.1 (2014)']]);
  assert.equal(data.lists.item.find((e) => e.name === 'Shortbow').range, '24/96 m', 'o alcance vem da lista de armas');
  assert.ok(data.lists.proficiency.some((p) => p.name === 'Lute' && p.tag === 'Ferramenta') && data.lists.proficiency.some((p) => p.name === 'Light Armor'));
  assert.equal(data.lists.language[0].tag, 'Exótica');
  assert.ok(prog.length >= 10);
  await assert.rejects(O.baixar(async () => { throw new Error('offline'); }), /Open5e/);
  await assert.rejects(O.baixar(async () => ({ ok: true, json: async () => ({ count: 1, results: [], next: 'https://evil.example/x' }) })), /estranho/, 'não segue endereço de fora da Open5e');

  // dnd-data: arquivos que o mestre tem no computador (formato { name, description, properties, publisher, book })
  const dd = DD.converter({
    items: [
      { name: 'Longsword', description: 'Martial Melee Weapon Damage: 1d8 Slashing Properties: Versatile (1d10) Weight: 3 lb. Cost: 15 GP', properties: { 'Item Type': 'Melee Weapon', Properties: 'Versatile' }, book: "Player's Handbook (2024)" },
      { name: 'Longsword', description: 'dup', properties: { 'Item Type': 'Melee Weapon' }, book: "Player's Handbook (2024)" },
      { name: 'Flame Tongue Longsword', description: 'Weapon (longsword), rare', properties: { 'Item Type': 'Weapon (longsword)', 'Item Rarity': 'rare', 'Requires Attunement': 'requires attunement' }, book: "Dungeon Master's Guide (2024)" },
      { name: 'Potion of Healing', description: 'Potion of Healing Potion, common You regain 2d4 + 2 hit points when you drink this potion.', properties: { 'Item Type': 'Adventuring Gear' }, book: 'Free Basic Rules (2014)' },
    ],
    spells: [{ name: 'Fireball', description: 'Boom.', properties: { Level: 3, School: 'Evocation', 'Casting Time': '1 action', Range: '150 feet', Components: 'V S M', Duration: 'Instantaneous', Save: 'Dexterity', Damage: '8d6', 'Damage Type': 'Fire', Material: 'bat guano' }, book: 'Free Basic Rules (2024)' }],
    classes: [{ name: 'Wizard', description: 'Hit Points Hit Dice: 1d6 per wizard level', properties: { 'Data-x': 1, 'data-Saving Throws': '["Intelligence","Wisdom"]', 'Caster Progression': 'full' }, book: 'Free Basic Rules (2014)' }],
    species: [{ name: 'Dwarf', description: 'These D&D 5E Free Basic Rules only contain a fraction of the content available on Roll20. Stout folk.', properties: { Size: 'Medium', Speed: 25, 'data-Ability Score Increase': '{"Constitution":"2"}' }, book: 'Free Basic Rules (2014)' }],
    backgrounds: [{ name: 'Soldier', description: 'Ability Scores Strength Feat Savage Attacker Skill Proficiencies Athletics and Intimidation Tool Proficiency Gaming Set', properties: {}, book: "Player's Handbook (2024)" }],
  });
  const ls = dd.lists.item.find((e) => e.name === 'Longsword');
  assert.deepEqual([ls.tag, ls.dice, ls.attr, ls.value, ls.weight, ls.book], ['Arma marcial', '1d8', 'for', '15 PO', '1,35 kg', "Player's Handbook (2024)"]);
  assert.equal(dd.lists.item.filter((e) => e.name === 'Longsword').length, 1, 'repetido do mesmo livro entra uma vez');
  const ft = dd.lists.item.find((e) => e.name === 'Flame Tongue Longsword');
  assert.deepEqual([ft.dice, ft.details], ['1d8', 'Raro · sintonização'], 'arma mágica usa o dado da arma comum');
  const ph = dd.lists.item.find((e) => e.name === 'Potion of Healing');
  assert.deepEqual([ph.tag, ph.dice, ph.consumable], ['Poção', '2d4+2', true]);
  const dfb = dd.lists.ability[0];
  assert.deepEqual([dfb.tag, dfb.dice, dfb.range, dfb.cost, dfb.details], ['Magia nível 3', '8d6', '45 m', '1 ação', 'Evocação · V, S, M · instantânea · resistência de Des · fogo']);
  assert.deepEqual([dd.lists.class[0].hitDie, dd.lists.class[0].details], ['d6', 'Dado de vida d6 · Resistências: Int, Sab · conjurador completo']);
  assert.deepEqual([dd.lists.race[0].tag, dd.lists.race[0].details, dd.lists.race[0].desc], ['Média', 'Con +2 · 7,5 m', 'Stout folk.'], 'sem a propaganda do Roll20');
  assert.match(dd.lists.background[0].details, /^Perícias: Athletics and Intimidation · Talento: Savage Attacker$/);
  assert.throws(() => DD.converter({}), /dnd-data/);

  // guardar: cada fonte entra e sai sozinha; ids curtos e estáveis; livro e fonte guardados
  const os2 = require('node:os'), fs2 = require('node:fs'), path2 = require('node:path');
  const dir = fs2.mkdtempSync(path2.join(os2.tmpdir(), 'hv-base-'));
  storage.setDataDir(dir);
  assert.deepEqual(storage.getBaseCatalog().lists, {}, 'nada carregado ainda');
  storage.saveBaseSource('open5e', data);
  let base = storage.saveBaseSource('dnd-data', { ...dd, lists: { ...dd.lists, item: [...dd.lists.item, { name: '<script>', dice: 'rm -rf', book: 'x' }] } });
  assert.deepEqual(Object.keys(base.sources).sort(), ['dnd-data', 'open5e']);
  assert.equal(base.sources['dnd-data'].count, Object.values(dd.lists).reduce((n, l) => n + l.length, 0) + 1);
  assert.ok(Object.values(base.lists).flat().every((e) => /^srd-[a-z0-9-]+$/.test(e.id) && e.id.length <= 40 && e.builtin && e.book));
  assert.equal(new Set(base.lists.item.map((e) => e.id)).size, base.lists.item.length, 'ids únicos');
  assert.equal(base.lists.item.find((e) => e.name === '<script>').dice, '', 'a limpeza do storage vale para as fontes');
  const before = storage.getBaseCatalog().lists.item.find((e) => e.name === 'Shortbow').id;
  base = storage.saveBaseSource('open5e', data);
  assert.equal(base.lists.item.find((e) => e.name === 'Shortbow').id, before, 'atualizar mantém os ids');
  assert.equal(base.lists.item.filter((e) => e.fonte === 'dnd-data').length, 4, 'atualizar a Open5e não mexe no dnd-data');
  base = storage.removeBaseSource('dnd-data');
  assert.deepEqual(Object.keys(base.sources), ['open5e']);
  assert.ok(base.lists.item.every((e) => e.fonte === 'open5e'));
  // arquivo antigo (0.23.1, uma fonte só) ainda abre
  fs2.writeFileSync(path2.join(dir, '.catalogo-padrao.json'), JSON.stringify({ source: 'D&D 5e API', fetchedAt: '2026-12-14', lists: { item: [{ id: 'srd-item-dagger', name: 'Dagger' }] } }));
  base = storage.getBaseCatalog();
  assert.deepEqual([base.lists.item[0].id, base.lists.item[0].fonte, Object.keys(base.sources)[0]], ['srd-item-dagger', 'legado', 'legado']);
  // a lista do jogo: livros agrupados por fonte; a do mestre esconde a padrão de mesmo nome
  B.set(storage.saveBaseSource('open5e', data));
  assert.deepEqual(B.books('item').map((g) => g.fonte).sort(), ['legado', 'open5e']);
  assert.ok(B.books('item').find((g) => g.fonte === 'open5e').books.some((b) => b.name === 'Vault of Magic' && b.n === 1));
  assert.equal(B.merge('class', [{ id: 'classe-1', name: 'wizard' }]).length, 1);
  // filtros avançados: escola, classes, concentração, raridade, subclasse… ficam guardados em meta
  assert.deepEqual(fb.meta, { level: 3, school: 'Evocação', classes: ['Wizard'], conc: false, ritual: false });
  assert.deepEqual(O.convert.klass({ name: 'Evoker', subclass_of: { key: 'w', name: 'Wizard' }, features: [] }, { w: 'D6' }).meta, { sub: true, parent: 'Wizard', caster: '' });
  assert.deepEqual(bag.meta, { rarity: 2, attune: false, magic: true });
  base = storage.saveBaseSource('open5e', { lists: { ability: [{ ...fb, api: 'fb', book: 'SRD' }, { name: 'X', meta: { level: 99, school: 7, classes: ['A', 'A', ''], conc: 'sim', evil: 1 } }] } });
  assert.deepEqual(base.lists.ability.find((e) => e.name === 'Fireball').meta, { level: 3, school: 'Evocação', classes: ['Wizard'] }, 'sim/não falsos não ocupam espaço');
  assert.equal(base.lists.ability.find((e) => e.name === 'X').meta.classes.length, 1, 'meta limpa');
  assert.equal(base.lists.ability.find((e) => e.name === 'X').meta.level, undefined);

  // D&D 5e API em português: só o que está traduzido (raças, línguas, antecedente, talento)
  const PT = require('../frontend/shared/dnd5eapi');
  const PTDB = {
    races: { results: [{ index: 'dwarf' }] }, 'races/dwarf': { index: 'dwarf', name: 'Anão', speed: 7.5, size: 'Médio', ability_bonuses: [{ ability_score: { index: 'con' }, bonus: 2 }], alignment: 'Leal.', traits: [{ name: 'Visão no Escuro' }], subraces: [{ name: 'Anão da Colina' }] },
    languages: { results: [{ index: 'draconic' }] }, 'languages/draconic': { name: 'Dracônico', type: 'Exotic', typical_speakers: ['Dragões'], script: 'Dracônico' },
    backgrounds: { results: [{ index: 'acolyte' }] }, 'backgrounds/acolyte': { name: 'Acólito', starting_proficiencies: [{ name: 'Perícia: Intuição' }], feature: { name: 'Abrigo dos Fiéis', desc: ['Respeito.'] } },
    feats: { results: [{ index: '../x' }, { index: 'grappler' }] }, 'feats/grappler': { name: 'Imobilizador', prerequisites: [{ ability_score: { index: 'str' }, minimum_score: 13 }], desc: ['Você agarra.'] },
  };
  const ptUrls = [];
  const pt = await PT.baixar(async (url) => { ptUrls.push(url); const k = url.replace('https://www.dnd5eapi.co/api/2014/', '').replace(/\?lang=pt-BR$/, ''); return { ok: true, json: async () => PTDB[k] || {} }; });
  assert.ok(ptUrls.every((u) => u.endsWith('?lang=pt-BR')), 'pede em português');
  assert.ok(!ptUrls.some((u) => u.includes('..')), 'índice estranho é ignorado');
  assert.deepEqual([pt.lists.race[0].name, pt.lists.race[0].details, pt.lists.race[0].book], ['Anão', 'Con +2 · 7,5 m · Visão no Escuro', 'SRD 5.1 (português)']);
  assert.match(pt.lists.race[0].desc, /\*\*Sub-raças\.\*\* Anão da Colina/);
  assert.deepEqual([pt.lists.language[0].tag, pt.lists.background[0].details, pt.lists.origin[0].details], ['Exótica', 'Perícias: Intuição · Característica: Abrigo dos Fiéis', 'Pré-requisito: For 13']);
  base = storage.saveBaseSource('dnd5eapi', pt);
  assert.equal(base.sources.dnd5eapi.label, 'D&D 5e API (português)');
  fs2.rmSync(dir, { recursive: true, force: true });
});

test('0.25: ficha padrão de D&D e listas Padrão só em D&D 5e e sistema próprio', () => {
  const SY = require('../frontend/shared/systems');
  assert.ok(SY.completo('D&D 5e (2024)') && SY.completo('D&D 5e (2014)'));
  assert.ok(SY.completo('Meu Sistema Caseiro') && SY.completo(''), 'sistema próprio e campanha antiga sem sistema');
  assert.ok(!SY.completo('Tormenta20') && !SY.completo('Call of Cthulhu 7e'));
  const S = require('../frontend/shared/sheetdefault');
  assert.equal(S.forSystem('D&D 5e (2024)'), S.DEFAULT);
  assert.equal(S.forSystem('Tormenta20'), S.GENERIC);
  // campanha nova (sem modelo guardado): D&D ganha a ficha padrão, os outros só o básico
  const g = storage.cleanSheet(undefined, 'Tormenta20');
  assert.deepEqual([g.attrs.length, g.skills.length, g.layout.ornate, g.layout.blocks.map((b) => b.type).join(',')], [0, 0, false, 'title,portrait,res,items,abilities,notes']);
  assert.equal(storage.cleanSheet(undefined, 'D&D 5e (2014)').layout.ornate, true);
  assert.equal(storage.cleanSheet(undefined, 'Sistema do Hidro').attrs.length, 6);
  // o modelo antigo de D&D não é trocado sozinho pela ficha nova fora de D&D / sistema próprio
  const old = JSON.parse(JSON.stringify(S.DEFAULT));
  old.layout.blocks = S.PREV_LAYOUT.map(([id, type, x, y, w, h]) => ({ id, type, x, y, w, h, p: {} }));
  assert.ok(storage.cleanSheet(old, 'D&D 5e (2024)').layout.blocks.some((b) => b.type === 'traits'), 'em D&D atualiza');
  assert.ok(!storage.cleanSheet(old, 'Pathfinder 2e').layout.blocks.some((b) => b.type === 'traits'), 'em Pathfinder fica como o mestre deixou');
  // a ficha genérica funciona com a API das fichas (vida, itens)
  const charcore = require('../frontend/shared/charcore');
  const v = charcore.view({ name: 'X', res: { pv: { cur: 7, max: 10 } } }, g);
  assert.equal(v.hp.current, 7);
});

test('0.26: NPC pode ser monstro (aba Tokens); ficha de jogador nunca', () => {
  assert.equal(storage.cleanCharacter({ name: 'Goblin', kind: 'npc', cat: 'monstro' }, 0).cat, 'monstro');
  assert.equal(storage.cleanCharacter({ name: 'Taverneiro', kind: 'npc' }, 0).cat, '');
  assert.equal(storage.cleanCharacter({ name: 'Kael', kind: 'pc', cat: 'monstro' }, 0).cat, '', 'jogador não vira monstro');
  assert.equal(storage.cleanCharacter({ name: 'X', kind: 'npc', cat: '<b>' }, 0).cat, '');
});
