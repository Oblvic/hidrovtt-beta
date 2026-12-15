// Modelo padrão da ficha (estilo ficha de RPG de mesa: atributos, perícias, testes de resistência,
// recursos) e a lista dos tipos de bloco. Usado pelo servidor (para validar e preencher) e pelas telas.
(function (root) {
  const ATTRS = [['for', 'Força', 'FOR'], ['des', 'Destreza', 'DES'], ['con', 'Constituição', 'CON'], ['int', 'Inteligência', 'INT'], ['sab', 'Sabedoria', 'SAB'], ['car', 'Carisma', 'CAR']];
  const SKILLS = [
    ['acrobacia', 'Acrobacia', 'des'], ['adestrar', 'Adestrar animais', 'sab'], ['arcanismo', 'Arcanismo', 'int'], ['atletismo', 'Atletismo', 'for'],
    ['atuacao', 'Atuação', 'car'], ['enganacao', 'Enganação', 'car'], ['furtividade', 'Furtividade', 'des'], ['historia', 'História', 'int'],
    ['intimidacao', 'Intimidação', 'car'], ['intuicao', 'Intuição', 'sab'], ['investigacao', 'Investigação', 'int'], ['medicina', 'Medicina', 'sab'],
    ['natureza', 'Natureza', 'int'], ['percepcao', 'Percepção', 'sab'], ['persuasao', 'Persuasão', 'car'], ['prestidigitacao', 'Prestidigitação', 'des'],
    ['religiao', 'Religião', 'int'], ['sobrevivencia', 'Sobrevivência', 'sab'],
  ];

  // tipos de bloco que o mestre pode pôr na ficha
  const TYPES = ['title', 'portrait', 'attrs', 'attr', 'skills', 'saves', 'res', 'stat', 'field', 'items', 'abilities', 'notes', 'label', 'box', 'roll', 'image',
    'level', 'death', 'fields', 'card', 'tags', 'traits', 'slots'];

  // catálogos de características da campanha (abas de Fichas e Jogadores). A ficha guarda os nomes escolhidos
  // num campo de texto (separados por vírgula); o catálogo dá a lista, o ícone e a descrição.
  const TRAITS = {
    race: { list: 'races', one: 'Raça', many: 'Raças', prefix: 'raca', hint: 'Humano, elfo, anão…' },
    background: { list: 'backgrounds', one: 'Antecedente', many: 'Antecedentes', prefix: 'antec', hint: 'Acólito, soldado, sábio…' },
    class: { list: 'classes', one: 'Classe', many: 'Classes', prefix: 'classe', hint: 'Guerreiro, mago, clérigo…' },
    language: { list: 'languages', one: 'Língua', many: 'Línguas', prefix: 'lingua', hint: 'Comum, élfico, dracônico…' },
    proficiency: { list: 'proficiencies', one: 'Proficiência', many: 'Proficiências', prefix: 'prof', hint: 'Armaduras, armas, ferramentas…' },
    origin: { list: 'origins', one: 'Origem', many: 'Origens', prefix: 'origem', hint: 'Talentos de origem, linhagens…' },
  };
  const SLOT_KEYS = Array.from({ length: 9 }, (_, i) => 'magia' + (i + 1));

  // XP para chegar a cada nível (SRD 5e): índice = nível atual → XP do próximo
  const XP_TABLE = '0,300,900,2700,6500,14000,23000,34000,48000,64000,85000,100000,120000,140000,165000,195000,225000,265000,305000,355000';

  // disposição do modelo padrão até a 0.19 (usada para trocar automaticamente pelo novo, se o mestre não mexeu)
  const PREV_LAYOUT = [
    ['b1', 'title', 16, 12, 600, 56], ['b2', 'stat', 704, 10, 80, 60], ['b3', 'portrait', 16, 80, 200, 236], ['b4', 'res', 16, 326, 200, 56],
    ['b5', 'stat', 16, 392, 96, 66], ['b6', 'stat', 120, 392, 96, 66], ['b7', 'stat', 16, 466, 96, 66], ['b8', 'stat', 120, 466, 96, 66],
    ['b9', 'attrs', 228, 80, 556, 88], ['b10', 'skills', 228, 180, 274, 352], ['b11', 'saves', 514, 180, 270, 184], ['b15', 'res', 514, 376, 270, 74],
  ];

  const DEFAULT = {
    attrs: ATTRS.map(([key, name, abbr]) => ({ key, name, abbr, def: 10, roll: '', saveRoll: '' })),
    res: [
      { key: 'pv', name: 'Pontos de vida', max: 10, color: '#c8413b' },
      { key: 'dv', name: 'Dados de vida', max: 1, color: '#3f9e5a' },
      { key: 'morte_ok', name: 'Sucessos contra a morte', max: 3, empty: true, color: '#3fbf6a' },
      { key: 'morte_falha', name: 'Falhas contra a morte', max: 3, empty: true, color: '#d9473f' },
      { key: 'inspiracao', name: 'Inspiração', max: 1, empty: true, color: '#e2b553' },
      ...SLOT_KEYS.map((key, i) => ({ key, name: `Magia nível ${i + 1}`, max: 0, color: '#6f8fd6' })),
    ],
    fields: [
      { key: 'classe', name: 'Classe', type: 'text' }, { key: 'nivel', name: 'Nível', type: 'number' },
      { key: 'xp', name: 'Experiência', type: 'number' },
      { key: 'origem', name: 'Raça', type: 'text' }, { key: 'antecedente', name: 'Antecedente', type: 'text' },
      { key: 'talento_origem', name: 'Origem', type: 'text' },
      { key: 'defesa', name: 'Classe de armadura', type: 'number' }, { key: 'desloc', name: 'Deslocamento', type: 'text' },
      { key: 'dado_vida', name: 'Dado de vida', type: 'text' },
      { key: 'altura', name: 'Altura', type: 'text' }, { key: 'peso', name: 'Peso', type: 'text' }, { key: 'idade', name: 'Idade', type: 'text' },
      { key: 'alinhamento', name: 'Alinhamento', type: 'text' }, { key: 'olhos', name: 'Olhos', type: 'text' },
      { key: 'cabelo', name: 'Cabelo', type: 'text' }, { key: 'pele', name: 'Pele', type: 'text' },
      { key: 'idiomas', name: 'Idiomas', type: 'text' }, { key: 'prof_armaduras', name: 'Armaduras', type: 'text' },
      { key: 'prof_armas', name: 'Armas', type: 'text' }, { key: 'prof_ferramentas', name: 'Ferramentas', type: 'text' },
      { key: 'proficiencias', name: 'Proficiências', type: 'text' },
    ],
    stats: [
      { key: 'prof', name: 'Proficiência', formula: '2+floor((max(nivel,1)-1)/4)' },
      { key: 'iniciativa', name: 'Iniciativa', formula: 'mod_des' },
      { key: 'percep_passiva', name: 'Percepção passiva', formula: '10+skill_percepcao' },
    ],
    skills: SKILLS.map(([key, name, attr]) => ({ key, name, attr, roll: '' })),
    // fórmulas de rolagem: cada {conta} usa atributos (for, mod_for…), campos numéricos, recursos (pv, pv_max…),
    // estatísticas (prof…) e, nas perícias/resistências, mod (do atributo), score e lv (0 nada, 1 proficiente, 2 especialista)
    rules: { mod: 'floor((v-10)/2)', check: '1d20+{mod}', skill: '1d20+{mod+prof*lv}', save: '1d20+{mod+prof*lv}', saves: true, playerEntries: true },
    // papéis (atalhos da API e regras de descanso): qual recurso é a vida, quais são os dados de vida, os testes
    // contra a morte e a inspiração; qual campo é o nível, a CA, o deslocamento e a experiência; qual cálculo é a iniciativa
    roles: {
      hp: 'pv', level: 'nivel', ac: 'defesa', speed: 'desloc', initiative: 'iniciativa',
      hitDice: 'dv', deathOk: 'morte_ok', deathFail: 'morte_falha', inspiration: 'inspiracao', xp: 'xp', spellSlots: 'magia',
    },
    layout: {
      w: 860, h: 1024, transparent: true, ornate: true,
      theme: { bg: '#15171d', panel: '#1b1e26', line: '#3a3e4a', accent: '#d2aa5c', text: '#ebe5d6', muted: '#948d80' },
      blocks: [
        { id: 'b1', type: 'title', x: 20, y: 20, w: 470, h: 70, p: { noSub: '1' } },
        { id: 'b2', type: 'level', x: 556, y: 6, w: 288, h: 136, p: { level: 'nivel', insp: 'inspiracao', xp: 'xp' } },
        { id: 'b9', type: 'attrs', x: 250, y: 146, w: 594, h: 116, p: { cols: 6, style: 'shield' } },
        { id: 'b3', type: 'portrait', x: 20, y: 146, w: 216, h: 262, p: { shape: 'rect', fade: '1' } },
        { id: 'b5', type: 'stat', x: 86, y: 368, w: 84, h: 96, p: { bind: 'field:defesa', label: 'CA', style: 'shield' } },
        { id: 'b6', type: 'stat', x: 18, y: 394, w: 70, h: 62, p: { bind: 'stat:prof', label: 'Prof.', signed: '1', style: 'hex' } },
        { id: 'b7', type: 'stat', x: 168, y: 394, w: 70, h: 62, p: { bind: 'stat:iniciativa', label: 'Inic.', signed: '1', roll: '1d20+{iniciativa}', style: 'hex' } },
        { id: 'b8', type: 'stat', x: 44, y: 466, w: 168, h: 40, p: { bind: 'field:desloc', label: 'Deslocamento', style: 'banner' } },
        { id: 'b4', type: 'res', x: 20, y: 514, w: 216, h: 60, p: { key: 'pv', style: 'ornate' } },
        { id: 'b12', type: 'res', x: 20, y: 580, w: 216, h: 54, p: { key: 'dv', style: 'ornate', die: 'dado_vida', spend: 'con' } },
        { id: 'b13', type: 'death', x: 20, y: 640, w: 216, h: 66, p: { ok: 'morte_ok', fail: 'morte_falha' } },
        { id: 'b14', type: 'fields', x: 20, y: 714, w: 216, h: 296, p: { title: 'Detalhes', keys: 'altura,peso,idade,alinhamento,olhos,cabelo,pele' } },
        { id: 'b10', type: 'skills', x: 250, y: 274, w: 290, h: 736, p: { title: 'Perícias', showAttr: '1' } },
        { id: 'b11', type: 'saves', x: 554, y: 274, w: 290, h: 138, p: { title: 'Testes de resistência', style: 'grid' } },
        { id: 'b16', type: 'traits', x: 554, y: 422, w: 290, h: 588, p: { list: 'origem:race, antecedente:background, classe:class, talento_origem:origin, idiomas:language, prof_armaduras:proficiency=Armadura, proficiencias:proficiency' } },
      ],
    },
    custom: { on: false, html: '', css: '', js: '', w: 760, h: 560 },
  };

  // ficha inicial dos sistemas sem suporte completo: só o básico (nome, retrato, vida, itens, habilidades,
  // anotações); sem atributos, perícias nem regras de D&D. O mestre monta o resto no Modelo da ficha.
  const GENERIC = {
    attrs: [], skills: [], stats: [],
    res: [{ key: 'pv', name: 'Vida', max: 10, color: '#c8413b' }],
    fields: [],
    rules: { mod: 'v', check: '1d20+{mod}', skill: '1d20+{mod}', save: '1d20+{mod}', saves: false, playerEntries: true },
    roles: { hp: 'pv' },
    layout: {
      w: 760, h: 600, transparent: true, ornate: false,
      theme: { ...DEFAULT.layout.theme },
      blocks: [
        { id: 'g1', type: 'title', x: 20, y: 20, w: 720, h: 64, p: { noSub: '1' } },
        { id: 'g2', type: 'portrait', x: 20, y: 100, w: 200, h: 240, p: { shape: 'rect' } },
        { id: 'g3', type: 'res', x: 20, y: 352, w: 200, h: 60, p: { key: 'pv' } },
        { id: 'g4', type: 'items', x: 236, y: 100, w: 504, h: 232, p: {} },
        { id: 'g5', type: 'abilities', x: 236, y: 344, w: 504, h: 236, p: {} },
        { id: 'g6', type: 'notes', x: 20, y: 424, w: 200, h: 156, p: {} },
      ],
    },
    custom: { ...DEFAULT.custom },
  };
  // modelo inicial da ficha para o sistema da campanha
  const sys = () => (typeof module !== 'undefined' && module.exports ? require('./systems') : root.HidroSystems);
  const forSystem = (system) => { const S = sys(); return !S || S.completo(system) ? DEFAULT : GENERIC; };

  // disposição do modelo padrão da 0.20 (caixas e etiquetas separadas, sem espaços de magia)
  const LAYOUT_020 = [
    ['b2', 'level', 556, 6, 288, 136], ['b9', 'attrs', 250, 146, 594, 116], ['b3', 'portrait', 20, 146, 216, 262], ['b5', 'stat', 86, 368, 84, 96],
    ['b6', 'stat', 18, 394, 70, 62], ['b7', 'stat', 168, 394, 70, 62], ['b8', 'stat', 44, 466, 168, 40], ['b4', 'res', 20, 514, 216, 60],
    ['b12', 'res', 20, 580, 216, 54], ['b13', 'death', 20, 640, 216, 66], ['b14', 'fields', 20, 714, 216, 296], ['b10', 'skills', 250, 274, 290, 736],
    ['b11', 'saves', 554, 274, 290, 138], ['b16', 'card', 554, 422, 290, 58], ['b17', 'card', 554, 488, 290, 58], ['b18', 'card', 554, 554, 290, 58],
    ['b19', 'tags', 554, 624, 290, 92], ['b20', 'tags', 554, 720, 290, 92], ['b21', 'tags', 554, 816, 290, 92], ['b22', 'tags', 554, 912, 290, 98],
  ];
  // disposição do modelo padrão da 0.21 (com o quadro de espaços de magia)
  const LAYOUT_021 = LAYOUT_020.filter(([id]) => !['b16', 'b17', 'b18', 'b19', 'b20', 'b21', 'b22'].includes(id))
    .concat([['b16', 'traits', 554, 422, 290, 712], ['b23', 'slots', 20, 1022, 520, 112]]);
  // o modelo guardado ainda é o padrão antigo, sem nenhuma mudança de disposição?
  // Reconhece pelos blocos principais (nome, nível, retrato, vida, CA…, atributos, perícias, resistências) no lugar
  // original; blocos de recurso extras (fome, sede, críticos…) podem ter sido movidos, tirados ou acrescentados.
  function isPrevDefault(layout) {
    const bl = (layout && layout.blocks) || [];
    const core = PREV_LAYOUT.filter(([id]) => id !== 'b15');
    const same = (b, [id, type, x, y, w, h]) => b.id === id && b.type === type && b.x === x && b.y === y && b.w === w && b.h === h;
    if (core.every((c) => bl.some((b) => same(b, c))) && bl.every((b) => b.type === 'res' || core.some((c) => same(b, c)))) return true;
    // padrão da 0.20, sem mudanças (o nome pode ter qualquer largura)
    const was = (L) => bl.length === L.length + 1 && L.every((c) => bl.some((b) => same(b, c))) && bl.some((b) => b.id === 'b1' && b.type === 'title');
    return was(LAYOUT_020) || was(LAYOUT_021);
  }
  // troca a disposição antiga pela nova e acrescenta os recursos, campos e papéis novos (sem apagar nada do mestre)
  function upgrade(t) {
    const out = JSON.parse(JSON.stringify(t));
    const add = (k) => { const have = new Set((out[k] || []).map((x) => x.key)); out[k] = (out[k] || []).concat(DEFAULT[k].filter((x) => !have.has(x.key)).map((x) => ({ ...x }))); };
    add('res'); add('fields'); add('stats');
    if (out.res.length > 24) out.res = out.res.slice(0, 24);
    out.roles = { ...DEFAULT.roles, ...Object.fromEntries(Object.entries(out.roles || {}).filter(([, v]) => v)) };
    out.layout = { ...JSON.parse(JSON.stringify(DEFAULT.layout)), transparent: out.layout && typeof out.layout.transparent === 'boolean' ? out.layout.transparent : true };
    return out;
  }

  // exemplo de ficha em HTML/CSS/JS: ponto de partida quando o mestre liga o modo livre
  const CUSTOM_EXAMPLE = {
    html: `<div class="ficha">
  <header>
    <input class="nome" data-bind="name" placeholder="Nome" />
    <input class="sub" data-bind="subtitle" placeholder="Classe, nível…" />
  </header>

  <section class="atributos" data-each="attributes">
    <template>
      <div class="atr">
        <button data-roll="{{spec}}" title="Rolar {{name}}"><small>{{abbr}}</small><b data-text="mod.{{id}}" data-signed></b></button>
        <input type="number" aria-label="{{name}}" data-bind="attrs.{{id}}" />
      </div>
    </template>
  </section>

  <section class="vida">
    <span>Vida <b data-text="res.pv.cur"></b> / <b data-text="res.pv.max"></b></span>
    <div class="barra"><i data-bar="res.pv"></i></div>
    <button id="dano">−1</button><button id="cura">+1</button>
  </section>

  <div class="colunas">
    <section>
      <h3>Itens</h3>
      <div class="lista" data-each="items" data-empty="Nenhum item">
        <template>
          <div class="linha">
            <span class="ico">{{{icon}}}</span>
            <span class="n">{{name}} <em>×{{qty}}</em></span>
            <button class="rolar" data-roll-entry title="Rolar">{{roll}}</button>
          </div>
        </template>
      </div>
    </section>
    <section>
      <h3>Habilidades</h3>
      <div class="lista" data-each="abilities" data-empty="Nenhuma habilidade">
        <template>
          <div class="linha">
            <span class="ico">{{{icon}}}</span>
            <span class="n">{{name}} <em>{{cost}}</em></span>
            <button class="rolar" data-roll-entry title="Rolar">{{roll}}</button>
          </div>
        </template>
      </div>
    </section>
  </div>
  <details id="catalogo">
    <summary>Adicionar do catálogo</summary>
    <select id="entrada" aria-label="Item ou habilidade"></select>
    <button id="adicionar" disabled>Adicionar à ficha</button>
    <p id="estado" role="status"></p>
  </details>
</div>`,
    css: `.ficha { padding: 18px; min-height: 100vh; background: #15171d; color: #e8e4d8; }
header { margin-bottom: 14px; }
.nome { width: 100%; font: 700 26px Georgia, serif; color: #d6a84a; background: none; border: 0; outline: none; }
.sub { width: 100%; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: #8d8a80; background: none; border: 0; outline: none; }
.atributos { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 14px; }
.atr { text-align: center; padding: 8px 4px; border: 1px solid #2e3340; border-radius: 10px; background: #1d2029; cursor: pointer; }
.atr:focus-within, .atr:hover { border-color: #d6a84a; }
.atr button { display: block; width: 100%; padding: 0; color: inherit; background: transparent; }
#catalogo { margin-top: 16px; }
#catalogo summary { cursor: pointer; }
#catalogo select { max-width: 100%; margin: 10px 6px 0 0; }
#catalogo button:disabled { opacity: .55; cursor: default; }
#estado { font-size: 12px; }
@media (max-width: 520px) { .ficha .atributos { grid-template-columns: repeat(3, 1fr); } .ficha .colunas { grid-template-columns: 1fr; } }
.atr small { display: block; font-size: 10px; letter-spacing: .1em; color: #8d8a80; }
.atr b { display: block; font-size: 22px; }
.atr input { width: 44px; text-align: center; color: #8d8a80; background: #0004; border: 1px solid #2e3340; border-radius: 10px; }
.vida { margin-bottom: 14px; }
.barra { height: 8px; margin: 6px 0; background: #0006; border-radius: 6px; overflow: hidden; }
.barra i { display: block; height: 100%; background: #ff5a5a; transition: width .2s; }
.colunas { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
h3 { margin: 0 0 6px; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #8d8a80; }
.lista { border: 1px solid #2e3340; border-radius: 10px; background: #1d2029; }
.linha { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid #2e334088; }
.ico { width: 20px; height: 20px; color: #d6a84a; }
.ico svg, .ico img { width: 100%; height: 100%; object-fit: cover; }
.n { flex: 1; }
.n em { font-style: normal; color: #8d8a80; font-size: 11px; }
.rolar:empty { display: none; }
.hidro-empty { padding: 10px; color: #8d8a80; font-size: 12px; }
button { padding: 4px 10px; color: #15171d; background: #d6a84a; border: 0; border-radius: 7px; font-weight: 700; cursor: pointer; }`,
    js: `// O objeto "hidro" liga a ficha à mesa (veja a aba Ajuda).
document.getElementById('dano').onclick = () => hidro.set('res.pv.cur', Math.max(0, hidro.get('res.pv.cur') - 1));
document.getElementById('cura').onclick = () => hidro.set('res.pv.cur', Math.min(hidro.get('res.pv.max'), hidro.get('res.pv.cur') + 1));

// Consulte o catálogo ao abrir. Cada cópia usa os valores do personagem nas rolagens.
const catalogo = document.querySelector('#catalogo');
const seletor = document.querySelector('#entrada');
const adicionar = document.querySelector('#adicionar');
const estado = document.querySelector('#estado');
let opcoes = [];
catalogo.ontoggle = async () => {
  if (!catalogo.open) return;
  adicionar.disabled = true;
  seletor.replaceChildren();
  estado.textContent = 'Carregando catálogo…';
  try {
    const cat = await hidro.catalog();
    opcoes = [];
    for (const [tipo, titulo] of [['items', 'Itens'], ['abilities', 'Habilidades']]) {
      const grupo = document.createElement('optgroup');
      grupo.label = titulo;
      for (const entrada of cat[tipo]) {
        grupo.append(new Option(entrada.name, String(opcoes.length)));
        opcoes.push({ tipo, entrada });
      }
      if (grupo.children.length) seletor.append(grupo);
    }
    adicionar.disabled = !opcoes.length;
    estado.textContent = opcoes.length ? '' : 'Nenhuma entrada disponível neste catálogo.';
  } catch (erro) { estado.textContent = erro.message; }
};
adicionar.onclick = () => {
  const escolha = opcoes[Number(seletor.value)];
  if (!escolha) return;
  hidro[escolha.tipo].add(escolha.entrada);
  estado.textContent = escolha.entrada.name + ' → ' + hidro.get('name');
};

// Exemplo de uso dos itens no código:
hidro.onData((d) => {
  const total = d.items.reduce((n, it) => n + (Number(it.qty) || 0), 0);
  document.title = d.character.name + ' · ' + total + ' itens';
});`,
  };

  const api = { DEFAULT, GENERIC, forSystem, TYPES, TRAITS, SLOT_KEYS, CUSTOM_EXAMPLE, XP_TABLE, PREV_LAYOUT, LAYOUT_020, isPrevDefault, upgrade };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroSheetDefault = api;
})(typeof window !== 'undefined' ? window : globalThis);
