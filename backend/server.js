// Servidor da mesa. A mesa do mestre liga este servidor em "Abrir para jogadores";
// os jogadores entram pelo navegador em http://<ip-do-mestre>:<porta>.
// Também roda sozinho (backend/standalone.js) para hospedar num VPS/site.
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { listAddresses } = require('./network');
const storage = require('./storage');
const dice = require('../frontend/shared/dice');

// Cores que os jogadores podem escolher (a primeira livre é sugerida)
const PLAYER_COLORS = ['#e24b4b', '#f08a24', '#f2c94c', '#4cc76a', '#2fb5c9', '#4c7df0', '#9b6cf0', '#e05cb5'];
const GM_COLOR = '#e8b84a';
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

const ROOT = path.resolve(__dirname, '..');

// Tokens de um jogador: os do personagem dele e os marcados com o nome dele
const ownsToken = (rec, t) => !!rec && !!t.owner && (t.owner === rec.characterId || t.owner === `p:${rec.player}`);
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
  return { ...sc, layers };
}
// "Assinatura" do que o jogador vê, para só reenviar a cena quando mudar
const sceneSig = (sc) => (sc ? `${sc.id}|${(sc.layers || []).map((l) => l.id).join(',')}` : '');

class HostServer {
  constructor() {
    this.httpServer = null;
    this.io = null;
    this.port = null;
    this.world = null;
    this.password = '';
    this.players = new Map(); // socket.id -> { name, role, color, character, characterId }
    this.scene = null;        // cena que os jogadores estão vendo
    this.spectators = 0;
    this.startedAt = null;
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
      players: [...this.players.values()],
      addresses: listAddresses(),
      startedAt: this.startedAt,
    };
  }

  start({ port = 30000, worldId, password = '' } = {}) {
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
      const full = this.world && storage.assetPath(this.world.id, req.params.file);
      if (!full) return res.status(404).end();
      res.set('Cache-Control', 'max-age=3600');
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
          name: w.name,
          system: w.system,
          blocks: w.blocks.map((b, i) =>
            b.type === 'image' ? { type: 'image', src: `/campaign/desc/${i}`, caption: b.caption } : { type: b.type, text: b.text }
          ),
          hasCover: !!storage.mediaPath(w, 'cover'),
          hasBackground: !!storage.mediaPath(w, 'background'),
          hasFont: !!storage.mediaPath(w, 'font'),
          playerPage: { theme: w.playerPage.theme, layout: w.playerPage.layout, show: w.playerPage.show },
          characters: w.characters.map((c) => ({ id: c.id, name: c.name, subtitle: c.subtitle || '' })),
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
        this.scene = this.world.scenes.find((sc) => sc.id === (this.world.startScene || this.world.activeScene)) || this.world.scenes[0] || null;
        this.password = String(password || '');
        this.startedAt = new Date().toISOString();
        resolve(this.status());
      });
    });
  }

  // Relê a campanha do disco (depois de editar com a mesa aberta)
  reloadWorld() {
    if (this.world) this.world = storage.getWorld(this.world.id) || this.world;
  }

  stop() {
    if (!this.running) return Promise.resolve(this.status());
    return new Promise((resolve) => {
      this.io.emit('server:closing');
      this.io.close();
      this.httpServer.close(() => resolve(this.status()));
      this.httpServer = null;
      this.io = null;
      this.port = null;
      this.world = null;
      this.password = '';
      this.players.clear();
      this.scene = null;
      this.spectators = 0;
      this.startedAt = null;
    });
  }

  _wireSockets(io) {
    io.on('connection', (socket) => {
      // Entrada em dois passos: o jogador entra com o nome dele (e a senha) e depois,
      // na janelinha da mesa, vincula um personagem e escolhe a cor ('player:setup').
      // Quem abre a mesa pelo próprio PC do host entra como Mestre.
      socket.on('player:join', ({ password, name, character, color } = {}, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        if (this.players.has(socket.id)) return reply({ ok: true, world: this.world.name, you: this.players.get(socket.id), scene: playerScene(this.scene, this.players.get(socket.id)) });
        const addr = socket.handshake.address || '';
        const isGM = (addr.includes('127.0.0.1') || addr === '::1') && !this._hasGM();
        // a senha vale para quem vem de fora; o mestre no próprio PC entra direto
        if (this.password && !isGM && password !== this.password) return reply({ ok: false, error: 'Senha incorreta.' });
        const playerName = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
        if (!isGM && !playerName) return reply({ ok: false, error: 'Digite o seu nome.' });

        const rec = isGM
          ? { name: 'Mestre', player: null, role: 'Mestre', color: GM_COLOR, character: null, characterId: null, pending: false }
          : { name: playerName, player: playerName, role: 'Espectador', color: isColor(color) ? color : this._freeColor(), character: null, characterId: null, pending: true };
        this.players.set(socket.id, rec);
        // se já veio com personagem/cor (escolha lembrada da última vez), tenta aplicar direto
        let setupError = null;
        if (!isGM && character !== undefined && character !== null) setupError = this._applySetup(socket.id, { character, color });
        const invite = isGM ? { port: this.port, addresses: listAddresses() } : null;
        rec._sig = sceneSig(playerScene(this.scene, rec));
        reply({ ok: true, world: this.world.name, you: rec, invite, scene: playerScene(this.scene, rec), characters: this.world.characters, setupError });
        this._emitPlayers();
        io.emit('chat', { system: true, text: `${playerName || 'Mestre'} entrou na mesa.` });
      });

      // Vincular personagem ('' = espectador) e escolher a cor
      socket.on('player:setup', (data = {}, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        const p = this.players.get(socket.id);
        if (!p || p.role === 'Mestre') return reply({ ok: false, error: 'Entre na mesa primeiro.' });
        const before = p.character;
        const error = this._applySetup(socket.id, data);
        if (error) return reply({ ok: false, error });
        reply({ ok: true, you: p });
        this._emitPlayers();
        this._sendScenes(false); // trocou de personagem: pode ver outras camadas
        if (p.character && p.character !== before) io.emit('chat', { system: true, text: `${p.player} assumiu ${p.character}.` });
      });

      // Mensagem ou rolagem ("/r 1d20+5"); a rolagem é feita aqui, no servidor.
      // Aceita texto puro (público) ou { text, mode: 'public'|'private'|'gm', to: id do destinatário }.
      socket.on('chat', (data) => {
        const p = this.players.get(socket.id);
        const text = typeof data === 'string' ? data : data && typeof data.text === 'string' ? data.text : '';
        // imagem opcional: só PNG/JPEG/WEBP/GIF em base64, até ~3 MB
        const image = data && typeof data.image === 'string' && data.image.length < 3.2e6 && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(data.image) ? data.image : null;
        if (!p || (!text.trim() && !image)) return;
        let mode = data && ['private', 'gm'].includes(data.mode) ? data.mode : 'public';
        const target = mode === 'private' ? this.players.get(data.to) : null;
        if (mode === 'private' && (!target || data.to === socket.id)) return socket.emit('chat', { system: true, text: 'Esse jogador não está mais na mesa.' });
        const msg = { from: p.name, role: p.role, color: p.color, mode, at: Date.now() };
        if (p.player && p.player !== p.name) msg.player = p.player; // personagem [jogador]
        if (target) msg.toName = target.name;
        // quem recebe: todos; só o destinatário; ou só os mestres (sempre incluindo quem mandou)
        const send = (m) => {
          if (mode === 'public') return io.emit('chat', m);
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
      });

      // Marcação no mapa: todo mundo vê um pulso na cor de quem marcou
      // medição de latência (ms) da mesa do mestre: só devolve o horário recebido
      socket.on('latency', (t, ack) => { if (typeof ack === 'function') ack(t); });
      socket.on('ping', ({ x, y } = {}) => {
        const p = this.players.get(socket.id);
        if (!p || !Number.isFinite(x) || !Number.isFinite(y)) return;
        socket.broadcast.emit('ping', { x, y, color: p.color, name: p.name });
      });

      // Só o mestre troca/edita a cena que os jogadores veem
      socket.on('scene:set', (scene) => {
        const p = this.players.get(socket.id);
        if (!p || p.role !== 'Mestre' || !scene) return;
        this.scene = storage.cleanScene(scene, 0);
        this._sendScenes(true);
      });

      // Mover token: o mestre move qualquer um; o jogador só os dele.
      // Todos recebem a posição; quem passou a ver (ou deixou de ver) uma camada recebe a cena de novo.
      socket.on('token:move', ({ id, x, y } = {}) => {
        const p = this.players.get(socket.id);
        const t = this.scene && (this.scene.tokens || []).find((k) => k.id === id);
        if (!p || !t || !Number.isFinite(x) || !Number.isFinite(y)) return;
        if (p.role !== 'Mestre' && !ownsToken(p, t)) return;
        t.x = Math.round(x); t.y = Math.round(y);
        io.emit('token', { id: t.id, x: t.x, y: t.y });
        this._sendScenes(false);
      });

      socket.on('disconnect', () => {
        const p = this.players.get(socket.id);
        if (!p) return;
        this.players.delete(socket.id);
        this._emitPlayers();
        io.emit('chat', { system: true, text: `${p.name} saiu da mesa.` });
      });
    });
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

  // lista de jogadores com o id da conexão (usado para mensagens privadas)
  _emitPlayers() {
    if (this.io) this.io.emit('players', [...this.players].map(([id, { _sig, ...p }]) => ({ id, ...p })));
  }

  _hasGM() {
    return [...this.players.values()].some((p) => p.role === 'Mestre');
  }
}

module.exports = { HostServer };
