const { contextBridge, ipcRenderer } = require('electron');

function ouvir(canal, callback) {
  const ouvinte = (_evento, ...args) => callback(...args);
  ipcRenderer.on(canal, ouvinte);
  return () => ipcRenderer.removeListener(canal, ouvinte);
}

// ponte mínima entre a interface e o processo principal.
// A Casa passa por aqui: a interface nunca vê o token nem a porta do servidor.
contextBridge.exposeInMainWorld('nexo', {
  janela: {
    abrir: (modulo) => ipcRenderer.send('janela:abrir', modulo),
    recolher: () => ipcRenderer.send('janela:recolher'),
    alternar: (modulo) => ipcRenderer.send('janela:alternar', modulo),
    menu: () => ipcRenderer.send('janela:menu'),
    // área da pílula (DIP, relativa à janela): o processo principal decide quando ela é clicável
    areaBarra: (area) => ipcRenderer.send('janela:area-barra', area),
    estado: () => ipcRenderer.invoke('janela:estado'),
    aoMudar: (callback) => ouvir('janela:estado', callback),
  },
  app: {
    sair: () => ipcRenderer.send('app:sair'),
    abrirWebFoco: () => ipcRenderer.send('app:abrir-web-foco'),
    notificar: (titulo, corpo) => ipcRenderer.send('notificar', titulo, corpo),
    loginGoogle: (url) => ipcRenderer.invoke('auth:google', url),
  },
  casa: {
    status: () => ipcRenderer.invoke('casa:status'),
    reconectar: () => ipcRenderer.invoke('casa:reconectar'),
    dispositivos: () => ipcRenderer.invoke('casa:dispositivos'),
    acao: (id, acao) => ipcRenderer.invoke('casa:acao', id, acao),
    ir: (id, comando) => ipcRenderer.invoke('casa:ir', id, comando),
    aoMudarStatus: (callback) => ouvir('casa:status', callback),
  },
});
