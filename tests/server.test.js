const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
global.WebSocket = require('ws');
const io = require(path.join(path.dirname(require.resolve('socket.io/package.json')), 'client-dist/socket.io.js'));
const { HostServer } = require('../backend/server');
const storage = require('../backend/storage');
const dice = require('../frontend/shared/dice');
const identity = require('../frontend/shared/identity');

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ack = (socket, event, data) => socket.timeout(3000).emitWithAck(event, data);
async function availablePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}
async function fixture(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hidrovtt-test-'));
  storage.setDataDir(dir);
  const world = storage.createWorld({ name: 'Teste de regressão' });
  const host = new HostServer();
  const port = await availablePort();
  await host.start({ worldId: world.id, port, password: 'senha', ...options });
  const clients = [];
  t.after(async () => {
    clients.forEach((s) => s.disconnect());
    await host.stop();
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith('hidrovtt-test-'));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  async function connect() {
    const s = io(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, forceNew: true });
    clients.push(s);
    await new Promise((resolve, reject) => { s.once('connect', resolve); s.once('connect_error', reject); });
    return s;
  }
  async function join(name, extra = {}) {
    const socket = await connect();
    const result = await ack(socket, 'player:join', { name, password: 'senha', character: '', ...extra });
    return { socket, ...result };
  }
  return { host, world, dir, port, connect, join };
}

test('nome não concede identidade; reconexão e reinício preservam o jogador', async (t) => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  assert.equal(alice.ok, true);
  assert.equal((await f.join('ALICE')).ok, false);
  assert.equal((await f.join('Outro nome', { sessionToken: alice.sessionToken })).ok, false);
  const resumed = await f.join('Alice', { sessionToken: alice.sessionToken, resume: true });
  assert.equal(resumed.you.playerId, alice.you.playerId);
  assert.equal(alice.socket.connected, false);
  const id = alice.you.playerId;
  assert.equal(alice.you.role, 'Espectador'); // localhost não concede papel de mestre
  assert.ok(!JSON.stringify(f.host.status().players).includes(alice.sessionToken));
  const records = fs.readFileSync(path.join(f.dir, f.world.id, 'players.json'), 'utf8');
  assert.ok(!records.includes(alice.sessionToken));
  resumed.socket.disconnect();
  await delay(50);
  const back = await f.join('Alice', { sessionToken: alice.sessionToken });
  assert.equal(back.you.playerId, id);
  back.socket.disconnect();
  await f.host.stop();
  await f.host.start({ worldId: f.world.id, port: f.port, password: 'senha' });
  assert.equal((await f.join('Alice', { sessionToken: alice.sessionToken })).you.playerId, id);
  assert.equal((await f.join('Alice')).ok, false);
});

test('tokens exigem dono estável, persistem sem mestre e gatilhos são individuais', async (t) => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const bob = await f.join('Bob');
  const gm = await f.join('', { gmKey: f.host.gmKey });
  assert.equal(gm.you.role, 'Mestre');
  const asset = storage.addAsset(f.world.id, { name: 'interior.png', data: png });
  const scene = { id: 'cena-1', layers: [{ id: 'interior', asset: asset.file, trigger: { x: 0, y: 0, w: 100, h: 100, active: true } }], tokens: [
    { id: 'alice', owner: identity.ownerOf(alice.you), x: 10, y: 10 },
    { id: 'old', owner: 'p:Alice', x: 5, y: 5 },
  ] };
  assert.equal((await ack(gm.socket, 'scene:set', scene)).ok, true);
  assert.equal((await ack(bob.socket, 'token:move', { id: 'alice', x: 40, y: 40 })).ok, false);
  assert.equal((await ack(alice.socket, 'token:move', { id: 'old', x: 40, y: 40 })).ok, false);
  const image = (token) => fetch(`http://127.0.0.1:${f.port}/campaign/asset/${asset.file}?session=${token}`);
  let response = await image(alice.assetToken); assert.equal(response.status, 200); await response.arrayBuffer();
  response = await image(bob.assetToken); assert.equal(response.status, 403); await response.arrayBuffer();
  gm.socket.disconnect();
  assert.equal((await ack(alice.socket, 'token:move', { id: 'alice', x: 200, y: 200 })).ok, true);
  assert.equal(storage.getWorld(f.world.id).scenes[0].tokens[0].x, 200);
  response = await image(alice.assetToken); assert.equal(response.status, 403); await response.arrayBuffer();
  assert.equal((await ack(alice.socket, 'token:move', { id: 'alice', x: 1e8, y: 200 })).ok, false);
});

test('chat, jogadores, marcações e movimentos não chegam a conexões sem entrada', async (t) => {
  const f = await fixture(t);
  const observer = await f.connect();
  assert.equal((await ack(observer, 'player:join', { name: 'Sem senha' })).ok, false);
  const received = [];
  observer.onAny((event) => received.push(event));
  const alice = await f.join('Alice');
  const gm = await f.join('', { gmKey: f.host.gmKey });
  const bob = await f.join('Bob');
  const publicMessage = new Promise((resolve) => bob.socket.once('chat', resolve));
  alice.socket.emit('chat', 'mensagem pública');
  assert.equal((await publicMessage).text, 'mensagem pública');
  await ack(gm.socket, 'scene:set', { id: 'cena-1', tokens: [{ id: 't1' }] });
  await ack(gm.socket, 'token:move', { id: 't1', x: 1, y: 2 });
  alice.socket.emit('ping', { x: 1, y: 2 });
  await delay(50);
  assert.deepEqual(received, []);
  const bobEvents = [], gmEvents = [];
  bob.socket.on('chat', (m) => bobEvents.push(m));
  gm.socket.on('chat', (m) => gmEvents.push(m));
  alice.socket.emit('chat', { text: 'só mestre', mode: 'gm' });
  await delay(50);
  assert.ok(gmEvents.some((m) => m.text === 'só mestre'));
  assert.ok(!bobEvents.some((m) => m.text === 'só mestre'));
  alice.socket.emit('chat', { text: 'privado', mode: 'private', to: bob.socket.id });
  await delay(50);
  assert.ok(bobEvents.some((m) => m.text === 'privado'));
  assert.ok(!gmEvents.some((m) => m.text === 'privado'));
});

test('imagens secretas exigem sessão e permissão; sessão expira ao sair', async (t) => {
  const f = await fixture(t);
  const asset = storage.addAsset(f.world.id, { name: 'segredo.png', data: png });
  const gm = await f.join('', { gmKey: f.host.gmKey });
  await ack(gm.socket, 'scene:set', { id: 'cena-1', layers: [{ id: 'secret', asset: asset.file, gmOnly: true }] });
  const alice = await f.join('Alice');
  assert.equal(alice.scene.layers.length, 0);
  const url = `http://127.0.0.1:${f.port}/campaign/asset/${asset.file}`;
  let r = await fetch(url); assert.equal(r.status, 401); await r.arrayBuffer();
  r = await fetch(url + '?session=' + alice.assetToken); assert.equal(r.status, 403); await r.arrayBuffer();
  r = await fetch(url + '?session=' + gm.assetToken); assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store'); await r.arrayBuffer();
  gm.socket.disconnect(); await delay(50);
  r = await fetch(url + '?session=' + gm.assetToken); assert.equal(r.status, 401); await r.arrayBuffer();
});

test('mensagens inválidas não derrubam servidor e cena vazia sobrevive ao reinício', async (t) => {
  const f = await fixture(t);
  const gm = await f.join('', { gmKey: f.host.gmKey });
  for (const event of ['player:join', 'player:setup', 'token:move', 'ping']) {
    for (const invalid of [null, [], 1, 'texto']) assert.equal((await ack(gm.socket, event, invalid)).ok, false);
  }
  assert.equal((await ack(gm.socket, 'scene:set', [])).ok, false);
  assert.equal(await ack(gm.socket, 'latency', 123), 123);
  await ack(gm.socket, 'scene:set', { id: 'cena-1' });
  await ack(gm.socket, 'scene:set', null);
  assert.equal(storage.getWorld(f.world.id).activeScene, null);
  await f.host.stop();
  await f.host.start({ worldId: f.world.id, port: f.port });
  assert.equal(f.host.scene, null);
});

test('gravação atômica preserva JSON anterior se a substituição falhar', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hidrovtt-test-'));
  try {
    storage.setDataDir(dir);
    const world = storage.createWorld({ name: 'Atomicidade' });
    const file = path.join(dir, world.id, 'world.json');
    const before = fs.readFileSync(file, 'utf8');
    const rename = fs.renameSync;
    try {
      fs.renameSync = (from, to) => { if (to === file) throw new Error('Falha simulada'); return rename(from, to); };
      assert.throws(() => storage.saveTable(world.id, { scenes: [{ id: 'nova' }] }), /Falha simulada/);
    } finally { fs.renameSync = rename; }
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    assert.ok(!fs.readdirSync(path.dirname(file)).some((f) => f.endsWith('.tmp')));
  } finally {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith('hidrovtt-test-'));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('dados rejeitam valores não finitos e fórmulas além dos limites', () => {
  assert.equal(dice.roll('2d6+3', () => 0).total, 5);
  assert.equal(dice.roll('101d20'), null);
  assert.equal(dice.roll('999999999999999999999999'), null);
  assert.equal(dice.roll('9007199254740991+1'), null);
});

test('paredes barram o jogador, portas obedecem tranca e segredo, mestre é avisado', async (t) => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const bob = await f.join('Bob');
  const gm = await f.join('', { gmKey: f.host.gmKey });
  const owner = identity.ownerOf(alice.you);
  const scene = {
    id: 'cena-1', cols: 10, rows: 10, cell: 70,
    tokens: [{ id: 'a', owner, x: 105, y: 105, vision: true, sight: 0 }],
    walls: [
      { id: 'w1', kind: 'wall', x1: 350, y1: 0, x2: 350, y2: 280 },
      { id: 'p1', kind: 'door', x1: 350, y1: 280, x2: 350, y2: 420, open: false },
      { id: 'w2', kind: 'wall', x1: 350, y1: 420, x2: 350, y2: 700 },
      { id: 'p2', kind: 'door', x1: 0, y1: 560, x2: 140, y2: 560, locked: true },
      { id: 'p3', kind: 'door', x1: 560, y1: 0, x2: 560, y2: 140, secret: true },
    ],
    fog: { enabled: true },
  };
  assert.equal((await ack(gm.socket, 'scene:set', scene)).ok, true);
  // atravessar a parede: recusado e a posição antiga volta na resposta
  const blocked = await ack(alice.socket, 'token:move', { id: 'a', x: 455, y: 105 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.x, 105);
  // porta secreta fechada chega como parede comum
  const seen = f.host.scene && (await f.join('Carol')).scene;
  assert.equal(seen.walls.find((w) => w.id === 'p3').kind, 'wall');
  assert.ok(!('secret' in seen.walls.find((w) => w.id === 'p1')));
  assert.equal((await ack(alice.socket, 'door:toggle', { id: 'p3' })).ok, false);
  assert.equal((await ack(alice.socket, 'door:toggle', { id: 'p2' })).ok, false);
  // sem token na cena, Bob não mexe nas portas
  assert.equal((await ack(bob.socket, 'door:toggle', { id: 'p1' })).ok, false);
  const told = new Promise((resolve) => gm.socket.once('door', resolve));
  assert.equal((await ack(alice.socket, 'door:toggle', { id: 'p1' })).open, true);
  assert.deepEqual(await told, { id: 'p1', open: true, by: 'Alice' });
  // porta aberta: passa; e a área do outro lado fica explorada
  assert.equal((await ack(alice.socket, 'token:move', { id: 'a', x: 385, y: 315 })).ok, true);
  const saved = storage.getWorld(f.world.id).scenes[0];
  assert.equal(saved.walls.find((w) => w.id === 'p1').open, true);
  assert.ok(saved.fog.explored.length > 0);
  // o mestre atravessa paredes
  assert.equal((await ack(gm.socket, 'token:move', { id: 'a', x: 600, y: 600 })).ok, true);
});

test('sons e objetos: áudio aceito, só o que toca e o que não é secreto chega ao jogador', async (t) => {
  const f = await fixture(t);
  const wav = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  const snd = storage.addAsset(f.world.id, { name: 'Chuva.wav', data: wav });
  assert.equal(snd.file, 'chuva.wav');
  assert.equal(snd.kind, 'audio');
  const img = storage.addAsset(f.world.id, { name: 'bau.png', data: png });
  assert.throws(() => storage.addAsset(f.world.id, { name: 'x.exe', data: 'data:application/x-msdownload;base64,AAAA' }));
  const gm = await f.join('', { gmKey: f.host.gmKey });
  await ack(gm.socket, 'scene:set', {
    id: 'cena-1',
    objects: [{ id: 'bau', asset: img.file, x: 10, y: 10, gmOnly: true }, { id: 'som-errado', asset: snd.file }],
    sounds: [{ id: 'chuva', asset: snd.file, playing: false, radius: 4 }, { id: 'img', asset: img.file }],
  });
  const alice = await f.join('Alice');
  assert.equal(alice.scene.objects.length, 0);
  assert.equal(alice.scene.sounds.length, 0);
  assert.equal(f.host.scene.objects.length, 1); // imagem não vira som e vice-versa
  assert.equal(f.host.scene.sounds.length, 1);
  const url = (file, s) => `http://127.0.0.1:${f.port}/campaign/asset/${file}?session=${s.assetToken}`;
  let r = await fetch(url(snd.file, alice)); assert.equal(r.status, 403); await r.arrayBuffer();
  const playing = new Promise((resolve) => alice.socket.once('scene', resolve));
  await ack(gm.socket, 'scene:set', { ...f.host.scene, sounds: [{ ...f.host.scene.sounds[0], playing: true }] });
  assert.equal((await playing).sounds.length, 1);
  r = await fetch(url(snd.file, alice)); assert.equal(r.status, 200); await r.arrayBuffer();
  assert.throws(() => storage.deleteAsset(f.world.id, snd.file), /em uso/);
});

test('paredes: diagonal pela ponta solta passa, canto de sala barra; porta ocupa um quadrado e liga na parede', () => {
  const vision = require('../frontend/shared/vision');
  const c = (x, y) => ({ x: x * 70 + 35, y: y * 70 + 35 });
  const base = { cols: 10, rows: 10, cell: 70, tokens: [], fog: { enabled: true } };
  const room = { ...base, walls: [{ id: 'v', kind: 'wall', x1: 350, y1: 350, x2: 350, y2: 700 }, { id: 'h', kind: 'wall', x1: 350, y1: 350, x2: 700, y2: 350 }] };
  assert.equal(vision.blocked(room, c(4, 5), c(5, 4)), false); // raspando o canto por fora
  assert.equal(vision.blocked(room, c(4, 4), c(5, 5)), true);  // entrando pelo canto
  const free = { ...base, walls: [{ id: 'v', kind: 'wall', x1: 350, y1: 0, x2: 350, y2: 350 }] };
  assert.equal(vision.blocked(free, c(4, 5), c(5, 4)), false); // ponta solta
  assert.equal(vision.blocked(free, c(4, 2), c(5, 2)), true);
  // porta ocupa o quadrado clicado: parede que passa pelo meio do quadrado some ali
  let n = 0;
  const mk = (p) => `${p}-${++n}`;
  const mid = { ...base, walls: [{ id: 'w', kind: 'wall', x1: 0, y1: 245, x2: 700, y2: 245 }] };
  const cell = vision.cellAt(mid, { x: 300, y: 250 });
  assert.equal(vision.orientAt(mid, cell).orient, 'h');
  const res = vision.placeInCell(mid, cell, 'door', 'h', mk);
  assert.equal(res.joined, true);
  assert.deepEqual(mid.walls.map((w) => [w.kind, w.x1, w.x2]), [['wall', 0, 280], ['wall', 350, 700], ['door', 280, 350]]);
  assert.equal(vision.placeInCell(mid, cell, 'door', 'h', mk), null); // já tem
  assert.equal(vision.blocked(mid, c(4, 2), c(4, 4)), true);
  res.wall.open = true;
  assert.equal(vision.blocked(mid, c(4, 2), c(4, 4)), false);
  assert.equal(vision.removeOpening(mid, res.wall, mk), 'restored');
  assert.deepEqual(mid.walls.map((w) => [w.kind, w.x1, w.x2]), [['wall', 0, 700]]);
  // girar mantém id e estado, e a parede se reorganiza em volta
  const rot = vision.placeInCell(mid, cell, 'door', 'h', mk).wall;
  rot.name = 'Cripta'; rot.locked = true;
  const turned = vision.rotateOpening(mid, rot, 45, mk);
  assert.deepEqual([turned.id, turned.name, turned.locked, turned.rot], [rot.id, 'Cripta', true, 45]);
  assert.equal(vision.rotateOpening(mid, turned, 360, mk).rot, 0);
  assert.deepEqual(mid.walls.map((w) => [w.kind, w.x1, w.x2]), [['wall', 0, 280], ['wall', 350, 700], ['door', 280, 350]]);
  vision.removeOpening(mid, mid.walls[2], mk);
  // parede na linha da grade: some ao longo do quadrado e ganha ligações até a porta
  const line = { ...base, walls: [{ id: 'w', kind: 'wall', x1: 0, y1: 210, x2: 700, y2: 210 }] };
  const door = vision.placeInCell(line, vision.cellAt(line, { x: 300, y: 240 }), 'door', 'h', mk).wall;
  assert.equal(line.walls.length, 5);
  assert.equal(door.links.length, 2);
  assert.equal(vision.blocked(line, c(4, 2), c(4, 4)), true);
  vision.removeOpening(line, door, mk);
  assert.deepEqual(line.walls.map((w) => [w.x1, w.y1, w.x2, w.y2]), [[0, 210, 700, 210]]);
  // memória da névoa: modo dinâmico ignora o alcance
  const fog = { ...base, walls: [], tokens: [{ id: 't', x: 35, y: 35, vision: true, sight: 1 }], fog: { enabled: true, mode: 'radius' } };
  vision.explore(fog);
  const few = vision.bits(fog).reduce((a, b) => a + b, 0);
  fog.fog.mode = 'dynamic';
  vision.explore(fog);
  assert.ok(vision.bits(fog).reduce((a, b) => a + b, 0) > few * 10);
});

test('parede translúcida deixa ver e barra; temporária parece parede e some ao ser vista', async (t) => {
  const vision = require('../frontend/shared/vision');
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const gm = await f.join('', { gmKey: f.host.gmKey });
  const owner = identity.ownerOf(alice.you);
  await ack(gm.socket, 'scene:set', {
    id: 'cena-1', cols: 10, rows: 10, cell: 70,
    // Alice enxerga 2 quadrados: a temporária (x = 280) fica fora do alcance até ela andar
    tokens: [{ id: 'a', owner, x: 35, y: 175, vision: true, sight: 2 }],
    walls: [
      { id: 'vidro', kind: 'translucent', x1: 420, y1: 0, x2: 420, y2: 700 },
      { id: 'ilusao', kind: 'temp', x1: 280, y1: 0, x2: 280, y2: 700 },
    ],
    fog: { enabled: true, mode: 'radius' },
  });
  assert.equal(f.host.scene.walls.find((w) => w.id === 'ilusao').seen, false);
  const before = (await f.join('Bob')).scene;
  assert.equal(before.walls.find((w) => w.id === 'ilusao').kind, 'wall'); // disfarçada
  assert.equal((await ack(alice.socket, 'token:move', { id: 'a', x: 315, y: 175 })).ok, false); // barra enquanto não foi vista
  const scene = new Promise((resolve) => alice.socket.on('scene', (sc) => { if (!sc.walls.some((w) => w.id === 'ilusao')) resolve(sc); }));
  assert.equal((await ack(alice.socket, 'token:move', { id: 'a', x: 175, y: 175 })).ok, true); // chega perto e enxerga
  const after = await scene;
  assert.equal(f.host.scene.walls.find((w) => w.id === 'ilusao').seen, true);
  assert.ok(after.walls.some((w) => w.id === 'vidro' && w.kind === 'translucent'));
  assert.equal((await ack(alice.socket, 'token:move', { id: 'a', x: 315, y: 175 })).ok, true); // passou onde era a ilusão
  assert.equal((await ack(alice.socket, 'token:move', { id: 'a', x: 455, y: 175 })).ok, false); // vidro barra
  // e enxerga através do vidro
  assert.ok(vision.sees(vision.views(f.host.scene, { gm: true }), 440, 175));
});

test('noite: alcance obrigatório de 1 quadrado ao redor, luz revela de longe, visão no escuro e luz carregada', () => {
  const vision = require('../frontend/shared/vision');
  const sc = storage.cleanScene({
    id: 'noite', cols: 20, rows: 10, cell: 70,
    walls: [{ id: 'w', kind: 'wall', x1: 980, y1: 0, x2: 980, y2: 700 }],
    tokens: [{ id: 't', x: 105, y: 315, vision: true, sight: 10 }],
    lights: [{ id: 'luz', x: 735, y: 315, bright: 1, dim: 2 }, { id: 'atras', x: 1225, y: 315, bright: 2, dim: 3 }],
    fog: { enabled: true, mode: 'dynamic', time: 'night' },
  }, 0);
  assert.equal(sc.fog.nightBase, 1);
  let vs = vision.views(sc, { gm: true });
  assert.equal(vs[0].r, 105); // 1 quadrado ao redor (inclui diagonais), mesmo com modo dinâmico e alcance 10
  assert.equal(vision.sees(vs, 175, 385), true);  // diagonal vizinha
  assert.equal(vision.sees(vs, 315, 315), false); // 3 quadrados: escuro
  assert.equal(vision.sees(vs, 735, 315), true);  // iluminado, em linha de visão
  assert.equal(vision.sees(vs, 1225, 315), false); // iluminado, mas atrás da parede
  sc.tokens[0].darkvision = 4;
  assert.equal(vision.views(sc, { gm: true })[0].r, 4 * 70 + 35);
  sc.tokens[0].darkvision = 0;
  sc.tokens[0].light = { bright: 4, dim: 8 };
  vs = vision.views(sc, { gm: true });
  assert.equal(vision.sees(vs, 525, 315), true); // a própria tocha ilumina
  sc.fog.time = 'day';
  assert.equal(vision.views(sc, { gm: true })[0].r, Infinity); // de dia volta o modo escolhido
});

test('áreas de gatilho: entrar abre porta e mostra imagem só para quem ativou; clique exige estar perto; conteúdo não vaza', async (t) => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const bob = await f.join('Bob');
  const gm = await f.join('', { gmKey: f.host.gmKey });
  const img = storage.addAsset(f.world.id, { name: 'mapa-tesouro.png', data: png });
  const secret = storage.addAsset(f.world.id, { name: 'segredo-do-cartao.png', data: png });
  await ack(gm.socket, 'scene:set', {
    id: 'cena-1', cols: 10, rows: 10, cell: 70,
    tokens: [{ id: 'a', owner: identity.ownerOf(alice.you), x: 35, y: 35 }],
    walls: [{ id: 'p', kind: 'door', x1: 630, y1: 0, x2: 630, y2: 70 }],
    triggers: [
      { id: 'entrada', name: 'Entrada', x: 140, y: 0, w: 70, h: 70, when: 'enter', repeat: 'once', audience: 'self',
        actions: [{ type: 'door', target: 'p', op: 'open' }, { type: 'image', asset: img.file, title: 'Mapa' }, { type: 'chat', text: 'Um clique ecoa.', to: 'all' }] },
      { id: 'estatua', name: 'Estátua', x: 420, y: 420, w: 70, h: 70, when: 'click', repeat: 'always', near: true, visible: true, icon: 'hand', label: 'Examinar',
        actions: [{ type: 'html', title: 'Inscrição', html: '<p>Oi</p>{{img:' + secret.file + '}}', css: 'p{color:red}', js: 'hidro.close()', height: 300 }] },
    ],
  });
  // o jogador recebe só o gatilho visível, sem ações
  const seen = (await f.join('Carol')).scene.triggers;
  assert.deepEqual(seen.map((x) => x.id), ['estatua']);
  assert.equal(seen[0].actions, undefined);
  assert.equal(seen[0].visible, true);
  const url = (file, who) => `http://127.0.0.1:${f.port}/campaign/asset/${file}?session=${who.assetToken}`;
  let r = await fetch(url(img.file, alice)); assert.equal(r.status, 403); await r.arrayBuffer();
  const reveals = [], bobReveals = [], gmNotes = [];
  alice.socket.on('reveal', (e) => reveals.push(e));
  bob.socket.on('reveal', (e) => bobReveals.push(e));
  gm.socket.on('trigger', (e) => gmNotes.push(e));
  const bobChat = new Promise((resolve) => bob.socket.on('chat', (m) => { if (m.text === 'Um clique ecoa.') resolve(m); }));
  assert.equal((await ack(alice.socket, 'token:move', { id: 'a', x: 175, y: 35 })).ok, true);
  await bobChat;
  await delay(50);
  assert.equal(reveals.length, 1);
  assert.equal(reveals[0].type, 'image');
  assert.equal(bobReveals.length, 0); // só quem ativou vê a imagem
  assert.equal(gmNotes[0].name, 'Entrada');
  assert.equal(f.host.scene.walls[0].open, true);
  r = await fetch(url(img.file, alice)); assert.equal(r.status, 200); await r.arrayBuffer(); // liberada depois de mostrada
  r = await fetch(url(img.file, bob)); assert.equal(r.status, 403); await r.arrayBuffer();
  // "uma vez": sair e entrar de novo não dispara
  await ack(alice.socket, 'token:move', { id: 'a', x: 35, y: 35 });
  await ack(alice.socket, 'token:move', { id: 'a', x: 175, y: 35 });
  await delay(50);
  assert.equal(reveals.length, 1);
  // clique longe não dispara; perto, sim (e libera a imagem citada no cartão)
  assert.equal((await ack(alice.socket, 'area:click', { x: 455, y: 455 })).fired, 0);
  await ack(alice.socket, 'token:move', { id: 'a', x: 385, y: 455 });
  assert.equal((await ack(alice.socket, 'area:click', { x: 455, y: 455 })).fired, 1);
  await delay(50);
  const card = reveals.find((e) => e.type === 'html');
  assert.equal(card.js, 'hidro.close()');
  assert.equal(card.height, 300);
  assert.equal(card.title, 'Inscrição');
  r = await fetch(url(secret.file, alice)); assert.equal(r.status, 200); await r.arrayBuffer();
  assert.equal((await ack(bob.socket, 'area:click', { x: 455, y: 455 })).fired, 0); // Bob não tem token perto
});

test('gatilho "os dois": dispara ao passar por cima e ao clicar', () => {
  const T = require('../frontend/shared/triggers');
  const scene = { cell: 70, triggers: [{ id: 'g', x: 140, y: 140, w: 140, h: 140, on: true, when: 'both', who: 'players', repeat: 'always', near: false, actions: [] }] };
  const tok = { id: 't', owner: 'u:1' };
  assert.equal(T.onMove(scene, tok, { x: 35, y: 35 }, { x: 175, y: 175 }, { playerId: 'p' }).length, 1);
  assert.equal(T.onMove(scene, tok, { x: 175, y: 175 }, { x: 35, y: 35 }, { playerId: 'p' }).length, 0);
  assert.equal(T.onClick(scene, { x: 200, y: 200 }, { playerId: 'p' }, []).length, 1);
});

test('moldes e desenhos: jogador cria e apaga só os seus; desenho "só mestre" não chega; mestre recebe a cena', async (t) => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const bob = await f.join('Bob');
  const gm = await f.join('', { gmKey: f.host.gmKey });
  await ack(gm.socket, 'scene:set', {
    id: 'cena-1', cols: 10, rows: 10, cell: 70,
    drawings: [{ id: 'nota', kind: 'text', pts: [[10, 10]], text: 'Armadilha aqui', gmOnly: true }, { id: 'seta', kind: 'line', pts: [[0, 0], [70, 70]] }],
  });
  const carol = await f.join('Carol');
  assert.deepEqual(carol.scene.drawings.map((d) => d.id), ['seta']);
  const gmScenes = [];
  gm.socket.on('gm:scene', (sc) => gmScenes.push(sc));
  let r = await ack(alice.socket, 'annot:add', { kind: 'template', item: { shape: 'cone', x: 70, y: 70, dx: 280, dy: 0, color: '#ff0000', owner: 'falso' } });
  assert.equal(r.ok, true);
  r = await ack(alice.socket, 'annot:add', { kind: 'drawing', item: { kind: 'free', pts: [[1, 1], [5, 5], [9, 2]], gmOnly: true } });
  assert.equal(r.ok, true);
  r = await ack(alice.socket, 'annot:add', { kind: 'template', item: { shape: 'raio-da-morte', x: 0, y: 0, dx: 1, dy: 1 } });
  assert.equal(r.ok, false);
  const sc = f.host.scene;
  const tpl = sc.templates[0];
  assert.equal(tpl.owner, `u:${alice.you.playerId}`); // o dono vem do servidor, não do jogador
  assert.equal(sc.drawings.find((d) => d.kind === 'free').gmOnly, false); // jogador não esconde do mestre/dos outros
  await new Promise((res) => setTimeout(res, 50));
  assert.ok(gmScenes.length >= 2);
  // Bob não apaga o molde da Alice; a Alice apaga
  r = await ack(bob.socket, 'annot:del', { kind: 'template', id: tpl.id });
  assert.equal(r.ok, false);
  assert.equal(f.host.scene.templates.length, 1);
  r = await ack(alice.socket, 'annot:del', { kind: 'template', id: tpl.id });
  assert.equal(r.ok, true);
  assert.equal(f.host.scene.templates.length, 0);
  // nem o desenho do mestre
  r = await ack(alice.socket, 'annot:del', { kind: 'drawing', id: 'seta' });
  assert.equal(r.ok, false);
});

test('fichas: só as liberadas aparecem e podem ser escolhidas; jogador edita só a dele; notas do mestre não vazam', async (t) => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const bob = await f.join('Bob');
  const gm = await f.join('', { gmKey: f.host.gmKey });
  storage.saveComp(f.world.id, 'character', { id: 'kael', name: 'Kael', subtitle: 'Paladino', players: [alice.you.playerId], attrs: { for: 16 }, res: { pv: { cur: 20, max: 20 } }, gmNotes: 'É o herdeiro perdido.' });
  storage.saveComp(f.world.id, 'character', { id: 'bruno', name: 'Taverneiro', kind: 'npc', players: [] });
  f.host.compChanged('character');
  // vitrine pública sem NPC
  const status = await (await fetch(`http://127.0.0.1:${f.port}/api/status`)).json().catch(() => null);
  assert.deepEqual(status.campaign.characters.map((c) => c.id), ['kael']);
  // Bob não vê nem pode escolher a ficha da Alice
  const bob2 = await f.join('Carol');
  assert.deepEqual(bob2.characters, []);
  let r = await ack(bob.socket, 'player:setup', { character: 'kael' });
  assert.equal(r.ok, false);
  r = await ack(alice.socket, 'player:setup', { character: 'kael' });
  assert.equal(r.ok, true);
  // a Alice recebe a ficha sem as notas do mestre e sem a lista de liberados
  r = await ack(alice.socket, 'sheet:mine', null);
  assert.equal(r.character.name, 'Kael');
  assert.equal(r.character.gmNotes, undefined);
  assert.equal(r.character.players, undefined);
  assert.ok(r.sheet.attrs.length > 0);
  // edita: muda PV, mas não consegue mudar quem pode escolher nem as notas do mestre
  const gmGot = [];
  gm.socket.on('gm:character', (c) => gmGot.push(c));
  r = await ack(alice.socket, 'sheet:update', { character: { ...r.character, res: { pv: { cur: 7, max: 20 } }, players: [bob.you.playerId], gmNotes: 'hackeado', kind: 'npc' } });
  assert.equal(r.ok, true);
  const saved = storage.getWorld(f.world.id).characters.find((c) => c.id === 'kael');
  assert.equal(saved.res.pv.cur, 7);
  assert.deepEqual(saved.players, [alice.you.playerId]);
  assert.equal(saved.gmNotes, 'É o herdeiro perdido.');
  assert.equal(saved.kind, 'pc');
  await new Promise((res) => setTimeout(res, 50));
  assert.equal(gmGot[0].res.pv.cur, 7);
  // Bob não edita a ficha da Alice
  r = await ack(bob.socket, 'sheet:update', { character: { id: 'kael', name: 'Kael' } });
  assert.equal(r.ok, false);
  // o mestre tira a ficha da Alice: ela volta a espectadora e é avisada
  const aliceSheets = [];
  alice.socket.on('sheet', (s) => aliceSheets.push(s));
  storage.saveComp(f.world.id, 'character', { ...saved, players: [] });
  f.host.compChanged('character');
  await new Promise((res) => setTimeout(res, 50));
  assert.equal(aliceSheets.at(-1).character, null);
  assert.equal([...f.host.players.values()].find((p) => p.player === 'Alice').characterId, null);
});

test('modelo da ficha: fórmulas, blocos validados, modo livre e rolagem pelo chat', async (t) => {
  const F = require('../frontend/shared/formula');
  const D = require('../frontend/shared/sheetdefault');
  // contas seguras: nada de eval
  assert.equal(F.evalExpr('floor((16-10)/2)+max(1,2)*3', {}), 9);
  assert.equal(F.safe('process.exit()', {}), 0);
  assert.equal(F.fill('1d20+{mod+prof*lv}-{2}', { mod: 3, prof: 2, lv: 2 }), '1d20+7-+2'.replace('-+', '-'));
  const tpl = storage.cleanSheet(JSON.parse(JSON.stringify(D.DEFAULT)));
  const d = F.derive({ attrs: { for: 16 }, fields: { nivel: 5 }, skills: { atletismo: 2 }, saves: { for: 1 } }, tpl);
  assert.equal(d.mod.for, 3);
  assert.equal(d.stat.prof, 3);
  assert.equal(d.skill.atletismo.bonus, 9);
  assert.equal(d.save.for.bonus, 6);
  assert.equal(F.rollRequest('skill:atletismo', { attrs: { for: 16 }, fields: { nivel: 5 }, skills: { atletismo: 2 } }, tpl).formula, '1d20+9');
  // limpeza: tipo de bloco inventado cai, tamanhos ficam dentro do limite, modelo antigo volta ao padrão
  const dirty = storage.cleanSheet({ ...JSON.parse(JSON.stringify(D.DEFAULT)), layout: { w: 99999, h: 5, blocks: [{ id: 'x', type: 'script', x: 0, y: 0, w: 10, h: 10 }, { id: 'ok', type: 'label', x: 5, y: 5, w: 100, h: 20, p: { text: 'Oi', evil: { a: 1 } } }] }, custom: { on: true, html: 'x'.repeat(400000) } });
  assert.deepEqual(dirty.layout.blocks.map((b) => b.type), ['label']);
  assert.equal(dirty.layout.w, 3000);
  assert.equal(dirty.layout.blocks[0].p.evil, undefined);
  assert.equal(dirty.custom.html.length, 300000);
  assert.equal(storage.cleanSheet({ attrs: [{ key: 'for', name: 'F' }] }).layout.blocks.length, D.DEFAULT.layout.blocks.length);
  // o mestre cadastra o jogador; quem entra primeiro com o nome fica com a conta; o nome não pode ser tomado de novo
  const f = await fixture(t);
  const reg = storage.registerPlayer(f.world.id, '  Dani  ');
  assert.equal(reg.name, 'Dani');
  assert.throws(() => storage.registerPlayer(f.world.id, 'dani'));
  assert.equal(storage.listPlayers(f.world.id)[0].claimed, false);
  storage.saveComp(f.world.id, 'character', { id: 'kael', name: 'Kael', players: [reg.id], skills: { atletismo: 9 }, portrait: '../x' });
  assert.equal(storage.getWorld(f.world.id).characters[0].skills.atletismo, 2);
  assert.equal(storage.getWorld(f.world.id).characters[0].portrait, '');
  f.host.compChanged('character');
  const dani = await f.join('Dani');
  assert.equal(dani.ok, true);
  assert.deepEqual(dani.characters.map((c) => c.id), ['kael']);
  assert.equal(storage.listPlayers(f.world.id)[0].claimed, true);
  const other = await f.join('Dani');
  assert.equal(other.ok, false);
  // o retrato da própria ficha pode ser visto; o de outra não
  const por = storage.addAsset(f.world.id, { name: 'kael.png', data: png });
  const outro = storage.addAsset(f.world.id, { name: 'outro.png', data: png });
  const kael = storage.getWorld(f.world.id).characters[0];
  storage.saveComp(f.world.id, 'character', { ...kael, portrait: por.file });
  f.host.compChanged('character');
  // a rolagem da ficha chega ao chat como as outras
  let r = await ack(dani.socket, 'player:setup', { character: 'kael' });
  assert.equal(r.ok, true);
  const seen = [];
  dani.socket.on('chat', (m) => seen.push(m));
  let img = await fetch(`http://127.0.0.1:${f.port}/campaign/asset/${por.file}?session=${dani.assetToken}`); assert.equal(img.status, 200); await img.arrayBuffer();
  img = await fetch(`http://127.0.0.1:${f.port}/campaign/asset/${outro.file}?session=${dani.assetToken}`); assert.equal(img.status, 403); await img.arrayBuffer();
  dani.socket.emit('chat', { text: '/r 1d20+6 Atletismo', mode: 'public' });
  await delay(80);
  assert.equal(seen.at(-1).roll.label, 'Atletismo');
  assert.equal(seen.at(-1).roll.formula, '1d20+6');
  // itens/habilidades: ícone, dados, atributo e modificador validados; rolagem montada a partir deles
  const it = storage.saveComp(f.world.id, 'item', { name: 'Espada', icon: 'espada', dice: '1D8', attr: 'for', mod: 2, range: 'corpo a corpo' });
  assert.deepEqual([it.icon, it.dice, it.attr, it.mod], ['espada', '1d8', 'for', 2]);
  const bad = storage.saveComp(f.world.id, 'item', { name: 'X', icon: 'img:../../a.png', dice: '1d8;alert(1)', attr: 'FOR!', mod: 99999 });
  assert.deepEqual([bad.icon, bad.dice, bad.attr, bad.mod], ['', '', '', 999]);
  const EI = require('../frontend/shared/entryicons');
  assert.equal(F.rollRequest(EI.rollSpec(it), { attrs: { for: 16 } }, tpl).formula, '1d8+5');
  // remover o jogador tira a liberação das fichas
  storage.removePlayer(f.world.id, reg.id);
  assert.deepEqual(storage.getWorld(f.world.id).characters[0].players, []);
});

test('catálogo da ficha respeita a seleção do jogador e a publicação pelo mestre', async t => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const bob = await f.join('Bob');
  const icon = storage.addAsset(f.world.id, { name: 'arco.png', data: png });
  storage.saveComp(f.world.id, 'character', { id: 'arqueira', name: 'Arqueira', players: [alice.you.playerId] });
  const bow = storage.saveComp(f.world.id, 'item', { id: 'arco', name: 'Arco', icon: 'img:' + icon.file, shared: true, attr: 'des', dice: '1d6' });
  storage.saveComp(f.world.id, 'ability', { id: 'salto', name: 'Salto', shared: true });
  storage.saveComp(f.world.id, 'ability', { id: 'segredo', name: 'Segredo' });
  f.host.compChanged('character');
  const catalog = player => ack(player.socket, 'sheet:catalog', { characterId: 'arqueira' });
  assert.equal((await catalog(alice)).ok, false);
  await ack(alice.socket, 'player:setup', { character: 'arqueira' });
  const entries = await catalog(alice);
  assert.deepEqual(entries.items.filter((e) => !e.builtin), [bow]);
  assert.deepEqual(entries.abilities.filter((e) => !e.builtin).map(e => e.id), ['salto']);
  assert.equal((await catalog(bob)).ok, false);
  assert.equal(await assetStatus(f, bob, icon.file), 403);
  assert.equal(await assetStatus(f, alice, icon.file), 200);
  storage.saveComp(f.world.id, 'item', { ...bow, shared: false });
  f.host.compChanged('item');
  assert.deepEqual((await catalog(alice)).items.filter((e) => !e.builtin), []);
  assert.equal(await assetStatus(f, alice, icon.file), 403);
});

test('transparência preserva posições, fórmulas e cores de modelos existentes', () => {
  const { DEFAULT } = require('../frontend/shared/sheetdefault');
  const old = structuredClone(DEFAULT);
  delete old.layout.transparent;
  old.layout.blocks[0].x = 37;
  old.attrs[0].roll = '2d6+{mod}';
  const clean = storage.cleanSheet(old);
  assert.equal(clean.layout.transparent, true);
  assert.equal(clean.layout.blocks[0].x, 37);
  assert.equal(clean.attrs[0].roll, '2d6+{mod}');
  old.layout.theme.bg = '#563922';
  assert.equal(storage.cleanSheet(old).layout.transparent, false);
  old.layout.transparent = true;
  assert.equal(storage.cleanSheet(old).layout.transparent, true);
});

async function assetStatus(f, player, file) {
  const response = await fetch(`http://127.0.0.1:${f.port}/campaign/asset/${file}?session=${player.assetToken}`);
  await response.arrayBuffer();
  return response.status;
}

// adaptado na 0.19: a ponte passou a falar por pedidos (hv: 2); o que se verifica é o mesmo
function customDoc(custom, legacy, extra = {}) {
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(__dirname, '../frontend/shared/sheetframe.js'), 'utf8');
  const outer = { window: { addEventListener() {} }, document: { currentScript: { src: 'http://localhost/shared/sheetframe.js' } }, URL };
  vm.runInNewContext(src, outer);
  const CC = require('../frontend/shared/charcore');
  const D = require('../frontend/shared/sheetdefault');
  const state = { view: CC.view(legacy.character, D.DEFAULT), legacy, perms: CC.perms('jogador'), schema: CC.schema(D.DEFAULT), online: true, preview: false, viewer: legacy.viewer, seq: 1 };
  return outer.window.HidroSheetFrame.buildDoc(custom, { token: 'canal', state, ...extra });
}
test('ponte da ficha custom entrega dados e encaminha ações ao VTT', async () => {
  const vm = require('node:vm');
  const html = customDoc({ html: '', js: '' }, {
    character: { id: 'iris', name: 'Íris', attrs: { for: 16 } }, viewer: { name: 'Lia' },
    items: [{ id: 'arco', name: 'Arco' }], abilities: [{ id: 'salto', name: 'Salto' }],
  });
  const messages = [];
  const inner = { parent: { postMessage: m => messages.push(m) }, addEventListener() {}, setTimeout, clearTimeout, Promise,
    document: { readyState: 'loading', addEventListener() {} } };
  inner.window = inner;
  vm.runInNewContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1], inner);
  let updates = 0, first = null;
  const bridge = inner.HidroVTT.conectar({ aoAtualizar: (d, info) => { updates++; first = info; } });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(updates, 1);
  assert.equal(first.inicial, true);
  assert.equal(bridge.entrada.personagem().id, 'iris');
  assert.equal(bridge.entrada.personagem().character.name, 'Íris', 'dados.character continua existindo');
  assert.equal(bridge.entrada.jogador().name, 'Lia');
  assert.equal(bridge.entrada.dados().items[0].id, 'arco');
  bridge.saida.gravar('attrs.for', 18).catch(() => {});
  bridge.saida.rolar('check:for').catch(() => {});
  bridge.saida.item.roll('arco').catch(() => {});
  bridge.saida.habilidade.roll('salto').catch(() => {});
  const reqs = messages.filter((m) => m.t === 'req');
  assert.ok(reqs.every((m) => m.hv === 2 && m.ch === 'canal'));
  assert.deepEqual(JSON.parse(JSON.stringify(reqs.map((m) => [m.m, m.a.ops ? m.a.ops[0] : m.a.spec]))),
    [['ops', { op: 'set', path: 'attributes.for', value: 18 }], ['roll', 'check:for'], ['roll', 'item:arco'], ['roll', 'ability:salto']]);
  bridge.desconectar();
});

test('ícones enviados pelo jogador não concedem acesso a imagens secretas', async (t) => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const secret = storage.addAsset(f.world.id, { name: 'segredo.png', data: png });
  const portrait = storage.addAsset(f.world.id, { name: 'retrato.png', data: png });
  const allowed = storage.addAsset(f.world.id, { name: 'icone-liberado.png', data: png });
  storage.saveComp(f.world.id, 'character', { id: 'alice', name: 'Alice', portrait: portrait.file, players: [alice.you.playerId],
    items: [{ id: 'item-1', name: 'Original', icon: 'img:' + allowed.file }], gmNotes: 'Segredo da ficha' });
  storage.saveScene(f.world.id, { id: 'cena-1', layers: [{ id: 'segredo', asset: secret.file, gmOnly: true }] });
  f.host.reloadWorld();
  f.host.compChanged('character');
  await ack(alice.socket, 'player:setup', { character: 'alice' });
  const mine = (await ack(alice.socket, 'sheet:mine', null)).character;
  assert.equal(await assetStatus(f, alice, secret.file), 403);
  for (const key of ['items', 'abilities']) {
    const result = await ack(alice.socket, 'sheet:update', { character: { ...mine, name: 'Não deve ser salvo', [key]: [{ id: 'forjado', name: 'Forjado', icon: 'img:' + secret.file }] } });
    assert.equal(result.ok, false);
    assert.match(result.error, /imagem.*não foi liberada/);
    assert.equal(await assetStatus(f, alice, secret.file), 403);
    assert.equal(storage.getWorld(f.world.id).characters[0].name, 'Alice');
  }
  const result = await ack(alice.socket, 'sheet:update', { character: { ...mine, notes: 'Editável',
    items: [{ ...mine.items[0], qty: 2 }, { id: 'item-2', name: 'Permitido', icon: 'img:' + portrait.file }],
    abilities: [{ id: 'hab-1', name: 'Também permitido', icon: 'img:' + allowed.file }] } });
  assert.equal(result.ok, true);
  assert.equal(result.character.items[0].qty, 2);
  assert.equal(result.character.notes, 'Editável');
  assert.equal(await assetStatus(f, alice, allowed.file), 200);
  assert.equal(storage.getWorld(f.world.id).characters[0].gmNotes, 'Segredo da ficha');
});

test('modelo libera somente os ativos referenciados no modo de ficha em uso', async (t) => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const bob = await f.join('Bob');
  const standard = storage.addAsset(f.world.id, { name: 'modelo-padrao.png', data: png });
  const custom = storage.addAsset(f.world.id, { name: 'modelo-custom.png', data: png });
  const dynamic = storage.addAsset(f.world.id, { name: 'recurso-1.png', data: png });
  const secret = storage.addAsset(f.world.id, { name: 'segredo-nao-citado.png', data: png });
  storage.saveComp(f.world.id, 'character', { id: 'alice', name: 'Alice', players: [alice.you.playerId] });
  const sheet = storage.getWorld(f.world.id).sheet;
  sheet.layout.blocks = [{ id: 'img', type: 'image', x: 0, y: 0, w: 100, h: 100, p: { file: standard.file } }];
  sheet.custom = { on: true, html: '<img id="brasao">', css: `/* hidro-assets: ${dynamic.file} */`,
    js: `document.getElementById('brasao').src=hidro.asset('${custom.file}'); // https://exemplo.test/${secret.file}` };
  storage.saveSheet(f.world.id, sheet);
  f.host.compChanged('character');
  await ack(alice.socket, 'player:setup', { character: 'alice' });
  assert.equal(await assetStatus(f, alice, custom.file), 200);
  assert.equal(await assetStatus(f, alice, dynamic.file), 200);
  assert.equal(await assetStatus(f, alice, standard.file), 403);
  assert.equal(await assetStatus(f, alice, secret.file), 403);
  assert.equal(await assetStatus(f, bob, custom.file), 403);
  storage.saveSheet(f.world.id, { ...sheet, custom: { ...sheet.custom, on: false } });
  f.host.compChanged('sheet');
  assert.equal(await assetStatus(f, alice, standard.file), 200);
  assert.equal(await assetStatus(f, alice, custom.file), 403);
  assert.equal(await assetStatus(f, alice, dynamic.file), 403);
});

test('excluir ativo preserva referências de fichas, catálogo, tokens e os dois modelos', async (t) => {
  const f = await fixture(t);
  const image = storage.addAsset(f.world.id, { name: 'em-uso.png', data: png });
  const originalSheet = storage.getWorld(f.world.id).sheet;
  const cases = [
    ['retrato', () => storage.saveComp(f.world.id, 'character', { id: 'c', name: 'Retrato', portrait: image.file }), () => storage.deleteComp(f.world.id, 'character', 'c')],
    ['ícone de item da ficha', () => storage.saveComp(f.world.id, 'character', { id: 'c', name: 'Inventário', items: [{ name: 'Item', icon: 'img:' + image.file }] }), () => storage.deleteComp(f.world.id, 'character', 'c')],
    ['ícone de habilidade da ficha', () => storage.saveComp(f.world.id, 'character', { id: 'c', name: 'Habilidades', abilities: [{ name: 'Habilidade', icon: 'img:' + image.file }] }), () => storage.deleteComp(f.world.id, 'character', 'c')],
    ['item do catálogo', () => storage.saveComp(f.world.id, 'item', { id: 'i', name: 'Catálogo', icon: 'img:' + image.file }), () => storage.deleteComp(f.world.id, 'item', 'i')],
    ['habilidade do catálogo', () => storage.saveComp(f.world.id, 'ability', { id: 'a', name: 'Catálogo', icon: 'img:' + image.file }), () => storage.deleteComp(f.world.id, 'ability', 'a')],
    ['token', () => storage.saveScene(f.world.id, { id: 'cena-1', name: 'Token', tokens: [{ id: 't', img: image.file }] }), () => storage.saveScene(f.world.id, { id: 'cena-1' })],
    ['modelo padrão inativo', () => storage.saveSheet(f.world.id, { ...originalSheet, custom: { on: true }, layout: { ...originalSheet.layout, blocks: [{ id: 'i', type: 'image', p: { file: image.file } }] } }), () => storage.saveSheet(f.world.id, originalSheet)],
    ['modelo custom inativo', () => storage.saveSheet(f.world.id, { ...originalSheet, custom: { on: false, js: `hidro.asset('${image.file}')` } }), () => storage.saveSheet(f.world.id, originalSheet)],
    ['cartão em gatilho', () => storage.saveScene(f.world.id, { id: 'cena-1', triggers: [{ id: 'tr', name: 'Cartão', x: 0, y: 0, w: 100, h: 100, actions: [{ type: 'html', js: `hidro.asset('${image.file}')` }] }] }), () => storage.saveScene(f.world.id, { id: 'cena-1' })],
  ];
  for (const [name, setup, clear] of cases) {
    setup();
    assert.throws(() => storage.deleteAsset(f.world.id, image.file), /em uso/, name);
    assert.ok(storage.assetPath(f.world.id, image.file), name);
    clear();
  }
  assert.equal(storage.deleteAsset(f.world.id, image.file), true);
  assert.equal(storage.assetPath(f.world.id, image.file), null);
});

test('referências de código aceitam somente arquivos locais declarados pelo mestre', () => {
  const refs = require('../backend/asset-references');
  const result = refs.codeAssets("hidro.asset('um.png'); hidro.asset(\"dois.webp\"); hidro.asset(`tres.gif`); hidro.asset(nome);", '<!-- hidro-assets: quatro.jpg, cinco.png -->', '/* hidro-assets: seis.ogg */', '{{ img:sete.png }}', "hidro.asset('../segredo.png'); // https://externo.test/nao-liberado.png");
  assert.deepEqual([...result].sort(), ['um.png', 'dois.webp', 'tres.gif', 'quatro.jpg', 'cinco.png', 'seis.ogg', 'sete.png'].sort());
});

test('ficha custom recebe dados e endereço de ativo antes do JavaScript do mestre', () => {
  const vm = require('node:vm');
  const name = '</script><script>throw new Error("injetado")</script>';
  const html = customDoc({ html: '<img id="brasao">', js: "window.testResult={name:hidro.get('name'),asset:hidro.asset('brasao.png'),v2:HidroVTT.conectar({}).dados.name};" },
    { character: { name } }, { assetTpl: '/campaign/asset/__X__?session=teste' });
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 2);
  const inner = { parent: { postMessage() {} }, addEventListener() {}, setTimeout, clearTimeout, Promise, document: { readyState: 'loading', addEventListener() {} } };
  inner.window = inner;
  for (const script of scripts) vm.runInNewContext(script[1], inner);
  assert.equal(inner.testResult.name, name);
  assert.equal(inner.testResult.v2, name);
  assert.equal(inner.testResult.asset, '/campaign/asset/brasao.png?session=teste');
});

test('cartão libera referências JavaScript só para o destinatário do gatilho', async (t) => {
  const f = await fixture(t);
  const alice = await f.join('Alice');
  const bob = await f.join('Bob');
  const image = storage.addAsset(f.world.id, { name: 'imagem-do-cartao.png', data: png });
  storage.saveScene(f.world.id, { id: 'cena-1', tokens: [{ id: 'alice', owner: identity.ownerOf(alice.you), x: 25, y: 25 }],
    triggers: [{ id: 'cartao', name: 'Cartão', x: 0, y: 0, w: 100, h: 100, when: 'click', audience: 'self', repeat: 'always',
      actions: [{ type: 'html', html: '<img id="imagem">', js: `document.getElementById('imagem').src=hidro.asset('${image.file}')` }] }] });
  f.host.reloadWorld();
  assert.equal(await assetStatus(f, alice, image.file), 403);
  const result = await ack(alice.socket, 'area:click', { x: 25, y: 25 });
  assert.equal(result.fired, 1);
  assert.equal(await assetStatus(f, alice, image.file), 200);
  assert.equal(await assetStatus(f, bob, image.file), 403);
});
