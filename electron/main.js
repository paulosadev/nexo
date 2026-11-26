const { app, BrowserWindow, globalShortcut, ipcMain, screen, Tray, Menu, nativeImage, Notification, shell } =
  require('electron');
const path = require('path');
const { ServidorCasa } = require('./casa-servidor');
const { loginGoogle } = require('./login-google');

// A janela tem SEMPRE o tamanho do maior painel e fica colada no topo (y da
// área útil do monitor principal), centralizada. Recolhida, só a barra recebe
// o mouse; o resto é transparente e deixa o clique passar. Não há setBounds na
// troca recolhida/aberta: sem flicker e sem o bug de janela que "cresce" em
// escala de tela diferente de 100% (o Electron já trabalha em DIP).
// aberto, o painel cresce na horizontal (largo e baixo, como um notch expandido)
const JANELA = { largura: 820, altura: 420 };
const ALTURA_MINIMA = 300;
const URL_WEB_FOCO = 'https://focoaprova.vercel.app';
const ATALHO = 'CommandOrControl+Shift+Space';
const MODULOS = ['foco', 'casa']; // ids válidos vindos da interface
const ICONE = path.join(__dirname, '..', 'build', 'icon.png');
const ICONE_TRAY = path.join(__dirname, '..', 'build', 'tray.png');

let janela = null;
let tray = null;
let expandida = false;
let moduloAtivo = 'foco';
let barraVisivel = true;
let mouseSobreBarra = false;
let recolhidaPorBlurEm = 0;

if (!app.requestSingleInstanceLock()) app.exit(0);

// toast do Windows só aparece se o AppUserModelId bater com o atalho do menu Iniciar
app.setAppUserModelId(app.isPackaged ? 'com.nexo.desktop' : process.execPath);

// ------------------------------------------------------------------ Casa
// %APPDATA%\Nexo\casa: devices.json, token e cache de IPs, fora do repositório
const casa = new ServidorCasa({
  pastaServidor: app.isPackaged
    ? path.join(process.resourcesPath, 'casa-server')
    : path.join(__dirname, '..', 'casa-server'),
  pastaDados: path.join(app.getPath('appData'), 'Nexo', 'casa'),
});
casa.on('status', (status) => enviar('casa:status', status));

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
ipcMain.handle('casa:ir', (_e, id, comando) => {
  if (!ID_VALIDO.test(String(id)) || !COMANDO_VALIDO.test(String(comando))) return { ok: false, erro: 'Pedido inválido' };
  return casa.requisitar('POST', `/ir/${encodeURIComponent(id)}/${encodeURIComponent(comando)}`);
});

// ------------------------------------------------------------------ janela
function enviar(canal, ...args) {
  if (janela && !janela.isDestroyed()) janela.webContents.send(canal, ...args);
}

// sempre o monitor principal, no topo da área útil (y = 0 com a barra de
// tarefas embaixo; se ela estiver em cima, a pílula pendura logo abaixo dela)
function limitesNoTopo() {
  const { workArea } = screen.getPrimaryDisplay();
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
  if (janela) janela.setBounds(limitesNoTopo());
}

// o Windows às vezes "esquece" o topmost depois de esconder/mostrar
function garantirNoTopo() {
  janela.setAlwaysOnTop(true, 'screen-saver');
}

function deixarCliquePassar(passar) {
  if (!janela) return;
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

function cursorSobreBarra() {
  if (!janela || !areaBarra || !janela.isVisible()) return false;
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

function vigiarCursor() {
  setInterval(() => {
    if (expandida) return;
    const sobre = cursorSobreBarra();
    if (sobre === mouseSobreBarra) return;
    mouseSobreBarra = sobre;
    deixarCliquePassar(!sobre);
  }, INTERVALO_CURSOR_MS);
}

function setExpandida(valor, modulo) {
  if (!janela) return;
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
    },
  });

  garantirNoTopo();
  deixarCliquePassar(true);

  if (process.env.VITE_DEV_SERVER_URL) janela.loadURL(process.env.VITE_DEV_SERVER_URL);
  else janela.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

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
    { label: 'Abrir FocoAprova na web', click: () => shell.openExternal(URL_WEB_FOCO) },
    { type: 'separator' },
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

ipcMain.on('notificar', (_e, titulo, corpo) => {
  if (!Notification.isSupported()) return;
  const aviso = new Notification({ title: String(titulo), body: String(corpo), icon: ICONE, silent: true });
  aviso.on('failed', (_ev, erro) => console.warn('Notificação falhou:', erro));
  aviso.show();
});

// ------------------------------------------------------------------ ciclo de vida
app.on('second-instance', () => {
  if (!janela) return;
  setBarraVisivel(true);
  setExpandida(true);
});

app.whenReady().then(() => {
  criarJanela();
  criarTray();

  vigiarCursor();

  // a Casa sobe em paralelo; se falhar, só o módulo Casa fica "offline"
  casa.iniciar();

  screen.on('display-metrics-changed', reposicionar);
  screen.on('display-added', reposicionar);
  screen.on('display-removed', reposicionar);

  if (!globalShortcut.register(ATALHO, () => alternarModulo(moduloAtivo))) {
    console.warn('Não consegui registrar o atalho', ATALHO);
  }

  // só em dev: teste automático do ciclo de vida (abre, espera, fecha pelo caminho normal)
  const fecharEm = Number(process.env.NEXO_TESTE_FECHAR_MS);
  if (!app.isPackaged && fecharEm > 0) {
    casa.on('status', (s) => console.log('[teste] casa:', s.estado, s.motivo || ''));
    setTimeout(() => app.quit(), fecharEm);
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  casa.encerrar(); // síncrono: o Python morre junto com o Nexo
});

// sem janela visível o app continua vivo na bandeja
app.on('window-all-closed', (e) => e.preventDefault());
