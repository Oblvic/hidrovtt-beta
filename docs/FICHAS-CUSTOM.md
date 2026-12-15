# Guia rápido da ficha custom

Na ficha custom **você só desenha a ficha**. O HidroVTT cuida do resto: guarda os dados, faz as contas, rola os dados no chat e grava tudo sozinho.

Você escreve em três abas:

- **HTML**: o que aparece (textos, caixas, botões).
- **CSS**: a cara (cores, tamanhos, fontes).
- **JS**: opcional. Quase tudo dá para fazer sem JavaScript.

A **prévia** ao lado mostra um personagem de teste (Kael). Nada do que você faz nela é gravado de verdade.

## 1. Mostrar um valor da ficha

Ponha `data-vtt-text` com o "caminho" do valor:

```html
<h1 data-vtt-text="name"></h1>
<p>Vida: <b data-vtt-text="hp.current"></b> / <span data-vtt-text="hp.max"></span></p>
<p>Força: <b data-vtt-text="attributes.for.modText"></b></p>
```

Caminhos mais usados:

| Caminho | O que é |
|---|---|
| `name` | nome do personagem |
| `level` | nível |
| `hp.current` / `hp.max` | vida atual / máxima |
| `ac` | classe de armadura |
| `attributes.for.value` | valor de Força (16) |
| `attributes.for.modText` | modificador de Força com sinal (+3) |
| `skills.atletismo.bonusText` | bônus da perícia (+5) |
| `fields.classe` | um campo do modelo (classe, raça, idiomas…) |
| `xp` / `xpNext` | experiência / XP do próximo nível |

Não sabe o caminho? Abra **Dados recebidos**, embaixo da prévia: está tudo lá.

## 2. Deixar o jogador editar

Troque por um campo com `data-vtt-bind`. Ele grava sozinho quando a pessoa para de digitar:

```html
<input data-vtt-bind="name">
<input type="number" data-vtt-bind="hp.current">
<input type="number" data-vtt-bind="attributes.for">
<textarea data-vtt-bind="notes"></textarea>
```

## 3. Rolar no chat com um clique

Ponha `data-vtt-roll` em qualquer coisa clicável. O HidroVTT monta a conta com as regras do sistema e manda para o chat com o nome e o retrato do personagem:

```html
<button data-vtt-roll="check:for">Teste de Força</button>
<button data-vtt-roll="skill:atletismo">Atletismo</button>
<button data-vtt-roll="save:des">Resistência de Destreza</button>
<button data-vtt-roll="initiative">Iniciativa</button>
<button data-vtt-roll="1d8+{mod_for}" data-vtt-label="Espada">Dano da espada</button>
```

Extras que você pode pôr junto:

- `data-vtt-advantage` ou `data-vtt-disadvantage`: vantagem ou desvantagem.
- `data-vtt-bonus="2"`: soma um bônus.

Na hora do clique: **Alt** = vantagem, **Ctrl** = desvantagem, **Shift** = só o mestre vê.

## 4. Barra de vida

```html
<div class="barra"><i data-vtt-bar="hp"></i></div>
```

```css
.barra { height: 12px; background: #222; border-radius: 6px; overflow: hidden; }
.barra i { display: block; height: 100%; background: #c0392b; }
```

A largura da barra acompanha a vida sozinha.

## 5. Listas: itens, habilidades, atributos

Use `data-vtt-each` com um `<template>` dentro. O que estiver no template se repete para cada um. Use `{{nome-do-campo}}` para escrever um valor:

```html
<ul data-vtt-each="items" data-vtt-empty="Mochila vazia">
  <template>
    <li>{{name}} ×{{quantity}}
      <button data-vtt-action="use">usar</button>
      <button data-vtt-action="roll">rolar</button>
    </li>
  </template>
</ul>
```

Também funciona com `abilities` (habilidades), `attributes` (atributos) e `skills` (perícias). Para mostrar o ícone do item, use `{{{iconHtml}}}`, com três chaves.

## 6. Botões prontos

| Ponha no botão | O que faz |
|---|---|
| `data-vtt-do="descanso-curto"` | descanso curto |
| `data-vtt-do="descanso-longo"` | descanso longo (vida cheia, dados de vida e magias de volta) |
| `data-vtt-do="morte"` | teste contra a morte (d20: 10 ou mais é sucesso) |
| `data-vtt-do="dado-de-vida"` | gasta um dado de vida e cura |
| `data-vtt-do="inspiracao"` | liga/desliga a inspiração |
| `data-vtt-level="skills.atletismo"` | marca/desmarca proficiência (0 → 1 → 2) |

```html
<button data-vtt-do="descanso-longo">Descanso longo</button>
```

## 7. Raça, classe e línguas

Elas ficam em campos de texto, separadas por vírgula:

```html
<p>Raça: <span data-vtt-text="fields.origem"></span></p>
<p>Classe: <span data-vtt-text="fields.classe"></span></p>
<p>Línguas: <span data-vtt-text="fields.idiomas"></span></p>
```

As opções ficam em **Fichas e Jogadores › Personagem** (Raças, Classes, Línguas…). O filtro **Padrão** mostra a lista que o mestre trouxe uma vez, em inglês: **Baixar da Open5e** (internet; SRD 5.1, SRD 5.2 e livros abertos), **Baixar em português** (raças e línguas traduzidas, da D&D 5e API) e/ou **Carregar base de dados** (a pasta do [dnd-data](https://github.com/nick-aschenbach/dnd-data) que ele baixou no computador). Fica guardada no computador e funciona sem internet; cada entrada mostra o livro de onde veio. O **Custom** é o que o mestre criou. A lista Padrão e a ficha padrão de D&D só existem em campanhas de **D&D 5e** ou de **sistema próprio**; nos outros sistemas a ficha começa só com o básico e as listas ficam só no Custom.

## 8. JavaScript (só se precisar)

Conecte uma vez. A função `aoAtualizar` roda sempre que a ficha muda:

```js
const vtt = HidroVTT.conectar({
  aoAtualizar(dados) {
    document.querySelector('#nome').textContent = dados.name;
    document.querySelector('#vida').textContent = dados.hp.current + ' / ' + dados.hp.max;
  },
});
```

Para fazer coisas:

```js
vtt.saida.rolar('check:for');                       // rola um teste
vtt.saida.rolar('check:for', { vantagem: true });   // com vantagem
vtt.saida.resource.add('pv', -3);                   // tira 3 de vida
vtt.saida.character.set('fields.classe', 'Mago');   // muda um campo
vtt.saida.descansar('longo');                       // descanso longo
vtt.saida.trait.add('idiomas', 'Élfico');           // acrescenta uma língua
```

Para ler a qualquer momento: `vtt.dados.name`, `vtt.dados.hp.current` e assim por diante.

## 9. Quando algo não funciona

- **Olhe o Console**, embaixo da prévia. Os erros aparecem lá, em português, dizendo o que corrigir.
- **Confira o caminho** em **Dados recebidos**. Uma letra errada e o valor não aparece.
- **Alguns valores são calculados** (como o modificador). Mude o valor de origem: o atributo, não o `modText`.
- **Teste como jogador**: troque "Ver como" para jogador ou observador e veja o que cada um pode fazer.

## 10. Uma ficha pequena e completa

```html
<div class="ficha">
  <input class="nome" data-vtt-bind="name">
  <p>Nível <b data-vtt-text="level"></b> · CA <b data-vtt-text="ac"></b></p>
  <div class="barra"><i data-vtt-bar="hp"></i></div>
  <p><input type="number" data-vtt-bind="hp.current"> / <span data-vtt-text="hp.max"></span></p>
  <div class="atributos" data-vtt-each="attributes">
    <template><button data-vtt-roll="check:{{key}}">{{abbr}} {{modText}}</button></template>
  </div>
  <button data-vtt-do="descanso-curto">Descanso curto</button>
  <button data-vtt-do="descanso-longo">Descanso longo</button>
</div>
```

```css
.ficha { padding: 16px; color: #eee; font-family: Georgia, serif; }
.nome { font-size: 24px; background: none; border: 0; color: #f0d08a; }
.barra { height: 12px; background: #222; border-radius: 6px; overflow: hidden; }
.barra i { display: block; height: 100%; background: #c0392b; }
.atributos { display: flex; gap: 6px; margin: 10px 0; }
```

Quer ver mais? Abra o menu **Exemplos** no editor. Para a lista completa de tudo que existe, clique em **Referência completa**, no topo desta ajuda.
