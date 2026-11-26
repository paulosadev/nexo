// Gera build/icon.png (512), build/tray.png (32) e build/icon.ico (16–256)
// a partir do SVG abaixo. Rodar com: npx electron scripts/gerar-icones.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

// quadrado escuro com o "notch" azul pendurado no topo e um N
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#16222f"/><stop offset="1" stop-color="#090f15"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="240" height="240" rx="56" fill="url(#g)" stroke="#28394a" stroke-width="6"/>
  <path d="M84 8 H172 V30 a16 16 0 0 1 -16 16 H100 a16 16 0 0 1 -16 -16 Z" fill="#9bcbff"/>
  <path d="M78 206 V86 H102 L154 166 V86 H178 V206 H154 L102 126 V206 Z" fill="#e4edf7"/>
</svg>`;

const TAMANHOS_ICO = [16, 24, 32, 48, 64, 128, 256];

function ico(pngs) {
  // ICO com PNGs embutidos (aceito pelo Windows Vista+ e pelo electron-builder)
  const cabecalho = Buffer.alloc(6);
  cabecalho.writeUInt16LE(0, 0);
  cabecalho.writeUInt16LE(1, 2);
  cabecalho.writeUInt16LE(pngs.length, 4);
  const entradas = [];
  let deslocamento = 6 + 16 * pngs.length;
  for (const { tamanho, dados } of pngs) {
    const e = Buffer.alloc(16);
    e.writeUInt8(tamanho >= 256 ? 0 : tamanho, 0);
    e.writeUInt8(tamanho >= 256 ? 0 : tamanho, 1);
    e.writeUInt16LE(1, 4); // planos
    e.writeUInt16LE(32, 6); // bits por pixel
    e.writeUInt32LE(dados.length, 8);
    e.writeUInt32LE(deslocamento, 12);
    deslocamento += dados.length;
    entradas.push(e);
  }
  return Buffer.concat([cabecalho, ...entradas, ...pngs.map((p) => p.dados)]);
}

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('data:text/html,<html><body></body></html>');
  const renderizar = (tamanho) =>
    w.webContents.executeJavaScript(`new Promise((ok, falha) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = c.height = ${tamanho};
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, ${tamanho}, ${tamanho});
        ok(c.toDataURL('image/png'));
      };
      img.onerror = falha;
      img.src = 'data:image/svg+xml;base64,${Buffer.from(SVG).toString('base64')}';
    })`);
  const png = async (t) => Buffer.from((await renderizar(t)).split(',')[1], 'base64');

  const pasta = path.join(__dirname, '..', 'build');
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'icon.png'), await png(512));
  fs.writeFileSync(path.join(pasta, 'tray.png'), await png(32));
  const pngs = [];
  for (const t of TAMANHOS_ICO) pngs.push({ tamanho: t, dados: await png(t) });
  fs.writeFileSync(path.join(pasta, 'icon.ico'), ico(pngs));
  console.log('ícones gerados em', pasta);
  app.quit();
});
