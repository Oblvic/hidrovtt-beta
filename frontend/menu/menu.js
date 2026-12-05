// Menu inicial: opções à esquerda; à direita, saudação, a última campanha
// acessada, as recentes e as atualizações do sistema.
// window.hidro vem do preload do Electron. Aberto direto no navegador (para
// mexer no visual sem rodar o app), usa uma versão de mentira.
const ASSETS = '../../assets/base';
const api = window.hidro || createMockApi();
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cssUrl = (u) => `url("${String(u).replace(/"/g, '%22')}")`;
const fmtDate = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
const accentOf = (c) => (c.playerPage && c.playerPage.theme && c.playerPage.theme.accent) || '#5ab4ff';

const go = (page, query = '') => (location.href = `../${page}/index.html${query}`);
$('#btn-create').onclick = () => go('create');
$('#btn-campaigns').onclick = () => go('campaigns');
$('#btn-settings').onclick = () => go('settings');
$('#btn-quit').onclick = () => api.quit();

let status = { running: false, players: [] };
let camps = [];

/* ---------------- Saudação ---------------- */
function renderGreeting() {
  const now = new Date();
  const h = now.getHours();
  $('#greet').textContent = h < 5 ? 'Boa madrugada, mestre' : h < 12 ? 'Bom dia, mestre' : h < 18 ? 'Boa tarde, mestre' : 'Boa noite, mestre';
  $('#today').textContent = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/* ---------------- Última campanha ---------------- */
// Última acessada = a última aberta/editada/iniciada; se não houver, a última jogada ou criada
const recency = (c) => c.lastPlayed || c.createdAt;
function pickLast() {
  let id = null;
  try { id = localStorage.getItem('hidro.lastCampaign'); } catch {}
  return camps.find((c) => c.id === id) || [...camps].sort((a, b) => recency(b).localeCompare(recency(a)))[0];
}
const isLive = (c) => status.running && status.world && status.world.id === c.id;

function renderLast() {
  const c = pickLast();
  if (!c) {
    $('#last-body').innerHTML = `
      <div class="empty">
        <h3>Nenhuma campanha ainda</h3>
        <p>Crie a primeira para montar a página dos jogadores e abrir a mesa.</p>
        <button class="btn main" id="l-create">Criar campanha</button>
      </div>`;
    $('#l-create').onclick = () => go('create');
    return null;
  }
  const live = isLive(c);
  const chars = (c.characters || []).length;
  const n = status.players ? status.players.length : 0;
  $('#last-body').innerHTML = `
    <div class="last-img" style="${esc(`background-image:${cssUrl(c.thumb || ASSETS + '/fire-dungeon-background.jpg')};--c:${accentOf(c)}`)}">
      ${live ? `<span class="last-live"><i></i>Mesa aberta · ${n === 1 ? '1 conectado' : n + ' conectados'}</span>` : ''}
    </div>
    <div class="last-text">
      <h3>${esc(c.name)}</h3>
      <div class="meta"><span class="chip">${esc(c.system || 'Sistema livre')}</span></div>
      ${c.description ? `<p class="desc">${esc(c.description)}</p>` : ''}
      <div class="stats">
        <div><b>${c.lastPlayed ? fmtDate(c.lastPlayed) : '—'}</b><span>Última sessão</span></div>
        <div><b>${chars || '—'}</b><span>Personagens</span></div>
        <div><b>${fmtDate(c.createdAt)}</b><span>Criada em</span></div>
      </div>
      <div class="actions">
        ${live ? '<button class="btn main live" id="l-go">Voltar à mesa</button>'
          : '<button class="btn main" id="l-go">Iniciar</button>'}
        <button class="btn" id="l-open">Detalhes</button>
        <button class="btn" id="l-edit">Editar</button>
      </div>
    </div>`;
  $('#l-go').onclick = () => { try { localStorage.setItem('hidro.lastCampaign', c.id); } catch {} go('table', `?id=${encodeURIComponent(c.id)}`); };
  $('#l-open').onclick = () => go('campaigns', `?id=${encodeURIComponent(c.id)}`);
  $('#l-edit').onclick = () => go('create', `?edit=${encodeURIComponent(c.id)}`);
  return c;
}

/* ---------------- Recentes ---------------- */
function renderRecent(lastId) {
  const others = camps.filter((c) => c.id !== lastId).sort((a, b) => recency(b).localeCompare(recency(a))).slice(0, 3);
  $('#recent').innerHTML = others.length
    ? others.map((c) => `
        <li><button data-id="${esc(c.id)}">
          <span class="r-thumb" style="${esc(`background-image:${cssUrl(c.thumb || ASSETS + '/fire-dungeon-background.jpg')};--c:${accentOf(c)}`)}"></span>
          <span class="r-text"><b>${esc(c.name)}</b><small>${esc(c.system || 'Sistema livre')} · ${c.lastPlayed ? fmtDate(c.lastPlayed) : 'nunca jogada'}</small></span>
        </button></li>`).join('')
    : '<p class="none">Suas outras campanhas aparecem aqui.</p>';
  document.querySelectorAll('#recent [data-id]').forEach((b) => (b.onclick = () => go('campaigns', `?id=${encodeURIComponent(b.dataset.id)}`)));
}

/* ---------------- Atualizações do sistema ---------------- */
// Compara versões "1.2.3"
const cmp = (a, b) => {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
};
function renderUpdates(version) {
  const log = window.HIDRO_CHANGELOG || [];
  let seen = null;
  try { seen = localStorage.getItem('hidro.seenVersion'); } catch {}
  // "NOVO" = versões que chegaram desde a última vez que o menu foi aberto
  const isNew = (v) => seen && cmp(v, seen) > 0;
  $('#updates').innerHTML = log.length
    ? log.map((u) => `
        <article class="up${isNew(u.version) ? ' new' : ''}">
          <div class="up-head">
            <b>${esc(u.title)}</b><span class="up-v">v${esc(u.version)}</span>
            ${isNew(u.version) ? '<span class="tag-new">NOVO</span>' : ''}
            ${u.version === version ? '<span class="up-d">· versão atual</span>' : `<span class="up-d">· ${fmtDate(u.date + 'T12:00:00')}</span>`}
          </div>
          <ul>${u.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
        </article>`).join('')
    : '<p class="none">Nenhuma atualização registrada.</p>';
  try { localStorage.setItem('hidro.seenVersion', version); } catch {}
}

/* ---------------- Início ---------------- */
async function refresh() {
  [status, camps] = await Promise.all([api.host.status(), api.worlds.list()]);
  const last = renderLast();
  renderRecent(last && last.id);
}

// Navegação pelo teclado: setas sobem/descem nas opções da esquerda
document.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const list = [...document.querySelectorAll('.side .item')];
  const i = list.indexOf(document.activeElement);
  list[e.key === 'ArrowDown' ? (i + 1) % list.length : (i <= 0 ? list.length - 1 : i - 1)].focus();
});

(async () => {
  renderGreeting();
  const info = api.info ? await api.info().catch(() => null) : null;
  const version = (info && info.version) || ((window.HIDRO_CHANGELOG || [])[0] || {}).version || '';
  $('#version').textContent = version ? `v${version}` : '';
  renderUpdates(version);
  await refresh().catch(() => {});
})();

/* ---------------- API de mentira (só no navegador) ---------------- */
function createMockApi() {
  const now = Date.now();
  const d = (days) => new Date(now - days * 864e5).toISOString();
  const list = [
    { id: 'vel-amar', name: "A Queda de Vel'Amar", system: 'Tormenta20', lastPlayed: d(1), createdAt: d(20), thumb: `${ASSETS}/fire-dungeon-background.jpg`, characters: [{}, {}, {}],
      description: 'O reino de Vel\'Amar caiu em uma noite. Agora os sobreviventes se reúnem nas ruínas da velha fortaleza para descobrir quem abriu os portões.', playerPage: { theme: { accent: '#ff7a1a' } } },
    { id: 'comi-pudim', name: 'Comi Pudim', system: 'Futalover', lastPlayed: null, createdAt: d(0.5), thumb: null, playerPage: { theme: { accent: '#3fa9f5' } } },
    { id: 'floresta', name: 'Sombras da Floresta', system: 'D&D 5e (2024)', lastPlayed: d(9), createdAt: d(40), playerPage: { theme: { accent: '#2fcf8a' } } },
  ];
  try { if (!localStorage.getItem('hidro.seenVersion')) localStorage.setItem('hidro.seenVersion', '0.3.0'); } catch {}
  return {
    worlds: { list: async () => list },
    host: { status: async () => ({ running: false, players: [] }), open: async () => {} },
    info: async () => ({ version: '0.5.0' }),
    quit: () => window.close(),
  };
}
