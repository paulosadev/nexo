// Módulo Sistema no processo principal: abre sites (no Chrome) e programas da
// lista liberada, bloqueia a tela e tira print. O volume fica no servidor do
// assistente (Core Audio); aqui só repassamos números validados.
//
// Todo programa é aberto com spawn(arquivo, [args]) e shell: false. Os únicos
// executáveis possíveis são o Chrome, o explorer.exe (para apps da Store), o
// rundll32 (bloquear), o DisplaySwitch (duplicar telas) e os .exe que estão no sistema.json.
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { validarLista, urlPesquisa, resumo } = require('./sistema-lista');

const WINDIR = process.env.SystemRoot || 'C:\\Windows';
const EXPLORER = path.join(WINDIR, 'explorer.exe');
const RUNDLL32 = path.join(WINDIR, 'System32', 'rundll32.exe');
const DISPLAYSWITCH = path.join(WINDIR, 'System32', 'DisplaySwitch.exe');
const ESPERA_DUPLICAR_MS = 4000; // limite para o Windows aplicar o modo duplicado
const RESERVA_DUPLICAR_MS = 2500; // sem como saber (ex.: teste), espera como o .bat (2 s) + folga
const REG = path.join(WINDIR, 'System32', 'reg.exe');

function lancar(arquivo, args = []) {
  return new Promise((resolve) => {
    let filho;
    try {
      filho = spawn(arquivo, args, { shell: false, detached: true, stdio: 'ignore', windowsHide: false });
    } catch (e) {
      resolve({ ok: false, erro: e.message });
      return;
    }
    filho.once('error', (e) => resolve({ ok: false, erro: e.code === 'ENOENT' ? 'Programa não encontrado.' : e.message }));
    filho.once('spawn', () => {
      filho.unref();
      resolve({ ok: true });
    });
  });
}

function lerRegistro(chave) {
  return new Promise((resolve) => {
    execFile(REG, ['query', chave, '/ve'], { windowsHide: true, timeout: 5000 }, (erro, stdout) => {
      if (erro) return resolve(null);
      const m = String(stdout).match(/REG_SZ\s+(.+\.exe)\s*$/im);
      resolve(m ? m[1].trim() : null);
    });
  });
}

class Sistema {
  constructor({ arquivo, exemplo, abrirExterno, capturarTela, pastaPrints, notificar, contarTelas, duplicarAoBloquear, abrirRecorte, lancador = lancar }) {
    this.arquivo = arquivo;
    this.exemplo = exemplo;
    this.abrirExterno = abrirExterno; // fallback sem Chrome (shell.openExternal, só https)
    this.capturarTela = capturarTela; // () => Promise<Buffer PNG>
    this.pastaPrints = pastaPrints;
    this.notificar = notificar;
    this.contarTelas = contarTelas; // () => número de telas ativas (screen.getAllDisplays)
    this.duplicarAoBloquear = duplicarAoBloquear ?? (() => false);
    this.abrirRecorte = abrirRecorte; // () => Promise: Ferramenta de Captura no modo recorte (Win+Shift+S)
    this.lancar = lancador; // injetável nos testes (nada é executado de verdade)
    this.cache = null; // { mtime, lista }
    this.chrome = undefined;
  }

  // ------------------------------------------------------------ lista liberada
  garantirArquivo() {
    if (fs.existsSync(this.arquivo)) return;
    fs.mkdirSync(path.dirname(this.arquivo), { recursive: true });
    fs.copyFileSync(this.exemplo, this.arquivo);
  }

  // relê o arquivo só quando ele muda (você edita e o Nexo já usa a versão nova)
  lista() {
    try {
      this.garantirArquivo();
      const mtime = fs.statSync(this.arquivo).mtimeMs;
      if (this.cache?.mtime === mtime) return this.cache.lista;
      const bruto = fs.readFileSync(this.arquivo, 'utf8').replace(/^\uFEFF/, ''); // BOM do Bloco de Notas
      let json;
      try {
        json = JSON.parse(bruto);
      } catch (e) {
        const lista = { sites: [], apps: [], erros: [`sistema.json com erro de sintaxe: ${e.message}`] };
        this.cache = { mtime, lista };
        return lista;
      }
      const lista = validarLista(json);
      this.cache = { mtime, lista };
      return lista;
    } catch (e) {
      return { sites: [], apps: [], erros: [`Não consegui ler o sistema.json: ${e.message}`] };
    }
  }

  resumo() {
    return { ok: true, dados: { ...resumo(this.lista()), arquivo: this.arquivo } };
  }

  // ------------------------------------------------------------ Chrome
  async acharChrome() {
    if (this.chrome !== undefined && (this.chrome === null || fs.existsSync(this.chrome))) return this.chrome;
    const appPaths = 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe';
    const candidatos = [
      await lerRegistro(`HKCU\\${appPaths}`),
      await lerRegistro(`HKLM\\${appPaths}`),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
    ];
    this.chrome = candidatos.find((c) => c && /chrome\.exe$/i.test(c) && fs.existsSync(c)) ?? null;
    return this.chrome;
  }

  // `url` já vem validada (da lista ou do modelo de pesquisa)
  async abrirNoChrome(url) {
    const chrome = await this.acharChrome();
    if (chrome) {
      const r = await lancar(chrome, [url]);
      if (r.ok) return r;
    }
    if (!/^https:\/\//.test(url)) return { ok: false, erro: 'Endereço inválido.' };
    await this.abrirExterno(url);
    return { ok: true, aviso: 'Chrome não encontrado; abri no navegador padrão.' };
  }

  // ------------------------------------------------------------ ações
  async abrirSite(id) {
    const site = this.lista().sites.find((s) => s.id === id);
    if (!site) return { ok: false, erro: 'Esse site não está na lista liberada.' };
    const r = await this.abrirNoChrome(site.url);
    return r.ok ? { ...r, dados: { nome: site.nome } } : r;
  }

  async pesquisar(onde, termo) {
    const url = urlPesquisa(onde, termo);
    if (!url) return { ok: false, erro: 'Pesquisa inválida.' };
    return this.abrirNoChrome(url);
  }

  async abrirApp(id) {
    const app = this.lista().apps.find((a) => a.id === id);
    if (!app) return { ok: false, erro: 'Esse programa não está na lista liberada.' };
    let r;
    if (app.abrir.tipo === 'exe') {
      if (!fs.existsSync(app.abrir.exe)) return { ok: false, erro: `Não achei o ${app.nome} em ${app.abrir.exe}.` };
      r = await lancar(app.abrir.exe);
    } else {
      // app da Store: o explorer abre pelo AUMID (um único argumento, sem shell)
      r = await lancar(EXPLORER, [`shell:AppsFolder\\${app.abrir.aumid}`]);
    }
    return r.ok ? { ok: true, dados: { nome: app.nome } } : { ok: false, erro: `Não consegui abrir o ${app.nome}: ${r.erro}` };
  }

  temApp(id) {
    return this.lista().apps.some((a) => a.id === id);
  }

  // Mesmo comportamento do BloquearDuplicado.bat do usuário: duplica as telas
  // (DisplaySwitch /clone), espera o Windows aplicar e bloqueia. Com uma tela só
  // (um monitor, ou já duplicado), apenas bloqueia.
  async bloquear() {
    let duplicou = false;
    if (this.duplicarAoBloquear() && (this.contarTelas?.() ?? 1) > 1) {
      const r = await this.lancar(DISPLAYSWITCH, ['/clone']);
      if (r.ok) {
        duplicou = true;
        await this.esperarUmaTela();
      }
    }
    const r = await this.lancar(RUNDLL32, ['user32.dll,LockWorkStation']);
    return r.ok ? { ok: true, dados: { duplicou } } : r;
  }

  async esperarUmaTela() {
    if (!this.contarTelas) return new Promise((ok) => setTimeout(ok, RESERVA_DUPLICAR_MS));
    const limite = Date.now() + ESPERA_DUPLICAR_MS;
    while (Date.now() < limite) {
      await new Promise((ok) => setTimeout(ok, 250));
      if (this.contarTelas() <= 1) {
        await new Promise((ok) => setTimeout(ok, 600)); // a imagem ainda assenta depois da troca
        return;
      }
    }
  }

  // Print: abre a Ferramenta de Captura no modo recorte (o mesmo do Win+Shift+S).
  // Se ela não estiver disponível, salva a tela inteira em Imagens\Nexo.
  async print() {
    if (this.abrirRecorte) {
      try {
        await this.abrirRecorte();
        return { ok: true, dados: { modo: 'recorte' } };
      } catch {
        /* sem a Ferramenta de Captura: cai no print salvo */
      }
    }
    return this.printSalvo();
  }

  async printSalvo() {
    try {
      const png = await this.capturarTela();
      fs.mkdirSync(this.pastaPrints, { recursive: true });
      const agora = new Date();
      const doisDigitos = (n) => String(n).padStart(2, '0');
      const nome =
        `Nexo ${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())} ` +
        `${doisDigitos(agora.getHours())}-${doisDigitos(agora.getMinutes())}-${doisDigitos(agora.getSeconds())}.png`;
      const destino = path.join(this.pastaPrints, nome);
      fs.writeFileSync(destino, png);
      this.notificar?.('Print salvo', `Imagens\\Nexo\\${nome}`);
      return { ok: true, dados: { modo: 'arquivo', arquivo: destino } };
    } catch (e) {
      return { ok: false, erro: `Não consegui tirar o print: ${e.message}` };
    }
  }
}

module.exports = { Sistema };
