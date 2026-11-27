// Ícones originais dos atalhos do Sistema, com cache em %APPDATA%\Nexo\icones\.
//
// - Programa (.exe): ícone do próprio executável (app.getFileIcon).
// - App da Store: logo do pacote (AppxManifest.xml), na maior versão sem placa.
// - Site: o favicon do próprio site (maior <link rel=icon>/apple-touch-icon,
//   senão /favicon.ico). Só https, tamanho limitado, só image/*. Nenhum serviço
//   de terceiros: os pedidos vão só para o próprio site.
// Sem ícone, a interface desenha a inicial num círculo com `cor` (theme-color do
// site, BackgroundColor do pacote ou uma cor derivada do nome).
//
// O cache guarda { img (data URL), cor, chave, em }. `chave` é o destino (URL,
// caminho ou AUMID): se você trocar o destino no sistema.json, o ícone é refeito.
const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { urlSegura } = require('./sistema-lista');

const VALIDADE_MS = 14 * 24 * 3600 * 1000; // revalida a cada 2 semanas
const MAX_HTML = 400 * 1024;
const MAX_IMG = 512 * 1024;
const TEMPO_MS = 8000;
const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const CAB = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Nexo', Accept: '*/*' };

// cor estável a partir do nome (fallback da letra)
function corDoNome(nome) {
  const h = crypto.createHash('md5').update(String(nome)).digest()[0];
  return `hsl(${Math.round((h / 255) * 360)} 45% 42%)`;
}

const corValida = (c) => (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c.trim()) ? c.trim() : null);

// truncar: em vez de recusar o que passa de `max`, fica só com o começo
// (o <head> de páginas grandes como a do YouTube basta)
async function baixar(url, max, aceitar, truncar = false) {
  const r = await fetch(url, { headers: CAB, redirect: 'follow', signal: AbortSignal.timeout(TEMPO_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (!urlSegura(r.url)) throw new Error('redirecionou para fora do https');
  const tipo = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (aceitar && !aceitar(tipo)) throw new Error(`tipo ${tipo}`);
  if (!truncar && Number(r.headers.get('content-length')) > max) throw new Error('grande demais');
  const partes = [];
  let total = 0;
  for await (const parte of r.body) {
    partes.push(parte);
    total += parte.length;
    if (total > max) {
      if (!truncar) throw new Error('grande demais');
      break; // sai do laço e o fetch é cancelado
    }
  }
  return { buf: Buffer.concat(partes).subarray(0, max), tipo, url: r.url };
}

// lê atributos de uma tag HTML simples (<link ...>, <meta ...>)
function atributos(tag) {
  const out = {};
  for (const m of tag.matchAll(/([a-zA-Z-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  }
  return out;
}

// candidatos a ícone no HTML, do maior para o menor
function candidatosDoHtml(html, base) {
  const lista = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const a = atributos(m[0]);
    const rel = (a.rel || '').toLowerCase();
    if (!a.href || !/\b(icon|apple-touch-icon)\b/.test(rel) || /mask-icon/.test(rel)) continue;
    let url;
    try {
      url = new URL(a.href, base).href;
    } catch {
      continue;
    }
    if (!urlSegura(url)) continue;
    const tamanhos = (a.sizes || '').split(/\s+/).map((s) => Number(s.split('x')[0]) || 0);
    let tam = Math.max(0, ...tamanhos);
    if (!tam && /apple-touch-icon/.test(rel)) tam = 180;
    if (!tam && /\.svg(\?|$)/i.test(url)) tam = 512; // vetorial: nítido em qualquer tamanho
    lista.push({ url, tam });
  }
  return lista.sort((x, y) => y.tam - x.tam);
}

function corDoHtml(html) {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = atributos(m[0]);
    if ((a.name || '').toLowerCase() === 'theme-color') return corValida(a.content);
  }
  return null;
}

const ehImagem = (t) => t.startsWith('image/') || t === 'application/octet-stream';

async function iconeDeSite(url, iconeFixo) {
  let cor = null;
  const tentativas = [];
  if (iconeFixo) tentativas.push(iconeFixo);
  try {
    const { buf, url: final } = await baixar(url, MAX_HTML, (t) => t.includes('html'), true);
    const html = buf.toString('utf8');
    const doHtml = candidatosDoHtml(html, final).map((c) => c.url);
    if (new URL(final).host !== new URL(url).host) {
      // redirecionou para outro domínio (ex.: Agenda -> tela de login do Google):
      // o favicon do domínio original representa melhor o site
      tentativas.push(new URL('/favicon.ico', url).href, ...doHtml);
    } else {
      cor = corDoHtml(html);
      tentativas.push(...doHtml);
    }
    tentativas.push(new URL('/favicon.ico', final).href);
  } catch {
    tentativas.push(new URL('/favicon.ico', url).href);
  }
  for (const t of [...new Set(tentativas)].slice(0, 5)) {
    try {
      const { buf, tipo } = await baixar(t, MAX_IMG, ehImagem);
      const mime = tipo === 'application/octet-stream' ? (/\.ico(\?|$)/i.test(t) ? 'image/x-icon' : 'image/png') : tipo;
      return { img: `data:${mime};base64,${buf.toString('base64')}`, cor };
    } catch {
      /* próximo candidato */
    }
  }
  return { img: null, cor };
}

// ------------------------------------------------------------ apps da Store
// Lista dos pacotes instalados (comando fixo, sem nenhum dado vindo de fora)
let pacotes = null;
function listarPacotes() {
  if (!pacotes) {
    pacotes = new Promise((resolve) => {
      const script =
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' +
        'Get-AppxPackage | Select-Object PackageFamilyName, InstallLocation | ConvertTo-Json -Compress';
      execFile(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 30000, maxBuffer: 8 * 1024 * 1024 }, (erro, stdout) => {
        try {
          const lista = erro ? [] : [].concat(JSON.parse(String(stdout)));
          resolve(new Map(lista.filter((p) => p?.InstallLocation).map((p) => [p.PackageFamilyName, p.InstallLocation])));
        } catch {
          resolve(new Map());
        }
      });
    });
  }
  return pacotes;
}

// maior variante sem placa > maior targetsize > maior scale (sem alto contraste/tema claro)
function escolherVariante(arquivos, base) {
  const pontos = (nome) => {
    const resto = nome.slice(base.length).toLowerCase();
    if (!resto.endsWith('.png') || /contrast|lightunplated|theme-light|colorful/.test(resto)) return -1;
    const ts = resto.match(/targetsize-(\d+)/);
    if (ts) return Number(ts[1]) * (/altform-unplated/.test(resto) ? 10 : 5);
    const sc = resto.match(/scale-(\d+)/);
    if (sc) return Number(sc[1]) / 100 * 44 * 4;
    return resto === '.png' ? 44 : -1;
  };
  return arquivos.map((n) => [n, pontos(n)]).filter(([, p]) => p > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

async function iconeDeLoja(aumid) {
  const familia = aumid.split('!')[0];
  const local = (await listarPacotes()).get(familia);
  if (!local) return { img: null, cor: null };
  const manifesto = fs.readFileSync(path.join(local, 'AppxManifest.xml'), 'utf8');
  const logo = manifesto.match(/Square44x44Logo="([^"]+)"/)?.[1] ?? manifesto.match(/<Logo>([^<]+)<\/Logo>/)?.[1];
  const cor = corValida(manifesto.match(/BackgroundColor="([^"]+)"/)?.[1]);
  if (!logo) return { img: null, cor };
  const pasta = path.join(local, path.dirname(logo));
  if (!pasta.startsWith(local)) return { img: null, cor }; // manifesto não pode apontar para fora do pacote
  const base = path.basename(logo, path.extname(logo));
  const escolhido = escolherVariante(fs.readdirSync(pasta).filter((n) => n.startsWith(base)), base);
  if (!escolhido) return { img: null, cor };
  const buf = fs.readFileSync(path.join(pasta, escolhido));
  return { img: `data:image/png;base64,${buf.toString('base64')}`, cor };
}

// ------------------------------------------------------------ cache
class Icones {
  constructor({ pasta, iconeDeExe }) {
    this.pasta = pasta;
    this.iconeDeExe = iconeDeExe; // (caminho) => Promise<data URL | null>
    this.emAndamento = new Map();
  }

  arquivo(tipo, id) {
    return path.join(this.pasta, `${tipo}-${id}.json`);
  }

  ler(tipo, id) {
    try {
      return JSON.parse(fs.readFileSync(this.arquivo(tipo, id), 'utf8'));
    } catch {
      return null;
    }
  }

  // item: { id, nome, url? | abrir: {tipo, exe|aumid}, icone? }
  chaveDe(tipo, item) {
    if (tipo === 'site') return `${item.url} ${item.icone ?? ''}`;
    return item.abrir.tipo === 'exe' ? item.abrir.exe : item.abrir.aumid;
  }

  // o que já está no cache (rápido, para a primeira pintura)
  doCache(tipo, item) {
    const c = this.ler(tipo, item.id);
    const valido = c && c.chave === this.chaveDe(tipo, item);
    return { img: valido ? c.img : null, cor: (valido && c.cor) || corDoNome(item.nome) };
  }

  precisaAtualizar(tipo, item) {
    const c = this.ler(tipo, item.id);
    return !c || c.chave !== this.chaveDe(tipo, item) || Date.now() - c.em > VALIDADE_MS;
  }

  // busca de novo (no máximo uma vez por item ao mesmo tempo) e grava no cache
  atualizar(tipo, item) {
    const k = `${tipo}-${item.id}`;
    if (!this.emAndamento.has(k)) {
      const p = (async () => {
        let r = { img: null, cor: null };
        try {
          if (tipo === 'site') r = await iconeDeSite(item.url, item.icone);
          else if (item.abrir.tipo === 'exe') r = { img: fs.existsSync(item.abrir.exe) ? await this.iconeDeExe(item.abrir.exe) : null, cor: null };
          else r = await iconeDeLoja(item.abrir.aumid);
        } catch {
          /* sem ícone: fica a letra */
        }
        const anterior = this.ler(tipo, item.id);
        // falhou agora mas havia um ícone bom do mesmo destino: mantém o antigo
        const img = r.img ?? (anterior?.chave === this.chaveDe(tipo, item) ? anterior.img : null);
        const registro = { chave: this.chaveDe(tipo, item), img, cor: r.cor ?? anterior?.cor ?? null, em: Date.now() };
        fs.mkdirSync(this.pasta, { recursive: true });
        fs.writeFileSync(this.arquivo(tipo, item.id), JSON.stringify(registro));
        return { img, cor: registro.cor || corDoNome(item.nome) };
      })().finally(() => this.emAndamento.delete(k));
      this.emAndamento.set(k, p);
    }
    return this.emAndamento.get(k);
  }
}

module.exports = { Icones, candidatosDoHtml, escolherVariante, corDoNome };
