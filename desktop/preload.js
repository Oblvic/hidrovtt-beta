// Ponte entre a interface e o processo principal.
// As páginas locais (file://) recebem a API completa; páginas de mesa (http) só
// recebem "voltar", para que um host remoto não controle seu PC.
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
let beforeClose = null;
ipcRenderer.on('app:prepare-close', async () => {
  try {
    if (beforeClose) await beforeClose();
    ipcRenderer.send('app:ready-close');
  } catch (error) {
    ipcRenderer.send('app:close-error', String(error.message || error));
  }
});

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('hidro', {
    isDesktop: true,
    beforeClose: (handler) => { if (typeof handler === 'function') beforeClose = handler; },
    worlds: {
      list: call('worlds:list'),
      summary: call('worlds:summary'),
      create: call('worlds:create'),
      get: call('worlds:get'),
      update: call('worlds:update'),
      remove: call('worlds:delete'),
      openFolder: call('worlds:openFolder'),
      openTrash: call('worlds:openTrash'),
      folder: call('worlds:folder'),
      chooseFolder: call('worlds:chooseFolder'),
      resetFolder: call('worlds:resetFolder'),
    },
    host: {
      status: call('host:status'),
      start: call('host:start'),
      stop: call('host:stop'),
      open: call('host:open'),
    },
    net: { addresses: call('net:addresses') },
    table: { load: call('table:load'), save: call('table:save') },
    // fichas, NPCs, itens, habilidades, modelo da ficha e jogadores cadastrados
    comp: { save: call('comp:save'), remove: call('comp:delete'), saveSheet: call('sheet:save'), players: call('players:list'), addPlayer: call('players:add'), removePlayer: call('players:remove') },
    assets: { list: call('assets:list'), add: call('assets:add'), remove: call('assets:delete') },
    // lista Padrão das listas: baixar da Open5e, carregar a pasta do dnd-data, remover uma fonte, acompanhar o progresso
    catalog: {
      sync: call('catalog:sync'), importFolder: call('catalog:importFolder'), remove: call('catalog:remove'), base: call('catalog:base'),
      onProgress: (fn) => { const h = (_e, p) => fn(p); ipcRenderer.on('catalog:progress', h); return () => ipcRenderer.removeListener('catalog:progress', h); },
    },
    config: { get: call('config:get'), set: call('config:set') },
    info: call('app:info'),
    copy: call('clipboard:write'),
    quit: call('app:quit'),
  });
} else {
  contextBridge.exposeInMainWorld('hidro', {
    isDesktop: true,
    backToMenu: () => ipcRenderer.send('nav:menu'),
  });
}
