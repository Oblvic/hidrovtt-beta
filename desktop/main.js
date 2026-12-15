// Processo principal do Electron: abre a janela, guarda as configurações e controla o servidor.
const fs = require('fs');
const SYSTEMS = require('../frontend/shared/systems');
const path = require('path');
const { app, BrowserWindow, ipcMain, clipboard, shell, nativeImage, dialog, protocol, net } = require('electron');
const { pathToFileURL } = require('url');
const { HostServer } = require('../backend/server');
const { listAddresses } = require('../backend/network');
const storage = require('../backend/storage');

const ROOT = path.resolve(__dirname, '..');
const PAGES = {
  menu: path.join(ROOT, 'frontend', 'menu', 'index.html'),
  campaigns: path.join(ROOT, 'frontend', 'campaigns', 'index.html'),
};
const server = new HostServer();

// Imagens das campanhas (mapas etc.) chegam na mesa por hidro-asset://<campanha>/<arquivo>
protocol.registerSchemesAsPrivileged([{ scheme: 'hidro-asset', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
let win;
let closing = false;
let closeApproved = false;

/* ---------------- Configurações (userData/config.json) ---------------- */
const DEFAULTS = {
  uiScale: 1,           // escala da interface do app (0.8 a 1.5)
  fullscreen: false,
  startPage: 'menu',    // 'menu' | 'campaigns'
  port: 30000,          // porta padrão ao iniciar uma campanha
  password: '',         // senha padrão da mesa (opcional)
  campaignsDir: null,   // null = Documentos\Hidro VTT\Campanhas
};
let config = { ...DEFAULTS };
const configFile = () => path.join(app.getPath('userData'), 'config.json');
const defaultCampaignsDir = () => path.join(app.getPath('documents'), 'Hidro VTT', 'Campanhas');
const campaignsDir = () => config.campaignsDir || defaultCampaignsDir();
const trashDir = () => path.join(path.dirname(campaignsDir()), 'Lixeira');

function loadConfig() {
  try { config = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(configFile(), 'utf8')) }; } catch { config = { ...DEFAULTS }; }
}
function saveConfig() {
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify(config, null, 2), 'utf8');
}
// Valida e aplica só o que mudou
function setConfig(patch = {}) {
  const next = { ...config };
  if ('uiScale' in patch) next.uiScale = Math.min(1.5, Math.max(0.8, Number(patch.uiScale) || 1));
  if ('fullscreen' in patch) next.fullscreen = !!patch.fullscreen;
  if ('startPage' in patch) next.startPage = patch.startPage === 'campaigns' ? 'campaigns' : 'menu';
  if ('port' in patch) {
    const p = Number(patch.port);
    if (!Number.isInteger(p) || p < 1024 || p > 65535) throw new Error('Porta inválida (use entre 1024 e 65535).');
    next.port = p;
  }
  if ('password' in patch) next.password = String(patch.password || '').slice(0, 64);
  config = next;
  saveConfig();
  applyWindowConfig();
  return publicConfig();
}
const publicConfig = () => ({ ...config, campaignsDir: campaignsDir(), defaultCampaignsDir: defaultCampaignsDir(), trashDir: trashDir() });

function applyWindowConfig() {
  if (!win) return;
  win.webContents.setZoomFactor(config.uiScale);
  if (win.isFullScreen() !== config.fullscreen) win.setFullScreen(config.fullscreen);
}

/* ---------------- Janela ---------------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#07050a',
    title: 'Hidro Virtual Tabletop',
    icon: path.join(ROOT, 'assets', 'base', 'main-menu-logo.png'),
    autoHideMenuBar: true,
    show: false,
    fullscreen: config.fullscreen,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.on('close', (event) => {
    if (closeApproved || win.webContents.isDestroyed() || win.webContents.isLoadingMainFrame()) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    win.webContents.send('app:prepare-close');
  });
  // a escala volta ao padrão a cada página carregada; reaplica sempre
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(config.uiScale));
  // F11 liga/desliga tela cheia e lembra a escolha
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { e.preventDefault(); setConfig({ fullscreen: !config.fullscreen }); }
  });
  win.on('leave-full-screen', () => { if (config.fullscreen) { config.fullscreen = false; saveConfig(); } });
  win.loadFile(PAGES[config.startPage] || PAGES.menu);

  // Links externos abrem no navegador do sistema, não dentro do app
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

// IPC só é aceito vindo das páginas locais (file://), nunca de uma mesa remota
function fromLocal(event) {
  return event.senderFrame && event.senderFrame.url.startsWith('file://');
}
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!fromLocal(event)) throw new Error('Não permitido.');
    return fn(...args);
  });
}

/* ---------------- Campanhas ---------------- */
// Lista com uma miniatura reduzida (foto ou fundo) para os cartões
function thumbOf(world) {
  const file = storage.mediaPath(world, 'cover') || storage.mediaPath(world, 'background');
  if (!file) return null;
  const img = nativeImage.createFromPath(file);
  if (img.isEmpty()) return null; // formato que o Electron não lê (ex.: webp): o cartão usa o fundo padrão
  return img.resize({ width: 560, quality: 'good' }).toDataURL();
}
handle('worlds:list', () => storage.listWorlds().map((w) => ({ ...w, thumb: thumbOf(w) })));
handle('worlds:summary', () => storage.listWorlds().map(({ id, name, system, lastPlayed, createdAt }) => ({ id, name, system, lastPlayed, createdAt })));
handle('worlds:create', (data) => storage.createWorld(data));
handle('worlds:get', (id) => storage.getWorldForEdit(id));
handle('worlds:update', (id, data) => {
  const w = storage.updateWorld(id, data);
  if (server.running && server.world && server.world.id === id) server.reloadWorld(); // mesa aberta vê a edição
  return w;
});
handle('worlds:delete', (id) => {
  if (server.running && server.world && server.world.id === id) throw new Error('Encerre a mesa desta campanha antes de excluir.');
  return storage.deleteWorld(id);
});
handle('worlds:openFolder', () => { fs.mkdirSync(campaignsDir(), { recursive: true }); return shell.openPath(campaignsDir()); });
handle('worlds:openTrash', () => { fs.mkdirSync(trashDir(), { recursive: true }); return shell.openPath(trashDir()); });
handle('worlds:folder', () => campaignsDir());
// Escolher outra pasta para as campanhas (as que já existem continuam na pasta antiga)
handle('worlds:chooseFolder', async () => {
  if (server.running) throw new Error('Encerre a mesa antes de trocar a pasta.');
  const r = await dialog.showOpenDialog(win, { title: 'Pasta das campanhas', defaultPath: campaignsDir(), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return publicConfig();
  config.campaignsDir = r.filePaths[0];
  saveConfig();
  storage.setDataDir(campaignsDir());
  return publicConfig();
});
handle('worlds:resetFolder', () => {
  if (server.running) throw new Error('Encerre a mesa antes de trocar a pasta.');
  config.campaignsDir = null;
  saveConfig();
  storage.setDataDir(campaignsDir());
  return publicConfig();
});

/* ---------------- Mesa do mestre ---------------- */
handle('table:load', (id) => {
  const w = storage.getWorld(id);
  if (!w) throw new Error('Campanha não encontrada.');
  try { /* abrir a mesa conta como "jogada" */ storage.touchWorld(id); } catch {}
  return {
    id: w.id, name: w.name, system: w.system,
    accent: w.playerPage.theme.accent,
    scenes: w.scenes, activeScene: w.activeScene, startScene: w.startScene, hotbar: w.hotbar,
    characters: w.characters, items: w.items, abilities: w.abilities, sheet: w.sheet,
    races: w.races, backgrounds: w.backgrounds, classes: w.classes, languages: w.languages, proficiencies: w.proficiencies, origins: w.origins,
    // lista Padrão (Open5e, D&D 5e API, dnd-data): só em D&D 5e e sistema próprio
    base: SYSTEMS.completo(w.system) ? storage.getBaseCatalog() : { sources: {}, lists: {} }, baseOk: SYSTEMS.completo(w.system),
  };
});
// Lista Padrão: fontes que o mestre traz (vale para todas as campanhas)
//  - Open5e: baixa da internet (livros abertos)
//  - dnd-data: lê os arquivos que o mestre baixou no computador (o jogo não traz esse conteúdo)
const open5e = require('../frontend/shared/open5eapi');
const dnddata = require('../frontend/shared/dnddata');
// guardada uma vez para o computador todo, fora das pastas das campanhas
app.whenReady().then(() => storage.setBaseCatalogFile(path.join(app.getPath('documents'), 'Hidro VTT', 'catalogo-padrao.json')));
let baseSync = null;
const progress = (p) => { const win = BrowserWindow.getAllWindows()[0]; try { if (win && !win.isDestroyed()) win.webContents.send('catalog:progress', p); } catch {} };
const dnd5eapi = require('../frontend/shared/dnd5eapi');
// "open5e" (padrão) ou "dnd5eapi" (D&D 5e API, o que existe em português)
handle('catalog:sync', (fonte) => {
  if (baseSync) return baseSync;
  const pt = fonte === 'dnd5eapi';
  baseSync = (pt ? dnd5eapi : open5e).baixar(fetch, progress)
    .then((data) => storage.saveBaseSource(pt ? 'dnd5eapi' : 'open5e', data))
    .finally(() => { baseSync = null; });
  return baseSync;
});
// "Carregar base de dados": o mestre escolhe a pasta do dnd-data (a do repositório, a pasta data/ ou node_modules/dnd-data)
handle('catalog:importFolder', async () => {
  if (baseSync) return baseSync;
  const win = BrowserWindow.getAllWindows()[0];
  const r = await dialog.showOpenDialog(win, { title: 'Pasta do dnd-data (com items.json, spells.json…)', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  baseSync = (async () => {
    const root = r.filePaths[0];
    const dir = [root, path.join(root, 'data')].find((d) => fs.existsSync(path.join(d, 'spells.json')) || fs.existsSync(path.join(d, 'items.json')));
    if (!dir) throw new Error('Essa pasta não tem os arquivos do dnd-data (items.json, spells.json, classes.json, species.json, backgrounds.json).');
    const files = {};
    for (const [i, name] of dnddata.FILES.entries()) {
      const f = path.join(dir, name + '.json');
      progress({ etapa: 'Lendo ' + name, feitos: i, total: dnddata.FILES.length });
      if (!fs.existsSync(f)) continue;
      if (fs.statSync(f).size > 150 * 1024 * 1024) throw new Error(`${name}.json é grande demais.`);
      try { files[name] = JSON.parse(await fs.promises.readFile(f, 'utf8')); } catch { throw new Error(`${name}.json não é um JSON válido.`); }
    }
    progress({ etapa: 'Convertendo', feitos: dnddata.FILES.length, total: dnddata.FILES.length });
    return storage.saveBaseSource('dnd-data', dnddata.converter(files));
  })().finally(() => { baseSync = null; });
  return baseSync;
});
handle('catalog:remove', (fonte) => storage.removeBaseSource(String(fonte)));
handle('catalog:base', () => storage.getBaseCatalog());
// Fichas e Jogadores: cada ficha/item/habilidade é gravado sozinho (não sobrescreve o que o jogador mudou em outra)
const liveWorld = (id) => server.running && server.world && server.world.id === id;
handle('comp:save', (id, kind, obj) => {
  const saved = storage.saveComp(id, kind, obj);
  if (liveWorld(id)) server.compChanged(kind, saved);
  return saved;
});
handle('comp:delete', (id, kind, objId) => {
  storage.deleteComp(id, kind, objId);
  if (liveWorld(id)) server.compChanged(kind, null, objId);
  return true;
});
handle('sheet:save', (id, sheet) => {
  const s = storage.saveSheet(id, sheet);
  if (liveWorld(id)) server.compChanged('sheet', s);
  return s;
});
handle('players:list', (id) => storage.listPlayers(id));
handle('players:add', (id, name) => storage.registerPlayer(id, name));
handle('players:remove', (id, accountId) => {
  storage.removePlayer(id, accountId);
  if (liveWorld(id)) server.compChanged('character');
  return true;
});
handle('assets:list', (id) => storage.listAssets(id));
handle('assets:add', (id, data) => storage.addAsset(id, data));
handle('assets:delete', (id, file) => storage.deleteAsset(id, file));
handle('table:save', (id, data) => {
  const t = storage.saveTable(id, data);
  if (server.running && server.world && server.world.id === id) server.reloadWorld();
  return t;
});

/* ---------------- Servidor ---------------- */
handle('host:status', () => server.status());
handle('host:start', (opts) => server.start(opts));
handle('host:stop', () => server.stop());
handle('host:open', () => {
  if (!server.running) throw new Error('O servidor não está rodando.');
  win.loadURL(`http://localhost:${server.port}/?mestre=1`); // o mestre entra direto, sem a tela de entrada
});
handle('net:addresses', () => listAddresses());

/* ---------------- App ---------------- */
handle('config:get', () => publicConfig());
handle('config:set', (patch) => setConfig(patch));
handle('app:info', () => ({
  version: app.getVersion(),
  electron: process.versions.electron,
  node: process.versions.node,
  configFile: configFile(),
}));
handle('clipboard:write', (text) => clipboard.writeText(String(text)));
handle('app:quit', () => app.quit());

// A página da mesa pode pedir para voltar (sem acesso ao resto).
// Com a mesa aberta, volta para Minhas Campanhas, onde dá para encerrar.
ipcMain.on('nav:menu', () => win && win.loadFile(server.running ? PAGES.campaigns : PAGES.menu));
ipcMain.on('app:ready-close', async (event) => {
  if (!closing || !win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return;
  await server.stop();
  closeApproved = true;
  win.close();
});
ipcMain.on('app:close-error', (event, message) => {
  if (!closing || !win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return;
  closing = false;
  dialog.showMessageBox(win, { type: 'error', title: 'A campanha não foi salva', message: 'A janela continua aberta para você tentar salvar novamente.', detail: String(message).slice(0, 500) });
});

app.whenReady().then(() => {
  protocol.handle('hidro-asset', (req) => {
    const u = new URL(req.url);
    const full = storage.assetPath(u.hostname, decodeURIComponent(u.pathname.slice(1)));
    return full ? net.fetch(pathToFileURL(full).toString()) : new Response('', { status: 404 });
  });
  loadConfig();
  storage.setDataDir(campaignsDir());
  createWindow();
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => server.stop());
