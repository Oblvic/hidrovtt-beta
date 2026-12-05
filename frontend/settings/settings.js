// Página de Configurações. Tudo é salvo na hora (no config.json do app).
const api = window.hidro || createMockApi();
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (e) => String((e && e.message) || e).replace(/^.*?Error: /, '');
let cfg = {};

/* ---------------- Abas ---------------- */
function goTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.page').forEach((p) => (p.hidden = p.dataset.page !== name));
  history.replaceState(null, '', '#' + name);
  if (name === 'mesa') loadAddresses();
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => goTab(t.dataset.tab)));
// ?back=../table/index.html?id=x → volta para a mesa em vez do menu
const backTo = new URLSearchParams(location.search).get('back');
const safeBack = backTo && /^\.\.\/[a-z]+\/index\.html(\?[\w=&%.-]*)?$/.test(backTo) ? backTo : null;
if (safeBack && safeBack.startsWith('../table/')) $('#back').textContent = '← Voltar à mesa';
$('#back').onclick = () => (location.href = safeBack || '../menu/index.html');

/* ---------------- Salvar ---------------- */
let savedTimer;
async function save(patch) {
  $('#error').hidden = true;
  try {
    cfg = await api.config.set(patch);
    const s = $('#saved');
    s.hidden = false;
    clearTimeout(savedTimer); savedTimer = setTimeout(() => (s.hidden = true), 1400);
    return true;
  } catch (e) {
    $('#error').textContent = clean(e); $('#error').hidden = false;
    return false;
  }
}

/* ---------------- Interface ---------------- */
const pct = (v) => Math.round(v * 100) + '%';
function setScale(v) {
  v = Math.min(1.5, Math.max(0.8, Math.round(v * 20) / 20));
  $('#ui-scale').value = v;
  $('#ui-scale-out').textContent = pct(v);
  return v;
}
$('#ui-scale').addEventListener('input', (e) => setScale(Number(e.target.value)));
$('#ui-scale').addEventListener('change', (e) => save({ uiScale: setScale(Number(e.target.value)) }));
document.querySelectorAll('.step').forEach((b) => b.addEventListener('click', () => save({ uiScale: setScale(Number($('#ui-scale').value) + Number(b.dataset.step)) })));
$('#ui-scale-reset').onclick = () => save({ uiScale: setScale(1) });

$('#fullscreen').addEventListener('change', (e) => save({ fullscreen: e.target.checked }));
// F11 muda a tela cheia por fora desta página: mantém a chave certa
window.addEventListener('resize', async () => { if (api.config) { cfg = await api.config.get(); $('#fullscreen').checked = cfg.fullscreen; } });

function setStartPage(v) {
  document.querySelectorAll('#start-page button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
}
document.querySelectorAll('#start-page button').forEach((b) => b.addEventListener('click', () => { setStartPage(b.dataset.v); save({ startPage: b.dataset.v }); }));

/* ---------------- Mesa e rede ---------------- */
$('#port').addEventListener('input', (e) => ($('#port-echo').textContent = e.target.value || '30000'));
$('#port').addEventListener('change', async (e) => {
  if (!(await save({ port: Number(e.target.value) }))) { e.target.value = cfg.port; $('#port-echo').textContent = cfg.port; }
  loadAddresses(); // os endereços mostram a porta nova
});
$('#password').addEventListener('change', (e) => save({ password: e.target.value }));
$('#pass-show').onclick = () => {
  const p = $('#password');
  p.type = p.type === 'password' ? 'text' : 'password';
  $('#pass-show').textContent = p.type === 'password' ? 'Mostrar' : 'Esconder';
};

async function loadAddresses() {
  const list = await api.net.addresses();
  const port = cfg.port || 30000;
  $('#addr').innerHTML = list.length
    ? list.map((a) => `<li><span class="kind k-${esc(a.kind.split(' ')[0].toLowerCase())}">${esc(a.kind)}</span><code>${esc(a.ip)}:${port}</code><small>${esc(a.iface)}</small></li>`).join('')
    : '<li class="none">Nenhuma rede encontrada. Ligue o Radmin VPN ou o Hamachi.</li>';
}
$('#addr-refresh').onclick = loadAddresses;

/* ---------------- Pastas ---------------- */
function showFolders() {
  $('#dir').textContent = cfg.campaignsDir;
  $('#trash').textContent = cfg.trashDir;
  const custom = cfg.campaignsDir !== cfg.defaultCampaignsDir;
  $('#dir-custom').hidden = !custom;
  $('#dir-reset').hidden = !custom;
}
$('#dir-open').onclick = () => api.worlds.openFolder();
$('#trash-open').onclick = () => api.worlds.openTrash();
$('#dir-change').onclick = async () => {
  try { cfg = await api.worlds.chooseFolder(); showFolders(); }
  catch (e) { $('#error').textContent = clean(e); $('#error').hidden = false; }
};
$('#dir-reset').onclick = async () => {
  try { cfg = await api.worlds.resetFolder(); showFolders(); }
  catch (e) { $('#error').textContent = clean(e); $('#error').hidden = false; }
};

/* ---------------- Início ---------------- */
(async () => {
  cfg = await api.config.get();
  setScale(cfg.uiScale);
  $('#fullscreen').checked = cfg.fullscreen;
  setStartPage(cfg.startPage);
  $('#port').value = cfg.port;
  $('#port-echo').textContent = cfg.port;
  $('#password').value = cfg.password || '';
  showFolders();
  const info = await api.info();
  $('#v-app').textContent = info.version;
  $('#v-electron').textContent = info.electron;
  $('#v-node').textContent = info.node;
  $('#v-config').textContent = info.configFile;
  const tab = location.hash.slice(1);
  goTab(['geral', 'mesa', 'pastas', 'sobre'].includes(tab) ? tab : 'geral');
})();

/* API de mentira para abrir no navegador sem o app */
function createMockApi() {
  let c = { uiScale: 1, fullscreen: false, startPage: 'menu', port: 30000, password: '',
    campaignsDir: 'C:\\Users\\voce\\Documents\\Hidro VTT\\Campanhas', defaultCampaignsDir: 'C:\\Users\\voce\\Documents\\Hidro VTT\\Campanhas',
    trashDir: 'C:\\Users\\voce\\Documents\\Hidro VTT\\Lixeira' };
  return {
    config: {
      get: async () => c,
      set: async (p) => {
        if ('port' in p && (p.port < 1024 || p.port > 65535)) throw new Error('Porta inválida (use entre 1024 e 65535).');
        c = { ...c, ...p }; document.body.style.zoom = c.uiScale; return c;
      },
    },
    net: { addresses: async () => [
      { ip: '26.14.200.3', kind: 'Radmin VPN', iface: 'Radmin VPN' },
      { ip: '25.61.8.144', kind: 'Hamachi', iface: 'Hamachi' },
      { ip: '192.168.0.12', kind: 'Rede local', iface: 'Wi-Fi' },
    ] },
    worlds: {
      openFolder: async () => {}, openTrash: async () => {},
      chooseFolder: async () => (c = { ...c, campaignsDir: 'D:\\RPG\\Campanhas' }),
      resetFolder: async () => (c = { ...c, campaignsDir: c.defaultCampaignsDir }),
    },
    info: async () => ({ version: '0.5.0', electron: '33.2.0', node: '20.18.0', configFile: 'C:\\Users\\voce\\AppData\\Roaming\\hidro-vtt\\config.json' }),
  };
}
