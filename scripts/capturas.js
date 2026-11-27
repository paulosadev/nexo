// Gera as imagens do README em docs/ a partir da cena de demonstração
// (src/demo, dados fictícios). Precisa do Vite rodando: npm run capturas
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.commandLine.appendSwitch('force-device-scale-factor', '2');
app.on('window-all-closed', () => {}); // fecha cada janela de captura sem encerrar o app

const BASE = process.env.NEXO_DEMO_URL || 'http://127.0.0.1:5174/demo.html';
const CENAS = [
  { cena: 'fechada', arquivo: 'pilula-fechada.png', largura: 420, altura: 72 },
  { cena: 'fechada-musica', arquivo: 'pilula-musica.png', largura: 420, altura: 72 },
  { cena: 'fechada-ambos', arquivo: 'pilula-musica-pomodoro.png', largura: 420, altura: 72 },
  { cena: 'fechada-pausado', arquivo: 'pilula-musica-pausada.png', largura: 420, altura: 72 },
  { cena: 'casa', arquivo: 'casa-aberta.png', largura: 860, altura: 410 },
  { cena: 'foco', arquivo: 'foco-aberto.png', largura: 860, altura: 410 },
  { cena: 'musica', arquivo: 'musica-aberta.png', largura: 860, altura: 410 },
  { cena: 'sistema', arquivo: 'sistema-aberto.png', largura: 860, altura: 410 },
];
// NEXO_CENAS=musica,sistema gera só essas (e NEXO_CAPTURAS_DIR muda a pasta de saída)
const SO = process.env.NEXO_CENAS?.split(',').filter(Boolean);

app.whenReady().then(async () => {
  process.on('unhandledRejection', (e) => {
    console.error(e);
    app.exit(1);
  });
  const pasta = process.env.NEXO_CAPTURAS_DIR || path.join(__dirname, '..', 'docs');
  fs.mkdirSync(pasta, { recursive: true });
  for (const c of CENAS.filter((x) => !SO || SO.includes(x.cena))) {
    const janela = new BrowserWindow({
      width: c.largura,
      height: c.altura,
      show: false,
      frame: false,
      useContentSize: true,
      enableLargerThanScreen: true,
      webPreferences: { backgroundThrottling: false },
    });
    janela.setContentSize(c.largura, c.altura);
    // na primeira visita o Vite otimiza as dependências e recarrega: tenta de novo
    for (let tentativa = 1; ; tentativa++) {
      try {
        await janela.loadURL(`${BASE}?cena=${c.cena}`);
        break;
      } catch (e) {
        if (tentativa >= 5) throw e;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    await janela.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 900)))');
    const imagem = await janela.webContents.capturePage();
    fs.writeFileSync(path.join(pasta, c.arquivo), imagem.toPNG());
    console.log(`${c.arquivo}  ${imagem.getSize().width}×${imagem.getSize().height}`);
    janela.destroy();
  }
  app.quit();
});
