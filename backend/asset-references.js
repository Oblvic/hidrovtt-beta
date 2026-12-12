// Referências a ativos: o mesmo levantamento protege exclusões e autoriza imagens
// do modelo escrito pelo mestre. Dados enviados pelo jogador não concedem acesso.
const ASSET = '[a-z0-9][a-z0-9-]{0,80}\\.(?:png|jpg|webp|gif|mp3|ogg|wav|m4a)';
const ASSET_NAME = new RegExp(`^${ASSET}$`);
const isAssetName = (file) => typeof file === 'string' && ASSET_NAME.test(file);
const add = (set, file) => { if (isAssetName(file)) set.add(file); };

function codeAssets(...sources) {
  const files = new Set();
  for (const source of sources) {
    const text = String(source || '');
    // Referências literais do mestre, sem executar o código para descobrir arquivos.
    for (const match of text.matchAll(new RegExp('\\bhidro\\s*\\.\\s*asset\\s*\\(\\s*([\'"`])(' + ASSET + ')\\1\\s*\\)', 'g'))) add(files, match[2]);
    for (const match of text.matchAll(new RegExp('\\{\\{\\s*img:(' + ASSET + ')\\s*\\}\\}', 'g'))) add(files, match[1]);
    // Nomes montados em JavaScript podem ser declarados num comentário:
    // /* hidro-assets: brasao-1.png, brasao-2.png */
    const comments = text.match(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|\/\/[^\r\n]*/g) || [];
    for (const comment of comments) {
      const declaration = /\bhidro-assets\s*:([\s\S]*)/.exec(comment);
      if (declaration) for (const file of declaration[1].split(/[\s,;]+/)) add(files, file);
    }
  }
  return files;
}

function sheetAssets(sheet, { activeOnly = false } = {}) {
  const files = new Set();
  const custom = (sheet && sheet.custom) || {};
  if (!activeOnly || !custom.on) {
    for (const block of (sheet && sheet.layout && sheet.layout.blocks) || []) {
      if (block.type === 'image') add(files, block.p && block.p.file);
    }
  }
  if (!activeOnly || custom.on) for (const file of codeAssets(custom.html, custom.css, custom.js)) files.add(file);
  return files;
}

function characterAssets(character) {
  const files = new Set();
  if (!character) return files;
  add(files, character.portrait);
  for (const entry of [...(character.items || []), ...(character.abilities || [])]) {
    if (typeof entry.icon === 'string' && entry.icon.startsWith('img:')) add(files, entry.icon.slice(4));
  }
  return files;
}

function assetUsers(world, file) {
  const users = new Set();
  for (const scene of world.scenes || []) {
    const direct = [...(scene.layers || []), ...(scene.objects || []), ...(scene.sounds || [])].some((x) => x.asset === file);
    const token = (scene.tokens || []).some((x) => x.img === file);
    const trigger = (scene.triggers || []).some((t) => (t.actions || []).some((a) => a.asset === file || codeAssets(a.html, a.css, a.js).has(file)));
    if (direct || token || trigger) users.add(`Cena: ${scene.name}`);
  }
  for (const character of world.characters || []) {
    if (characterAssets(character).has(file)) users.add(`Ficha: ${character.name}`);
  }
  for (const [key, label] of [['items', 'Item'], ['abilities', 'Habilidade']]) {
    for (const entry of world[key] || []) if (entry.icon === `img:${file}`) users.add(`${label}: ${entry.name}`);
  }
  if (sheetAssets(world.sheet).has(file)) users.add('Modelo da ficha');
  return [...users];
}

module.exports = { isAssetName, codeAssets, sheetAssets, characterAssets, assetUsers };
