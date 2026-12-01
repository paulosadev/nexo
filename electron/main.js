const {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  screen,
  Tray,
  Menu,
  nativeImage,
  net,
  protocol,
  Notification,
  safeStorage,
  shell,
} = require('electron');
const fs = require('fs');
const path = require('path');
const { ServidorPython } = require('./servidor-python');
const { loginGoogle } = require('./login-google');
const { Sistema } = require('./sistema');
const { ID } = require('./sistema-lista');
const { Musica } = require('./musica');
const { Preferencias } = require('./preferencias');
const { Icones } = require('./icones');
const { registrarConfiguracoes } = require('./configuracoes');
const { Todoist } = require('./todoist');
const { Letras } = require('./letras');
const { EventosAssistente } = require('./assistente-eventos');

// A janela tem SEMPRE o tamanho do maior painel e fica colada no topo (y da
// área útil do monitor principal), centralizada. Recolhida, só a barra recebe
// o mouse; o resto é transparente e deixa o clique passar. Não há setBounds na
// troca recolhida/aberta: sem flicker e sem o bug de janela que "cresce" em
// escala de tela diferente de 100% (o Electron já trabalha em DIP).
// aberto, o painel cresce na horizontal (largo e baixo, como um notch expandido)
// folga em volta do painel aberto (796 × 378) para a sombra não ser cortada na borda
// da janela transparente (cortada, ela vira uma linha reta visível em fundo claro)
const JANELA = { largura: 880, altura: 440 };
const ALTURA_MINIMA = 300;
const URL_WEB_FOCO = 'https://focoaprova.vercel.app';
const ATALHO_CONFIG = 'CommandOrControl+Shift+,'; // abre as Configurações
const MODULOS = ['inicio', 'foco', 'casa', 'musica', 'sistema']; // ids válidos vindos da interface
const ICONE = path.join(__dirname, '..', 'build', 'icon.png');
const ICONE_TRAY = path.join(__dirname, '..', 'build', 'tray.png');

let janela = null;
let tray = null;
let expandida = false;
let moduloAtivo = 'foco';
let barraVisivel = true;
let mouseSobreBarra = false;
let recolhidaPorBlurEm = 0;

// só em dev, para testar com o Nexo instalado aberto: outra pasta de sessão (sem
// brigar pelo single-instance lock) e outras portas para os servidores Python
const PORTA_DEV = (nome) => (!app.isPackaged && Number(process.env[nome])) || undefined;
if (!app.isPackaged && process.env.NEXO_USER_DATA) app.setPath('userData', process.env.NEXO_USER_DATA);

if (!app.requestSingleInstanceLock()) app.exit(0);

// nexo-voz://falar?texto=...: a fala da Thalita chega em streaming (toca no primeiro
// pedaço). O processo principal busca no assistente com o token; a interface não o vê.
protocol.registerSchemesAsPrivileged([
  { scheme: 'nexo-voz', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } },
]);

// toast do Windows só aparece se o AppUserModelId bater com o atalho do menu Iniciar
app.setAppUserModelId(app.isPackaged ? 'com.nexo.desktop' : process.execPath);

// ------------------------------------------------------------------ Casa
const PASTA_NEXO = path.join(app.getPath('appData'), 'Nexo');
const pastaRecursos = (nome) => (app.isPackaged ? path.join(process.resourcesPath, nome) : path.join(__dirname, '..', nome));

// %APPDATA%\Nexo\casa: devices.json, token e cache de IPs, fora do repositório
const casa = new ServidorPython({
  perfil: 'casa',
  porta: PORTA_DEV('NEXO_CASA_PORTA'),
  pastaServidor: pastaRecursos('casa-server'),
  pastaDados: path.join(PASTA_NEXO, 'casa'),
});
casa.on('status', (status) => enviar('casa:status', status));

// %APPDATA%\Nexo\assistente: processo à parte; se cair, Casa e Foco seguem
const assistente = new ServidorPython({
  perfil: 'assistente',
  dev: !app.isPackaged,
  porta: PORTA_DEV('NEXO_ASSISTENTE_PORTA'),
  pastaServidor: pastaRecursos('assistente-server'),
  pastaDados: path.join(PASTA_NEXO, 'assistente'),
});
assistente.on('status', (status) => enviar('assistente:status', status));

// ---- voz: eventos do assistente (estado, "ativado", texto, erro) para as janelas
const eventosVoz = new EventosAssistente({
  servidor: assistente,
  aoEvento: (ev) => {
    enviarTodos('assistente:evento', ev);
  },
});
const reqVoz = (metodo, caminho, corpo) => assistente.requisitar(metodo, caminho, corpo);
ipcMain.handle('assistente:voz', () => reqVoz('GET', '/voz'));
ipcMain.handle('assistente:microfones', () => reqVoz('GET', '/voz/microfones'));
ipcMain.handle('assistente:configurar', (_e, pedido) => {
  const p = pedido && typeof pedido === 'object' ? pedido : {};
  const corpo = {};
  if (typeof p.microfone === 'string' && p.microfone.length <= 200) corpo.microfone = p.microfone;
  if (Number.isInteger(p.sensibilidade) && p.sensibilidade >= 0 && p.sensibilidade <= 100) corpo.sensibilidade = p.sensibilidade;
  if (typeof p.mudo === 'boolean') corpo.mudo = p.mudo;
  if (!Object.keys(corpo).length) return { ok: false, erro: 'Pedido inválido' };
  return reqVoz('POST', '/voz', corpo);
});
// a chave passa uma vez pela interface (o usuário cola) e fica só com o servidor; nunca é lida de volta
ipcMain.handle('assistente:salvar-chave', (_e, chave) =>
  typeof chave === 'string' && chave.length <= 200 ? reqVoz('POST', '/voz/chave', { chave }) : { ok: false, erro: 'Pedido inválido' },
);
ipcMain.handle('assistente:ativar', (_e, continuacao) => reqVoz('POST', '/voz/ativar', { continuacao: continuacao === true }));
// etapa (c): o catálogo de ações vem da pílula (registro de ações) e vira o
// reconhecedor local + as tools do Groq. Só dados: ids, descrições e schemas.
ipcMain.handle('assistente:catalogo', (_e, catalogo, contexto) => {
  if (!Array.isArray(catalogo) || catalogo.length > 200 || JSON.stringify(catalogo).length > 200000) return { ok: false, erro: 'Pedido inválido' };
  const ctx = contexto && typeof contexto === 'object' ? contexto : {};
  return reqVoz('POST', '/voz/catalogo', { catalogo, contexto: ctx });
});
ipcMain.handle('assistente:entender', (_e, texto) =>
  typeof texto === 'string' && texto.trim() && texto.length <= 400 ? reqVoz('POST', '/voz/entender', { texto }) : { ok: false, erro: 'Pedido inválido' },
);
// etapa (d): a frase vira áudio (Thalita; sem internet, Maria) e volta em memória
ipcMain.handle('assistente:falar', (_e, texto) =>
  typeof texto === 'string' && texto.trim() && texto.length <= 400 ? reqVoz('POST', '/voz/falar', { texto }) : { ok: false, erro: 'Pedido inválido' },
);
ipcMain.handle('assistente:falando', (_e, ativo) => reqVoz('POST', '/voz/falando', { ativo: !!ativo }));
ipcMain.handle('assistente:responder', (_e, dados) => {
  const d = dados && typeof dados === 'object' ? dados : {};
  if (typeof d.texto !== 'string' || !d.texto.trim() || d.texto.length > 400) return { ok: false, erro: 'Pedido inválido' };
  const corpo = {
    texto: d.texto,
    execucoes: (Array.isArray(d.execucoes) ? d.execucoes : []).slice(0, 10),
    rascunho: typeof d.rascunho === 'string' ? d.rascunho.slice(0, 400) : null,
    pergunta: typeof d.pergunta === 'string' ? d.pergunta.slice(0, 400) : null,
    aprendeu: (Array.isArray(d.aprendeu) ? d.aprendeu : []).filter((x) => typeof x === 'string').slice(0, 5),
  };
  if (JSON.stringify(corpo).length > 20000) return { ok: false, erro: 'Pedido grande demais' };
  return reqVoz('POST', '/voz/responder', corpo);
});
ipcMain.handle('assistente:memoria', () => reqVoz('GET', '/voz/memoria'));
// clima da aba Início (Open-Meteo pelo assistente, com cache de 10 min)
ipcMain.handle('assistente:clima', (_e, cidade) =>
  typeof cidade === 'string' && cidade.trim() && cidade.length <= 80 ? reqVoz('GET', `/clima?cidade=${encodeURIComponent(cidade.trim())}`) : { ok: false, erro: 'Cidade inválida' },
);
// histórico de "Oi, Nexo" (só horários) e a marcação "não fui eu"
ipcMain.handle('assistente:ativacoes', () => reqVoz('GET', '/voz/ativacoes'));
ipcMain.handle('assistente:marcar-ativacao', (_e, id, falso) =>
  /^[0-9a-f]{8}$/.test(String(id)) ? reqVoz('POST', '/voz/ativacoes/marcar', { id, falso: falso === true }) : { ok: false, erro: 'Pedido inválido' },
);
// apagar o que ele aprendeu pede confirmação (padrão do app para exclusões)
ipcMain.handle('assistente:esquecer', async (e, id) => {
  const tudo = id === '*';
  if (!tudo && !/^[0-9a-f]{8}$/.test(String(id))) return { ok: false, erro: 'Pedido inválido' };
  const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender) ?? janela, {
    type: 'question',
    buttons: [tudo ? 'Apagar tudo' : 'Apagar', 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
    message: tudo ? 'Apagar tudo o que o Nexo aprendeu?' : 'Apagar este aprendizado?',
    detail: 'O Nexo deixa de usar isso nas próximas conversas.',
  });
  if (response !== 0) return { ok: false, cancelado: true };
  return reqVoz('POST', '/voz/memoria/esquecer', tudo ? { tudo: true } : { id });
});
ipcMain.handle('assistente:pedido', (_e, texto) =>
  typeof texto === 'string' && texto.trim() && texto.length <= 400 ? reqVoz('POST', '/voz/pedido', { texto }) : { ok: false, erro: 'Pedido inválido' },
);
const vozMuda = () => !!eventosVoz.ultimoEstado?.mudo;
const alternarMudo = () => reqVoz('POST', '/voz', { mudo: !vozMuda() });

const ID_VALIDO = /^[A-Za-z0-9_-]{1,64}$/;
const COMANDO_VALIDO = /^[A-Za-z0-9_+-]{1,40}$/;
const ACOES = new Set(['on', 'off', 'toggle']);

ipcMain.handle('casa:status', () => casa.status);
ipcMain.handle('casa:reconectar', () => casa.iniciar());
ipcMain.handle('casa:dispositivos', () => casa.requisitar('GET', '/devices'));
ipcMain.handle('casa:acao', (_e, id, acao) => {
  if (!ID_VALIDO.test(String(id)) || !ACOES.has(acao)) return { ok: false, erro: 'Pedido inválido' };
  return casa.requisitar('POST', `/devices/${encodeURIComponent(id)}/${acao}`);
});
// temperatura exata do ar (a faixa do aparelho é conferida no servidor da Casa)
ipcMain.handle('casa:temperatura', (_e, id, graus) => {
  if (!ID_VALIDO.test(String(id)) || !Number.isInteger(graus) || graus < 0 || graus > 50) return { ok: false, erro: 'Pedido inválido' };
  return casa.requisitar('POST', `/devices/${encodeURIComponent(id)}/temperatura/${graus}`);
});
ipcMain.handle('casa:ir', (_e, id, comando) => {
  if (!ID_VALIDO.test(String(id)) || !COMANDO_VALIDO.test(String(comando))) return { ok: false, erro: 'Pedido inválido' };
  return casa.requisitar('POST', `/ir/${encodeURIComponent(id)}/${encodeURIComponent(comando)}`);
});

// ------------------------------------------------------------------ Sistema
// %APPDATA%\Nexo\sistema.json: a lista liberada de sites e programas
const preferencias = new Preferencias(PASTA_NEXO);
ipcMain.handle('preferencias:todas', () => ({ ok: true, dados: preferencias.todas() }));

const sistema = new Sistema({
  contarTelas: () => screen.getAllDisplays().length,
  duplicarAoBloquear: () => preferencias.obter('duplicarAoBloquear'),
  arquivo: path.join(PASTA_NEXO, 'sistema.json'),
  exemplo: path.join(__dirname, '..', 'sistema.example.json'),
  abrirExterno: (url) => shell.openExternal(url),
  capturarTela: capturarTelaPrincipal,
  // URI fixa do Windows (sem shell): a pílula recolhe antes para não sair no recorte
  abrirRecorte: async () => {
    if (expandida) {
      setExpandida(false);
      await new Promise((r) => setTimeout(r, 350));
    }
    await shell.openExternal('ms-screenclip:');
  },
  pastaPrints: path.join(app.getPath('pictures'), 'Nexo'),
  notificar: (titulo, corpo) => notificar(titulo, corpo),
});

async function capturarTelaPrincipal() {
  const tela = screen.getPrimaryDisplay();
  // com o painel aberto ele sairia no print: recolhe e espera a animação
  if (expandida) {
    setExpandida(false);
    await new Promise((r) => setTimeout(r, 350));
  }
  const largura = Math.round(tela.size.width * tela.scaleFactor);
  const altura = Math.round(tela.size.height * tela.scaleFactor);
  const fontes = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: largura, height: altura } });
  const fonte = fontes.find((f) => f.display_id === String(tela.id)) ?? fontes[0];
  if (!fonte || fonte.thumbnail.isEmpty()) throw new Error('nenhuma tela disponível');
  return fonte.thumbnail.toPNG();
}

const ONDE_PESQUISA = new Set(['youtube', 'google']);
const comoInteiro = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);

ipcMain.handle('sistema:lista', () => sistema.resumo());

// ícones originais: devolve o cache na hora e atualiza em segundo plano,
// avisando a interface item a item (evento sistema:icone)
const icones = new Icones({
  pasta: path.join(PASTA_NEXO, 'icones'),
  iconeDeExe: async (exe) => {
    const img = await app.getFileIcon(exe, { size: 'large' });
    return img.isEmpty() ? null : img.toDataURL();
  },
});
ipcMain.handle('sistema:icones', () => {
  const lista = sistema.lista();
  const mapa = { site: {}, app: {} };
  const grupos = [['site', lista.sites], ['app', lista.apps]];
  for (const [tipo, itens] of grupos) {
    for (const item of itens) {
      mapa[tipo][item.id] = icones.doCache(tipo, item);
      if (icones.precisaAtualizar(tipo, item)) {
        icones
          .atualizar(tipo, item)
          .then((r) => enviarTodos('sistema:icone', { tipo, id: item.id, ...r }))
          .catch(() => {});
      }
    }
  }
  return { ok: true, dados: mapa };
});
ipcMain.handle('sistema:abrir-site', (_e, id) => (ID.test(String(id)) ? sistema.abrirSite(id) : { ok: false, erro: 'Pedido inválido' }));
ipcMain.handle('sistema:abrir-app', (_e, id) => (ID.test(String(id)) ? sistema.abrirApp(id) : { ok: false, erro: 'Pedido inválido' }));
ipcMain.handle('sistema:pesquisar', (_e, onde, termo) =>
  ONDE_PESQUISA.has(onde) && typeof termo === 'string' ? sistema.pesquisar(onde, termo) : { ok: false, erro: 'Pedido inválido' },
);
ipcMain.handle('sistema:bloquear', () => sistema.bloquear());
ipcMain.handle('sistema:print', () => sistema.print());
ipcMain.handle('sistema:volume', () => assistente.requisitar('GET', '/volume'));
ipcMain.handle('sistema:mudar-volume', (_e, pedido) => {
  const p = pedido && typeof pedido === 'object' ? pedido : {};
  let corpo = null;
  if (comoInteiro(p.nivel, 0, 100) !== null) corpo = { nivel: p.nivel };
  else if (comoInteiro(p.delta, -100, 100) !== null) corpo = { delta: p.delta };
  else if (typeof p.mudo === 'boolean') corpo = { mudo: p.mudo };
  if (!corpo) return { ok: false, erro: 'Pedido inválido' };
  return assistente.requisitar('POST', '/volume', corpo);
});
ipcMain.handle('assistente:status', () => assistente.status);
ipcMain.handle('assistente:reconectar', () => assistente.iniciar());

// ------------------------------------------------------------------ Todoist
// %APPDATA%\Nexo\todoist\token.bin (cifrado com DPAPI). As tarefas não são salvas no PC.
const todoist = new Todoist({
  pastaDados: path.join(PASTA_NEXO, 'todoist'),
  cofre: {
    disponivel: () => safeStorage.isEncryptionAvailable(),
    cifrar: (texto) => safeStorage.encryptString(texto),
    decifrar: (buf) => safeStorage.decryptString(buf),
  },
  fetch: (url, opcoes) => net.fetch(url, opcoes),
});

async function noTodoist(fn) {
  try {
    return { ok: true, dados: (await fn()) ?? null };
  } catch (e) {
    return { ok: false, erro: e.message || String(e), status: e.status ?? 0 };
  }
}

ipcMain.handle('todoist:situacao', () => ({ ok: true, dados: todoist.situacao() }));
ipcMain.handle('todoist:salvar-token', (_e, token) => todoist.salvarToken(typeof token === 'string' ? token : ''));
ipcMain.handle('todoist:desconectar', async (e) => {
  const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender) ?? janela, {
    type: 'question',
    buttons: ['Desconectar', 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
    title: 'Desconectar o Todoist',
    message: 'Desconectar o Todoist do Nexo?',
    detail: 'O token salvo neste PC será apagado. Suas tarefas continuam no Todoist.',
  });
  if (response !== 0) return { ok: false, cancelado: true };
  todoist.apagarToken();
  return { ok: true };
});
ipcMain.handle('todoist:hoje', () => noTodoist(() => todoist.hoje()));
// a aba Início mostra a visão Hoje do Todoist (atrasadas + hoje), sem separar por projeto
ipcMain.handle('todoist:tarefas', () => noTodoist(() => todoist.tarefas({ tipo: 'hoje' })));
ipcMain.handle('todoist:adicionar', (_e, texto, quando) =>
  typeof texto === 'string' && texto.trim() && texto.length <= 500 && (quando == null || (typeof quando === 'string' && quando.length <= 100))
    ? noTodoist(() => todoist.adicionar(texto, quando))
    : { ok: false, erro: 'Pedido inválido' },
);
ipcMain.handle('todoist:concluir', (_e, id) => noTodoist(() => todoist.concluir(id)));
// criar tarefa: abre o app do Todoist na tela de nova tarefa (sem o app, o site)
ipcMain.handle('todoist:abrir-app', async (_e, tela) => {
  const url = tela === 'hoje' ? 'todoist://today' : 'todoist://addtask';
  try {
    await shell.openExternal(url);
  } catch {
    await shell.openExternal('https://app.todoist.com/app/today');
  }
  setExpandida(false); // o Todoist fica na frente
  return { ok: true };
});
ipcMain.handle('todoist:reabrir', (_e, id) => noTodoist(() => todoist.reabrir(id)));

// ------------------------------------------------------------------ Música
// %APPDATA%\Nexo\musica: config.json (Client ID) e tokens.bin (cifrado com DPAPI)
const musica = new Musica({
  pastaDados: path.join(PASTA_NEXO, 'musica'),
  cofre: {
    disponivel: () => safeStorage.isEncryptionAvailable(),
    cifrar: (texto) => safeStorage.encryptString(texto),
    decifrar: (buf) => safeStorage.decryptString(buf),
  },
  abrirNavegador: (url) => shell.openExternal(url),
  mercado: app.getLocaleCountryCode() || 'BR',
  // o app vem da lista liberada (id "spotify"); sem ele, tenta o protocolo spotify:
  abrirAppSpotify: async () => {
    if (sistema.temApp('spotify')) return sistema.abrirApp('spotify');
    await shell.openExternal('spotify:');
    return { ok: true };
  },
});

// toda chamada da Música resolve { ok, dados?, erro? } e nunca lança
async function naMusica(fn) {
  try {
    return { ok: true, dados: (await fn()) ?? null };
  } catch (e) {
    return { ok: false, erro: e.message || String(e), status: e.status ?? 0 };
  }
}

const TIPOS_BUSCA = new Set(['track', 'artist', 'album', 'playlist']);

// letra sincronizada da faixa atual (LRCLIB). Só nome, artista, álbum e duração saem do PC.
const letras = new Letras({ fetch: (url, opcoes) => net.fetch(url, opcoes) });
const textoCurto = (v) => typeof v === 'string' && v.length <= 200;
ipcMain.handle('musica:letra', (_e, faixa) => {
  const f = faixa ?? {};
  if (!textoCurto(f.titulo) || !textoCurto(f.artista) || (f.album != null && !textoCurto(f.album)) || (f.duracaoMs != null && !Number.isFinite(f.duracaoMs)))
    return { ok: false, erro: 'Pedido inválido' };
  return naMusica(() => letras.buscar(f));
});

ipcMain.handle('musica:situacao', () => ({ ok: true, dados: musica.situacao() }));
ipcMain.handle('musica:salvar-client-id', (_e, id) => musica.salvarClientId(typeof id === 'string' ? id : ''));
ipcMain.handle('musica:conectar', async () => {
  const r = await musica.conectar();
  setExpandida(true, 'musica');
  return r;
});
ipcMain.handle('musica:desconectar', async (e) => {
  // o diálogo abre na janela que pediu (pílula ou Configurações)
  const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender) ?? janela, {
    type: 'question',
    buttons: ['Desconectar', 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
    title: 'Desconectar o Spotify',
    message: 'Desconectar o Spotify do Nexo?',
    detail: 'O login salvo neste PC será apagado. Para usar de novo, é só conectar outra vez.',
  });
  if (response !== 0) return { ok: false, cancelado: true };
  musica.apagarTokens();
  return { ok: true };
});
ipcMain.handle('musica:estado', () => naMusica(() => musica.estado()));
// "Buscas recentes": as buscas feitas pelo Nexo (texto e voz) que tocaram algo.
// Só no PC: %APPDATA%\Nexo\musica\buscas.json, no máximo 10.
const ARQ_BUSCAS = path.join(PASTA_NEXO, 'musica', 'buscas.json');
function lerBuscas() {
  try {
    const l = JSON.parse(fs.readFileSync(ARQ_BUSCAS, 'utf8'));
    return Array.isArray(l) ? l.slice(0, 10) : [];
  } catch {
    return [];
  }
}
function salvarBuscas(lista) {
  fs.mkdirSync(path.dirname(ARQ_BUSCAS), { recursive: true });
  fs.writeFileSync(ARQ_BUSCAS, JSON.stringify(lista.slice(0, 10), null, 2));
}
function registrarBusca(termo, r) {
  const chave = termo.trim().toLowerCase();
  const nova = { termo: termo.trim().slice(0, 200), em: Date.now(), resultado: { nome: r.nome, artista: r.artista, tipo: r.tipo, uri: r.uri, album: r.album, capa: r.capa } };
  salvarBuscas([nova, ...lerBuscas().filter((b) => b.termo.toLowerCase() !== chave)]);
}

ipcMain.handle('musica:tocar', async (_e, pedido) => {
  const busca = typeof pedido?.busca === 'string' ? pedido.busca : '';
  const tipo = TIPOS_BUSCA.has(pedido?.tipo) ? pedido.tipo : 'track';
  const r = await naMusica(() => musica.tocar({ busca, tipo }));
  if (r.ok && r.dados?.uri) registrarBusca(busca, r.dados);
  return r;
});
ipcMain.handle('musica:buscas', () => ({ ok: true, dados: lerBuscas() }));
// excluir pede confirmação (padrão do app para qualquer exclusão)
async function confirmar(e, mensagem, detalhe, botao = 'Remover') {
  const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender) ?? janela, {
    type: 'question',
    buttons: [botao, 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
    message: mensagem,
    detail: detalhe,
  });
  return response === 0;
}
ipcMain.handle('musica:remover-busca', async (e, termo) => {
  const lista = lerBuscas();
  const item = lista.find((b) => b.termo === termo);
  if (!item) return { ok: false, erro: 'Busca não encontrada' };
  if (!(await confirmar(e, `Remover "${item.termo}" das buscas recentes?`, 'Só some do histórico do Nexo.'))) return { ok: false, cancelado: true };
  salvarBuscas(lista.filter((b) => b !== item));
  return { ok: true, dados: lerBuscas() };
});
ipcMain.handle('musica:limpar-buscas', async (e) => {
  if (!lerBuscas().length) return { ok: true, dados: [] };
  if (!(await confirmar(e, 'Limpar todas as buscas recentes?', 'O histórico de buscas do Nexo será apagado.', 'Limpar tudo'))) return { ok: false, cancelado: true };
  salvarBuscas([]);
  return { ok: true, dados: [] };
});
ipcMain.handle('musica:tocadas-recentemente', () => naMusica(() => musica.tocadasRecentemente()));
const URI_TOCAVEL = /^spotify:(track|episode|album|playlist|artist|show):[A-Za-z0-9]{1,64}$/;
ipcMain.handle('musica:tocar-uri', (_e, uri, album) => {
  if (!URI_TOCAVEL.test(String(uri)) || (album != null && !/^spotify:album:[A-Za-z0-9]{1,64}$/.test(String(album)))) return { ok: false, erro: 'Pedido inválido' };
  return naMusica(() => musica.tocarUri(uri, album ?? null));
});
ipcMain.handle('musica:continuar', () => naMusica(() => musica.continuar()));
ipcMain.handle('musica:pausar', () => naMusica(() => musica.pausar()));
ipcMain.handle('musica:proxima', () => naMusica(() => musica.proxima()));
ipcMain.handle('musica:anterior', () => naMusica(() => musica.anterior()));
ipcMain.handle('musica:fila', () => naMusica(() => musica.fila()));

// ---- Sua Biblioteca: o cache (lista e capas) volta na hora; a versão nova
// chega depois pelo evento musica:biblioteca
const ARQ_BIBLIOTECA = path.join(PASTA_NEXO, 'musica', 'biblioteca.json');
let atualizandoBiblioteca = null;
function lerBibliotecaSalva() {
  try {
    return JSON.parse(fs.readFileSync(ARQ_BIBLIOTECA, 'utf8'));
  } catch {
    return null;
  }
}
function atualizarBiblioteca() {
  atualizandoBiblioteca ??= musica
    .biblioteca()
    .then((b) => {
      fs.writeFileSync(ARQ_BIBLIOTECA, JSON.stringify(b));
      musica.usuario = b.usuario;
      enviarTodos('musica:biblioteca', { ok: true, dados: b });
      return { ok: true, dados: b };
    })
    .catch((e) => {
      const r = { ok: false, erro: e.message, status: e.status ?? 0 };
      enviarTodos('musica:biblioteca', r);
      return r;
    })
    .finally(() => {
      atualizandoBiblioteca = null;
    });
  return atualizandoBiblioteca;
}
ipcMain.handle('musica:biblioteca', async () => {
  const salva = lerBibliotecaSalva();
  if (salva) {
    musica.usuario ??= salva.usuario;
    atualizarBiblioteca(); // em segundo plano
    return { ok: true, dados: salva, doCache: true };
  }
  return atualizarBiblioteca();
});

const TIPOS_ITEM = new Set(['curtidas', 'episodios', 'playlist', 'album', 'artista', 'podcast']);
const ID_SPOTIFY = /^[A-Za-z0-9]{1,64}$/;
const URI_CONTEXTO = /^spotify:(album|playlist|artist|show):[A-Za-z0-9]{1,64}$/;
const URI_FAIXA = /^spotify:(track|episode):[A-Za-z0-9]{1,64}$/;
ipcMain.handle('musica:abrir-item', (_e, tipo, id) => {
  if (!TIPOS_ITEM.has(tipo) || !(tipo === 'curtidas' || tipo === 'episodios' || ID_SPOTIFY.test(String(id)))) return { ok: false, erro: 'Pedido inválido' };
  return naMusica(() => musica.abrirItem(tipo, id));
});
ipcMain.handle('musica:tocar-item', async (_e, pedido) => {
  const p = pedido && typeof pedido === 'object' ? pedido : {};
  const faixas = Array.isArray(p.faixas) ? p.faixas.filter((f) => URI_FAIXA.test(String(f))).slice(0, 50) : [];
  const valido =
    TIPOS_ITEM.has(p.tipo) &&
    (p.tipo === 'curtidas' || p.tipo === 'episodios' || URI_CONTEXTO.test(String(p.uri))) &&
    (p.aPartirDe === undefined || p.aPartirDe === null || URI_FAIXA.test(String(p.aPartirDe)));
  if (!valido) return { ok: false, erro: 'Pedido inválido' };
  if (p.tipo === 'curtidas' && !musica.usuario) musica.usuario = (await musica.api('GET', '/me').catch(() => null))?.id;
  return naMusica(() => musica.tocarItem({ tipo: p.tipo, uri: p.uri, usuario: musica.usuario, aPartirDe: p.aPartirDe ?? null, faixas }));
});

ipcMain.handle('musica:posicao', (_e, ms) =>
  comoInteiro(ms, 0, 24 * 3600 * 1000) === null ? { ok: false, erro: 'Pedido inválido' } : naMusica(() => musica.posicao(ms)),
);

// cor média da capa (para o brilho do card). Só imagens do CDN do Spotify.
const coresDeCapa = new Map();
ipcMain.handle('musica:cor-da-capa', async (_e, url) => {
  if (typeof url !== 'string' || !/^https:\/\/i\.scdn\.co\/image\/[A-Za-z0-9]+$/.test(url)) return { ok: false, erro: 'Pedido inválido' };
  if (coresDeCapa.has(url)) return { ok: true, dados: coresDeCapa.get(url) };
  try {
    const r = await net.fetch(url, { signal: AbortSignal.timeout(8000) });
    const img = nativeImage.createFromBuffer(Buffer.from(await r.arrayBuffer())).resize({ width: 12, height: 12, quality: 'good' });
    const px = img.toBitmap(); // BGRA
    let [rr, gg, bb, n] = [0, 0, 0, 0];
    for (let i = 0; i < px.length; i += 4) {
      const [b, g, r2] = [px[i], px[i + 1], px[i + 2]];
      const max = Math.max(r2, g, b);
      const peso = 0.25 + (max - Math.min(r2, g, b)) / 255; // valoriza pixels com cor
      rr += r2 * peso;
      gg += g * peso;
      bb += b * peso;
      n += peso;
    }
    const cor = n ? [rr / n, gg / n, bb / n].map(Math.round) : null;
    if (coresDeCapa.size > 50) coresDeCapa.clear();
    coresDeCapa.set(url, cor);
    return { ok: true, dados: cor };
  } catch (e) {
    return { ok: false, erro: e.message };
  }
});
ipcMain.handle('musica:volume', (_e, nivel) =>
  comoInteiro(nivel, 0, 100) === null ? { ok: false, erro: 'Pedido inválido' } : naMusica(() => musica.volume(nivel)),
);

// ------------------------------------------------------------------ janela
// dev: pelo Vite; instalado: dist/ (index.html é a pílula, configuracoes.html a janela de Configurações)
function carregarPagina(alvo, arquivo, busca = '') {
  if (process.env.VITE_DEV_SERVER_URL) alvo.loadURL(`${process.env.VITE_DEV_SERVER_URL}/${arquivo}${busca}`);
  else alvo.loadFile(path.join(__dirname, '..', 'dist', arquivo), { search: busca.replace(/^\?/, '') });
}

// pílula e Configurações
function enviarTodos(canal, ...args) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(canal, ...args);
}

// atalho global da pílula (configurável); se o novo não registrar, fica o antigo
let atalhoAtual = null;
function registrarAtalho(acelerador) {
  if (acelerador === atalhoAtual) return { ok: true };
  try {
    if (!globalShortcut.register(acelerador, () => alternarModulo(moduloAtivo))) {
      return { ok: false, erro: 'Esse atalho já está em uso por outro programa.' };
    }
  } catch {
    return { ok: false, erro: 'Atalho inválido.' };
  }
  if (atalhoAtual) globalShortcut.unregister(atalhoAtual);
  atalhoAtual = acelerador;
  return { ok: true };
}

const configuracoes = registrarConfiguracoes({
  preferencias,
  sistema,
  casa,
  assistente,
  musica,
  icones,
  icone: ICONE,
  pastaNexo: PASTA_NEXO,
  preload: path.join(__dirname, 'preload.js'),
  carregarPagina,
  enviarTodos,
  aplicarPreferencia: (chave, valor) => {
    if (chave === 'atalho') return registrarAtalho(valor);
    if (chave === 'monitor') reposicionar();
    return { ok: true };
  },
});

function enviar(canal, ...args) {
  if (janelaViva()) janela.webContents.send(canal, ...args);
}

// sempre o monitor principal, no topo da área útil (y = 0 com a barra de
// tarefas embaixo; se ela estiver em cima, a pílula pendura logo abaixo dela)
// a tela escolhida nas Configurações; se ela não estiver conectada, a principal
function telaDaPilula() {
  const escolhida = preferencias.obter('monitor');
  if (escolhida !== 'principal') {
    const tela = screen.getAllDisplays().find((d) => String(d.id) === escolhida);
    if (tela) return tela;
  }
  return screen.getPrimaryDisplay();
}

function limitesNoTopo() {
  const { workArea } = telaDaPilula();
  const altura = Math.max(Math.min(JANELA.altura, workArea.height), ALTURA_MINIMA);
  const largura = Math.min(JANELA.largura, workArea.width); // tela estreita: o painel encolhe (CSS usa 100vw)
  return {
    x: Math.round(workArea.x + (workArea.width - largura) / 2),
    y: workArea.y,
    width: largura,
    height: altura,
  };
}

function reposicionar() {
  if (janelaViva()) janela.setBounds(limitesNoTopo());
}

// o Windows às vezes "esquece" o topmost depois de esconder/mostrar
function garantirNoTopo() {
  janela.setAlwaysOnTop(true, 'screen-saver');
}

function deixarCliquePassar(passar) {
  if (!janelaViva()) return;
  if (passar) janela.setIgnoreMouseEvents(true, { forward: true });
  else janela.setIgnoreMouseEvents(false);
}

// Recolhida, a janela deixa o clique passar e só a pílula é clicável. Em vez de
// depender dos eventos de mouse repassados pelo Windows (forward), que perdem a
// corrida numa pílula de 25px, o processo principal compara a posição do cursor
// com a área da pílula (informada pela interface, em DIP relativos à janela).
const INTERVALO_CURSOR_MS = 40;
const FOLGA_CURSOR = 2;
let areaBarra = null;

// a janela é destruída no encerramento, mas timers e eventos ainda podem chegar
const janelaViva = () => !!janela && !janela.isDestroyed();

function cursorSobreBarra() {
  if (!janelaViva() || !areaBarra || !janela.isVisible()) return false;
  const p = screen.getCursorScreenPoint();
  const b = janela.getBounds();
  const x0 = b.x + areaBarra.x - FOLGA_CURSOR;
  const y0 = b.y + areaBarra.y - FOLGA_CURSOR;
  return (
    p.x >= x0 &&
    p.x <= x0 + areaBarra.width + FOLGA_CURSOR * 2 &&
    p.y >= y0 &&
    p.y <= y0 + areaBarra.height + FOLGA_CURSOR * 2
  );
}

// Sem parar este intervalo no encerramento, ele chamava a janela já destruída,
// o erro abria uma caixa no processo principal e o Nexo.exe ficava vivo
// (segurando o lock de instância única) depois do "Fechar o Nexo".
let vigiaCursor = null;
function vigiarCursor() {
  vigiaCursor = setInterval(() => {
    if (expandida) return;
    const sobre = cursorSobreBarra();
    if (sobre === mouseSobreBarra) return;
    mouseSobreBarra = sobre;
    deixarCliquePassar(!sobre);
  }, INTERVALO_CURSOR_MS);
}

function setExpandida(valor, modulo) {
  if (!janelaViva()) return;
  if (modulo && MODULOS.includes(modulo)) moduloAtivo = modulo;
  expandida = valor;
  // recolhendo com o cursor ainda sobre a pílula (ex.: clicou nela pra fechar),
  // ela continua clicável; senão o próximo clique atravessaria pro app de trás
  mouseSobreBarra = !expandida && cursorSobreBarra();
  deixarCliquePassar(!expandida && !mouseSobreBarra);

  if (expandida) {
    garantirNoTopo();
    janela.show();
    janela.focus();
    janela.webContents.focus();
  } else if (!barraVisivel) {
    janela.hide();
  }
  enviar('janela:estado', { expandida, modulo: moduloAtivo });
}

// clicar no ícone do módulo aberto recolhe; num ícone diferente, troca o painel
function alternarModulo(modulo) {
  if (expandida && modulo === moduloAtivo) setExpandida(false);
  else setExpandida(true, modulo);
}

function criarJanela() {
  janela = new BrowserWindow({
    ...limitesNoTopo(),
    title: 'Nexo',
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false, // a sombra é desenhada no CSS, só embaixo do notch
    thickFrame: false,
    roundedCorners: false, // Windows 11: sem cantos arredondados do sistema (o topo é reto)
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#00000000',
    icon: ICONE,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // o timer não pode "dormir" sem foco
      autoplayPolicy: 'no-user-gesture-required', // a voz responde sem clique (o pedido é falado)
    },
  });

  // ondas da música: a pílula pode pedir SÓ o áudio do sistema (loopback do
  // Windows). Imagem da tela nunca é liberada, e outras janelas não recebem nada.
  janela.webContents.session.setDisplayMediaRequestHandler((pedido, responder) => {
    const daPilula = pedido.frame && janela && !janela.isDestroyed() && pedido.frame.top === janela.webContents.mainFrame;
    responder(daPilula && pedido.audioRequested && !pedido.videoRequested ? { audio: 'loopback' } : {});
  });

  garantirNoTopo();
  deixarCliquePassar(true);

  carregarPagina(janela, 'index.html');

  // links externos nunca abrem dentro do app
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  janela.once('ready-to-show', () => janela.showInactive());

  janela.webContents.on('before-input-event', (evento, input) => {
    if (expandida && input.type === 'keyDown' && input.key === 'Escape') {
      evento.preventDefault();
      setExpandida(false);
    }
  });

  janela.on('blur', () => {
    if (!expandida) return;
    recolhidaPorBlurEm = Date.now();
    setExpandida(false);
  });
}

function setBarraVisivel(visivel) {
  barraVisivel = visivel;
  if (visivel) {
    garantirNoTopo();
    janela.showInactive();
  } else if (!expandida) {
    janela.hide();
  }
}

// clicar na bandeja tira o foco (blur) antes do clique chegar; sem isso o
// painel fecharia e abriria de novo na mesma hora
function pelaBandeja(acao) {
  if (Date.now() - recolhidaPorBlurEm < 400) return;
  acao();
}

function montarMenu() {
  return Menu.buildFromTemplate([
    { label: 'Abrir Foco', click: () => setExpandida(true, 'foco') },
    { label: 'Abrir Casa', click: () => setExpandida(true, 'casa') },
    { label: 'Abrir Música', click: () => setExpandida(true, 'musica') },
    { label: 'Abrir Sistema', click: () => setExpandida(true, 'sistema') },
    { label: 'Abrir FocoAprova na web', click: () => shell.openExternal(URL_WEB_FOCO) },
    { type: 'separator' },
    { label: 'Configurações…', accelerator: ATALHO_CONFIG, click: () => configuracoes.abrir() },
    { label: 'Microfone mudo', type: 'checkbox', checked: vozMuda(), click: () => alternarMudo() },
    {
      label: 'Som ao ativar a voz',
      type: 'checkbox',
      checked: preferencias.obter('somAtivacao'),
      click: (item) => {
        preferencias.definir('somAtivacao', item.checked);
        enviarTodos('preferencias:mudou', preferencias.todas());
      },
    },
    {
      label: 'Mostrar barra no topo',
      type: 'checkbox',
      checked: barraVisivel,
      click: (item) => setBarraVisivel(item.checked),
    },
    {
      label: 'Iniciar com o Windows',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      enabled: app.isPackaged, // em dev registraria o electron.exe "pelado"
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: 'Fechar o Nexo', click: () => app.quit() },
  ]);
}

function criarTray() {
  tray = new Tray(nativeImage.createFromPath(ICONE_TRAY));
  tray.setToolTip('Nexo');
  tray.on('click', () => pelaBandeja(() => alternarModulo(moduloAtivo)));
  tray.on('right-click', () => tray.popUpContextMenu(montarMenu()));
}

// ------------------------------------------------------------------ IPC da interface
ipcMain.on('janela:abrir', (_e, modulo) => setExpandida(true, modulo));
ipcMain.on('janela:recolher', () => setExpandida(false));
ipcMain.on('janela:alternar', (_e, modulo) => alternarModulo(MODULOS.includes(modulo) ? modulo : moduloAtivo));
ipcMain.on('janela:menu', () => montarMenu().popup({ window: janela }));
ipcMain.on('janela:area-barra', (_e, area) => {
  const valido = area && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(area[k]));
  areaBarra = valido ? { x: area.x, y: area.y, width: area.width, height: area.height } : null;
});
ipcMain.handle('janela:estado', () => ({ expandida, modulo: moduloAtivo }));

ipcMain.on('app:sair', () => app.quit());
ipcMain.on('app:abrir-web-foco', () => shell.openExternal(URL_WEB_FOCO));

ipcMain.handle('auth:google', (_e, urlLogin) =>
  loginGoogle(urlLogin, {
    abrirNavegador: (url) => shell.openExternal(url),
    aoTerminar: () => setExpandida(true, 'foco'),
  }),
);

function notificar(titulo, corpo) {
  if (!Notification.isSupported()) return;
  const aviso = new Notification({ title: String(titulo), body: String(corpo), icon: ICONE, silent: true });
  aviso.on('failed', (_ev, erro) => console.warn('Notificação falhou:', erro));
  aviso.show();
}
// notificações do Foco (Pomodoro): respeitam a opção das Configurações
ipcMain.on('notificar', (_e, titulo, corpo) => {
  if (preferencias.obter('notificacoesFoco')) notificar(titulo, corpo);
});

// ------------------------------------------------------------------ ciclo de vida
app.on('second-instance', () => {
  if (!janela) return;
  setBarraVisivel(true);
  setExpandida(true);
});

app.whenReady().then(() => {
  protocol.handle('nexo-voz', async (req) => {
    const url = new URL(req.url);
    const texto = url.searchParams.get('texto') ?? '';
    if (url.hostname !== 'falar' || !texto.trim() || texto.length > 400 || assistente.status.estado !== 'online') {
      return new Response('', { status: 400 });
    }
    try {
      const r = await fetch(`http://127.0.0.1:${assistente.porta}/voz/falar-stream?texto=${encodeURIComponent(texto)}`, {
        headers: { 'X-Nexo-Token': assistente.token },
      });
      // repassa o corpo em streaming; só a própria interface do Nexo usa este esquema
      return new Response(r.body, {
        status: r.status,
        headers: { 'Content-Type': r.headers.get('content-type') ?? 'audio/mpeg', 'Access-Control-Allow-Origin': '*' },
      });
    } catch {
      return new Response('', { status: 503 });
    }
  });

  criarJanela();
  criarTray();

  vigiarCursor();

  // os servidores sobem em paralelo; se um falhar, só o módulo dele fica "offline"
  casa.iniciar();
  assistente.iniciar();
  eventosVoz.iniciar();

  screen.on('display-metrics-changed', reposicionar);
  screen.on('display-added', reposicionar);
  screen.on('display-removed', reposicionar);

  const r = registrarAtalho(preferencias.obter('atalho'));
  if (!r.ok) console.warn('Não consegui registrar o atalho', preferencias.obter('atalho'), r.erro);
  try {
    globalShortcut.register(ATALHO_CONFIG, () => configuracoes.abrir());
  } catch {
    /* sem o atalho, as Configurações abrem pela bandeja e pela engrenagem */
  }

  // só em dev: teste automático do ciclo de vida (abre, espera, fecha pelo caminho normal)
  const fecharEm = Number(process.env.NEXO_TESTE_FECHAR_MS);
  if (!app.isPackaged && fecharEm > 0) {
    casa.on('status', (s) => console.log('[teste] casa:', s.estado, s.motivo || ''));
    setTimeout(() => app.quit(), fecharEm);
  }
});

app.on('before-quit', () => clearInterval(vigiaCursor));

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  casa.encerrar(); // síncrono: o Python morre junto com o Nexo
  eventosVoz.parar();
  assistente.encerrar();
});

// sem janela visível o app continua vivo na bandeja
app.on('window-all-closed', (e) => e.preventDefault());
