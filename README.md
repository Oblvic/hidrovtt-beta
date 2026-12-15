# Hidro Virtual Tabletop

Virtual tabletop de RPG. App de PC que hospeda a mesa para os jogadores entrarem pelo navegador.

## Rodar

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
npm install
npm start          # abre o app (menu inicial)
```

Só o servidor, para hospedar num VPS/site:

```bash
npm run server -- --world=<id-da-campanha> --port=30000 --password=opcional
```

## Jogando com amigos

1. Todos entram na mesma rede do Radmin VPN ou Hamachi.
2. O mestre cria a campanha em **Criar Campanha**, escolhe ela em **Minhas Campanhas** e clica em **Iniciar campanha**.
   O app abre a mesa do mestre; o botão **Convidar jogadores** mostra os endereços.
3. O mestre copia o endereço (ex.: `26.14.200.3:30000`) e manda para os jogadores.
4. Os jogadores abrem esse endereço no navegador.

Na primeira vez, o Windows pode perguntar se libera o acesso à rede: marque **Redes privadas** e permita.

As campanhas ficam em **Documentos\Hidro VTT\Campanhas** (dá para abrir pelo botão em Minhas Campanhas).

Veja `docs/ARQUITETURA.md` para a estrutura do projeto.

## Confiabilidade e acesso (0.8.2)

- Cada jogador recebe uma identidade e uma credencial guardada no navegador. Para voltar com o mesmo nome, use o mesmo navegador e perfil. A senha da mesa continua sendo exigida. Quem perdeu a credencial pode entrar com outro nome.
- Tokens ainda não têm tela própria: o botão **DEMO** (temporário, na coluna da esquerda) coloca um token de teste. Botão direito no token configura nome, dono, visão e alcance.
- A chave de mestre é entregue somente à mesa local do aplicativo. Uma conexão de localhost, por si só, entra como jogador. No standalone, integrações que precisem do papel de mestre podem passar `--gm-key=<chave-com-pelo-menos-32-caracteres>` e enviar essa chave no evento de entrada; a interface completa de edição continua no aplicativo.
- Movimentos e cenas são gravados pelo servidor; as gravações JSON usam arquivo temporário e substituição atômica. Inclua **toda a pasta da campanha**, inclusive `players.json`, nos backups.
- Imagens de mapa exigem uma sessão ativa e permissão para a camada. As mídias da página de entrada (capa, descrição, fundo e fonte) continuam públicas para montar essa página. Uma imagem já recebida por alguém não pode ser revogada do computador dessa pessoa.

## Paredes, portas e névoa (0.9)

- **Ferramentas de mapa → Paredes**: desenhe paredes arrastando no mapa. Além da parede comum, há a **translúcida** (dá para ver através, mas não passar) e a **temporária** (bloqueia até algum token enxergá-la pela primeira vez; aí some de vez, e para os jogadores parece parede comum até lá; o mestre pode **Restaurar**). As pontas encaixam na grade e nas paredes vizinhas (`Shift` = livre). **Editar** seleciona, move e apaga (`Del`).
- **Porta e janela** ocupam um quadrado da grade: escolha **Porta** ou **Janela** e clique no quadrado. A porta atravessa o quadrado pelo meio, alinhada com as paredes em volta (`R` gira); a parede que estava dentro do quadrado some e as paredes de fora se ligam nas pontas dela. Apagar a porta/janela devolve a parede que estava ali. Para **girar**, selecione a porta/janela (Paredes → Editar, clicando nela, ou na lista de portas): um toque em `R` gira 45° (passando pelas diagonais) e segurar `R` gira devagar, sem parar, até soltar. O mesmo vale para a prévia antes de colocar. O botão **Girar** abre o ângulo exato (0 a 360°), os atalhos 0/45/90/…/315/360° e `[` `]` de 15 em 15°. O arco no editor mostra de que lado fica a dobradiça.
- **Movimento**: paredes, janelas e portas fechadas barram os tokens. Passar na diagonal pela ponta solta de uma parede é permitido; entrar pelo canto de uma sala, não. Arrastar o token contra a parede nunca revela o outro lado.
- **Portas**: clique no ícone para abrir/fechar. Fechada, funciona como parede. Trancada, só o mestre abre; secreta, os jogadores a veem como parede comum. Jogadores com token na cena abrem as portas destrancadas.
- **Luz e fog**: liga a névoa de guerra da cena e escolhe a iluminação: **Por alcance** (cada token enxerga até o seu limite fixo) ou **Dinâmica** (enxerga tudo o que está em linha de visão, até as paredes). Cada jogador enxerga pelos próprios tokens com visão (quem não tem token vê o que o grupo vê); o que já foi visto fica escurecido. Dá para revelar/esconder áreas e conferir com **Ver como jogador**. O mestre atravessa paredes segurando `Ctrl`.
- **Período e luz** (em Luz e fog): **Dia** (cores normais, vale o modo escolhido), **Entardecer** (cinza parcial, alcance obrigatório de 6 quadrados ao redor) e **Noite** (mapa todo em cinza, alcance obrigatório de 1 quadrado ao redor; os dois números são ajustáveis). No escuro, cada token vê o maior entre o alcance base e a **visão no escuro** dele, e também toda área iluminada que estiver em linha de visão. **Pontos de luz** prontos (vela, tocha, lanterna, fogueira, luz mágica) são colocados com um clique, devolvem a cor ao mapa cinza, tremulam ou pulsam e são barrados pelas paredes. Tokens podem carregar luz (botão direito → Carrega luz). A **Personalizada** e o editor de cada luz da lista ajustam cor, raios, intensidade e animação: **tremular**, **pulsar** (velocidade e força) ou **piscar** (intervalo entre piscadas, quanto apaga e duração da piscada). A animação é só visual; a área revelada não pisca.
- **Áreas de gatilho** (Ativos → Interativos): **+ Nova área** e arraste no mapa. Escolha o **tipo** (passar por cima com o token, clique, os dois, ou sair), **quem ativa** (tokens de jogadores ou qualquer token), **quantas vezes** (uma vez, uma por jogador, sempre), **quem vê** o resultado (quem ativou ou todos) e se a área fica **visível** para os jogadores (ícone e rótulo) ou escondida. **Ações**, em ordem: abrir/fechar porta, tocar/parar som da cena, efeito sonoro, acender/apagar luz, mostrar imagem, **cartão HTML/CSS/JavaScript** escrito pelo mestre do zero (trecho ou página completa; largura e altura ajustáveis, altura vazia = automática; pré-visualização; `{{img:arquivo.png}}` põe imagens dos Ativos; no script, `hidro.close()`, `hidro.asset('arquivo.png')` e `hidro.info` com `viewer`, `gm` e `trigger`. Liberdade total dentro do cartão: bibliotecas de qualquer endereço, fetch, workers, iframes, modais, tela cheia, localStorage guardado por cartão; ele só não alcança a página da mesa em volta), mensagem no chat, revelar a área na névoa e teletransportar o token. **Testar** mostra o resultado sem mudar a cena; **Rearmar** deixa disparar de novo. Com a mesa fechada, o token DEMO também dispara as áreas.
- **Ativos**: objetos PNG para pôr na mesa, sons (MP3, OGG, WAV, M4A) com raio de alcance e as portas. As imagens de mapa continuam em **Cenas → Camadas**.

## Fichas e Jogadores (0.19)

Ícone de pessoas na barra da direita (mesa do mestre). O painel é só um atalho: **cada item abre numa caixa própria**, que você arrasta, redimensiona e deixa aberta enquanto joga.

- **Jogadores**: **cadastre** o nome de cada jogador antes da sessão (quem entrar na mesa com esse nome fica com a conta; depois ninguém mais usa o nome). Quem entra sozinho também aparece aqui. Embaixo de cada jogador, **Fichas liberadas** abre uma lista (com busca) separada em *Fichas de jogador* e *NPCs*: marque as que ele pode escolher no login. Funciona com a mesa fechada. Tirar a ficha de quem joga com ela volta o jogador para espectador.
- **Fichas** e **NPCs**: abrem numa tabela com o **retrato** de cada ficha (e classe, nível, CA, vida e jogadores liberados). Ordene pelo cabeçalho e busque; a linha escolhida mostra um resumo ao lado (trocar retrato, abrir ficha, colocar token, duplicar, virar NPC/ficha de jogador, apagar). Duplo clique ou Enter abre a ficha. **Arraste uma linha para o mapa** e o token aparece onde você soltar, com o retrato como imagem; tokens ligados à ficha acompanham retrato, nome e cor. A ficha abre numa janela solta com as abas **Ficha**, **Itens**, **Habilidades**, **Notas** e **Mestre**. Retratos e ícones podem vir das imagens da campanha ou ser **enviados do computador** no próprio seletor.
- **A ficha é automática**: clicar num atributo, perícia ou teste de resistência **rola os dados no chat**, já somando o modificador e a proficiência (Shift = só para o mestre). Clicar na bolinha da perícia alterna *sem / proficiente / especialista*. Bolinhas de recursos (fome, tochas…) e barras (PV) mudam com um clique.
- **Modelo da ficha** (último atalho do painel, ou ⋯ da ficha) tem dois modos, nas abas do topo, e o seletor **As fichas da campanha usam: Padrão / Custom** escolhe qual vale. **Ficha padrão** é o editor visual de blocos: à esquerda a folha de verdade com uma ficha de exemplo; **arraste** os blocos, use as **alças** para o tamanho (grade de 10 px, Alt solta), Delete apaga, Ctrl+D duplica, Ctrl+Z desfaz. **+ Bloco** adiciona: nome e descrição, retrato, atributos (todos ou um), perícias, testes de resistência, recurso (barra, bolinhas ou número), valor (campo, cálculo, atributo…), campo de texto, itens, habilidades, anotações, texto solto, caixa decorativa, **botão de rolagem** e imagem. Abas do lado: **Bloco**, **Dados** (atributos, perícias, recursos, campos e cálculos, que valem também para a ficha custom), **Regras** (os dados de cada rolagem) e **Aparência**. Ctrl+S salva.
- **Regras de rolagem**: o mestre decide. Cada regra é uma fórmula do chat com `{contas}`, por exemplo teste `1d20+{mod}`, perícia `1d20+{mod+prof*lv}` (`lv` 0/1/2 = sem/proficiente/especialista). Valem atributos (`for`, `mod_for`), campos numéricos (`nivel`), recursos (`pv`, `pv_max`), cálculos próprios (`prof`, definido por você como `2+floor((max(nivel,1)-1)/4)`), `skill_chave` e `save_atributo`. Também dá para sobrescrever a fórmula de um atributo, de uma perícia ou de um botão.
- **Ficha custom (HTML, CSS e JavaScript)**: a ficha é só a aparência; dados, regras, gravação, permissões e rolagens continuam do HidroVTT, pela API v2 `HidroVTT.conectar` (consultar com `vtt.entrada`, editar/rolar/usar com `vtt.saida`, eventos com `vtt.on`) ou por atributos no HTML (`data-vtt-bind`, `data-vtt-roll`, `data-vtt-each`…). Editor com HTML/CSS/JS, prévia ao vivo com personagem de demonstração (vista como mestre, jogador ou observador; nada é gravado), console, dados recebidos, esquema do sistema e 4 exemplos (clássica, terminal retrô, minimalista, só JavaScript). **Guia simples: [docs/FICHAS-CUSTOM.md](docs/FICHAS-CUSTOM.md)** (a aba Ajuda) e **referência completa: [docs/FICHAS-CUSTOM-REFERENCIA.md](docs/FICHAS-CUSTOM-REFERENCIA.md)** (botão "Referência completa" na Ajuda). Depois de editar, rode `npm run docs`. A API v1 (`hidro`, `data-bind`…) continua funcionando.
- **Itens e habilidades com regra**: itens podem ter cargas (usar gasta uma) ou ser consumíveis (usar gasta uma unidade); habilidades podem ter usos por descanso, recarga e custo de recurso (ex.: 2 de PM). O botão **Usar** da ficha (nativa ou custom) aplica a regra e rola em nome do personagem. No catálogo, **Jogadores podem ver e pegar** decide o que aparece para os jogadores.
- **Itens** e **Habilidades**: catálogo da campanha numa página grande em forma de **tabela** (ícone, nome, categoria, dados, atributo, modificador, alcance, peso e preço ou custo, efeito). Clique no cabeçalho para ordenar; busque e filtre por categoria; a linha escolhida abre os detalhes ao lado para editar (ícone entre 32 próprios ou uma imagem da campanha, descrição…). Delete apaga, setas navegam. **Arraste** uma linha para uma ficha aberta: a ficha recebe uma cópia ajustável; o mesmo item de novo soma na quantidade. Na ficha, item ou habilidade com **dados** ganha um botão que rola no chat: dados + modificador do atributo + bônus (ex.: `1d8` + FOR + 1).
- **Jogador**: botão **Minha ficha** na direita. Ele edita a ficha que está usando (menos as notas do mestre, quem pode escolher e o retrato); o mestre vê na hora, e o que o mestre muda aparece para ele.
- O modelo anterior (0.14, sem folha de blocos) é trocado pelo modelo padrão; os dados já preenchidos nas fichas continuam guardados.

## Ferramentas da barra esquerda (0.13)

- **Seleção**: Selecionar e mover o mapa. **Desfazer (Ctrl+Z)** e **Refazer (Ctrl+Y / Ctrl+Shift+Z)** pelo teclado. O desfazer vale para as edições do mestre em cada cena (paredes, portas, objetos, luzes, sons, gatilhos, camadas, moldes, desenhos, configurações); não mexe na posição dos tokens nem no que os jogadores fizeram. Cada clique ou comando é um passo.
- **Seleção** (Selecionar): clique num objeto, desenho ou molde para selecionar (e arrastar); **Delete** apaga o que estiver selecionado. Arraste no vazio para pegar vários (objetos, paredes, portas e janelas, desenhos, moldes, luzes, sons). Shift soma ou tira; arrastar a seleção move tudo (encaixa de meio em meio quadrado, Shift livre); setas movem (Shift = 1 px). **Ctrl+C / Ctrl+X / Ctrl+V** (cola onde está o mouse, até em outra cena), **Ctrl+D** duplica, **Delete** apaga, **Ctrl+A** seleciona tudo, Esc desfaz a seleção. A barrinha embaixo mostra o que está selecionado e deixa tirar um tipo.
- **Medição**: **régua** (traço contínuo com uma bolinha na ponta, que segue o mouse; começa no centro do quadrado clicado; **Ctrl marca o trecho** e começa outro dali, mostrando cada trecho e o total; depois de marcar, a régua segue o mouse mesmo soltando o botão, até um clique, e Esc cancela) e **moldes de área**: círculo, cone, linha e quadrado, com a cor escolhida. Arraste a partir da origem; os quadrados atingidos ficam marcados e o tamanho aparece em quadrados e na unidade da cena. Botão direito num molde apaga.
- **Anotação**: **marcar** (ping) e **desenhar**: traço livre, linha, retângulo, elipse e texto, com cor, espessura, preenchimento e, para o mestre, "só o mestre vê". Botão direito num desenho apaga.
- Jogadores também usam régua, moldes e desenhos; cada um apaga só os seus, e o mestre apaga qualquer um.

Execute `npm test` para verificar permissões, mensagens privadas, reconexão, persistência, imagens, paredes, portas, sons e entradas inválidas. Os testes usam campanhas temporárias, sem alterar suas campanhas.

## Imagens das fichas e permissões (0.18.1)

- O jogador pode manter os ícones que o mestre já colocou na ficha e usar imagens às quais já tem acesso. Apontar um item ou habilidade para uma imagem secreta não libera esse arquivo; a atualização é recusada antes de gravar qualquer campo.
- Blocos de imagem da ficha padrão e chamadas literais como `hidro.asset('brasao.png')` no HTML/CSS/JavaScript da ficha custom liberam os arquivos referenciados pelo mestre para quem está usando a ficha. Só o modo de ficha ativo concede esse acesso.
- Para nomes montados em código, declare os arquivos em um comentário do modelo: `/* hidro-assets: brasao-1.png, brasao-2.png */`. Isso autoriza somente os nomes listados, sem abrir a biblioteca inteira. Cartões de gatilho também reconhecem essas referências, somente para seus destinatários.
- Dados da ficha e endereços dos ativos ficam disponíveis antes dos scripts customizados, inclusive scripts no HTML.
- A exclusão de ativos verifica cenas, tokens, retratos, ícones de fichas e do catálogo, cartões e os dois modelos de ficha. Remova a referência indicada na mensagem antes de excluir o arquivo; o modelo inativo também é preservado para poder voltar a usá-lo.
