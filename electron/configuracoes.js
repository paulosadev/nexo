// Janela de Configurações (nativa, estilo Windows 11) e o que só ela usa:
// editor da lista liberada do Sistema, programas instalados, atalho, monitor.
//
// SEGURANÇA: a lista editada aqui passa pelo MESMO validarLista() antes de ser
// gravada; se houver qualquer erro, nada é salvo. Os programas instalados vêm
// de um script PowerShell fixo (sem nenhum dado de fora).
const { BrowserWindow, dialog, ipcMain, nativeTheme, screen, shell, app } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { validarLista, caminhoExe, ID } = require('./sistema-lista');

const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const GITHUB = 'https://github.com/paulosadev/nexo';
const LEIA_ME =
  'Lista liberada do módulo Sistema. O Nexo só abre o que estiver aqui. Edite pela tela de Configurações ' +
  '(ou aqui mesmo). Sites: só https. Apps: "exe" (caminho completo, aceita %VARIAVEL%) ou "loja" (id do app da Microsoft Store).';

// atalhos do Menu Iniciar (.lnk para .exe) e apps da Store; nenhum dado de fora entra no script
const SCRIPT_PROGRAMAS = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$sh = New-Object -ComObject WScript.Shell
$pastas = @("$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs", "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs")
$exes = Get-ChildItem $pastas -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object {
  $l = $sh.CreateShortcut($_.FullName)
  if ($l.TargetPath -match '\\.exe$' -and $l.TargetPath -notmatch '(?i)unins|uninstall|setup' -and (Test-Path $l.TargetPath)) {
    [pscustomobject]@{ nome = $_.BaseName; exe = $l.TargetPath }
  }
}
$loja = Get-StartApps | Where-Object { $_.AppID -match '^[A-Za-z0-9.-]+_[a-z0-9]+![A-Za-z0-9._-]+$' } | ForEach-Object {
  [pscustomobject]@{ nome = $_.Name; loja = $_.AppID }
}
@($exes) + @($loja) | Sort-Object nome -Unique | ConvertTo-Json -Compress
`;

let programas = null;
function programasInstalados() {
  if (!programas) {
    programas = new Promise((resolve) => {
      execFile(
        POWERSHELL,
        ['-NoProfile', '-NonInteractive', '-Command', SCRIPT_PROGRAMAS],
        { windowsHide: true, timeout: 60000, maxBuffer: 16 * 1024 * 1024 },
        (erro, stdout) => {
          try {
            const lista = erro ? [] : [].concat(JSON.parse(String(stdout) || '[]'));
            resolve(lista.filter((p) => p && typeof p.nome === 'string' && (p.exe || p.loja)));
          } catch {
            resolve([]);
          }
        },
      );
    }).then((l) => {
      if (!l.length) programas = null; // falhou: tenta de novo na próxima vez
      return l;
    });
  }
  return programas;
}

// lista bruta (como está no arquivo) só com os itens válidos, para o editor
function listaParaEditar(arquivo) {
  let json = {};
  try {
    json = JSON.parse(fs.readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    /* vazio */
  }
  const validos = validarLista(json);
  const ok = (tipo) => new Set(validos[tipo].map((x) => x.id));
  const limpar = (x, campos) => Object.fromEntries(campos.filter((c) => x[c] !== undefined).map((c) => [c, x[c]]));
  return {
    sites: (json.sites ?? []).filter((s) => ok('sites').has(s?.id)).map((s) => limpar(s, ['id', 'nome', 'url', 'apelidos', 'icone'])),
    apps: (json.apps ?? []).filter((a) => ok('apps').has(a?.id)).map((a) => limpar(a, ['id', 'nome', 'apelidos', 'exe', 'loja'])),
    erros: validos.erros,
  };
}

function registrarConfiguracoes(ctx) {
  const { preferencias, sistema, casa, assistente, musica, icone, preload, carregarPagina, aplicarPreferencia, enviarTodos } = ctx;
  let janela = null;

  function abrir(secao) {
    if (janela && !janela.isDestroyed()) {
      if (secao) janela.webContents.send('config:secao', secao);
      janela.show();
      janela.focus();
      return;
    }
    nativeTheme.themeSource = 'dark'; // Mica escura, combinando com o Nexo
    janela = new BrowserWindow({
      width: 1000,
      height: 680,
      minWidth: 820,
      minHeight: 540,
      title: 'Configurações do Nexo',
      icon: icone,
      show: false,
      backgroundColor: '#00000000',
      backgroundMaterial: 'mica',
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#00000000', symbolColor: '#e4edf7', height: 40 },
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    janela.setMenu(null);
    carregarPagina(janela, 'configuracoes.html', secao ? `?secao=${encodeURIComponent(secao)}` : '');
    janela.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    janela.once('ready-to-show', () => janela.show());
    janela.on('closed', () => {
      janela = null;
    });
  }

  // ------------------------------------------------------------ geral
  // erro aqui não pode virar a caixa de erro do Electron (ela trava o processo principal)
  const abrirSeguro = (secao) => {
    try {
      abrir(secao);
    } catch (e) {
      console.error('Não consegui abrir as Configurações:', e);
    }
  };
  ipcMain.on('config:abrir', (_e, secao) => abrirSeguro(typeof secao === 'string' ? secao : null));

  ipcMain.handle('config:estado', () => ({
    ok: true,
    dados: {
      versao: app.getVersion(),
      empacotado: app.isPackaged,
      iniciarComWindows: app.getLoginItemSettings().openAtLogin,
      monitores: screen.getAllDisplays().map((d, i) => ({
        id: String(d.id),
        nome: d.label || `Tela ${i + 1}`,
        tamanho: `${d.size.width} × ${d.size.height}`,
        principal: d.id === screen.getPrimaryDisplay().id,
      })),
      pastaDados: ctx.pastaNexo,
      github: GITHUB,
    },
  }));

  ipcMain.handle('config:iniciar-com-windows', (_e, ligado) => {
    if (!app.isPackaged) return { ok: false, erro: 'Só na versão instalada.' };
    app.setLoginItemSettings({ openAtLogin: !!ligado });
    return { ok: true, dados: app.getLoginItemSettings().openAtLogin };
  });

  // muda a preferência e aplica o efeito (atalho, monitor...) na hora
  ipcMain.handle('preferencias:definir', (_e, chave, valor) => {
    const anterior = preferencias.obter(String(chave));
    if (!preferencias.definir(String(chave), valor)) return { ok: false, erro: 'Valor inválido' };
    const efeito = aplicarPreferencia(String(chave), valor);
    if (efeito?.ok === false) {
      preferencias.definir(String(chave), anterior); // não deu (ex.: atalho em uso): desfaz
      return efeito;
    }
    enviarTodos('preferencias:mudou', preferencias.todas());
    return { ok: true, dados: preferencias.todas() };
  });

  ipcMain.handle('config:abrir-pasta', () => shell.openPath(ctx.pastaNexo).then((e) => (e ? { ok: false, erro: e } : { ok: true })));
  ipcMain.handle('config:abrir-github', () => shell.openExternal(GITHUB).then(() => ({ ok: true })));
  ipcMain.handle('config:reiniciar-servidores', async () => {
    casa.encerrar();
    assistente.encerrar();
    await Promise.all([casa.iniciar(), assistente.iniciar()]);
    return { ok: true, dados: { casa: casa.status, assistente: assistente.status } };
  });

  // ------------------------------------------------------------ Sistema (editor visual)
  ipcMain.handle('config:sistema-lista', () => ({ ok: true, dados: listaParaEditar(sistema.arquivo) }));

  ipcMain.handle('config:sistema-salvar', (_e, lista) => {
    if (!lista || !Array.isArray(lista.sites) || !Array.isArray(lista.apps)) return { ok: false, erro: 'Pedido inválido' };
    if (lista.sites.length > 60 || lista.apps.length > 60) return { ok: false, erro: 'Itens demais (máximo 60 de cada).' };
    const json = { _leia_me: LEIA_ME, sites: lista.sites, apps: lista.apps };
    const v = validarLista(json);
    if (v.erros.length) return { ok: false, erro: v.erros[0], erros: v.erros };
    sistema.garantirArquivo();
    fs.copyFileSync(sistema.arquivo, `${sistema.arquivo}.bak`); // uma cópia da versão anterior
    fs.writeFileSync(sistema.arquivo, JSON.stringify(json, null, 2));
    enviarTodos('sistema:mudou');
    return { ok: true, dados: listaParaEditar(sistema.arquivo) };
  });

  ipcMain.handle('config:programas', async () => ({ ok: true, dados: await programasInstalados() }));

  ipcMain.handle('config:escolher-exe', async () => {
    const r = await dialog.showOpenDialog(janela ?? undefined, {
      title: 'Escolher programa',
      properties: ['openFile'],
      filters: [{ name: 'Programas', extensions: ['exe'] }],
    });
    if (r.canceled || !r.filePaths[0]) return { ok: false, cancelado: true };
    const exe = caminhoExe(r.filePaths[0], process.env);
    if (!exe) return { ok: false, erro: 'Escolha um arquivo .exe.' };
    return { ok: true, dados: { exe, nome: path.basename(exe, path.extname(exe)) } };
  });

  // ícone de um item ainda não salvo (pré-visualização no editor)
  ipcMain.handle('config:icone-previa', async (_e, tipo, item) => {
    if (!['site', 'app'].includes(tipo) || !item || !ID.test(String(item.id))) return { ok: false };
    const v = validarLista(tipo === 'site' ? { sites: [item] } : { apps: [item] });
    const valido = (tipo === 'site' ? v.sites : v.apps)[0];
    if (!valido) return { ok: false };
    return { ok: true, dados: await ctx.icones.atualizar(tipo, valido) };
  });

  // ------------------------------------------------------------ Música
  ipcMain.handle('config:musica-perfil', async () => {
    try {
      const eu = await musica.api('GET', '/me');
      const foto = (eu?.images ?? []).sort((a, b) => (a.width ?? 0) - (b.width ?? 0)).find((i) => (i.width ?? 64) >= 64) ?? eu?.images?.[0];
      return { ok: true, dados: { nome: eu?.display_name || eu?.id || 'Conta do Spotify', foto: foto?.url ?? null } };
    } catch (e) {
      return { ok: false, erro: e.message };
    }
  });

  return { abrir: abrirSeguro };
}

module.exports = { registrarConfiguracoes, listaParaEditar };
