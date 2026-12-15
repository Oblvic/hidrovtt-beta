// Exemplos de ficha custom (API v2). Servem de ponto de partida no editor e de fichas de referência nos testes.
// Nenhum depende de um sistema específico: atributos, perícias e recursos vêm do esquema do sistema.
(function (root) {
  const classica = {
    name: 'Clássica (sem JavaScript)',
    w: 780, h: 600,
    html: `<div class="ficha">
  <header>
    <div class="retrato" data-vtt-show="portrait"><img data-vtt-portrait alt="" /></div>
    <div class="titulo">
      <input class="nome" data-vtt-bind="name" placeholder="Nome" />
      <input class="sub" data-vtt-bind="subtitle" placeholder="Classe, nível…" />
    </div>
    <div class="selo" data-vtt-show="level"><b data-vtt-text="level"></b><small>nível</small></div>
  </header>

  <!-- um cartão por atributo do sistema (clique rola o teste) -->
  <section class="atributos" data-vtt-each="attributes">
    <template>
      <div class="atr" data-vtt-roll="check:{{key}}" title="Rolar {{name}} ({{roll}})">
        <small>{{abbr}}</small><b>{{modText}}</b>
        <input type="number" data-vtt-bind="attributes.{{key}}" value="{{value}}" />
      </div>
    </template>
  </section>

  <div class="colunas">
    <section>
      <h3>Recursos</h3>
      <div data-vtt-each="resources">
        <template>
          <div class="recurso">
            <span>{{name}}</span><b>{{current}} / {{max}}</b>
            <div class="barra"><i style="width:{{percent}}%;background:{{color}}"></i></div>
          </div>
        </template>
      </div>
      <h3>Resistências</h3>
      <div class="lista" data-vtt-each="saves">
        <template><div class="linha" data-vtt-roll="save:{{key}}"><i class="prof" data-vtt-level="saves.{{key}}"></i>{{name}}<b>{{bonusText}}</b></div></template>
      </div>
    </section>
    <section>
      <h3>Perícias</h3>
      <div class="lista rolavel" data-vtt-each="skills">
        <template><div class="linha" data-vtt-roll="skill:{{key}}"><i class="prof" data-vtt-level="skills.{{key}}"></i><em>{{attributeAbbr}}</em>{{name}}<b>{{bonusText}}</b></div></template>
      </div>
    </section>
    <section>
      <h3>Itens</h3>
      <div class="lista" data-vtt-each="items" data-vtt-empty="Nenhum item">
        <template>
          <div class="linha item">
            <span class="ico">{{{iconHtml}}}</span>{{name}} <em>×{{quantity}}</em>
            <button data-vtt-action="use" title="Usar">usar</button>
            <button data-vtt-action="roll" title="Rolar">{{roll}}</button>
          </div>
        </template>
      </div>
      <h3>Habilidades</h3>
      <div class="lista" data-vtt-each="abilities" data-vtt-empty="Nenhuma habilidade">
        <template>
          <div class="linha item">
            <span class="ico">{{{iconHtml}}}</span>{{name}} <em>{{cost}}</em>
            <button data-vtt-action="use" title="Usar">usar</button>
          </div>
        </template>
      </div>
    </section>
  </div>
</div>`,
    css: `.ficha { padding: 16px; min-height: 100vh; background: #15171d; color: #e8e4d8; }
header { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; }
.retrato { width: 64px; height: 64px; border-radius: 50%; overflow: hidden; border: 2px solid #d6a84a; flex: none; }
.retrato img { width: 100%; height: 100%; object-fit: cover; }
.titulo { flex: 1; }
.nome { width: 100%; font: 700 26px Georgia, serif; color: #d6a84a; background: none; border: 0; outline: none; }
.sub { width: 100%; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: #8d8a80; background: none; border: 0; outline: none; }
.selo { text-align: center; padding: 6px 12px; border: 2px solid #d6a84a; border-radius: 12px; }
.selo b { display: block; font-size: 22px; } .selo small { font-size: 10px; color: #8d8a80; text-transform: uppercase; }
.atributos { display: grid; grid-template-columns: repeat(auto-fit, minmax(88px, 1fr)); gap: 8px; margin-bottom: 14px; }
.atr { text-align: center; padding: 8px 4px; border: 1px solid #2e3340; border-radius: 10px; background: #1d2029; cursor: pointer; }
.atr:hover { border-color: #d6a84a; }
.atr small { display: block; font-size: 10px; letter-spacing: .1em; color: #8d8a80; }
.atr b { display: block; font-size: 22px; }
.atr input { width: 46px; text-align: center; color: #8d8a80; background: #0004; border: 1px solid #2e3340; border-radius: 10px; }
.colunas { display: grid; grid-template-columns: 1fr 1fr 1.2fr; gap: 12px; }
h3 { margin: 10px 0 6px; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #8d8a80; }
.recurso { margin-bottom: 8px; font-size: 12px; } .recurso b { float: right; }
.barra { height: 7px; margin-top: 4px; background: #0006; border-radius: 6px; overflow: hidden; } .barra i { display: block; height: 100%; transition: width .2s; }
.lista { border: 1px solid #2e3340; border-radius: 10px; background: #1d2029; max-height: 360px; overflow: auto; }
.linha { display: flex; align-items: center; gap: 6px; padding: 4px 8px; font-size: 12px; border-bottom: 1px solid #2e334066; cursor: pointer; }
.linha:hover { background: #ffffff0a; } .linha b { margin-left: auto; } .linha em { font-style: normal; color: #8d8a80; font-size: 10px; }
.item { cursor: default; } .item button { margin-left: auto; padding: 2px 7px; font-size: 11px; color: #15171d; background: #d6a84a; border: 0; border-radius: 6px; cursor: pointer; }
.item button + button { margin-left: 0; } .item button:empty { display: none; }
.ico { width: 18px; height: 18px; color: #d6a84a; flex: none; } .ico svg, .ico img { width: 100%; height: 100%; object-fit: cover; }
.prof { width: 9px; height: 9px; border: 1.5px solid #8d8a80; border-radius: 50%; flex: none; }
.prof[data-level="1"] { background: #d6a84a; border-color: #d6a84a; }
.prof[data-level="2"] { background: #d6a84a; border-color: #d6a84a; box-shadow: 0 0 0 2px #1d2029, 0 0 0 3px #d6a84a; }
.hidro-empty { padding: 8px; color: #8d8a80; font-size: 12px; }
html[data-vtt-readonly] input { pointer-events: none; }`,
    js: `// Esta ficha funciona só com os atributos data-vtt-* do HTML.
// O JavaScript abaixo só mostra o retrato (que pode não existir).
const vtt = HidroVTT.conectar({
  aoAtualizar(dados) {
    const img = document.querySelector('[data-vtt-portrait]');
    if (dados.portrait) img.src = dados.portrait.url;
  },
});`,
  };

  const terminal = {
    name: 'Terminal retrô (JavaScript)',
    w: 720, h: 520,
    html: `<div class="crt">
  <pre id="tela"></pre>
  <form id="cmd"><span>&gt;</span><input id="entrada" autocomplete="off" spellcheck="false" placeholder="digite ajuda" /></form>
</div>`,
    css: `html, body { height: 100%; }
.crt { position: relative; height: 100vh; padding: 18px 22px; background: radial-gradient(ellipse at center, #0b2a14 0%, #04110a 70%, #020805 100%); color: #5dff8f; font: 15px/1.45 "Courier New", monospace; text-shadow: 0 0 6px #2bff6a99; overflow: hidden; }
.crt::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(to bottom, #0000 0 2px, #0004 2px 3px); animation: flick 4s infinite; }
@keyframes flick { 50% { opacity: .92; } }
#tela { margin: 0; height: calc(100% - 34px); overflow: auto; white-space: pre-wrap; scrollbar-width: none; }
#cmd { display: flex; gap: 8px; }
#entrada { flex: 1; color: inherit; background: none; border: 0; outline: none; font: inherit; text-shadow: inherit; caret-color: #5dff8f; }`,
    js: `// Ficha em forma de terminal: tudo pela API em JavaScript.
const tela = document.getElementById('tela');
const escreva = (t) => { tela.textContent += t + '\\n'; tela.scrollTop = tela.scrollHeight; };
const pad = (t, n) => String(t).padEnd(n, '.');

function status(d) {
  tela.textContent = '';
  escreva('HIDRO-OS v2 :: TERMINAL DE PERSONAGEM');
  escreva('======================================');
  escreva('NOME ....... ' + d.name + (d.level != null ? '   NIVEL ' + d.level : ''));
  if (d.hp) escreva('VIDA ....... ' + d.hp.current + '/' + d.hp.max + '  [' + '#'.repeat(Math.round(10 * d.hp.current / Math.max(1, d.hp.max))).padEnd(10, '-') + ']');
  escreva('');
  for (const a of Object.values(d.attributes)) escreva(pad(a.abbr || a.name, 12) + ' ' + String(a.value).padStart(3) + '  (' + a.modText + ')');
  escreva('');
  escreva('ITENS:');
  d.items.forEach((i, n) => escreva('  [' + (n + 1) + '] ' + i.name + ' x' + i.quantity + (i.roll ? '  dano ' + i.roll : '') + (i.charges ? '  cargas ' + i.charges.current + '/' + i.charges.max : '')));
  escreva('');
  escreva('comandos: rolar <atributo> | pericia <nome> | usar <n> | dano <n> | cura <n> | ajuda');
}

const vtt = HidroVTT.conectar({
  aoAtualizar(dados, info) { status(dados); if (!info.inicial) escreva('> ficha atualizada (' + info.motivo + ')'); },
});
vtt.on('roll:result', (r) => escreva('> ' + (r.label || 'rolagem') + ': ' + r.formula + ' = ' + r.total));
vtt.on('connection', (c) => escreva(c.online ? '> conexao restabelecida' : '> SEM CONEXAO COM A MESA'));

document.getElementById('cmd').addEventListener('submit', async (e) => {
  e.preventDefault();
  const entrada = document.getElementById('entrada');
  const [cmd, ...resto] = entrada.value.trim().toLowerCase().split(/\\s+/);
  const arg = resto.join(' ');
  entrada.value = '';
  escreva('> ' + cmd + ' ' + arg);
  const d = vtt.dados;
  try {
    if (cmd === 'rolar') {
      const a = Object.values(d.attributes).find((x) => x.key === arg || (x.abbr || '').toLowerCase() === arg || x.name.toLowerCase().startsWith(arg));
      if (!a) return escreva('atributo desconhecido');
      await vtt.saida.rolar('check:' + a.key);
    } else if (cmd === 'pericia') {
      const s = Object.values(d.skills).find((x) => x.name.toLowerCase().startsWith(arg));
      if (!s) return escreva('pericia desconhecida');
      await vtt.saida.rolar('skill:' + s.key);
    } else if (cmd === 'usar') {
      const it = d.items[Number(arg) - 1];
      if (!it) return escreva('item inexistente');
      await vtt.saida.item.use(it.id);
    } else if (cmd === 'dano' || cmd === 'cura') {
      const hp = vtt.entrada.esquema().roles.hp;
      await vtt.saida.resource.add(hp, (cmd === 'dano' ? -1 : 1) * (Number(arg) || 1));
    } else if (cmd === 'ajuda') {
      escreva('rolar for | pericia furt | usar 1 | dano 3 | cura 2');
    } else escreva('comando desconhecido');
  } catch (err) {
    escreva('ERRO: ' + err.message);
  }
});`,
  };

  const minimal = {
    name: 'Minimalista',
    w: 420, h: 360,
    html: `<main>
  <h1 data-vtt-text="name"></h1>
  <p class="vida"><button id="menos">−</button> <span data-vtt-text="hp.current"></span> / <span data-vtt-text="hp.max"></span> <button id="mais">+</button></p>
  <div class="barra"><i data-vtt-bar="hp"></i></div>
  <ul data-vtt-each="attributes"><template><li data-vtt-roll="check:{{key}}">{{abbr}} <b>{{modText}}</b></li></template></ul>
  <p class="cond" data-vtt-each="conditions" data-vtt-empty="sem condições"><template><span>{{name}}</span></template></p>
</main>`,
    css: `main { padding: 22px; font: 15px system-ui, sans-serif; color: #222; background: #fafaf7; min-height: 100vh; }
h1 { margin: 0 0 8px; font-weight: 600; }
.vida { font-size: 22px; } .vida button { width: 30px; height: 30px; border: 1px solid #ccc; border-radius: 50%; background: #fff; cursor: pointer; }
.barra { height: 4px; background: #eee; } .barra i { display: block; height: 100%; background: #c33; transition: width .2s; }
ul { display: flex; flex-wrap: wrap; gap: 6px; padding: 0; list-style: none; }
li { padding: 6px 10px; border: 1px solid #ddd; border-radius: 6px; cursor: pointer; } li:hover { border-color: #222; }
.cond span { margin-right: 6px; padding: 2px 8px; background: #eee; border-radius: 10px; font-size: 12px; }`,
    js: `const vtt = HidroVTT.conectar({});
const hp = () => vtt.entrada.esquema().roles.hp;
document.getElementById('menos').onclick = () => vtt.saida.resource.add(hp(), -1);
document.getElementById('mais').onclick = () => vtt.saida.resource.add(hp(), 1);`,
  };

  const soJs = {
    name: 'Só JavaScript (API completa)',
    w: 640, h: 520,
    html: `<div id="app"></div>`,
    css: `#app { padding: 16px; font: 13px system-ui, sans-serif; color: #e6edf7; background: #111827; min-height: 100vh; }
button { margin: 2px; padding: 4px 9px; color: #111827; background: #93c5fd; border: 0; border-radius: 6px; cursor: pointer; }
section { margin-bottom: 12px; } h2 { margin: 0 0 6px; font-size: 13px; color: #93c5fd; }`,
    js: `// Exemplo usando só JavaScript: monta a ficha, lê do VTT e manda ações.
const app = document.getElementById('app');
const vtt = HidroVTT.conectar({
  aoAtualizar(d) { desenhar(d); },
  aoErro(e) { console.error('Erro da ficha:', e); },
});

function el(tag, props, ...filhos) {
  const n = Object.assign(document.createElement(tag), props || {});
  filhos.forEach((f) => n.append(f));
  return n;
}
function desenhar(d) {
  app.innerHTML = '';
  const forca = Object.keys(d.attributes)[0];
  app.append(
    el('section', {}, el('h2', { textContent: d.name + ' (' + vtt.permissoes.papel + ')' }),
      el('button', { textContent: 'Teste de ' + (d.attributes[forca] || {}).name, onclick: () => vtt.saida.rolar('check:' + forca) }),
      el('button', { textContent: 'Com vantagem', onclick: () => vtt.saida.rolar('check:' + forca, { advantage: true }) }),
      el('button', { textContent: 'Só para o mestre', onclick: () => vtt.saida.rolar('check:' + forca, { mode: 'mestre' }) }),
      el('button', { textContent: 'Iniciativa', onclick: () => vtt.saida.rolar('initiative').catch((e) => console.warn(e.message)) })),
    el('section', {}, el('h2', { textContent: 'Itens' }),
      ...d.items.map((i) => el('div', {}, i.name + ' x' + i.quantity + ' ',
        el('button', { textContent: 'usar', onclick: () => vtt.saida.item.use(i.id).catch((e) => console.warn(e.message)) }),
        el('button', { textContent: i.equipped ? 'desequipar' : 'equipar', onclick: () => (i.equipped ? vtt.saida.item.unequip(i.id) : vtt.saida.item.equip(i.id)) }),
        el('button', { textContent: '+1', onclick: () => vtt.saida.item.quantity(i.id, i.quantity + 1) })))),
    el('section', {}, el('h2', { textContent: 'Catálogo' }),
      el('button', { textContent: 'Ver catálogo', onclick: async () => {
        const cat = await vtt.entrada.catalogo();
        console.log('Catálogo:', cat.items.map((i) => i.name).join(', ') || '(vazio)');
        if (cat.items[0]) await vtt.saida.item.add(cat.items[0].catalogId);
      } }))
  );
}
vtt.on('item:add', (i) => console.log('Item novo na ficha:', i.name));
vtt.on('resource:update', (r) => console.log(r.name + ':', r.previous ? r.previous.current : '?', '→', r.current));
vtt.on('roll:result', (r) => console.log('Rolou', r.label, '=', r.total));`,
  };

  const api = { classica, terminal, minimal, soJs, list: [['classica', classica], ['terminal', terminal], ['minimal', minimal], ['soJs', soJs]] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroSheetExamples = api;
})(typeof window !== 'undefined' ? window : globalThis);
