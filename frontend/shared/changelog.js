// Histórico de atualizações mostrado no menu inicial ("Atualizações do sistema").
// Ao lançar uma versão: suba "version" no package.json e acrescente a entrada no TOPO desta lista.
window.HIDRO_CHANGELOG = [
  {
    version: '0.8.1',
    date: '2026-12-04',
    title: 'Tokens e gatilhos por presença',
    items: [
      'Tokens no mapa: o mestre coloca para jogadores, personagens ou NPCs; cada jogador arrasta o seu',
      'Camada com gatilho aparece para cada jogador só quando o token dele está dentro da área',
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-04',
    title: 'Ferramentas de mapa',
    items: [
      'Nova aba Ferramentas de mapa: Cenas, Ativos, Criar mapa, Luz e fog e Paredes',
      'Camadas de imagem na cena: mover, girar, ampliar, espelhar, opacidade e ordem',
      'Gatilhos de área: uma camada aparece só quando ativada e só numa parte do mapa',
      'Grade com deslocamento, distância por quadrado e prévia enquanto edita',
      'Cena inicial e biblioteca de imagens da campanha',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-04',
    title: 'Chat novo e mesa do jogador',
    items: [
      'Chat com modos público, privado e só mestre, formatação de texto e imagens',
      'Cartão de rolagem novo com acerto crítico e falha crítica',
      'Mesa do jogador com o mesmo visual da mesa do mestre e atalhos próprios',
      'Jogador escolhe personagem e cor numa janelinha ao entrar; a lista mostra Personagem [Jogador]',
      'Mesa pode começar sem cenas; guias podem ser arrastadas',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-04',
    title: 'Mesa do mestre',
    items: [
      'Iniciar campanha abre a mesa do mestre sem abrir para os jogadores; você abre quando quiser',
      'Guias de cenas no topo, mapa com grade, zoom, régua e marcação',
      'Painel de cena, chat com rolagem de dados (/r 1d20+5) e conexão',
      'Barra de atalhos 1 a 0 e lista de jogadores com a cor de cada um',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-03',
    title: 'Menu e Configurações novos',
    items: [
      'Menu inicial com a última campanha acessada em destaque e as recentes',
      'Configurações em página inteira: escala da interface, tela cheia (F11) e tela inicial',
      'Porta e senha padrão da mesa, lista dos seus IPs e troca da pasta das campanhas',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-03',
    title: 'Minhas Campanhas',
    items: [
      'Galeria de cartões com foto, sistema e mesa aberta',
      'Editar campanhas no mesmo editor do Criar; excluir manda para a Lixeira',
      'Iniciar campanha leva direto à mesa do mestre, com botão para convidar jogadores',
      'Campanhas salvas em Documentos\\Hidro VTT\\Campanhas',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-03',
    title: 'Página do jogador mais completa',
    items: [
      'Descrição montada com subtítulos, textos e imagens',
      'Cor própria para cada texto, fonte própria e temas prontos',
      'Alinhamento na prévia: guias, grade, botões de alinhar e posição exata',
      'Escala responsiva: não fica gigante em monitores grandes',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-03',
    title: 'Criar Campanha',
    items: [
      'Editor em abas com prévia ao vivo da página do jogador',
      'Escolha de personagem pelo jogador e tela de carregamento com o d20',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-03',
    title: 'Recomeço fora da Godot',
    items: ['App de PC que hospeda a mesa para os jogadores entrarem pelo navegador (Radmin, Hamachi ou rede local)'],
  },
];
