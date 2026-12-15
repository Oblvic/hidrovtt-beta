# Ficha custom — referência completa da API

> Para começar, leia o **guia simples** (`docs/FICHAS-CUSTOM.md`, a aba Ajuda do editor). Esta página lista tudo, em detalhe.

A ficha custom é **só a aparência**: você escreve HTML, CSS e JavaScript livremente (qualquer layout, qualquer sistema, de uma ficha de D&D a um terminal retrô). Os dados, as regras, as permissões, a gravação, as rolagens e o chat continuam sendo do HidroVTT. A ficha lê e pede coisas por uma API.

- A ficha mostra **o mesmo personagem** que a ficha nativa, a lista do mestre e o token. Não existe cópia.
- Toda alteração passa pelas regras do sistema (as mesmas da ficha nativa), é **gravada**, aparece nas **outras janelas abertas** e volta para a ficha em tempo real.
- Toda rolagem usa o **motor de dados do HidroVTT** e sai no chat em nome do personagem, com retrato.

Ela é escolhida em **Fichas e Jogadores › Modelo da ficha › Ficha custom**, com o seletor **As fichas da campanha usam: Custom**.

## 1. Conectar

```html
<h1 data-vtt-text="name"></h1>
<button id="forca">Rolar Força</button>
```

```js
const vtt = HidroVTT.conectar({
  aoAtualizar(dados, info) {
    // info.inicial: true na primeira vez; false nas atualizações (info.motivo diz o porquê)
    console.log(dados.name, dados.hp);
  },
  aoErro(erro) { console.warn(erro.message); },
});

document.getElementById('forca').onclick = () => vtt.saida.rolar('check:for');
```

- `HidroVTT.conectar(opções)` devolve o objeto `vtt` na hora. Ele pode ser chamado mais de uma vez.
- `aoAtualizar` roda **depois** da conexão pronta, nunca antes de a variável `vtt` existir, e de novo a cada mudança da ficha.
- Os dados chegam junto com a página: `vtt.dados` já vale no primeiro instante do script.
- Para esperar explicitamente: `const dados = await vtt.pronto;`.

## 2. Estrutura dos dados (`vtt.dados`)

```js
{
  version: 2, rev: 12,                 // rev sobe a cada gravação
  id: 'kael', name: 'Kael', subtitle: 'Paladino', kind: 'pc' | 'npc', color: '#e8b84a',
  portrait: { file: 'kael.png', url: '…' } | null,
  level: 5, ac: 16, speed: '9 m',      // atalhos (papéis do sistema; null se o sistema não tiver)
  hp: { current: 18, max: 22 } | null,
  initiative: { bonus: 2, roll: '1d20+2' } | null,
  hitDice: { current: 2, max: 3, die: 'd10' } | null, // dados de vida (die: o dado escrito na ficha)
  deathSaves: { successes: 1, failures: 0 } | null,    // testes contra a morte
  inspiration: true | false | null,
  xp: 1200 | null, xpNext: 2700 | null,               // experiência e quanto falta para o próximo nível
  spellSlots: [{ level: 1, key: 'magia1', current: 3, max: 4 }, …], // só os círculos com máximo > 0
  traits: [{ field: 'classe', name: 'Classe', kind: 'class', filter: '', values: ['Paladino', 'Mago'] }, …],
                                       // raça, antecedente, classe, origem, línguas, proficiências
  attributes: { for: { key, name, abbr, value: 16, mod: 3, modText: '+3', roll: '1d20+3' }, … },
  skills:     { atletismo: { key, name, attribute: 'for', attributeAbbr: 'FOR', level: 0|1|2, bonus: 6, bonusText: '+6', roll }, … },
  saves:      { for: { key, name, abbr, level, bonus, bonusText, roll }, … },
  resources:  { pv: { key, name, current, max, color, percent }, … },
  fields:     { classe: 'Paladino', nivel: 5, … },     // campos do modelo (texto ou número)
  stats:      { prof: 3, iniciativa: 2, … },           // calculados (só leitura)
  conditions: ['Envenenado'],
  notes: '…',
  gmNotes: '…',                        // só para o mestre
  items: [ Item, … ],
  abilities: [ Habilidade, … ],
}
```

**Item:** `{ id, catalogId, kind: 'item', name, category, details, description, icon, iconHtml, image, dice, attribute, bonus, range, roll, quantity, weight, value, equipped, consumable, charges: { current, max } | null, actions }`

**Habilidade:** `{ id, catalogId, kind: 'ability', name, category, details, description, icon, iconHtml, image, dice, attribute, bonus, range, roll, cost, recharge, uses: { current, max } | null, resource: { key, name, amount } | null, actions }`

- `id` é o id da **instância na ficha**. Ele não muda e não é posição na lista.
- `catalogId` é o id do registro no catálogo de onde a instância veio (ou `null`).
- `roll` é a fórmula já calculada para este personagem (ex.: `1d8+4`), ou `null` sem dados.
- `actions` lista o que dá para fazer: `use`, `equip`/`unequip`, `remove`, `roll`.

## 3. O sistema de RPG (`vtt.entrada.esquema()`)

Nada é fixo em FOR/DES/CON. Os atributos, perícias, recursos, campos e cálculos vêm do **Modelo da ficha › Dados**. A ficha descobre tudo assim:

```js
const s = vtt.entrada.esquema();
s.attributes  // [{ key, name, abbr, default, path: 'attributes.for', calculated: ['attributes.for.mod'] }]
s.skills      // [{ key, name, attribute, path: 'skills.atletismo', levels: [0, 1, 2] }]
s.saves       // [{ key, name, path: 'saves.for', levels }]
s.resources   // [{ key, name, max, color, path: 'resources.pv.current', maxPath: 'resources.pv.max' }]
s.fields      // [{ key, name, type: 'text' | 'number' | 'long', path: 'fields.classe' }]
s.stats       // [{ key, name, formula, path: 'stats.prof', calculated: true }]
s.roles       // { hp: 'pv', level: 'nivel', ac: 'defesa', speed: 'desloc', initiative: 'iniciativa',
              //   hitDice: 'dv', deathOk: 'morte_ok', deathFail: 'morte_falha', inspiration: 'inspiracao', xp: 'xp' }
s.rules       // fórmulas de rolagem do sistema
s.rollSpecs   // o que vtt.saida.rolar aceita
```

**Armazenado ou calculado.** Tudo que tem `path` pode ser gravado. Modificadores, bônus de perícia e resistência, `stats.*` e `initiative` são **calculados**: tentar gravar devolve o erro `calculado`. Para mudar um calculado, mude a origem (o atributo, o nível…).

## 4. Consultar (`vtt.entrada`) — síncrono

| Método | Devolve |
|---|---|
| `vtt.entrada.personagem()` | o mesmo que `vtt.dados` |
| `vtt.entrada.ler('attributes.for.mod')` | um valor por caminho (`hp.current`, `skills.atletismo.bonus`…) |
| `vtt.entrada.itens()` | lista de itens |
| `vtt.entrada.item(id)` | um item ou `null` |
| `vtt.entrada.habilidades()` | lista de habilidades |
| `vtt.entrada.habilidade(id)` | uma habilidade ou `null` |
| `vtt.entrada.recursos()` | `{ pv: { current, max, … }, … }` |
| `vtt.entrada.condicoes()` | `['Envenenado', …]` |
| `vtt.entrada.esquema()` | o esquema do sistema (seção 3) |
| `vtt.entrada.caracteristicas()` | o mesmo que `vtt.dados.traits` (raça, classe, línguas… já separados) |
| `vtt.entrada.espacosDeMagia()` | o mesmo que `vtt.dados.spellSlots` |
| `vtt.entrada.permissoes()` | o mesmo que `vtt.permissoes` |
| `await vtt.entrada.catalogo()` | `{ items, abilities }` do catálogo (assíncrono) |

O catálogo junta a lista **Padrão**, que o mestre traz uma vez (Open5e pela internet; D&D 5e API em português, só raças, línguas, o Acólito e o Imobilizador; e/ou a pasta do dnd-data no computador; o resto em inglês) e fica guardada em `Documentos\Hidro VTT\catalogo-padrao.json`; essas entradas têm `builtin: true`, ids que começam com `srd-`, `book` (o livro) e `fonte` (`open5e`, `dnd5eapi` ou `dnd-data`) e, quando há, `meta` (`level`, `school`, `classes`, `conc`, `ritual`, `rarity` 0–6, `attune`, `magic`, `sub`, `parent`, `caster`) para os filtros. O jogador recebe a descrição delas resumida (600 letras); ao pegar para a ficha, vai inteira. Enquanto o mestre não traz nada, a Padrão vem vazia com a lista **Custom** do mestre. O catálogo também traz `races`, `backgrounds`, `classes`, `languages`, `proficiencies` e `origins` (`{ id, name, category, details, description }`; as classes têm `hitDie`). A ficha guarda o que foi escolhido como texto nos campos (ex.: `fields.classe = 'Paladino, Mago'`).

O catálogo traz cada registro no formato de Item/Habilidade com `catalogId` (use em `vtt.saida.item.add(catalogId)`). O **mestre** recebe o catálogo inteiro. O **jogador** recebe só o que o mestre marcou como *Jogadores podem ver e pegar*.

## 5. Editar (`vtt.saida.character`) — assíncrono

```js
await vtt.saida.character.set('attributes.for', 16);
await vtt.saida.character.set('hp.current', 25);
await vtt.saida.character.update({ name: 'Alaric', level: 5, 'fields.classe': 'Mago' });
```

Caminhos aceitos:

- `name`, `subtitle`, `notes` e `conditions` (lista).
- `attributes.<k>`, `skills.<k>` e `saves.<k>` (proficiência 0, 1 ou 2).
- `resources.<k>.current` e `resources.<k>.max`.
- `fields.<k>`.
- Atalhos: `hp.current`, `hp.max`, `level`, `ac`, `speed`.
- Só o mestre: `color` e `gmNotes`.

`update` é **em lote**: ou tudo vale, ou nada vale. Cada promessa devolve `{ ok: true, results, character }`, onde `character` é a ficha nova. Em caso de erro, ela é **rejeitada** com um `HidroVTT.Erro` que tem `code` e `message`.

**Recursos e condições:**

| Método | Faz |
|---|---|
| `vtt.saida.resource.add('pv', -3)` | soma/subtrai, sem passar de 0 nem do máximo |
| `vtt.saida.resource.set('pv', 10)` | define o atual |
| `vtt.saida.resource.setMax('pv', 30)` | define o máximo |
| `vtt.saida.condition.add('Envenenado')` | põe uma condição |
| `vtt.saida.condition.remove('Envenenado')` | tira |
| `vtt.saida.descansar('curto')` | descanso curto: recarrega as habilidades com recarga "descanso curto" |
| `vtt.saida.descansar('longo')` | descanso longo: enche a vida, devolve metade dos dados de vida, zera os testes contra a morte e recarrega todas as habilidades |

O descanso longo também enche todos os dados de vida e os espaços de magia (`resources.magia1` … `magia9`). O resultado do descanso sai no chat num cartão próprio.

**Ficha de D&D (papéis do sistema):**

| Método | Faz |
|---|---|
| `await vtt.saida.death.roll()` | teste contra a morte: rola 1d20 no chat e marca as esferas. 10 ou mais é sucesso, abaixo de 10 é falha; 1 conta duas falhas e 20 volta com 1 PV (só o 1 e o 20 ganham aviso no chat). Devolve `{ roll, successes, failures }` |
| `vtt.saida.death.mark(total)` | só marca o resultado de um d20 que você já rolou |
| `await vtt.saida.hitDie.spend()` | gasta um dado de vida, rola o dado + Constituição no chat e cura. Devolve `{ roll, healed }` |
| `vtt.saida.inspiration(true \| false)` | liga ou desliga a inspiração (sem valor, alterna) |
| `vtt.saida.trait.add('idiomas', 'Élfico')` | acrescenta uma característica (raça, classe, língua…) ao campo |
| `vtt.saida.trait.remove('classe', 'Mago')` | tira pelo nome (ou pela posição: `remove('classe', 0)`) |

Aliases em português: `vtt.saida.morte.rolar()`, `vtt.saida.morte.marcar(total)`, `vtt.saida.dadoDeVida.gastar()`, `vtt.saida.inspiracao(true)`, `vtt.saida.caracteristica.add(…)`.

Os nomes para `trait.add` vêm do catálogo (`(await vtt.entrada.catalogo()).classes`) ou são livres. O campo de cada seção está em `vtt.dados.traits[i].field`.

O descanso usa os papéis do sistema (`roles`) e sai no chat. Também existe como operação: `{ op: 'rest', kind: 'short' | 'long' }`.

Aliases em português: `vtt.saida.personagem` (= `character`), `vtt.saida.recurso` (= `resource`), `vtt.saida.habilidade` (= `ability`).

## 6. Rolar (`vtt.saida.rolar`) — assíncrono

```js
await vtt.saida.rolar('check:for');          // teste de atributo
await vtt.saida.rolar('skill:atletismo');    // perícia (com proficiência)
await vtt.saida.rolar('save:des');           // resistência
await vtt.saida.rolar('initiative');         // iniciativa (papel do sistema)
await vtt.saida.rolar('item:item-3');        // dados do item
await vtt.saida.rolar('ability:hab-1');      // dados da habilidade
await vtt.saida.rolar('2d6+{mod_for+prof}', { label: 'Golpe' }); // fórmula livre com contas
const r = await vtt.saida.rolar('check:des', { advantage: true, mode: 'mestre' });
// r = { total, formula: '2d20kh1+2', label, parts: [...] }
```

Opções:

- `advantage: true` / `disadvantage: true`: troca o `1d20` por `2d20kh1` / `2d20kl1` (dois d20; o chat mostra só o que valeu, com ▲ ou ▼).
- `bonus: 2`: soma (ou subtrai, se negativo) um bônus extra na hora, de −99 a 99.
- Também em português: `{ vantagem: true }`, `{ desvantagem: true }`, `{ rotulo: '…' }`, `{ modo: 'mestre' }`.
- `mode: 'publico' | 'mestre'`: `'mestre'` (ou `'privado'`) faz só você e o mestre verem.
- `label`: o texto que aparece no chat.

A fórmula é montada pelo **HidroVTT**, com as regras do sistema e a ficha guardada; a ficha não consegue inventar bônus. A mensagem no chat sai com o **nome e o retrato do personagem**. Quem é o personagem é decidido pela mesa, não pela ficha: o jogador só rola como o personagem dele.

Contas dentro de `{ }`: atributos (`for`, `mod_for`), campos numéricos (`nivel`), recursos (`pv`, `pv_max`), cálculos (`prof`), `skill_<k>` e `save_<k>`. Também `+ − * / ( )` e `floor`, `ceil`, `round`, `min`, `max`, `abs`.

## 7. Itens (`vtt.saida.item`) — assíncrono

| Método | Faz |
|---|---|
| `vtt.saida.item.roll(id, opções)` | rola os dados do item |
| `vtt.saida.item.use(id)` | gasta 1 carga (se tem cargas) ou 1 unidade (se consumível), e rola ou anuncia no chat |
| `vtt.saida.item.equip(id)` / `vtt.saida.item.unequip(id)` | equipa / desequipa |
| `vtt.saida.item.quantity(id, 3)` | define a quantidade |
| `vtt.saida.item.consume(id, 1)` | tira N da quantidade |
| `vtt.saida.item.restore(id)` | recarrega as cargas |
| `vtt.saida.item.set(id, 'name', 'Espada')` ou `set(id, { … })` | muda campos: `name category details description icon dice attribute bonus range quantity weight value equipped consumable charges chargesMax` |
| `vtt.saida.item.add(catalogId, { quantity })` | dá ao personagem uma **cópia** de um registro do catálogo (o mesmo de novo soma na quantidade; não cria item novo no catálogo) |
| `vtt.saida.item.create({ name, … })` | cria um item só desta ficha (se o mestre permitir) |
| `vtt.saida.item.remove(id)` | tira da ficha |
| `vtt.saida.item.transfer(id, outroPersonagemId, quantidade)` | passa para outra ficha (só o mestre) |

`use` devolve `{ ok, result: { consumed: 'charge' | 'quantity' | null, charges, quantity } }`. Sem cargas: erro `sem_cargas`. Consumível acabado: erro `sem_quantidade`.

## 8. Habilidades (`vtt.saida.ability`) — assíncrono

| Método | Faz |
|---|---|
| `vtt.saida.ability.use(id)` | gasta 1 uso e o recurso configurado (ex.: 2 de PM), e rola ou anuncia no chat |
| `vtt.saida.ability.roll(id, opções)` | só rola os dados |
| `vtt.saida.ability.restore(id)` | recupera os usos (descanso) |
| `vtt.saida.ability.set(id, campo, valor)` | campos: `name category details description icon dice attribute bonus range cost uses usesMax resource resourceCost recharge` |
| `vtt.saida.ability.add(catalogId)` | cópia de uma habilidade do catálogo |
| `vtt.saida.ability.create({ name, … })` | cria uma só desta ficha |
| `vtt.saida.ability.remove(id)` | tira |

Erros de `use`: `sem_usos` e `recurso_insuficiente`. O custo, os usos e a rolagem são processados pelo HidroVTT: você não reprograma a regra na ficha.

**Operações em lote:** `vtt.saida.lote([{ op: 'set', path: 'hp.current', value: 3 }, { op: 'item.use', id: 'item-1' }])` aplica tudo ou nada.

## 9. Eventos

```js
const parar = vtt.on('item:add', (item) => console.log('ganhou', item.name));
parar(); // cancela
```

| Evento | Quando | Dados |
|---|---|---|
| `ready` | a conexão ficou pronta | a ficha |
| `character:update` | qualquer mudança | `{ character, changed: ['hp', 'items', …] }` |
| `item:add` / `item:remove` / `item:update` | itens | o item (`update` traz `previous`) |
| `ability:add` / `ability:remove` / `ability:update` | habilidades | a habilidade |
| `resource:update` | um recurso mudou | o recurso + `previous: { current, max }` |
| `roll:result` | este personagem rolou (por esta ficha, pela nativa ou ao usar algo) | `{ total, formula, label, parts, mode, ref, at }` |
| `connection` | caiu ou voltou a conexão | `{ online }` |
| `error` | erro da conexão | o erro |

`vtt.off(evento, fn)` remove. `vtt.desconectar()` remove tudo; fechar a ficha também encerra tudo.

**Ordem garantida:**

- O estado inicial vem antes de qualquer evento.
- Atualizações repetidas ou antigas são ignoradas.
- Ao reconectar, a ficha recebe o estado atual.
- Sem conexão, os pedidos falham com o erro `conexao` em vez de se perderem.

## 10. Ligações no HTML (opcionais, sem JavaScript)

| Atributo | Faz |
|---|---|
| `data-vtt-bind="name"` | campo editável ligado ao caminho (espera você parar de digitar e grava; ao sair do campo grava na hora) |
| `data-vtt-text="attributes.for.modText"` | mostra o valor (`data-vtt-signed` põe + ou −) |
| `data-vtt-bar="hp"` | largura (%) de uma barra de `{ current, max }` |
| `data-vtt-roll="check:for"` | clique rola (`data-vtt-advantage`, `data-vtt-disadvantage`, `data-vtt-bonus="2"`, `data-vtt-mode="mestre"`, `data-vtt-label`) |
| `data-vtt-do="descanso-longo"` | clique faz uma ação da ficha: `descanso-curto`, `descanso-longo`, `morte` (teste contra a morte), `dado-de-vida`, `inspiracao` |
| `data-vtt-level="skills.atletismo"` | clique alterna 0 → 1 → 2 (o elemento ganha `data-level`) |
| `data-vtt-show="portrait"` | só aparece se o valor existir / lista não vazia |
| `data-vtt-each="items"` + `<template>` | repete para cada item (também `abilities`, `attributes`, `skills`, `saves`, `resources`, `conditions`, `traits`, `spellSlots`) |
| `data-vtt-action="use"` (dentro de uma lista) | `roll`, `use`, `equip`, `unequip`, `toggle-equip`, `remove`, `restore` |
| `data-vtt-field="quantity"` (dentro de uma lista) | edita um campo do item/habilidade |

Dentro do `<template>`, `{{campo}}` põe o texto escapado e `{{{iconHtml}}}` põe HTML. Também valem caminhos como `{{charges.current}}`. `data-vtt-filter="category=Arma"` filtra e `data-vtt-empty="Nada aqui"` mostra um texto quando a lista está vazia.

```html
<section data-vtt-each="attributes">
  <template>
    <div data-vtt-roll="check:{{key}}">{{abbr}} <b>{{modText}}</b>
      <input type="number" data-vtt-bind="attributes.{{key}}"></div>
  </template>
</section>
<div data-vtt-each="items" data-vtt-empty="Mochila vazia">
  <template>{{{iconHtml}}} {{name}} ×{{quantity}}
    <button data-vtt-action="use">usar</button> <button data-vtt-action="roll">{{roll}}</button></template>
</div>
```

Atalhos de teclado nos cliques de rolagem: **Shift** = só o mestre, **Alt** = vantagem, **Ctrl** = desvantagem.

## 11. Permissões (`vtt.permissoes`)

`{ papel, ler, editar, rolar, catalogo: 'todos' | 'compartilhados' | 'nenhum', criarEntradas, transferir, notasMestre }`

| Papel | Quem | Pode |
|---|---|---|
| `mestre` | a mesa do mestre | tudo, em qualquer ficha; catálogo inteiro; transferir; notas do mestre |
| `jogador` | o jogador, na ficha que está usando | editar e rolar a própria ficha; pegar do catálogo só o que for compartilhado; criar entradas se o mestre permitir (Regras › jogador cria entradas) |
| `observador` | quem só pode ver | ler; toda escrita e rolagem dá `permissao` |
| `previa` | o editor do mestre | tudo, num personagem de demonstração; nada é gravado nem vai para o chat |

As escritas do jogador são **conferidas no servidor**:

- O servidor só aceita a ficha que aquele jogador está usando.
- Ele aplica as regras do sistema e grava na versão mais nova da ficha (duas pessoas editando campos diferentes não se apagam).
- Ele nunca deixa o jogador mudar cor, tipo, jogadores liberados, retrato nem notas do mestre.

Não existe hoje um "jogador com acesso compartilhado" separado: um jogador vê e edita só a ficha que escolheu ao entrar na mesa.

## 12. Erros

Toda promessa rejeitada recebe um `HidroVTT.Erro` com `code` e `message` (em português). Os códigos:

| `code` | Quando |
|---|---|
| `uso_incorreto` | chamada errada (ex.: `rolar(123)`); a mensagem diz o certo |
| `caminho_invalido` | caminho que não existe neste sistema |
| `calculado` | tentou gravar um valor calculado |
| `valor_invalido` | valor do tipo errado (texto onde era número, nome vazio…) |
| `permissao` | o papel não pode fazer isso |
| `nao_encontrado` | item/habilidade/personagem não existe |
| `catalogo` | o registro não está disponível no catálogo para você |
| `sem_cargas`, `sem_quantidade`, `sem_usos`, `recurso_insuficiente`, `sem_dados` | regras de uso |
| `conexao` | sem conexão com a mesa (nada foi feito) |
| `tempo_esgotado` | a mesa não respondeu em 12 s |

Erros de JavaScript, `console.log` e o resultado de cada pedido aparecem no **console do editor**.

## 13. Segurança

A ficha roda numa moldura isolada: `sandbox` sem `allow-same-origin` e origem opaca. Ela não alcança a página da mesa, o servidor, o banco nem os arquivos.

A conversa é só por mensagens. Cada abertura tem um **token de canal** próprio, e a mesa só aceita mensagens da própria moldura, com esse token, de origem opaca, e só pedidos conhecidos (`state`, `schema`, `catalog`, `ops`, `roll`, `transfer`).

O personagem é sempre o da janela aberta: a ficha não escolhe em qual personagem mexer. Dentro da moldura vale tudo (fetch, fontes, canvas, áudio…).

## 14. Compatibilidade

Fichas feitas nas versões anteriores **continuam funcionando** e agora passam pelas mesmas regras e pela mesma gravação:

- **0.18.1 (primeiro `HidroVTT.conectar`)**: `aoAtualizar(dados)` com `dados.character`, `dados.items` e `dados.abilities`; `vtt.entrada.personagem()`, `vtt.entrada.dados()`, `vtt.entrada.jogador()`, `vtt.entrada.itens()`, `vtt.entrada.habilidades()`, `vtt.entrada.catalogo()`, `vtt.entrada.ler('attrs.for')`; `vtt.saida.gravar('attrs.for', 18)`, `vtt.saida.rolar('1d20+{mod_for}', 'Ataque')` (rótulo como texto), `vtt.saida.item.roll(id)`, `vtt.saida.habilidade.roll(id)`, `vtt.saida.item.add(entradaDoCatalogo)`, `vtt.saida.item.list()` e `vtt.desconectar()`.
- **v1 (objeto `hidro`)**: `hidro.get/set/roll/onData/asset/items/abilities/catalog` e os atributos `data-bind`, `data-text`, `data-bar`, `data-roll`, `data-prof`, `data-each` (com `attributes`, `items`, `abilities`), `data-roll-entry`, `data-remove-entry`, `data-bind-entry`.

`vtt.entrada.dados()` devolve os dados no formato antigo (`character` com `attrs` e `res.<k>.cur`). `vtt.entrada.jogador()` diz quem está vendo: `{ role: 'gm' | 'player' | 'preview', id, name }`. Para migrar, troque os caminhos `attrs.x` por `attributes.x` e `res.x.cur` por `resources.x.current`.

`HidroVTT.versao` é `2`.

## 15. Exemplos

No editor, a caixa **Exemplos…** traz quatro fichas prontas:

- **Clássica:** só HTML e CSS, com `data-vtt-*`.
- **Terminal retrô:** monitor CRT, comandos digitados e tudo em JavaScript.
- **Minimalista:** a menor ficha possível.
- **Só JavaScript:** usa a API inteira.

A prévia usa um personagem de demonstração, que pode ser visto **como mestre, jogador ou observador**. As abas **Dados recebidos** e **Esquema do sistema** mostram exatamente o que a ficha recebe.
