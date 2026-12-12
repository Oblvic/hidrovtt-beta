// Roda o servidor sem o app de PC, para hospedar num VPS/site.
// Uso: npm run server -- --world=minha-campanha --port=30000 --password=segredo --data=C:\caminho\Campanhas
// Sem --data, usa a pasta bd/worlds do projeto.
const { HostServer } = require('./server');
const storage = require('./storage');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, '').split('=');
    return [k, v.join('=') || true];
  })
);

if (args.data && args.data !== true) storage.setDataDir(require('path').resolve(args.data));

let worldId = args.world;
if (!worldId) {
  const worlds = storage.listWorlds();
  worldId = worlds.length ? worlds[0].id : storage.createWorld({ name: 'Mundo Padrão' }).id;
}

const server = new HostServer();
server
  .start({ port: args.port || process.env.PORT || 30000, worldId, password: args.password || '', gmKey: args['gm-key'] })
  .then((s) => {
    console.log(`Hidro VTT rodando o mundo "${s.world.name}" na porta ${s.port}`);
    for (const a of s.addresses) console.log(`  ${a.kind.padEnd(11)} http://${a.ip}:${s.port}`);
  })
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });

process.on('SIGINT', () => server.stop().then(() => process.exit(0)));
