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
