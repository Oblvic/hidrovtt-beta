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
  const TYPES = ['title', 'portrait', 'attrs', 'attr', 'skills', 'saves', 'res', 'stat', 'field', 'items', 'abilities', 'notes', 'label', 'box', 'roll', 'image'];

  const DEFAULT = {
    attrs: ATTRS.map(([key, name, abbr]) => ({ key, name, abbr, def: 10, roll: '', saveRoll: '' })),
    res: [
      { key: 'pv', name: 'Pontos de vida', max: 10, color: '#ff5a5a' },
      { key: 'fome', name: 'Fome', max: 5, color: '#d6a84a' },
      { key: 'sede', name: 'Sede', max: 5, color: '#5ab4ff' },
      { key: 'tochas', name: 'Tochas', max: 5, color: '#ff9f43' },
      { key: 'criticos', name: 'Acertos críticos', max: 5, color: '#ff5a5a' },
    ],
    fields: [
      { key: 'classe', name: 'Classe', type: 'text' }, { key: 'nivel', name: 'Nível', type: 'number' },
      { key: 'origem', name: 'Raça / origem', type: 'text' }, { key: 'defesa', name: 'Classe de armadura', type: 'number' },
      { key: 'desloc', name: 'Deslocamento', type: 'text' },
    ],
    stats: [
      { key: 'prof', name: 'Proficiência', formula: '2+floor((max(nivel,1)-1)/4)' },
      { key: 'iniciativa', name: 'Iniciativa', formula: 'mod_des' },
      { key: 'percep_passiva', name: 'Percepção passiva', formula: '10+skill_percepcao' },
    ],
    skills: SKILLS.map(([key, name, attr]) => ({ key, name, attr, roll: '' })),
    // fórmulas de rolagem: cada {conta} usa atributos (for, mod_for…), campos numéricos, recursos (pv, pv_max…),
    // estatísticas (prof…) e, nas perícias/resistências, mod (do atributo), score e lv (0 nada, 1 proficiente, 2 especialista)
    rules: { mod: 'floor((v-10)/2)', check: '1d20+{mod}', skill: '1d20+{mod+prof*lv}', save: '1d20+{mod+prof*lv}', saves: true },
    layout: {
      w: 800, h: 548,
      theme: { bg: '#15171d', panel: '#1d2029', line: '#2e3340', accent: '#d6a84a', text: '#e8e4d8', muted: '#8d8a80' },
      blocks: [
        { id: 'b1', type: 'title', x: 16, y: 12, w: 600, h: 56, p: {} },
        { id: 'b2', type: 'stat', x: 704, y: 10, w: 80, h: 60, p: { bind: 'field:nivel', label: 'Nível', style: 'badge' } },
        { id: 'b3', type: 'portrait', x: 16, y: 80, w: 200, h: 236, p: { shape: 'rect' } },
        { id: 'b4', type: 'res', x: 16, y: 326, w: 200, h: 56, p: { key: 'pv', style: 'bar' } },
        { id: 'b5', type: 'stat', x: 16, y: 392, w: 96, h: 66, p: { bind: 'field:defesa', label: 'CA' } },
        { id: 'b6', type: 'stat', x: 120, y: 392, w: 96, h: 66, p: { bind: 'stat:prof', label: 'Proficiência', signed: '1' } },
        { id: 'b7', type: 'stat', x: 16, y: 466, w: 96, h: 66, p: { bind: 'stat:iniciativa', label: 'Iniciativa', signed: '1', roll: '1d20+{iniciativa}' } },
        { id: 'b8', type: 'stat', x: 120, y: 466, w: 96, h: 66, p: { bind: 'field:desloc', label: 'Deslocamento' } },
        { id: 'b9', type: 'attrs', x: 228, y: 80, w: 556, h: 88, p: { cols: 6, style: 'card' } },
        { id: 'b10', type: 'skills', x: 228, y: 180, w: 274, h: 352, p: { title: 'Perícias', showAttr: '1' } },
        { id: 'b11', type: 'saves', x: 514, y: 180, w: 270, h: 184, p: { title: 'Testes de resistência' } },
        { id: 'b12', type: 'res', x: 514, y: 376, w: 132, h: 74, p: { key: 'fome', style: 'dots' } },
        { id: 'b13', type: 'res', x: 652, y: 376, w: 132, h: 74, p: { key: 'sede', style: 'dots' } },
        { id: 'b14', type: 'res', x: 514, y: 458, w: 132, h: 74, p: { key: 'tochas', style: 'dots' } },
        { id: 'b15', type: 'res', x: 652, y: 458, w: 132, h: 74, p: { key: 'criticos', style: 'dots' } },
      ],
    },
    custom: { on: false, html: '', css: '', js: '', w: 760, h: 560 },
  };

  // exemplo de ficha em HTML/CSS/JS: ponto de partida quando o mestre liga o modo livre
  const CUSTOM_EXAMPLE = {
    html: `<div class="ficha">
  <header>
    <input class="nome" data-bind="name" placeholder="Nome" />
    <input class="sub" data-bind="subtitle" placeholder="Classe, nível…" />
  </header>

  <section class="atributos">
    <div class="atr" data-roll="check:for"><small>FOR</small><b data-text="mod.for" data-signed></b><input type="number" data-bind="attrs.for" /></div>
    <div class="atr" data-roll="check:des"><small>DES</small><b data-text="mod.des" data-signed></b><input type="number" data-bind="attrs.des" /></div>
    <div class="atr" data-roll="check:con"><small>CON</small><b data-text="mod.con" data-signed></b><input type="number" data-bind="attrs.con" /></div>
    <div class="atr" data-roll="check:int"><small>INT</small><b data-text="mod.int" data-signed></b><input type="number" data-bind="attrs.int" /></div>
    <div class="atr" data-roll="check:sab"><small>SAB</small><b data-text="mod.sab" data-signed></b><input type="number" data-bind="attrs.sab" /></div>
    <div class="atr" data-roll="check:car"><small>CAR</small><b data-text="mod.car" data-signed></b><input type="number" data-bind="attrs.car" /></div>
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
</div>`,
    css: `.ficha { padding: 18px; min-height: 100vh; background: #15171d; color: #e8e4d8; }
header { margin-bottom: 14px; }
.nome { width: 100%; font: 700 26px Georgia, serif; color: #d6a84a; background: none; border: 0; outline: none; }
.sub { width: 100%; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: #8d8a80; background: none; border: 0; outline: none; }
.atributos { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 14px; }
.atr { text-align: center; padding: 8px 4px; border: 1px solid #2e3340; border-radius: 10px; background: #1d2029; cursor: pointer; }
.atr:hover { border-color: #d6a84a; }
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

// Clicar num atributo rola; os campos de número dentro dele não devem rolar
document.querySelectorAll('.atr input').forEach((i) => i.addEventListener('click', (e) => e.stopPropagation()));

// Exemplo de uso dos itens no código:
hidro.onData((d) => {
  const total = d.items.reduce((n, it) => n + (Number(it.qty) || 0), 0);
  document.title = d.character.name + ' · ' + total + ' itens';
});`,
  };

  const api = { DEFAULT, TYPES, CUSTOM_EXAMPLE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroSheetDefault = api;
})(typeof window !== 'undefined' ? window : globalThis);
