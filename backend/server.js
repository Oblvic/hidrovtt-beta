// Servidor da mesa. A mesa do mestre liga este servidor em "Abrir para jogadores";
// os jogadores entram pelo navegador em http://<ip-do-mestre>:<porta>.
// Também roda sozinho (backend/standalone.js) para hospedar num VPS/site.
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const { listAddresses } = require('./network');
const storage = require('./storage');
const dice = require('../frontend/shared/dice');
const { ownsToken } = require('../frontend/shared/identity');
const vision = require('../frontend/shared/vision');
const triggers = require('../frontend/shared/triggers');
const charcore = require('../frontend/shared/charcore');
const SHEET_TRAITS = require('../frontend/shared/sheetdefault').TRAITS;
const CATALOG_BASE = require('../frontend/shared/catalogbase');
const SYSTEMS = require('../frontend/shared/systems'); // junta a lista Padrão (Open5e / dnd-data) com a do mestre
const CHAT_KINDS = ['rest', 'event']; // avisos com cartão próprio no chat
const assetRefs = require('./asset-references');

// Cores que os jogadores podem escolher (a primeira livre é sugerida)
const PLAYER_COLORS = ['#e24b4b', '#f08a24', '#f2c94c', '#4cc76a', '#2fb5c9', '#4c7df0', '#9b6cf0', '#e05cb5'];
const GM_COLOR = '#e8b84a';
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

const ROOT = path.resolve(__dirname, '..');

const ROOM = 'authenticated';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const tokenHash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const sameSecret = (a, b) => typeof a === 'string' && typeof b === 'string' &&
  crypto.timingSafeEqual(Buffer.from(tokenHash(a), 'hex'), Buffer.from(tokenHash(b), 'hex'));
const publicPlayer = ({ _sig, ...player }) => player;
// dono das anotações de um jogador (fixo, mesmo trocando de personagem)
const HidroIdentityOwner = (p) => (p && p.playerId ? `u:${p.playerId}` : '');
const inside = (a, t) => t.x >= a.x && t.x <= a.x + a.w && t.y >= a.y && t.y <= a.y + a.h;

// O que cada jogador recebe da cena: sem camadas só do mestre ou escondidas.
// Camada com gatilho: só aparece para quem tem um token dentro da área (e com o gatilho ligado).
// O mestre recebe tudo.
function playerScene(sc, rec) {
  if (!sc) return sc;
  if (rec && rec.role === 'Mestre') return sc;
  const mine = (sc.tokens || []).filter((t) => ownsToken(rec, t));
  const layers = (sc.layers || [])
    .filter((l) => !l.hidden && !l.gmOnly && (!l.trigger || (l.trigger.active && mine.some((t) => inside(l.trigger, t)))))
    .map((l) => ({ ...l, trigger: l.trigger && l.trigger.clip ? { x: l.trigger.x, y: l.trigger.y, w: l.trigger.w, h: l.trigger.h, active: true, clip: true } : null }));
  // Porta secreta fechada chega ao jogador como parede comum.
  // Parede temporária: parece parede comum até ser vista; depois de vista, não existe mais para o jogador.
  const walls = (sc.walls || []).filter((w) => !(w.kind === 'temp' && w.seen)).map((w) => {
    if (w.kind === 'wall' || w.kind === 'translucent') return w;
    if (w.kind === 'temp') return { id: w.id, kind: 'wall', x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 };
    if (w.kind === 'door' && w.secret && !w.open) return { id: w.id, kind: 'wall', x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 };
    const { secret, fill, links, ...opening } = w; // o jogador não precisa saber o que a porta substituiu
    return opening;
  });
  const objects = (sc.objects || []).filter((o) => !o.gmOnly);
  const sounds = (sc.sounds || []).filter((x) => x.playing);
  // Gatilhos: o jogador só recebe os visíveis (para desenhar o ícone), sem as ações nem o conteúdo
  const trigs = (sc.triggers || []).filter((t) => t.visible && t.on && !(t.repeat === 'once' && t.used))
    .map(({ id, x, y, w, h, when, icon, label }) => ({ id, x, y, w, h, when, icon, label, visible: true }));
  const drawings = (sc.drawings || []).filter((d) => !d.gmOnly);
  return { ...sc, layers, walls, objects, sounds, triggers: trigs, drawings };
}
// "Assinatura" do que o jogador vê, para só reenviar a cena quando mudar
const sceneSig = (sc) => (sc ? JSON.stringify([sc.id, (sc.layers || []).map((l) => l.id), sc.walls, sc.objects, sc.sounds, sc.lights, sc.templates, sc.drawings, sc.fog && [sc.fog.enabled, sc.fog.mode, sc.fog.time, sc.fog.nightBase, sc.fog.duskBase]]) : '');
const usesAsset = (sc, file) => !!sc && ([...(sc.layers || []), ...(sc.objects || []), ...(sc.sounds || [])].some((x) => x.asset === file) || (sc.tokens || []).some((t) => t.img === file));

class HostServer {
  constructor() {
    this.httpServer = null;
    this.io = null;
    this.port = null;
    this.world = null;
    this.password = '';
    this.players = new Map(); // socket.id -> { name, role, color, character, characterId }
    this._revealed = new Set(); // retratos que já apareceram em mensagens públicas
    this.scene = null;        // cena que os jogadores estão vendo
    this.spectators = 0;
    this.startedAt = null;
    this.gmKey = null;
    this.assetTokens = new Map();
    this.stopping = false;
  }

  get running() {
    return !!this.httpServer;
  }

  status() {
    return {
      running: this.running,
      port: this.port,
      world: this.world ? { id: this.world.id, name: this.world.name } : null,
      hasPassword: !!this.password,
      players: [...this.players.values()].map(publicPlayer),
      gmKey: this.gmKey, // status só é exposto pelo IPC local, nunca por /api/status
      addresses: listAddresses(),
      startedAt: this.startedAt,
    };
  }

  start({ port = 30000, worldId, password = '', gmKey } = {}) {
    if (this.running) return Promise.reject(new Error('O servidor já está rodando.'));
    const world = storage.getWorld(worldId);
    if (!world) return Promise.reject(new Error('Escolha uma campanha para hostear.'));
    port = Number(port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      return Promise.reject(new Error('Porta inválida (use entre 1024 e 65535).'));
    }

    const app = express();
    app.use('/assets', express.static(path.join(ROOT, 'assets')));
    app.use('/shared', express.static(path.join(ROOT, 'frontend', 'shared')));
    // imagens das cenas (mapas, sobreposições)
    app.get('/campaign/asset/:file', (req, res) => {
      res.set('Cache-Control', 'no-store');
      const session = typeof req.query.session === 'string' && [...this.assetTokens].find(([, token]) => sameSecret(token, req.query.session));
      const player = session && this.players.get(session[0]);
      if (!player) return res.sendStatus(401);
      // também vale o que um gatilho já mostrou para este jogador (imagem, efeito sonoro, imagem do cartão)
      if (!this._canUseAsset(player, req.params.file)) return res.sendStatus(403);
      const full = this.world && storage.assetPath(this.world.id, req.params.file);
      if (!full) return res.status(404).end();
      res.sendFile(full);
    });
    // a mesa do jogador usa o mesmo visual da mesa do mestre
    app.get('/ui/table.css', (_req, res) => res.sendFile(path.join(ROOT, 'frontend', 'table', 'table.css')));
    app.use('/', express.static(path.join(ROOT, 'frontend', 'game')));
    // Foto, fundo e fonte da campanha
    app.get('/campaign/desc/:index', (req, res) => {
      const file = this.world && storage.mediaPath(this.world, 'desc', req.params.index);
      if (!file) return res.sendStatus(404);
      res.sendFile(file);
    });
    app.get('/campaign/:kind', (req, res) => {
      const file = this.world && storage.mediaPath(this.world, req.params.kind);
      if (!file) return res.sendStatus(404);
      res.sendFile(file);
    });
    // Dados públicos da campanha para montar a página do jogador
    app.get('/api/status', (_req, res) => {
      const w = this.world;
      res.json({
        campaign: w && {
          id: w.id,
          name: w.name,
          system: w.system,
          blocks: w.blocks.map((b, i) =>
            b.type === 'image' ? { type: 'image', src: `/campaign/desc/${i}`, caption: b.caption } : { type: b.type, text: b.text }
          ),
          hasCover: !!storage.mediaPath(w, 'cover'),
          hasBackground: !!storage.mediaPath(w, 'background'),
          hasFont: !!storage.mediaPath(w, 'font'),
          playerPage: { theme: w.playerPage.theme, layout: w.playerPage.layout, show: w.playerPage.show },
          // vitrine da página de entrada: só fichas de jogador (NPCs são segredo do mestre)
          characters: w.characters.filter((c) => c.kind !== 'npc').map((c) => ({ id: c.id, name: c.name, subtitle: c.subtitle || '', color: c.color })),
        },
        hasPassword: !!this.password,
        players: this.players.size,
      });
    });

    const httpServer = http.createServer(app);
    // imagens no chat vão como texto (dataURL), então o limite por mensagem sobe para ~4 MB
    const io = new Server(httpServer, { cors: { origin: '*' }, maxHttpBufferSize: 4e6 });
    this._wireSockets(io);

    return new Promise((resolve, reject) => {
      httpServer.once('error', (err) => {
        reject(
          err.code === 'EADDRINUSE'
            ? new Error(`A porta ${port} já está em uso. Feche o outro programa ou troque a porta.`)
            : err
        );
      });
      // 0.0.0.0 = aceita conexões de fora (Radmin, Hamachi, rede local)
      httpServer.listen(port, '0.0.0.0', () => {
        this.httpServer = httpServer;
        this.io = io;
        this.port = port;
        this.world = storage.touchWorld(world.id) || world;
        this.scene = this.world.scenes.find((sc) => sc.id === (this.world.startScene || this.world.activeScene)) || null;
        if (this.scene && this.world.activeScene !== this.scene.id) this.world = storage.saveScene(this.world.id, this.scene);
        this.password = String(password || '');
        this.gmKey = typeof gmKey === 'string' && gmKey.length >= 32 ? gmKey : crypto.randomBytes(32).toString('hex');
        this.stopping = false;
        this.startedAt = new Date().toISOString();
        resolve(this.status());
      });
    });
  }

  // Relê a campanha do disco (depois de editar com a mesa aberta)
  reloadWorld() {
    if (this.world) {
      this.world = storage.getWorld(this.world.id) || this.world;
      this.scene = this.world.scenes.find((s) => s.id === this.world.activeScene) || null;
      this._sendScenes(true);
    }
  }

  stop() {
    if (this._stopPromise) return this._stopPromise;
    if (!this.running) return Promise.resolve(this.status());
    this._stopPromise = new Promise((resolve) => {
      this.stopping = true;
      this.io.to(ROOM).emit('server:closing');
      this.io.close(() => {
        this.httpServer = null;
        this.io = null;
        this.port = null;
        this.world = null;
        this.password = '';
        this.gmKey = null;
        this.players.clear();
        this.assetTokens.clear();
        this.scene = null;
        this.spectators = 0;
        this.startedAt = null;
        resolve(this.status());
      });
    }).finally(() => { this._stopPromise = null; });
    return this._stopPromise;
  }

  _wireSockets(io) {
    io.on('connection', (socket) => {
      // JSON malformado e falhas de disco não podem derrubar o processo.
      const on = (event, handler, { object = true, nullable = false } = {}) => {
        socket.on(event, (data, ack) => {
          const reply = typeof ack === 'function' ? ack : () => {};
          if (object && !isObject(data) && !(nullable && data === null)) return reply({ ok: false, error: 'Dados inválidos.' });
          try { handler(data, reply); }
          catch (error) {
            console.error(`[${event}]`, error.message);
            reply({ ok: false, error: 'Não foi possível concluir a operação. Verifique o armazenamento da campanha.' });
            socket.emit('server:error', { text: 'Não foi possível concluir a operação. Verifique o armazenamento da campanha.' });
          }
        });
      };
      // Entrada em dois passos: o jogador entra com o nome dele (e a senha) e depois,
      // na janelinha da mesa, vincula um personagem e escolhe a cor ('player:setup').
      // Só a chave privada entregue pelo IPC local autoriza o mestre.
      on('player:join', ({ password, name, character, color, sessionToken, gmKey, resume }, reply) => {
        if (!this.world || this.stopping) return reply({ ok: false, error: 'A mesa está fechando.' });
        if (this.players.has(socket.id)) return this._replyJoin(socket, reply);
        const isGM = sameSecret(gmKey, this.gmKey);
        if (gmKey && !isGM) return reply({ ok: false, error: 'Chave do mestre inválida.' });
        if (isGM) {
          // A chave prova a identidade mesmo se a conexão antiga ainda não expirou.
          for (const [id, p] of this.players) if (p.role === 'Mestre') io.sockets.sockets.get(id)?.disconnect(true);
        }
        if (this.password && !isGM && password !== this.password) return reply({ ok: false, error: 'Senha incorreta.' });
        let playerName = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
        if (!isGM && !playerName) return reply({ ok: false, error: 'Digite o seu nome.' });
        let account = null;
        if (!isGM) {
          if (sessionToken !== undefined && (typeof sessionToken !== 'string' || !/^[a-f0-9]{64}$/.test(sessionToken))) return reply({ ok: false, error: 'Credencial inválida.' });
          const accounts = storage.getPlayers(this.world.id);
          account = sessionToken && accounts.find((p) => sameSecret(p.tokenHash, tokenHash(sessionToken)));
          if (sessionToken && !account) return reply({ ok: false, error: 'Credencial inválida. Use outro nome para uma nova entrada.', resetCredential: true });
          if (!account) {
            const same = accounts.find((p) => p.name.toLocaleLowerCase('pt-BR') === playerName.toLocaleLowerCase('pt-BR'));
            if (same && same.tokenHash) return reply({ ok: false, error: 'Esse nome já está cadastrado. Use o navegador original ou escolha outro nome.' });
            sessionToken = crypto.randomBytes(32).toString('hex');
            if (same) { // conta cadastrada pelo mestre: quem entra primeiro com esse nome fica com ela
              account = same;
              storage.claimPlayer(this.world.id, same.id, tokenHash(sessionToken));
            } else {
              account = { id: crypto.randomUUID(), name: playerName, tokenHash: tokenHash(sessionToken) };
              storage.addPlayer(this.world.id, account);
            }
          }
          playerName = account.name;
          const previous = [...this.players].find(([, p]) => p.playerId === account.id);
          if (previous) {
            if (resume !== true) return reply({ ok: false, error: 'Você já está conectado em outra aba.' });
            io.sockets.sockets.get(previous[0])?.disconnect(true);
          }
        }
        const rec = isGM
          ? { name: 'Mestre', player: null, playerId: null, role: 'Mestre', color: GM_COLOR, character: null, characterId: null, pending: false }
          : { name: playerName, player: playerName, playerId: account.id, role: 'Espectador', color: isColor(color) ? color : this._freeColor(), character: null, characterId: null, pending: true };
        this.players.set(socket.id, rec);
        this.assetTokens.set(socket.id, crypto.randomBytes(32).toString('hex'));
        socket.join(ROOM);
        // se já veio com personagem/cor (escolha lembrada da última vez), tenta aplicar direto
        let setupError = null;
        if (!isGM && character !== undefined && character !== null) setupError = this._applySetup(socket.id, { character, color });
        rec._sig = sceneSig(playerScene(this.scene, rec));
        this._replyJoin(socket, reply, { sessionToken: isGM ? undefined : sessionToken, setupError });
        this._emitPlayers();
        io.to(ROOM).emit('chat', { system: true, text: `${playerName || 'Mestre'} entrou na mesa.` });
      });

      // Vincular personagem ('' = espectador) e escolher a cor
      on('player:setup', (data, reply) => {
        const p = this.players.get(socket.id);
        if (!p || p.role === 'Mestre') return reply({ ok: false, error: 'Entre na mesa primeiro.' });
        const before = p.character;
        const error = this._applySetup(socket.id, data);
        if (error) return reply({ ok: false, error });
        reply({ ok: true, you: publicPlayer(p) });
        this._emitPlayers();
        this._sendScenes(false); // trocou de personagem: pode ver outras camadas
        if (p.character && p.character !== before) io.to(ROOM).emit('chat', { system: true, text: `${p.player} assumiu ${p.character}.` });
      });

      // Ficha do jogador: ele vê e edita só a ficha que está usando
      on('sheet:mine', (_, reply) => {
        const p = this.players.get(socket.id);
        if (!p) return reply({ ok: false });
        reply({ ok: true, ...this._sheetFor(p) });
      }, { object: false });
      on('sheet:update', ({ character }, reply) => {
        const p = this.players.get(socket.id);
        if (!p || p.role === 'Mestre' || !isObject(character)) return reply({ ok: false, error: 'Dados inválidos.' });
        const cur = p.characterId && this.world.characters.find((c) => c.id === p.characterId);
        if (!cur || character.id !== cur.id) return reply({ ok: false, error: 'Você só pode editar a sua ficha.' });
        // o que o jogador não muda: quem pode escolher, tipo e notas do mestre
        const clean = storage.cleanCharacter({ ...character, id: cur.id, kind: cur.kind, cat: cur.cat, players: cur.players, gmNotes: cur.gmNotes, portrait: cur.portrait }, 0);
        if (!clean) return reply({ ok: false, error: 'Dê um nome à ficha.' });
        // Confere contra o estado anterior: gravar um ícone não pode autorizar o
        // próprio arquivo que ele aponta. A alteração inteira é recusada se falhar.
        for (const file of assetRefs.characterAssets(clean)) {
          if (!this._canUseAsset(p, file)) return reply({ ok: false, error: 'Uma imagem da ficha não foi liberada pelo mestre.' });
        }
        const saved = storage.saveComp(this.world.id, 'character', clean);
        this.world = storage.getWorld(this.world.id) || this.world;
        if (saved.name !== p.character) { p.character = saved.name; p.name = saved.name; this._emitPlayers(); }
        for (const [sid, q] of this.players) if (q.role === 'Mestre') io.to(sid).emit('gm:character', saved);
        // outra aba/janela do mesmo personagem? (não acontece: um personagem por jogador) — devolve a versão limpa
        const { gmNotes, players, ...mine } = saved;
        reply({ ok: true, character: mine });
      });

      // Ficha por operações (ficha nativa e custom do jogador): o servidor aplica com as regras de charcore.js,
      // na versão mais nova da ficha, e só na ficha que o jogador está usando. Atômico: ou tudo vale, ou nada.
      on('sheet:ops', (data, reply) => {
        const p = this.players.get(socket.id);
        const cur = p && p.role !== 'Mestre' && p.characterId && this.world.characters.find((c) => c.id === p.characterId);
        if (!cur) return reply({ ok: false, error: { code: 'permissao', message: 'Você não está usando uma ficha.' } });
        if (data.id && data.id !== cur.id) return reply({ ok: false, error: { code: 'permissao', message: 'Você só pode alterar a sua ficha.' } });
        const r = charcore.apply(cur, this.world.sheet, Array.isArray(data.ops) ? data.ops.slice(0, 200) : [], { role: 'jogador', catalog: this._sharedCatalog() });
        if (!r.ok) return reply(r);
        // como no sheet:update: um ícone ou imagem novo não pode apontar para um arquivo que o jogador não pode ver
        const before = new Set(assetRefs.characterAssets(cur));
        for (const file of assetRefs.characterAssets(r.character)) {
          if (!before.has(file) && !this._canUseAsset(p, file)) return reply({ ok: false, error: { code: 'permissao', message: 'Uma imagem da ficha não foi liberada pelo mestre.' } });
        }
        let saved;
        try {
          // o que o jogador nunca muda, mesmo que a operação tente
          saved = storage.saveComp(this.world.id, 'character', { ...r.character, id: cur.id, kind: cur.kind, cat: cur.cat, players: cur.players, gmNotes: cur.gmNotes, portrait: cur.portrait, color: cur.color });
        } catch (e) { return reply({ ok: false, error: { code: 'valor_invalido', message: String((e && e.message) || e) } }); }
        this.world = storage.getWorld(this.world.id) || this.world;
        this._characterChanged(saved, socket.id);
        // usar item/habilidade: o servidor rola e anuncia em nome do personagem
        const mode = data.mode === 'mestre' || data.mode === 'gm' ? 'gm' : 'public';
        for (const rl of r.rolls) this._rollAs(socket.id, p, saved, rl.spec, { label: rl.label }, mode, data.ref);
        for (const an of r.announce) this._sayAs(socket.id, p, saved, an.text, mode, an.kind);
        const { gmNotes, players, ...mine } = saved;
        reply({ ok: true, character: mine, results: r.results, rolled: r.rolls.length });
      });
      // rolagem da ficha: a fórmula sai das regras do sistema e da ficha guardada, não do que o navegador mandou
      on('sheet:roll', (data, reply) => {
        const p = this.players.get(socket.id);
        const cur = p && p.role !== 'Mestre' && p.characterId && this.world.characters.find((c) => c.id === p.characterId);
        if (!cur) return reply({ ok: false, error: { code: 'permissao', message: 'Você não está usando uma ficha.' } });
        const opts = isObject(data.options) ? data.options : {};
        const mode = opts.mode === 'mestre' || opts.mode === 'gm' || opts.mode === 'privado' ? 'gm' : 'public';
        const out = this._rollAs(socket.id, p, cur, String(data.spec || '').slice(0, 200), { advantage: !!opts.advantage, disadvantage: !!opts.disadvantage, bonus: Math.max(-99, Math.min(99, Math.round(Number(opts.bonus) || 0))), label: typeof opts.label === 'string' ? opts.label.slice(0, 70) : '' }, mode, data.ref);
        reply(out);
      });
      // catálogo da campanha que o mestre compartilhou com os jogadores
      on('sheet:catalog', (data, reply) => {
        const p = this.players.get(socket.id);
        if (!p) return reply({ ok: false, error: { code: 'permissao', message: 'Entre na mesa primeiro.' } });
        const traitsOf = (cat) => Object.fromEntries(Object.entries(SHEET_TRAITS).map(([kind, T]) => [T.list, cat[kind] || []]));
        const base = this._baseCatalog();
        if (p.role === 'Mestre') return reply({ ok: true, items: CATALOG_BASE.merge('item', this.world.items, base), abilities: CATALOG_BASE.merge('ability', this.world.abilities, base), ...traitsOf(Object.fromEntries(Object.entries(SHEET_TRAITS).map(([kind, T]) => [kind, CATALOG_BASE.merge(kind, this.world[T.list], base)]))) });
        // o jogador consulta pela ficha que está usando
        const want = isObject(data) && typeof data.characterId === 'string' ? data.characterId : p.characterId;
        if (!p.characterId || want !== p.characterId) return reply({ ok: false, error: { code: 'permissao', message: 'Escolha sua ficha para consultar o catálogo.' } });
        // a lista Padrão pode ter dezenas de milhares de entradas: ao jogador vai a descrição resumida
        const lite = (l) => l.map((e) => (e.builtin && e.desc && e.desc.length > 600 ? { ...e, desc: e.desc.slice(0, 599) + '…' } : e));
        const cat = this._sharedCatalog();
        for (const k of Object.keys(cat)) cat[k] = lite(cat[k]);
        reply({ ok: true, items: cat.item, abilities: cat.ability, ...traitsOf(cat) });
      }, { object: false });

      // Mensagem ou rolagem ("/r 1d20+5"); a rolagem é feita aqui, no servidor.
      // Aceita texto puro (público) ou { text, mode: 'public'|'private'|'gm', to: id do destinatário }.
      on('chat', (data) => {
        const p = this.players.get(socket.id);
        const text = (typeof data === 'string' ? data : data && typeof data.text === 'string' ? data.text : '').slice(0, 500);
        // imagem opcional: só PNG/JPEG/WEBP/GIF em base64, até ~3 MB
        const image = data && typeof data.image === 'string' && data.image.length < 3.2e6 && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(data.image) ? data.image : null;
        if (!p || (!text.trim() && !image)) return;
        let mode = data && ['private', 'gm'].includes(data.mode) ? data.mode : 'public';
        const target = mode === 'private' ? this.players.get(data.to) : null;
        if (mode === 'private' && (!target || data.to === socket.id)) return socket.emit('chat', { system: true, text: 'Esse jogador não está mais na mesa.' });
        const msg = { from: p.name, role: p.role, color: p.color, mode, at: Date.now() };
        if (p.player && p.player !== p.name) msg.player = p.player; // personagem [jogador]
        // falar como um personagem: o mestre pode usar qualquer ficha; o jogador só a dele
        const as = data && typeof data.as === 'string' && this.world.characters.find((c) => c.id === data.as && (p.role === 'Mestre' || c.id === p.characterId));
        if (as) this._speakerAs(msg, p, as, mode);
        if (data && typeof data.ref === 'string') msg.ref = data.ref.slice(0, 40);
        if (data && CHAT_KINDS.includes(data.kind)) msg.kind = data.kind; // aviso da ficha (descanso, teste contra a morte…)
        if (target) msg.toName = target.name;
        // quem recebe: todos; só o destinatário; ou só os mestres (sempre incluindo quem mandou)
        const send = (m) => {
          if (mode === 'public') return io.to(ROOM).emit('chat', m);
          const ids = new Set([socket.id]);
          if (target) ids.add(data.to);
          if (mode === 'gm') for (const [id, q] of this.players) if (q.role === 'Mestre') ids.add(id);
          for (const id of ids) io.to(id).emit('chat', m);
        };
        const cmd = image ? null : dice.parseCommand(text);
        if (image) return send({ ...msg, text: text.trim().slice(0, 500), image });
        if (cmd) {
          const r = dice.roll(cmd.formula);
          if (!r) return socket.emit('chat', { system: true, text: `Não entendi a rolagem "${cmd.formula}". Exemplo: /r 1d20+5` });
          send({ ...msg, roll: { ...r, label: cmd.label } });
        } else {
          send({ ...msg, text: text.trim().slice(0, 500) });
        }
      }, { object: false });

      // Marcação no mapa: todo mundo vê um pulso na cor de quem marcou
      // medição de latência (ms) da mesa do mestre: só devolve o horário recebido
      on('latency', (t, reply) => { if (Number.isFinite(t)) reply(t); }, { object: false });
      on('ping', ({ x, y }) => {
        const p = this.players.get(socket.id);
        if (!p || !Number.isFinite(x) || !Number.isFinite(y)) return;
        socket.to(ROOM).emit('ping', { x, y, color: p.color, name: p.name });
      });

      // Só o mestre troca/edita a cena que os jogadores veem
      on('scene:set', (scene, reply) => {
        const p = this.players.get(socket.id);
        if (!p || p.role !== 'Mestre') return reply({ ok: false, error: 'Não permitido.' });
        const clean = scene === null ? null : storage.cleanScene(scene, 0);
        this.world = storage.saveScene(this.world.id, clean);
        this.scene = clean;
        this._sendScenes(true);
        reply({ ok: true });
      }, { nullable: true });

      // Mover token: o mestre move qualquer um; o jogador só os dele.
      // Todos recebem a posição; quem passou a ver (ou deixou de ver) uma camada recebe a cena de novo.
      on('token:move', ({ id, x, y }, reply) => {
        const p = this.players.get(socket.id);
        const t = this.scene && (this.scene.tokens || []).find((k) => k.id === id);
        if (!p || !t || !Number.isFinite(x) || !Number.isFinite(y)) return reply({ ok: false, error: 'Movimento inválido.' });
        if (p.role !== 'Mestre' && !ownsToken(p, t)) return reply({ ok: false, error: 'Não permitido.' });
        if (Math.abs(x) > 100000 || Math.abs(y) > 100000) return reply({ ok: false, error: 'Posição fora do limite.' });
        // Paredes, janelas e portas fechadas barram o jogador (o mestre passa por elas).
        if (p.role !== 'Mestre' && vision.blocked(this.scene, t, { x, y })) return reply({ ok: false, error: 'Uma parede bloqueia o caminho.', x: t.x, y: t.y });
        const updated = JSON.parse(JSON.stringify(this.scene));
        const moved = updated.tokens.find((k) => k.id === t.id);
        moved.x = Math.round(x); moved.y = Math.round(y);
        vision.explore(updated);
        // áreas de gatilho de entrar/sair
        const fired = triggers.onMove(updated, moved, t, moved, this._actor(p));
        const results = fired.map((trig) => ({ trig, res: triggers.run(updated, trig, { actor: this._actor(p), token: moved }) }));
        this.world = storage.saveScene(this.world.id, updated);
        this.scene = this.world.scenes.find((s) => s.id === updated.id);
        io.to(ROOM).emit('token', { id: t.id, x: Math.round(x), y: Math.round(y) });
        reply({ ok: true });
        if (results.length) this._afterTriggers(results, socket.id, moved);
        else this._sendScenes(false);
      });

      // Abrir/fechar porta: o mestre abre qualquer uma; o jogador com token na cena, as que não
      // estão trancadas (e não vê as secretas fechadas, então também não consegue abri-las).
      on('door:toggle', ({ id }, reply) => {
        const p = this.players.get(socket.id);
        const door = this.scene && (this.scene.walls || []).find((w) => w.id === id && w.kind === 'door');
        if (!p || !door) return reply({ ok: false, error: 'Porta não encontrada.' });
        const gm = p.role === 'Mestre';
        if (!gm && (door.locked || (door.secret && !door.open))) return reply({ ok: false, error: door.locked ? 'A porta está trancada.' : 'Não permitido.' });
        if (!gm && !(this.scene.tokens || []).some((t) => ownsToken(p, t))) return reply({ ok: false, error: 'Você precisa de um token na cena para mexer nas portas.' });
        const open = !door.open;
        const updated = { ...this.scene, walls: this.scene.walls.map((w) => (w === door ? { ...w, open } : w)) };
        vision.explore(updated);
        this.world = storage.saveScene(this.world.id, updated);
        this.scene = this.world.scenes.find((s) => s.id === updated.id);
        for (const [sid, q] of this.players) if (q.role === 'Mestre') io.to(sid).emit('door', { id, open, by: p.name });
        this._sendScenes(true);
        reply({ ok: true, open });
      });

      // Moldes de área e desenhos dos jogadores (o mestre edita a cena inteira pelo scene:set).
      // Cada jogador cria os seus e apaga só os seus; o mestre recebe a cena atualizada.
      const annotList = (kind) => (kind === 'template' ? 'templates' : kind === 'drawing' ? 'drawings' : null);
      const annotSave = (updated) => {
        this.world = storage.saveScene(this.world.id, updated);
        this.scene = this.world.scenes.find((s) => s.id === updated.id);
        for (const [sid, q] of this.players) if (q.role === 'Mestre') io.to(sid).emit('gm:scene', this.scene);
        this._sendScenes(false);
      };
      on('annot:add', ({ kind, item }, reply) => {
        const p = this.players.get(socket.id);
        const key = annotList(kind);
        if (!p || !this.scene || !key || !isObject(item)) return reply({ ok: false, error: 'Dados inválidos.' });
        const list = this.scene[key] || [];
        const owner = HidroIdentityOwner(p);
        if (list.filter((x) => x.owner === owner).length >= (key === 'templates' ? 20 : 150)) return reply({ ok: false, error: 'Você já tem muitos. Apague alguns antes.' });
        const clean = (key === 'templates' ? storage.cleanTemplate : storage.cleanDrawing)({ ...item, owner, gmOnly: false }, list.length);
        if (!clean) return reply({ ok: false, error: 'Dados inválidos.' });
        let n = list.length + 1;
        while (list.some((x) => x.id === `${key === 'templates' ? 'molde' : 'desenho'}-j${n}`)) n++;
        clean.id = `${key === 'templates' ? 'molde' : 'desenho'}-j${n}`;
        annotSave({ ...this.scene, [key]: [...list, clean] });
        reply({ ok: true, id: clean.id });
      });
      on('annot:del', ({ kind, id, all }, reply) => {
        const p = this.players.get(socket.id);
        const key = annotList(kind);
        if (!p || !this.scene || !key) return reply({ ok: false });
        const owner = HidroIdentityOwner(p);
        const list = this.scene[key] || [];
        const keep = list.filter((x) => !(x.owner === owner && (all || x.id === id)));
        if (keep.length === list.length) return reply({ ok: false, error: 'Só dá para apagar os seus.' });
        annotSave({ ...this.scene, [key]: keep });
        reply({ ok: true });
      });

      // Clique do jogador no mapa: dispara as áreas de gatilho de clique naquele ponto
      on('area:click', ({ x, y }, reply) => {
        const p = this.players.get(socket.id);
        if (!p || !this.scene || !Number.isFinite(x) || !Number.isFinite(y)) return reply({ ok: false });
        if (p.role === 'Mestre') return reply({ ok: false, error: 'O mestre testa os gatilhos pela mesa.' });
        const updated = JSON.parse(JSON.stringify(this.scene));
        const mine = (updated.tokens || []).filter((k) => ownsToken(p, k));
        const fired = triggers.onClick(updated, { x, y }, this._actor(p), mine);
        if (!fired.length) return reply({ ok: true, fired: 0 });
        const results = fired.map((trig) => {
          // token que ativou: o do jogador mais perto da área (para o teletransporte)
          const cx = trig.x + trig.w / 2, cy = trig.y + trig.h / 2;
          const token = [...mine].sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0] || null;
          return { trig, res: triggers.run(updated, trig, { actor: this._actor(p), token }) };
        });
        this.world = storage.saveScene(this.world.id, updated);
        this.scene = this.world.scenes.find((s) => s.id === updated.id);
        reply({ ok: true, fired: results.length });
        this._afterTriggers(results, socket.id, null);
      });

      socket.on('disconnect', () => {
        const p = this.players.get(socket.id);
        if (!p) return;
        this.players.delete(socket.id);
        this.assetTokens.delete(socket.id);
        if (this.stopping) return;
        this._emitPlayers();
        io.to(ROOM).emit('chat', { system: true, text: `${p.name} saiu da mesa.` });
      });
    });
  }

  _replyJoin(socket, reply, extra = {}) {
    const rec = this.players.get(socket.id);
    reply({ ok: true, world: this.world.name, you: publicPlayer(rec),
      invite: rec.role === 'Mestre' ? { port: this.port, addresses: listAddresses() } : null,
      scene: playerScene(this.scene, rec), characters: this._charactersFor(rec),
      assetToken: this.assetTokens.get(socket.id), ...extra });
  }

  // Manda a cena para cada jogador (filtrada para ele). force = mesmo que nada tenha mudado.
  _sendScenes(force) {
    if (!this.io) return;
    for (const [id, rec] of this.players) {
      if (rec.role === 'Mestre') continue;
      const sc = playerScene(this.scene, rec);
      const sig = sceneSig(sc);
      if (!force && sig === rec._sig) continue;
      rec._sig = sig;
      this.io.to(id).emit('scene', sc);
    }
  }

  _actor(p) {
    return p && p.role === 'Mestre' ? { gm: true } : { playerId: p && p.playerId };
  }

  // Depois que gatilhos dispararam: entrega imagens/cartões/efeitos/mensagens a quem deve ver,
  // libera as imagens só para quem recebeu, move tokens teletransportados e atualiza todo mundo.
  _afterTriggers(results, activatorId, token) {
    const io = this.io;
    if (!io) return;
    const gms = [...this.players].filter(([, q]) => q.role === 'Mestre').map(([id]) => id);
    const owners = token ? [...this.players].filter(([, q]) => ownsToken(q, token)).map(([id]) => id) : [];
    const self = [...new Set([activatorId, ...owners])].filter((id) => this.players.has(id) && !gms.includes(id));
    const by = (this.players.get(activatorId) || {}).name || 'Alguém';
    for (const { trig, res } of results) {
      for (const m of res.moved) io.to(ROOM).emit('token', m);
      for (const e of res.effects) {
        const to = e.audience === 'all' ? [...this.players.keys()] : e.audience === 'gm' ? gms : self;
        if (e.type === 'chat') { for (const id of new Set([...to, ...(e.audience === 'self' ? gms : [])])) io.to(id).emit('chat', { system: true, text: e.text }); continue; }
        const files = [...new Set([...triggers.effectAssets(e), ...(e.type === 'html' ? assetRefs.codeAssets(e.html, e.css, e.js) : [])])];
        for (const id of to) {
          const rec = this.players.get(id);
          if (!rec) continue;
          if (!rec.granted) rec.granted = new Set();
          files.forEach((f) => rec.granted.add(f));
          io.to(id).emit('reveal', { ...e, from: trig.name });
        }
      }
      for (const id of gms) io.to(id).emit('trigger', { id: trig.id, name: trig.name, by });
    }
    for (const id of gms) io.to(id).emit('gm:scene', this.scene);
    this._sendScenes(true);
  }

  _freeColor() {
    const used = new Set([...this.players.values()].map((p) => p.color));
    return PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)];
  }

  // aplica personagem/cor; devolve uma mensagem de erro ou null
  _applySetup(id, { character, color } = {}) {
    const p = this.players.get(id);
    if (character !== undefined) {
      const chosen = character ? this.world.characters.find((c) => c.id === character) : null;
      if (character && !chosen) return 'Esse personagem não existe mais.';
      if (chosen && !(chosen.players || []).includes(p.playerId)) return `O mestre ainda não liberou ${chosen.name} para você.`;
      const holder = chosen && [...this.players].find(([oid, q]) => oid !== id && q.characterId === chosen.id);
      if (holder) return `${chosen.name} já está com ${holder[1].player || holder[1].name}.`;
      p.character = chosen ? chosen.name : null;
      p.characterId = chosen ? chosen.id : null;
      p.role = chosen ? 'Jogador' : 'Espectador';
      p.name = chosen ? chosen.name : p.player;
      p.pending = false;
    }
    if (isColor(color)) p.color = color;
    return null;
  }

  // lista Padrão (Open5e, dnd-data…): só nas campanhas de D&D 5e e de sistema próprio
  _baseCatalog() { return SYSTEMS.completo(this.world && this.world.system) ? storage.getBaseCatalog() : { sources: {}, lists: {} }; }
  // catálogo que os jogadores podem ver e pegar
  _sharedCatalog() {
    const pick = (list) => (list || []).filter((e) => e.shared);
    // o que o mestre compartilhou + a lista padrão do jogo (sempre visível)
    const base = this._baseCatalog();
    const out = { item: CATALOG_BASE.merge('item', pick(this.world.items), base), ability: CATALOG_BASE.merge('ability', pick(this.world.abilities), base) };
    for (const [kind, T] of Object.entries(SHEET_TRAITS)) out[kind] = CATALOG_BASE.merge(kind, pick(this.world[T.list]), base);
    return out;
  }
  // ficha mudou: todos que estão com ela (outras abas também) e os mestres recebem a versão nova
  _characterChanged(saved, exceptSocket) {
    const io = this.io;
    for (const [sid, q] of this.players) {
      if (q.role === 'Mestre') io.to(sid).emit('gm:character', saved);
      else if (q.characterId === saved.id) {
        if (saved.name !== q.character) { q.character = saved.name; q.name = saved.name; }
        if (sid !== exceptSocket) io.to(sid).emit('sheet', this._sheetFor(q));
      }
    }
    this._emitPlayers();
  }
  // nome, cor e retrato do personagem na mensagem; retrato público fica liberado para todos verem
  _speakerAs(msg, p, c, mode) {
    msg.from = c.name; msg.as = c.id; msg.color = c.color || msg.color;
    msg.player = p.role === 'Mestre' ? 'Mestre' : p.player;
    if (c.portrait) { msg.portrait = c.portrait; if (mode === 'public') this._revealed.add(c.portrait); }
  }
  _sendChat(socketId, p, m) {
    if (m.mode === 'public') return this.io.to(ROOM).emit('chat', m);
    const ids = new Set([socketId]);
    for (const [id, q] of this.players) if (q.role === 'Mestre') ids.add(id);
    for (const id of ids) this.io.to(id).emit('chat', m);
  }
  // rola em nome do personagem com as regras do sistema; devolve { ok, roll } ou { ok:false, error }
  _rollAs(socketId, p, c, spec, opts, mode, ref) {
    const q = charcore.roll(spec, c, this.world.sheet, opts);
    if (!q.ok) return q;
    const r = dice.roll(q.formula);
    if (!r) return { ok: false, error: { code: 'valor_invalido', message: `Não entendi a rolagem "${q.formula}".` } };
    const m = { role: p.role, mode, at: Date.now(), roll: { ...r, label: q.label } };
    this._speakerAs(m, p, c, mode);
    if (typeof ref === 'string') m.ref = ref.slice(0, 40);
    this._sendChat(socketId, p, m);
    return { ok: true, roll: m.roll, ref: m.ref || null };
  }
  _sayAs(socketId, p, c, text, mode, kind) {
    const m = { role: p.role, mode, at: Date.now(), text: CHAT_KINDS.includes(kind) ? String(text).slice(0, 300) : `*${String(text).slice(0, 200)}*` };
    if (CHAT_KINDS.includes(kind)) m.kind = kind;
    this._speakerAs(m, p, c, mode);
    this._sendChat(socketId, p, m);
  }
  // fichas que este jogador pode escolher (o mestre libera na aba Fichas e Jogadores)
  _charactersFor(rec) {
    if (!rec || !this.world) return [];
    if (rec.role === 'Mestre') return this.world.characters.map((c) => ({ id: c.id, name: c.name, subtitle: c.subtitle || '', color: c.color, kind: c.kind }));
    return this.world.characters.filter((c) => (c.players || []).includes(rec.playerId)).map((c) => ({ id: c.id, name: c.name, subtitle: c.subtitle || '', color: c.color }));
  }
  // retrato e ícones (imagem) da ficha que o jogador está usando
  _sheetUses(rec, file) {
    const c = rec && rec.characterId && this.world && this.world.characters.find((x) => x.id === rec.characterId);
    if (!c) return false;
    const sharedIcon = list => list.some(e => e.shared && e.icon === 'img:' + file);
    return assetRefs.characterAssets(c).has(file) || assetRefs.sheetAssets(this.world.sheet, { activeOnly: true }).has(file)
      || sharedIcon(this.world.items) || sharedIcon(this.world.abilities)
      || Object.values(SHEET_TRAITS).some((T) => sharedIcon(this.world[T.list] || []));
  }
  _canUseAsset(rec, file) {
    return !!rec && (rec.role === 'Mestre' || usesAsset(playerScene(this.scene, rec), file) ||
      !!(rec.granted && rec.granted.has(file)) || this._sheetUses(rec, file) || this._revealed.has(file));
  }
  // o que o jogador vê da ficha dele (sem as notas do mestre e sem a lista de quem pode escolher)
  _sheetFor(rec) {
    const c = rec && rec.characterId && this.world.characters.find((x) => x.id === rec.characterId);
    if (!c) return { sheet: this.world.sheet, character: null };
    const { gmNotes, players, ...mine } = c;
    return { sheet: this.world.sheet, character: mine };
  }
  // o mestre mudou fichas/itens/habilidades/modelo pela mesa (IPC): avisa quem precisa saber
  compChanged(kind) {
    if (!this.world || !this.io) return;
    this.world = storage.getWorld(this.world.id) || this.world;
    for (const [id, rec] of this.players) {
      if (rec.role === 'Mestre') continue;
      if (kind === 'character' || kind === 'sheet') {
        // ficha apagada ou desliberada: o jogador volta a espectador
        const c = rec.characterId && this.world.characters.find((x) => x.id === rec.characterId);
        if (rec.characterId && (!c || !(c.players || []).includes(rec.playerId))) {
          rec.character = null; rec.characterId = null; rec.role = 'Espectador'; rec.name = rec.player;
        } else if (c) { rec.character = c.name; rec.name = c.name; }
        this.io.to(id).emit('characters', this._charactersFor(rec));
        this.io.to(id).emit('sheet', this._sheetFor(rec));
      }
    }
    if (kind === 'character') this._emitPlayers();
  }

  // lista de jogadores com o id da conexão (usado para mensagens privadas)
  _emitPlayers() {
    if (this.io) this.io.to(ROOM).emit('players', [...this.players].map(([id, p]) => ({ id, ...publicPlayer(p) })));
  }

  _hasGM() {
    return [...this.players.values()].some((p) => p.role === 'Mestre');
  }
}

module.exports = { HostServer };
