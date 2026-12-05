// Página "Minhas Campanhas": galeria de cartões. Clicar num cartão abre os
// detalhes (prévia da página do jogador + descrição); dá para iniciar a mesa,
// editar (editor do Criar em modo edição) e excluir (vai para a Lixeira).
const PP = window.HidroPlayerPage;
const ASSETS = '../../assets/base';
const api = window.hidro || createMockApi();
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (e) => String((e && e.message) || e).replace(/^.*?Error: /, '');
const cssUrl = (u) => `url("${String(u).replace(/"/g, '%22')}")`;

let camps = [];
let current = null;   // campanha aberta nos detalhes (dados completos, com imagens)
let target = null;    // campanha que vai ser iniciada/excluída
let status = { running: false };

// porta/senha padrão vêm das Configurações
async function defaults() {
  if (api.config) { try { return await api.config.get(); } catch {} }
  return { port: 30000, password: '' };
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2200);
}
const fmtDate = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
const isLive = (id) => status.running && status.world && status.world.id === id;
const otherLive = (id) => status.running && status.world && status.world.id !== id;

/* ---------------- Galeria ---------------- */
async function loadGallery() {
  camps = await api.worlds.list();
  $('#count').textContent = camps.length === 0 ? 'Nenhuma campanha ainda'
    : camps.length === 1 ? '1 campanha' : `${camps.length} campanhas`;
  renderGallery();
}

function renderGallery() {
  $('#gallery').innerHTML = camps.map((c) => {
    const accent = (c.playerPage && c.playerPage.theme && c.playerPage.theme.accent) || '#3fa9f5';
    const img = c.thumb || `${ASSETS}/fire-dungeon-background.jpg`;
    const live = isLive(c.id);
    const played = c.lastPlayed ? `Jogada em ${fmtDate(c.lastPlayed)}` : 'Nunca jogada';
    return `
      <article class="cc${live ? ' is-live' : ''}" data-id="${esc(c.id)}" style="--c:${esc(accent)}" tabindex="0">
        <div class="cc-img" style="${esc('background-image:' + cssUrl(img))}">
          ${live ? '<span class="cc-live"><i></i>Mesa aberta</span>' : ''}
          ${c.thumb ? '' : '<span class="cc-noimg">sem foto</span>'}
        </div>
        <div class="cc-body">
          <h3 title="${esc(c.name)}">${esc(c.name)}</h3>
          <div class="cc-meta"><span class="chip">${esc(c.system || 'Sistema livre')}</span><span>${played}</span></div>
        </div>
        <div class="cc-actions">
          ${live
            ? '<button class="btn small gold" data-act="open">Abrir mesa</button>'
            : '<button class="btn small gold" data-act="start">Iniciar</button>'}
          <button class="btn small" data-act="details">Detalhes</button>
          <button class="btn small" data-act="edit">Editar</button>
        </div>
      </article>`;
  }).join('') + `
    <a class="cc cc-new" href="../create/index.html">
      <span class="plus">+</span>
      <b>Nova campanha</b>
      <small>Monte a página dos jogadores e abra a mesa</small>
    </a>`;

  document.querySelectorAll('.cc[data-id]').forEach((card) => {
    const id = card.dataset.id;
    card.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      if (!act) return openDetail(id);
      e.stopPropagation();
      if (act.dataset.act === 'start') openStart(id);
      if (act.dataset.act === 'open') openStart(id);
      if (act.dataset.act === 'edit') goEdit(id);
      if (act.dataset.act === 'details') openDetail(id);
    });
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === card) openDetail(id); });
  });
}

/* ---------------- Detalhes ---------------- */
// guarda a última campanha acessada (o menu inicial mostra ela em destaque)
function remember(id) { try { localStorage.setItem('hidro.lastCampaign', id); } catch {} }

async function openDetail(id) {
  remember(id);
  const info = camps.find((c) => c.id === id);
  let data;
  try { data = await api.worlds.get(id); }
  catch (e) { return toast(clean(e)); }
  current = { ...data, info };
  $('#d-error').hidden = true;

  $('#d-name').textContent = data.name;
  $('#d-system').textContent = data.system || 'Sistema livre';
  $('#d-dates').textContent = `Criada em ${fmtDate(info.createdAt)} · ${info.lastPlayed ? 'jogada em ' + fmtDate(info.lastPlayed) : 'nunca jogada'}`;
  $('#d-chars').textContent = info.characters && info.characters.length ? info.characters.length : 'nenhum ainda';
  const folder = api.worlds.folder ? await api.worlds.folder() : '';
  $('#d-folder').textContent = folder ? `${folder}\\${id}` : id;

  const blocks = data.blocks.filter((b) => (b.type === 'image' ? b.data : (b.text || '').trim()));
  $('#d-about').innerHTML = blocks.length
    ? blocks.map((b) => b.type === 'heading' ? `<h3>${esc(b.text)}</h3>`
      : b.type === 'image' ? `<figure><img src="${esc(b.data)}" alt="" />${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`
      : `<p>${esc(b.text)}</p>`).join('')
    : '<p class="muted">Sem descrição. Clique em Editar para escrever uma.</p>';

  updateDetailActions();
  openModal('m-detail');
  await renderShot();
}

function updateDetailActions() {
  if (!current) return;
  const live = isLive(current.id);
  $('#d-start').textContent = live ? 'Abrir mesa' : 'Iniciar campanha';

}

// Prévia da página do jogador numa tela virtual 1600x900 reduzida
const shotFrame = document.createElement('div');
shotFrame.className = 'shot-frame';
$('#shot').appendChild(shotFrame);
function fitShot() {
  const s = $('#shot').clientWidth / 1600 || 1;
  shotFrame.style.transform = `scale(${s})`;
}
new ResizeObserver(fitShot).observe($('#shot'));
async function renderShot() {
  if (!current) return;
  await PP.loadCustomFont(current.font ? current.font.data : null).catch(() => {});
  PP.render(shotFrame, {
    assetBase: ASSETS,
    campaign: { name: current.name, system: current.system, blocks: current.blocks.map((b) => (b.type === 'image' ? { type: 'image', src: b.data, caption: b.caption } : b)) },
    coverUrl: current.cover,
    backgroundUrl: current.background,
    theme: current.playerPage.theme,
    layout: current.playerPage.layout,
    show: current.playerPage.show,
    characters: current.info.characters,
    hasPassword: false,
  });
  shotFrame.querySelectorAll('button, input').forEach((el) => (el.tabIndex = -1));
  fitShot();
}

$('#d-start').onclick = () => openStart(current.id);
$('#d-edit').onclick = () => goEdit(current.id);
$('#d-del').onclick = () => {
  target = current;
  $('#md-name').textContent = current.name;
  $('#md-error').hidden = true;
  openModal('m-del');
};

/* ---------------- Ações ---------------- */
function goEdit(id) { remember(id); location.href = `../create/index.html?edit=${encodeURIComponent(id)}`; }

// Iniciar = abrir a mesa do mestre. Ela abre fechada para os jogadores;
// o servidor só liga quando o mestre escolher "Abrir para jogadores" lá dentro.
function openStart(id) {
  remember(id);
  location.href = `../table/index.html?id=${encodeURIComponent(id)}`;
}

$('#md-go').onclick = async () => {
  try {
    await api.worlds.remove(target.id);
    closeModals();
    toast(`"${target.name}" foi para a Lixeira`);
    current = target = null;
    await loadGallery();
  } catch (e) { $('#md-error').textContent = clean(e); $('#md-error').hidden = false; }
};

/* ---------------- Mesa aberta ---------------- */
async function refreshStatus() {
  const before = JSON.stringify([status.running, status.world && status.world.id]);
  status = await api.host.status();
  const live = status.running && status.world;
  $('#live').hidden = !live;
  if (live) {
    $('#live-name').textContent = status.world.name;
    $('#live-port').textContent = status.port;
    const n = status.players.length;
    $('#live-players').textContent = n === 1 ? '1 conectado' : `${n} conectados`;
  }
  // só redesenha os cartões quando a mesa abriu/fechou
  if (before !== JSON.stringify([status.running, status.world && status.world.id])) renderGallery();
  updateDetailActions();
}
$('#live-open').onclick = () => status.world && openStart(status.world.id);
$('#live-stop').onclick = async () => { await api.host.stop(); await refreshStatus(); toast('Mesa encerrada'); };
$('#live-invite').onclick = () => {
  $('#mi-list').innerHTML = status.addresses && status.addresses.length
    ? status.addresses.map((a) => `<li><span class="kind">${esc(a.kind)}</span><code>${esc(a.ip)}:${status.port}</code><button class="btn small" data-copy="${esc(a.ip)}:${status.port}">Copiar</button></li>`).join('')
    : '<li>Nenhuma rede encontrada. Ligue o Radmin VPN ou o Hamachi.</li>';
  document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => { api.copy(b.dataset.copy); toast('Endereço copiado'); }));
  openModal('m-invite');
};

$('#back').onclick = () => (location.href = '../menu/index.html');
$('#folder').onclick = () => api.worlds.openFolder && api.worlds.openFolder();

/* ---------------- Janelas ---------------- */
function openModal(id) { $('#' + id).hidden = false; }
function closeModals() { document.querySelectorAll('.modal').forEach((m) => (m.hidden = true)); }
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', (e) => { e.target.closest('.modal').hidden = true; }));
document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; }));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const open = [...document.querySelectorAll('.modal')].filter((m) => !m.hidden).pop();
  if (open) open.hidden = true; // fecha só a janela de cima
});

/* ---------------- Início ---------------- */
(async () => {
  const params = new URLSearchParams(location.search);
  status = await api.host.status();
  await loadGallery();
  await refreshStatus();
  if (params.get('saved')) toast('Alterações salvas');
  if (params.get('created')) toast('Campanha criada');
  const pid = params.get('id');
  if (pid && camps.some((c) => c.id === pid)) {
    if (params.get('start')) return openStart(pid);
    openDetail(pid);
  }
  history.replaceState(null, '', location.pathname);
  setInterval(refreshStatus, 3000);
})();

/* API de mentira para abrir no navegador sem o app */
function createMockApi() {
  const now = new Date().toISOString();
  const list = [
    { id: 'comi-pudim', name: 'Comi Pudim', system: 'Futalover', createdAt: now, lastPlayed: null, characters: [], thumb: `${ASSETS}/fire-dungeon-background.jpg`, playerPage: { theme: { accent: '#3fa9f5' } } },
    { id: 'vel-amar', name: "A Queda de Vel'Amar", system: 'Tormenta20', createdAt: now, lastPlayed: now, characters: [{}, {}], thumb: `${ASSETS}/fire-dungeon-background.jpg`, playerPage: { theme: { accent: '#ff7a1a' } } },
    { id: 'sem-foto', name: 'Campanha sem foto com um nome bem comprido', system: '', createdAt: now, lastPlayed: null, characters: [], thumb: null, playerPage: { theme: { accent: '#2fcf8a' } } },
  ];
  let st = { running: false, players: [], addresses: [] };
  return {
    worlds: {
      list: async () => list,
      get: async (id) => {
        const c = list.find((x) => x.id === id);
        return {
          id, name: c.name, system: c.system,
          blocks: [{ type: 'heading', text: 'O dia que precede a queda' }, { type: 'text', text: 'Isso é um teste.' }, { type: 'image', data: ASSETS + '/fire-dungeon-background.jpg', caption: 'A fortaleza' }],
          cover: c.thumb, background: null, font: null,
          playerPage: { theme: { ...PP.DEFAULT_THEME, accent: c.playerPage.theme.accent }, layout: PP.DEFAULT_LAYOUT, show: PP.DEFAULT_SHOW },
        };
      },
      remove: async (id) => list.splice(list.findIndex((c) => c.id === id), 1),
      folder: async () => 'C:\\Users\\voce\\Documents\\Hidro VTT\\Campanhas',
      openFolder: async () => {},
    },
    host: {
      status: async () => st,
      start: async (o) => (st = { running: true, port: o.port, world: list.find((c) => c.id === o.worldId), players: [],
        addresses: [{ ip: '26.14.200.3', kind: 'Radmin VPN' }, { ip: '192.168.0.12', kind: 'Rede local' }] }),
      stop: async () => (st = { running: false, players: [], addresses: [] }),
      open: async () => toast('No app, isto abre a mesa do mestre'),
    },
    copy: async () => {},
  };
}
