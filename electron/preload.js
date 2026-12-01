const { contextBridge, ipcRenderer } = require('electron');

function ouvir(canal, callback) {
  const ouvinte = (_evento, ...args) => callback(...args);
  ipcRenderer.on(canal, ouvinte);
  return () => ipcRenderer.removeListener(canal, ouvinte);
}

// ponte mínima entre a interface e o processo principal.
// A Casa, o assistente e a Música passam por aqui: a interface nunca vê tokens, portas nem caminhos.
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
    configuracoes: (secao) => ipcRenderer.send('config:abrir', secao),
    notificar: (titulo, corpo) => ipcRenderer.send('notificar', titulo, corpo),
    loginGoogle: (url) => ipcRenderer.invoke('auth:google', url),
  },
  todoist: {
    situacao: () => ipcRenderer.invoke('todoist:situacao'),
    salvarToken: (token) => ipcRenderer.invoke('todoist:salvar-token', token),
    desconectar: () => ipcRenderer.invoke('todoist:desconectar'),
    hoje: () => ipcRenderer.invoke('todoist:hoje'),
    tarefas: () => ipcRenderer.invoke('todoist:tarefas'),
    adicionar: (texto, quando) => ipcRenderer.invoke('todoist:adicionar', texto, quando),
    concluir: (id) => ipcRenderer.invoke('todoist:concluir', id),
    abrirApp: (tela) => ipcRenderer.invoke('todoist:abrir-app', tela),
    reabrir: (id) => ipcRenderer.invoke('todoist:reabrir', id),
  },
  casa: {
    status: () => ipcRenderer.invoke('casa:status'),
    reconectar: () => ipcRenderer.invoke('casa:reconectar'),
    dispositivos: () => ipcRenderer.invoke('casa:dispositivos'),
    acao: (id, acao) => ipcRenderer.invoke('casa:acao', id, acao),
    ir: (id, comando) => ipcRenderer.invoke('casa:ir', id, comando),
    temperatura: (id, graus) => ipcRenderer.invoke('casa:temperatura', id, graus),
    aoMudarStatus: (callback) => ouvir('casa:status', callback),
  },
  // Sistema: a interface só manda ids da lista liberada; caminhos e URLs ficam no processo principal
  sistema: {
    lista: () => ipcRenderer.invoke('sistema:lista'),
    icones: () => ipcRenderer.invoke('sistema:icones'),
    aoMudarIcone: (callback) => ouvir('sistema:icone', callback),
    aoMudarLista: (callback) => ouvir('sistema:mudou', callback),
    abrirSite: (id) => ipcRenderer.invoke('sistema:abrir-site', id),
    abrirApp: (id) => ipcRenderer.invoke('sistema:abrir-app', id),
    pesquisar: (onde, termo) => ipcRenderer.invoke('sistema:pesquisar', onde, termo),
    bloquear: () => ipcRenderer.invoke('sistema:bloquear'),
    print: () => ipcRenderer.invoke('sistema:print'),
    volume: () => ipcRenderer.invoke('sistema:volume'),
    mudarVolume: (pedido) => ipcRenderer.invoke('sistema:mudar-volume', pedido),
  },
  preferencias: {
    todas: () => ipcRenderer.invoke('preferencias:todas'),
    definir: (chave, valor) => ipcRenderer.invoke('preferencias:definir', chave, valor),
    aoMudar: (callback) => ouvir('preferencias:mudou', callback),
  },
  // só a janela de Configurações usa
  config: {
    estado: () => ipcRenderer.invoke('config:estado'),
    iniciarComWindows: (ligado) => ipcRenderer.invoke('config:iniciar-com-windows', ligado),
    abrirPasta: () => ipcRenderer.invoke('config:abrir-pasta'),
    abrirGithub: () => ipcRenderer.invoke('config:abrir-github'),
    reiniciarServidores: () => ipcRenderer.invoke('config:reiniciar-servidores'),
    sistemaLista: () => ipcRenderer.invoke('config:sistema-lista'),
    sistemaSalvar: (lista) => ipcRenderer.invoke('config:sistema-salvar', lista),
    programas: () => ipcRenderer.invoke('config:programas'),
    escolherExe: () => ipcRenderer.invoke('config:escolher-exe'),
    iconePrevia: (tipo, item) => ipcRenderer.invoke('config:icone-previa', tipo, item),
    musicaPerfil: () => ipcRenderer.invoke('config:musica-perfil'),
    aoMudarSecao: (callback) => ouvir('config:secao', callback),
  },
  assistente: {
    status: () => ipcRenderer.invoke('assistente:status'),
    reconectar: () => ipcRenderer.invoke('assistente:reconectar'),
    aoMudarStatus: (callback) => ouvir('assistente:status', callback),
    // voz
    voz: () => ipcRenderer.invoke('assistente:voz'),
    microfones: () => ipcRenderer.invoke('assistente:microfones'),
    configurar: (pedido) => ipcRenderer.invoke('assistente:configurar', pedido),
    salvarChave: (chave) => ipcRenderer.invoke('assistente:salvar-chave', chave),
    ativar: (continuacao) => ipcRenderer.invoke('assistente:ativar', continuacao),
    catalogo: (catalogo, contexto) => ipcRenderer.invoke('assistente:catalogo', catalogo, contexto),
    entender: (texto) => ipcRenderer.invoke('assistente:entender', texto),
    falar: (texto) => ipcRenderer.invoke('assistente:falar', texto),
    falando: (ativo) => ipcRenderer.invoke('assistente:falando', ativo),
    pedido: (texto) => ipcRenderer.invoke('assistente:pedido', texto),
    responder: (dados) => ipcRenderer.invoke('assistente:responder', dados),
    memoria: () => ipcRenderer.invoke('assistente:memoria'),
    ativacoes: () => ipcRenderer.invoke('assistente:ativacoes'),
    clima: (cidade) => ipcRenderer.invoke('assistente:clima', cidade),
    marcarAtivacao: (id, falso) => ipcRenderer.invoke('assistente:marcar-ativacao', id, falso),
    esquecer: (id) => ipcRenderer.invoke('assistente:esquecer', id),
    aoEvento: (callback) => ouvir('assistente:evento', callback),
  },
  // Música: os tokens do Spotify nunca chegam aqui
  musica: {
    letra: (faixa) => ipcRenderer.invoke('musica:letra', faixa),
    situacao: () => ipcRenderer.invoke('musica:situacao'),
    salvarClientId: (id) => ipcRenderer.invoke('musica:salvar-client-id', id),
    conectar: () => ipcRenderer.invoke('musica:conectar'),
    desconectar: () => ipcRenderer.invoke('musica:desconectar'),
    estado: () => ipcRenderer.invoke('musica:estado'),
    tocar: (pedido) => ipcRenderer.invoke('musica:tocar', pedido),
    continuar: () => ipcRenderer.invoke('musica:continuar'),
    pausar: () => ipcRenderer.invoke('musica:pausar'),
    proxima: () => ipcRenderer.invoke('musica:proxima'),
    anterior: () => ipcRenderer.invoke('musica:anterior'),
    volume: (nivel) => ipcRenderer.invoke('musica:volume', nivel),
    posicao: (ms) => ipcRenderer.invoke('musica:posicao', ms),
    fila: () => ipcRenderer.invoke('musica:fila'),
    biblioteca: () => ipcRenderer.invoke('musica:biblioteca'),
    aoMudarBiblioteca: (callback) => ouvir('musica:biblioteca', callback),
    abrirItem: (tipo, id) => ipcRenderer.invoke('musica:abrir-item', tipo, id),
    tocarItem: (pedido) => ipcRenderer.invoke('musica:tocar-item', pedido),
    buscas: () => ipcRenderer.invoke('musica:buscas'),
    removerBusca: (termo) => ipcRenderer.invoke('musica:remover-busca', termo),
    limparBuscas: () => ipcRenderer.invoke('musica:limpar-buscas'),
    tocadasRecentemente: () => ipcRenderer.invoke('musica:tocadas-recentemente'),
    tocarUri: (uri, album) => ipcRenderer.invoke('musica:tocar-uri', uri, album),
    corDaCapa: (url) => ipcRenderer.invoke('musica:cor-da-capa', url),
  },
});
