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
  game/      A mesa (servida pelo backend para todos os jogadores)
```

## Fluxo

1. `desktop/main.js` abre `frontend/menu/index.html`.
2. O menu fala com o processo principal só via `window.hidro` (preload). Nada de Node na interface.
3. **Minhas Campanhas → Hostear** → `HostServer.start()` escuta em `0.0.0.0:<porta>` e lista os IPs com o tipo de rede.
4. **Abrir a mesa** → a janela navega para `http://localhost:<porta>`; o primeiro conectado do próprio PC vira **Mestre**.
5. Jogadores entram pelo navegador no endereço que o mestre mandar.
6. Páginas `http://` recebem do preload apenas `backToMenu()`, então um host remoto não consegue controlar o PC de quem entra.

## Próximos passos sugeridos

- Cenas com mapa (canvas, PixiJS), grade e tokens arrastáveis sincronizados
- Contas de usuário por mundo (mestre/jogador com senha), no lugar do "primeiro do localhost é mestre"
- Upload de imagens para `bd/worlds/<id>/uploads`
- Fichas e rolagem de dados no chat
- Migrar `storage.js` para SQLite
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

O jogador não digita nome: escolhe um personagem criado pelo mestre (ou Espectador) num botão
que abre a lista. Um personagem só pode estar com um jogador por vez.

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
- `frontend/shared/map.js`: mapa (grade, zoom, arrastar, régua, marcação), usado pelo mestre e pelos jogadores.
- `frontend/shared/dice.js`: rolagem `/r 2d6+3`, usada pelo servidor e pela mesa fechada.
- Jogadores escolhem a cor na entrada; o servidor guarda e mostra a bolinha de cada um.
