// Descobre os IPs desta máquina e identifica de onde vem cada um
// (Radmin VPN usa 26.x.x.x, Hamachi usa 25.x.x.x).
const os = require('os');

function classify(ip) {
  if (ip.startsWith('26.')) return 'Radmin VPN';
  if (ip.startsWith('25.')) return 'Hamachi';
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) return 'Rede local';
  return 'Outro';
}

function listAddresses() {
  const result = [];
  for (const [iface, entries] of Object.entries(os.networkInterfaces())) {
    for (const e of entries || []) {
      if (e.family !== 'IPv4' && e.family !== 4) continue;
      if (e.internal) continue;
      result.push({ ip: e.address, iface, kind: classify(e.address) });
    }
  }
  // VPNs primeiro, que é o que o mestre normalmente vai mandar pros jogadores
  const order = { 'Radmin VPN': 0, Hamachi: 1, 'Rede local': 2, Outro: 3 };
  result.sort((a, b) => order[a.kind] - order[b.kind]);
  return result;
}

module.exports = { listAddresses };
