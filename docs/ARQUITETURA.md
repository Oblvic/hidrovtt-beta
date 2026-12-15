# Hidro Virtual Tabletop — Arquitetura

## Ideia

Igual ao Foundry: um app de PC. O mestre clica em **Minhas Campanhas → Hostear**, o app liga um
servidor HTTP + WebSocket na porta escolhida (padrão **30000**) e os jogadores
entram pelo navegador em `http://<ip-do-mestre>:30000`, usando:

- **Radmin VPN** (IPs `26.x.x.x`)
- **Hamachi** (IPs `25.x.x.x`)
- rede local, ou
- um VPS/site, rodando só o servidor com `npm run server`.

## Tecnologias

| Parte | Tecnologia | Por quê |
|---|---|---|
| App de PC | Electron | Janela nativa, empacota tudo num .exe |
| Servidor | Node.js + Express | Serve a interface e os assets para os jogadores |
| Tempo real | Socket.IO | Sincroniza chat, tokens, cenas entre todos |
| Interface | HTML/CSS/JS puro | Sem etapa de build por enquanto; dá pra trocar por React/Svelte depois |
| Dados | Uma pasta por campanha em `Documentos\Hidro VTT\Campanhas` (JSON + imagens + fonte) | Simples para começar; migrar para SQLite quando houver cenas/fichas |

## Pastas

```
assets/      Imagens base (fundo, logo, título)
backend/     Servidor: server.js (HostServer), network.js (IPs), storage.js (mundos), standalone.js
bd/          Só para o servidor standalone (`npm run server`); o app salva em Documentos\Hidro VTT\Campanhas
desktop/     Electron: main.js (janela + IPC), preload.js (ponte segura)
docs/        Documentação
frontend/
  menu/      Menu inicial (Continuar, Criar, Minhas Campanhas, Configurações)
  settings/  Configurações: escala da interface, tela cheia, página inicial, porta/senha padrão, IPs, pastas
  table/     Mesa do mestre (abre sem servidor; "Abrir para jogadores" liga o servidor)
  campaigns/ Página "Minhas Campanhas": lista, prévia, editar, excluir (vai para a Lixeira), iniciar a mesa
  create/    Página "Criar Campanha" (com ?edit=<id> vira o editor de uma campanha existente): abas Informações e Página do Jogador (com prévia arrastável)
  shared/    player-page.js/css: página de entrada do jogador + tela de carregamento.
             O mesmo código monta a prévia do create e a página real do game.
             map.js/css: o mapa (camadas, objetos, tokens, paredes, portas, sons, névoa).
             vision.js: paredes, linha de visão e névoa; usado pelo servidor e pelas duas mesas.
             sound.js: toca os sons da cena conforme a distância dos tokens.
  game/      A mesa (servida pelo backend para todos os jogadores)
```

## Fluxo

1. `desktop/main.js` abre `frontend/menu/index.html`.
2. O menu fala com o processo principal só via `window.hidro` (preload). Nada de Node na interface.
3. **Minhas Campanhas → Hostear** → `HostServer.start()` escuta em `0.0.0.0:<porta>` e lista os IPs com o tipo de rede.
4. A mesa local conecta ao servidor usando uma chave de mestre privada, recebida pelo IPC. Ser de localhost não concede privilégios.
5. Jogadores entram pelo navegador no endereço que o mestre mandar.
6. Páginas `http://` recebem do preload apenas `backToMenu()`, então um host remoto não consegue controlar o PC de quem entra.

## Próximos passos sugeridos

- Cadastro e edição de personagens e fichas (a seleção já existe)
- Editor de mapas do zero e iluminação (fontes de luz, escuridão da cena)
- Tela de tokens (o botão DEMO é provisório)
- Recuperação e gerenciamento de credenciais dos jogadores
- Avaliar SQLite conforme o volume de dados crescer
- Empacotar com electron-builder; mover `bd/` para a pasta de dados do usuário no app empacotado
- Liberar a porta no Firewall do Windows na primeira vez que hostear

## Página do jogador

Configurada em Criar Campanha → Página do Jogador e salva em `world.json → playerPage`:

- `theme`: `accent`, `text`, `panel` (cores), `font` e `titleFont` (nome da fonte ou `custom`),
  `titleSize`, `panelOpacity`, `radius`, `bgBlur`, `bgDim`
- `layout`: posição do **centro** de cada componente (`logo`, `title`, `info`, `join`) em % da tela
- `show`: liga/desliga `logo`, `title`, `info`
- `background`: arquivo do fundo personalizado (ou `null` = fundo padrão)
- `customFont`: fonte enviada pelo mestre (`font.ttf/otf/woff/woff2`, servida em `/campaign/font`)

O jogador informa seu nome e a senha da mesa, quando houver. Dentro da mesa, escolhe um
personagem existente (ou Espectador) e sua cor. Um personagem só pode estar com um jogador
por vez. A interface de cadastrar personagens ainda será implementada.

Os tamanhos usam a unidade `--u` (cresce com a tela até 11,5px), para não ficar gigante em monitores grandes.
A prévia desenha a página numa tela virtual (1280×720 até 2560×1440) e reduz para caber.

## Configurações do app

Guardadas em `config.json` na pasta de dados do app (`%APPDATA%\hidro-vtt`), lidas e gravadas só pelo
processo principal (`desktop/main.js`): `uiScale`, `fullscreen`, `startPage`, `port`, `password`, `campaignsDir`.

## Mesa do mestre

`frontend/table` roda local no app (file://). Iniciar uma campanha abre a mesa **fechada**;
o servidor só liga em **Abrir para jogadores**. Aí a mesa se conecta ao próprio servidor
(socket.io em localhost) como Mestre e passa a mandar a cena ativa, as marcações e o chat.

- Cenas, cena ativa e atalhos ficam em `world.json` (`scenes`, `activeScene`, `hotbar`), salvos por `table:save`.
- `frontend/shared/map.js`: mapa (grade, zoom, arrastar, régua, marcação, objetos, tokens, paredes, portas, sons e névoa), usado pelo mestre e pelos jogadores.
- A direita da mesa tem o chat fixo; os ícones ao lado abrem o painel **Ferramentas de mapa**, que recolhe sem esconder o chat. Com o painel aberto, o mapa desliza para continuar centrado na área livre.
- `frontend/shared/dice.js`: rolagem `/r 2d6+3`, usada pelo servidor e pela mesa fechada.
- Jogadores escolhem a cor na entrada; o servidor guarda e mostra a bolinha de cada um.

## Identidade, acesso e persistência

- `players.json` guarda ids de jogadores e hashes das credenciais. O navegador guarda a credencial original por campanha; nomes não concedem controle de tokens. A edição da campanha preserva esse arquivo.
- A mesa local recebe uma chave privada via IPC para entrar como mestre. Conexões de localhost também precisam dela para esse papel.
- Sockets só entram na sala `authenticated` após entrada válida. Chat público, jogadores, marcações e movimentos são enviados apenas a essa sala; mensagens privadas mantêm destinatários próprios.
- Cada conexão autenticada recebe uma credencial temporária para imagens de mapa. `/campaign/asset/:file` verifica a sessão e se a camada está visível para o jogador. A resposta usa `Cache-Control: no-store`; o acesso expira ao desconectar.
- O servidor persiste cenas e posições dos tokens imediatamente, inclusive no standalone. A janela do mestre conclui gravações pendentes antes de navegar ou fechar. Arquivos JSON são substituídos atomicamente.
- `frontend/shared/identity.js` compartilha as regras de dono do token. A interface de tokens está desativada nesta etapa; os dados das campanhas e as regras de permissão são preservados para trabalho futuro.
- `npm test` cobre acesso, reconexão, persistência, imagens, mensagens privadas, entradas inválidas e falhas de gravação com dados temporários.

## Paredes, portas, névoa, objetos e sons (0.9.0)

Tudo fica na cena (`world.json → scenes[]`), validado em `backend/storage.js`:

- `walls`: `{ id, kind: 'wall'|'window'|'door', x1, y1, x2, y2 }` em pixels da cena. Portas têm também `name`, `open`, `locked`, `secret`.
  Parede bloqueia visão e caminho; `translucent` e janela só o caminho; porta, os dois enquanto fechada;
  `temp` bloqueia os dois até ser vista (`seen`). `vision.revealTemp` (chamado por `explore`) marca como vista a temporária que algum token com visão enxerga, repetindo enquanto uma revelar outra. O jogador recebe a temporária ainda não vista como `wall` e não recebe as já vistas.
  Porta e janela ocupam um quadrado da grade (`vision.cellAt`, `orientAt`, `placeInCell`): atravessam o quadrado pelo meio, na direção das paredes que chegam dos lados. O que havia de parede dentro do quadrado é cortado e guardado em `fill`; as pontas cortadas ganham pedaços de ligação até a porta, guardados em `links`. `vision.removeOpening` apaga os `links`, devolve o `fill` e junta os pedaços alinhados. `rot` guarda o ângulo (graus, 0 = horizontal); `vision.rotateOpening` devolve a parede e recoloca a porta no novo ângulo, mantendo id, nome e estado. O jogador não recebe `fill`/`links`.
- Movimento (`vision.blocked`): cruzar o meio de uma parede bloqueia. Encostar numa ponta só bloqueia se ali se encontram duas ou mais paredes e o começo e o fim do caminho ficam em lados diferentes delas (canto de sala); ponta solta deixa passar na diagonal.
- Ao arrastar um token, o desenho segue o mouse, mas a posição usada pela visão só acompanha enquanto o caminho está livre.
- `tokens[]` ganharam `vision` (revela a névoa) e `sight` (alcance em quadrados; 0 = sem limite).
- `fog`: `{ enabled, mode, explored, dims }`. `mode` = `radius` (cada token até o alcance) ou `dynamic` (linha de visão até as paredes, sem limite).
  `explored` guarda o que já foi visto em 4 × 4 sub-quadrados por quadrado, como trechos alternados (vazio, visto, ...) em base 36; `dims` (`colsxrows@4`) invalida a memória se a cena mudar de tamanho.
  A mesa desenha a névoa num canvas: textura de nuvem → explorado (máscara dos sub-quadrados ampliada e levemente suavizada) → visível agora (polígono de visão, esmaecendo no limite do alcance).
- `fog.time` = `day` | `dusk` | `night`, com `nightBase`/`duskBase` (quadrados ao redor). No escuro o modo por alcance é obrigatório e o raio de cada token é `max(base, token.darkvision) × quadrado + meio quadrado`.
- `lights`: `{ id, name, x, y, bright, dim, color, intensity, anim: 'none'|'flicker'|'pulse'|'blink', period, amp, off, on, preset }` (raios em quadrados; `period` = segundos por ciclo, `amp` = força 0–1, `off` = segundos apagada no piscar). A animação é feita com `element.animate` (Web Animations) e não afeta a visão. `token.light` tem o mesmo formato (sem posição). `vision.lights()` calcula o polígono de cada luz (paredes bloqueiam); `vision.views()` junta as luzes em `vs.lights` quando está escuro, e um ponto é visível se estiver na linha de visão do token e dentro do alcance dele **ou** iluminado. A memória (`explore`) usa a mesma regra, linha a linha (`rowIv`, `circleIv`, `intersectIv`, `unionIv`).
- Desenho: no entardecer/noite o mapa (camadas e objetos) recebe filtro CSS cinza; cada luz é um elemento com dois canvas iguais, um em `mix-blend-mode: screen` (clareia) e outro em `color` (devolve a cor ao cinza). O brilho cai numa curva suave (16 paradas) e a borda recortada pela parede leva um desfoque leve; a intensidade multiplica a opacidade (`--int`).
- `triggers`: áreas de gatilho (formato completo em `frontend/shared/triggers.js`). `triggers.onMove` / `onClick` dizem quais disparam e `triggers.run` executa as ações na cena e devolve os efeitos para mostrar (imagem, cartão, efeito sonoro, chat).
  Com a mesa aberta, quem decide é o servidor: em `token:move` (entrar/sair) e no evento `area:click` do jogador (clique; com "precisa estar perto", exige um token dele na área ou a 1 quadrado). Ele grava a cena, manda `reveal` só para quem deve ver (quem ativou + donos do token, ou todos), libera as imagens citadas só para esses jogadores (`player.granted`), envia `token` dos teletransportados, `trigger` (aviso) e `gm:scene` (cena atualizada) para o mestre.
  O jogador recebe só as áreas visíveis (id, retângulo, quando, ícone, rótulo), nunca as ações. Com a mesa fechada, a mesa do mestre roda o mesmo código localmente. O cartão (HTML/CSS/JS) abre em `frontend/shared/card.html`, num iframe com sandbox **sem** `allow-same-origin` (todo o resto liberado: scripts, forms, modals, popups, pointer-lock, downloads; `allow` com fullscreen, autoplay, clipboard...). A CSP do `card.html` libera tudo (`*`, data:, blob:, inline, eval, workers, frames, connect). A origem opaca é a única barreira: o cartão não toca no DOM da mesa, no socket, no login nem na API do Electron. Não dá para usar `srcdoc` porque ele herdaria a CSP da mesa. O `HidroReveal` manda o documento (`triggers.cardDoc`: trecho ou página completa + script `cardBoot` com a API `hidro`, `localStorage`/`sessionStorage`/`cookie` simulados e relatório de erros) por `postMessage` quando a moldura avisa `ready`; a moldura devolve `size`, `close`, `store` (o localStorage, guardado por cartão na página de quem vê) e `error`. A página só aceita mensagens vindas da própria moldura.
- `templates`: moldes de área `{ id, shape: circle|cone|line|square, x, y, dx, dy, color, owner }` e `drawings`: desenhos `{ id, kind: free|line|rect|ellipse|text, pts, color, width, fill, text, size, gmOnly, owner }`. Geometria (quadrados atingidos, contorno, régua) em `frontend/shared/annot.js`; botões da barra em `frontend/shared/annot-ui.js`. O mestre edita direto na cena; o jogador usa `annot:add` / `annot:del` (o servidor valida com `storage.cleanTemplate/cleanDrawing`, põe o dono `u:<playerId>`, nunca aceita `gmOnly` do jogador, só deixa apagar os seus e manda `gm:scene` ao mestre). Desenhos `gmOnly` não chegam aos jogadores.
- Desfazer/refazer (mesa do mestre, `table.js`): fotos da cena por cena, sem tokens e névoa explorada; ao aplicar, mantém o estado do jogo (portas abertas, temporárias vistas, gatilhos usados, sons tocando, anotações dos jogadores). Seleção múltipla, copiar/colar e duplicar ficam no `map.js` (`copyMulti`, `pasteItems`, `deleteMulti`, `nudgeMulti`).
- Campanha (`world.json`): `sheet` (modelo da ficha: `attrs[{key,name,abbr,def,roll,saveRoll}]`, `res[{key,name,max,color}]`, `fields[{key,name,type}]`, `stats[{key,name,formula}]` (cálculos), `skills[{key,name,attr,roll}]`, `rules{mod,check,skill,save,saves}`, `layout{w,h,theme,blocks[{id,type,x,y,w,h,p}]}` e `custom{on,html,css,js,w,h}`), `characters` (fichas e NPCs: `kind pc|npc`, `players` = ids das contas liberadas, `attrs`, `res{key:{cur,max}}`, `fields`, `skills`/`saves` (0/1/2), `portrait`, `items`, `abilities`, `notes`, `gmNotes`), `items` e `abilities` (catálogo: `name, tag, details, desc, icon, dice, attr, mod, range` + `weight/value` ou `cost`; `icon` é chave de `shared/entryicons.js` ou `img:arquivo`). Limpeza em `storage.cleanSheet/cleanBlock/cleanCharacter/cleanEntry`; o modelo padrão e os tipos de bloco vêm de `frontend/shared/sheetdefault.js`. Contas cadastradas pelo mestre (`registerPlayer`) ficam com `tokenHash: ''` até o primeiro login com o nome (`claimPlayer`).
  A mesa do mestre grava cada ficha/entrada sozinha (`comp:save` / `comp:delete` / `sheet:save` pelo IPC → `storage.saveComp`), e o `main.js` chama `server.compChanged`, que recarrega a campanha e manda a cada jogador `characters` (só as fichas liberadas para ele) e `sheet` (a ficha que ele usa, sem `gmNotes`/`players`). Quem perdeu a ficha volta a espectador.
  Jogador: `sheet:mine` e `sheet:update` (só a ficha que está usando; o servidor mantém `players`, `kind` e `gmNotes`) → `gm:character` para o mestre. `player:setup` recusa ficha não liberada; a vitrine pública (`/api/status`) não lista NPCs.
  **Núcleo das fichas: `shared/charcore.js`** (UMD, usado pelo servidor, pela mesa do mestre, pela página do jogador e pela prévia do editor): `view` (contrato público v2), `schema` (o que o sistema tem; armazenado x calculado), `apply` (operações atômicas com permissões por papel: mestre, jogador, observador, previa — set/update/resource.add/condition.*/item.*/ability.*, incluindo use/restore/put/order), `diff` (a ficha nativa do jogador envia só o que mudou), `roll` (spec → fórmula pela regra do sistema, com vantagem `2d20kh1`). Servidor: `sheet:ops` (aplica na versão mais nova da ficha do próprio jogador, grava com `rev`, avisa outras janelas e o mestre, rola/anuncia o "usar"), `sheet:roll` (fórmula calculada no servidor, mensagem `as`/`portrait`/`ref`), `sheet:catalog` (só entradas `shared` para jogadores); chat aceita `as` (mestre fala como qualquer ficha; jogador só a dele) e `ref`. Ficha custom: `shared/sheetframe.js` (`bridge(host)` traduz pedidos da ficha para o host; `mount` cria a moldura com token de canal e embute o estado inicial no documento; o SDK `HidroVTT` e a compatibilidade `hidro` v1 rodam dentro dela). Hosts: mesa do mestre (`fjHost` em `table/sheets.js`, grava local e rola como o personagem), jogador (`playerHost` em `game/game.js`, pede ao servidor), prévia (`previewHost` em `table/sheetedit.js`). Documentação: guia simples `docs/FICHAS-CUSTOM.md` e referência `docs/FICHAS-CUSTOM-REFERENCIA.md` → `npm run docs` gera `shared/sheethelp.js` (aba Ajuda e botão Referência completa); `tests/fichas.test.js` confere que todo método citado existe.
  Ficha: `shared/formula.js` (contas sem `eval`, `derive` calcula modificadores/cálculos/perícias e `rollRequest` monta a fórmula do chat), `shared/sheetblocks.js` (desenho e opções de cada bloco), `shared/sheetframe.js` (ficha custom: `card.html` com origem opaca + mensagens `hidroSheet`: `set`, `roll`, `prof`, `entry` (roll/set/remove/add de itens e habilidades), `catalog` (pedido/resposta); `dataFor` monta `hidro.data` com `items`/`abilities` já com `roll`, `icon` e `iconUrl`; `HELP` é a referência mostrada no editor), `shared/sheet.js` (janela da ficha, usada pelas duas mesas; clique rola pelo `onRoll`, que chama `chat.post('/r …')` com modo público ou só mestre), `shared/winbox.js` (caixa flutuante genérica). Mesa do mestre: `table/sheets.js` (painel de atalhos, Jogadores com o seletor de fichas, Fichas, NPCs), `table/catalog.js` (Itens e Habilidades em tabela), `table/charlist.js` (Fichas e NPCs em tabela; arrastar a linha para o mapa cria o token, `application/x-hidro-char`). Token tem `img` (retrato); o servidor libera ao jogador as imagens dos tokens da cena e o retrato/ícones da ficha que ele usa (`_sheetUses`) e `table/sheetedit.js` (editor visual do modelo). Token pode ter `char` (ficha ligada).
- `objects`: imagens soltas por cima do mapa (`asset`, `x`, `y`, `w`, `h`, `rot`, `gmOnly`, `locked`).
- `sounds`: `{ asset, x, y, radius, volume, loop, playing, at }`. `at` marca quando o mestre deu play, para sons sem repetição tocarem de novo.

`frontend/shared/vision.js` faz as contas (polígono de visão por raios, cruzamento com paredes, memória de exploração) e é o mesmo código no servidor e nas mesas, então todos chegam ao mesmo resultado. O servidor:

- recusa movimentos de jogador que atravessem parede, janela ou porta fechada (o mestre passa);
- recebe `door:toggle` de jogadores com token na cena, para portas destrancadas e não secretas; avisa o mestre com o evento `door`;
- manda para o jogador a porta secreta fechada como parede comum, sem objetos `gmOnly` e só os sons que estão tocando;
- libera em `/campaign/asset/:file` só os arquivos de camadas, objetos e sons que o jogador recebeu.

Limitação conhecida: as posições de todos os tokens chegam a todos os jogadores; quem está fora da visão só fica escondido na tela.
Os Ativos aceitam imagens (PNG, JPG, WEBP, GIF) e sons (MP3, OGG, WAV, M4A), até 40 MB.

## Referências a ativos e fichas (0.18.1)

`backend/asset-references.js` levanta referências válidas a ativos em cenas, tokens,
personagens, catálogos e modelos. `storage.deleteAsset` usa esse levantamento para
recusar exclusões enquanto algum desses dados ainda referencia o arquivo, incluindo
o modelo inativo da ficha e o código de cartões de gatilho.

Na autorização HTTP, `_canUseAsset` reúne os arquivos da cena filtrada, os efeitos
que a conexão já recebeu, o retrato e os ícones da ficha atual e as referências do
modelo ativo. O jogador não recebe acesso aos ativos de outras fichas. Referências
de código são literais `hidro.asset('arquivo')`, marcadores `{{img:arquivo}}` ou
comentários `/* hidro-assets: arquivo-1.png, arquivo-2.png */` para nomes dinâmicos;
o servidor não executa código do mestre para descobri-las.

`sheet:update` normaliza a ficha com os campos protegidos mantidos e valida todas
as referências contra o estado anterior à gravação. Um novo ícone enviado pelo
jogador não pode autorizar o próprio arquivo. Se falhar, nenhum campo é salvo.

`sheetframe.buildDoc` injeta uma cópia inicial dos dados e do endereço dos ativos
antes dos scripts do mestre. O JSON escapa `<` para não poder encerrar a tag script.
As atualizações seguintes continuam por mensagens e a moldura mantém origem opaca,
sem `allow-same-origin` e sem acesso ao documento da mesa.
