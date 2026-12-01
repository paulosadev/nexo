// Testes sem Electron e sem efeitos reais: `npm run test:modulos`.
// - Lista liberada do Sistema: validação e montagem das URLs de pesquisa.
// - Música: cliente do Spotify contra uma API FALSA (nada toca, nada sai do PC).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { validarLista, urlPesquisa, caminhoExe } = require('./sistema-lista');
const { Musica, gerarPkce, normalizar } = require('./musica');
const { Sistema } = require('./sistema');
const { Preferencias } = require('./preferencias');
const crypto = require('crypto');

let falhas = 0;
function confere(condicao, descricao, extra = '') {
  console.log(`${condicao ? '  ok ' : 'FALHOU'}  ${descricao}${extra ? `  (${extra})` : ''}`);
  if (!condicao) falhas++;
}

// ------------------------------------------------------------------ Sistema
function testarLista() {
  console.log('Sistema: lista liberada');
  const env = { LOCALAPPDATA: 'C:\\Users\\x\\AppData\\Local', WINDIR: 'C:\\Windows' };
  const exemplo = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sistema.example.json'), 'utf8'));
  const l = validarLista(exemplo, env);
  confere(l.erros.length === 0, 'sistema.example.json é válido', l.erros.join(' | '));
  confere(l.sites.some((s) => s.id === 'focoaprova' && s.url === 'https://focoaprova.vercel.app/'), 'FocoAprova liberado');
  confere(l.apps.find((a) => a.id === 'vscode')?.abrir.exe === 'C:\\Users\\x\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe', 'expande %LOCALAPPDATA%');
  confere(l.apps.find((a) => a.id === 'calculadora')?.abrir.tipo === 'loja', 'app da Store pelo AUMID');

  const ruim = validarLista(
    {
      sites: [
        { id: 'http', nome: 'Sem https', url: 'http://exemplo.com' },
        { id: 'arquivo', nome: 'Arquivo', url: 'file:///C:/Windows/System32/cmd.exe' },
        { id: 'js', nome: 'JS', url: 'javascript:alert(1)' },
        { id: 'senha', nome: 'Com senha', url: 'https://user:pass@exemplo.com' },
        { id: 'Maiuscula', nome: 'Id ruim', url: 'https://exemplo.com' },
        { id: 'ok', nome: 'Ok', url: 'https://exemplo.com' },
        { id: 'ok', nome: 'Repetido', url: 'https://exemplo.com' },
      ],
      apps: [
        { id: 'cmd-args', nome: 'Com argumento', exe: 'C:\\Windows\\System32\\cmd.exe /c del *' },
        { id: 'relativo', nome: 'Relativo', exe: 'cmd.exe' },
        { id: 'rede', nome: 'Rede', exe: '\\\\servidor\\pasta\\x.exe' },
        { id: 'bat', nome: 'Script', exe: 'C:\\x\\script.bat' },
        { id: 'var', nome: 'Variável inexistente', exe: '%NAO_EXISTE%\\x.exe' },
        { id: 'dois', nome: 'Exe e loja', exe: 'C:\\x.exe', loja: 'A.B_abc!App' },
        { id: 'aumid', nome: 'AUMID ruim', loja: 'cmd.exe /c calc' },
      ],
    },
    env,
  );
  confere(ruim.sites.length === 1 && ruim.sites[0].id === 'ok', 'só o site https válido passa', ruim.sites.map((s) => s.id).join(','));
  confere(ruim.apps.length === 0, 'nenhum app perigoso passa', ruim.apps.map((a) => a.id).join(','));
  confere(ruim.erros.length === 13, 'cada item inválido gera um erro', `${ruim.erros.length} erros`);
  confere(validarLista(null).erros.length === 1, 'JSON vazio não quebra');
  confere(caminhoExe('C:\\a\\..\\Windows\\notepad.exe', env) === 'C:\\Windows\\notepad.exe', 'normaliza "..".');

  console.log('Sistema: pesquisa');
  confere(
    urlPesquisa('youtube', 'lofi para estudar') === 'https://www.youtube.com/results?search_query=lofi%20para%20estudar',
    'YouTube com termo codificado',
  );
  confere(urlPesquisa('google', 'a&b=c#x') === 'https://www.google.com/search?q=a%26b%3Dc%23x', 'caracteres especiais não escapam do parâmetro');
  confere(urlPesquisa('google', '  \n  ') === null, 'termo vazio recusado');
  confere(urlPesquisa('bing', 'x') === null, 'só YouTube e Google');
  confere(urlPesquisa('google', 'x'.repeat(500)).length < 260, 'termo limitado a 200 caracteres');
}

// ------------------------------------------------------------------ Música (API falsa)
function respostaJson(status, corpo, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
    json: async () => {
      if (corpo === undefined) throw new Error('sem corpo');
      return corpo;
    },
  };
}

function apiFalsa() {
  const estado = {
    chamadas: [],
    dispositivos: [],
    appAberto: false,
    tokenValido: 'acesso-2',
    renovacoes: 0,
  };
  const fetch = async (url, opcoes = {}) => {
    const u = new URL(url);
    const metodo = opcoes.method || 'GET';
    estado.chamadas.push(`${metodo} ${u.pathname}${u.search}`);
    if (u.host === 'accounts.spotify.com') {
      estado.renovacoes++;
      const corpo = new URLSearchParams(opcoes.body);
      if (corpo.get('refresh_token') === 'revogado') return respostaJson(400, { error: 'invalid_grant' });
      return respostaJson(200, { access_token: 'acesso-2', expires_in: 3600 });
    }
    if (opcoes.headers.Authorization !== `Bearer ${estado.tokenValido}`) return respostaJson(401, { error: { status: 401 } });
    const rota = `${metodo} ${u.pathname}`;
    switch (rota) {
      case 'GET /v1/me/player/devices':
        return respostaJson(200, { devices: estado.appAberto ? estado.dispositivos : [] });
      case 'PUT /v1/me/player':
        return respostaJson(204);
      case 'GET /v1/search':
        // o Spotify real responde 403 "Insufficient client scope" (falta user-read-private)
        if (u.searchParams.has('market')) return respostaJson(403, { error: { message: 'Insufficient client scope' } });
        return respostaJson(200, {
          tracks: { items: [{ uri: 'spotify:track:1', name: 'Clair de Lune', artists: [{ name: 'Debussy' }], album: { uri: 'spotify:album:suite' } }] },
          playlists: { items: [null, { uri: 'spotify:playlist:pub', name: 'Foco Público' }] },
        });
      case 'GET /v1/me/playlists':
        return respostaJson(200, { items: [{ uri: 'spotify:playlist:minha', name: 'Estudo Profundo' }], next: null });
      case 'PUT /v1/me/player/play':
        estado.ultimoPlay = JSON.parse(opcoes.body ?? '{}');
        estado.tocando = true;
        return respostaJson(204);
      case 'PUT /v1/me/player/pause':
        if (!estado.tocando) return respostaJson(403, { error: { message: 'Player command failed: Restriction violated' } });
        estado.tocando = false;
        return respostaJson(204);
      case 'GET /v1/me/player':
        return respostaJson(200, { is_playing: !!estado.tocando, device: { name: 'MEU-PC' }, item: null });
      case 'PUT /v1/me/player/seek':
        estado.seek = Number(u.searchParams.get('position_ms'));
        return respostaJson(204);
      case 'POST /v1/me/player/next':
        return respostaJson(429, { error: { status: 429 } }, { 'retry-after': '3' });
      default:
        return respostaJson(404, { error: { message: 'rota falsa inexistente' } });
    }
  };
  return { estado, fetch };
}

async function testarMusica() {
  console.log('Música: PKCE e normalização');
  const { verificador, desafio } = gerarPkce();
  const esperado = crypto.createHash('sha256').update(verificador).digest('base64url');
  confere(desafio === esperado && /^[A-Za-z0-9_-]{43,128}$/.test(verificador), 'desafio S256 bate com o verificador');
  confere(normalizar('Músicas p/ Estudar!') === 'musicas p estudar', 'normaliza nomes');

  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-teste-musica-'));
  try {
    const { estado, fetch } = apiFalsa();
    const cofre = {
      disponivel: () => true,
      cifrar: (t) => Buffer.from([...Buffer.from(t)].map((b) => b ^ 0x5a)), // "cifra" de teste
      decifrar: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString(),
    };
    const m = new Musica({
      pastaDados: pasta,
      cofre,
      fetch,
      nomePc: 'MEU-PC',
      abrirNavegador: () => {},
      abrirAppSpotify: async () => {
        estado.appAberto = true;
        estado.dispositivos = [
          { id: 'celular', type: 'Smartphone', name: 'Celular', is_active: false },
          { id: 'pc', type: 'Computer', name: 'meu-pc', is_active: false },
        ];
        return { ok: true };
      },
    });

    console.log('Música: configuração e tokens');
    confere(!m.salvarClientId('curto').ok, 'Client ID inválido recusado');
    confere(m.salvarClientId('0123456789abcdef0123456789abcdef').ok, 'Client ID válido salvo');
    confere(m.situacao().configurado && !m.situacao().conectado, 'configurado, ainda sem login');
    // token já vencido: a primeira chamada precisa renovar
    m.salvarTokens({ acesso: 'acesso-1', renovacao: 'renova-1', expiraEm: Date.now() - 1000 });
    const bruto = fs.readFileSync(path.join(pasta, 'tokens.bin'), 'utf8');
    confere(!bruto.includes('renova-1'), 'tokens não ficam em texto puro no disco');

    console.log('Música: tocar sem dispositivo ativo');
    const r = await m.tocar({ busca: 'clair de lune' });
    confere(r.nome === 'Clair de Lune' && r.artista === 'Debussy', 'achou a música', JSON.stringify(r));
    confere(estado.renovacoes === 1, 'renovou o token vencido uma vez');
    confere(estado.appAberto, 'abriu o app do Spotify');
    confere(estado.chamadas.includes('PUT /v1/me/player'), 'transferiu a reprodução para o PC');
    confere(estado.chamadas.includes('PUT /v1/me/player/play?device_id=pc'), 'tocou no dispositivo do PC (não no celular)');
    confere(
      estado.ultimoPlay?.context_uri === 'spotify:album:suite' && estado.ultimoPlay?.offset?.uri === 'spotify:track:1',
      'música avulsa toca dentro do álbum (próxima tem fila)',
      JSON.stringify(estado.ultimoPlay),
    );

    console.log('Música: playlist própria primeiro');
    const p = await m.tocar({ busca: 'estudo profundo', tipo: 'playlist' });
    confere(p.nome === 'Estudo Profundo', 'usou a playlist do usuário', p.nome);
    estado.dispositivos[1].is_active = true;
    const pub = await m.tocar({ busca: 'foco', tipo: 'playlist' });
    confere(pub.nome === 'Foco Público', 'sem playlist própria, cai na busca (ignorando itens nulos)', pub.nome);

    console.log('Música: pausar e posição');
    await m.pausar();
    confere(!estado.tocando, 'pausou');
    let erroPausa = null;
    try {
      await m.pausar();
    } catch (e) {
      erroPausa = e;
    }
    confere(!erroPausa, 'pausar já pausado não é erro', erroPausa?.message);
    await m.posicao(83000);
    confere(estado.seek === 83000, 'seek para 1:23');

    console.log('Música: erros');
    let erro = null;
    try {
      await m.proxima();
    } catch (e) {
      erro = e;
    }
    confere(erro?.status === 429 && /3s/.test(erro.message), '429 vira mensagem amigável', erro?.message);
    erro = null;
    try {
      await m.tocar({ busca: '   ' });
    } catch (e) {
      erro = e;
    }
    confere(!!erro, 'busca vazia recusada');
    erro = null;
    try {
      await m.volume(150);
    } catch (e) {
      erro = e;
    }
    confere(!!erro, 'volume fora de 0-100 recusado');

    console.log('Música: token revogado');
    m.salvarTokens({ acesso: 'velho', renovacao: 'revogado', expiraEm: Date.now() - 1 });
    erro = null;
    try {
      await m.pausar();
    } catch (e) {
      erro = e;
    }
    confere(!!erro && !m.situacao().conectado, 'refresh revogado desconecta (pede login de novo)', erro?.message);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

async function testarBloqueio() {
  console.log('Sistema: bloquear (lançador falso, nada é executado)');
  const cenario = async ({ telas, duplicar, aplica = true }) => {
    const chamadas = [];
    let n = telas;
    const s = new Sistema({
      contarTelas: () => n,
      duplicarAoBloquear: () => duplicar,
      lancador: async (arq, args) => {
        chamadas.push(`${path.basename(arq)} ${args.join(' ')}`);
        if (/DisplaySwitch/i.test(arq) && aplica) setTimeout(() => (n = 1), 300);
        return { ok: true };
      },
    });
    const t0 = Date.now();
    const r = await s.bloquear();
    return { chamadas, r, ms: Date.now() - t0 };
  };
  let c = await cenario({ telas: 2, duplicar: true });
  confere(
    c.chamadas.join(' | ') === 'DisplaySwitch.exe /clone | rundll32.exe user32.dll,LockWorkStation' && c.r.dados.duplicou,
    'duas telas: duplica e depois bloqueia',
    `${c.chamadas.join(' | ')} em ${c.ms} ms`,
  );
  confere(c.ms < 2000, 'espera só até o Windows aplicar o modo duplicado', `${c.ms} ms`);
  c = await cenario({ telas: 1, duplicar: true });
  confere(c.chamadas.join(' | ') === 'rundll32.exe user32.dll,LockWorkStation', 'uma tela: só bloqueia, sem erro');
  c = await cenario({ telas: 2, duplicar: false });
  confere(c.chamadas.length === 1, 'opção desligada: só bloqueia');
  c = await cenario({ telas: 2, duplicar: true, aplica: false });
  confere(c.chamadas.length === 2 && c.ms >= 3900 && c.ms < 5000, 'se a troca não vier, bloqueia mesmo assim após o limite', `${c.ms} ms`);

  console.log('Sistema: print');
  const pasta0 = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-teste-print-'));
  try {
    let abriu = 0;
    let s = new Sistema({ abrirRecorte: async () => abriu++, capturarTela: async () => Buffer.from('png'), pastaPrints: pasta0 });
    let r = await s.print();
    confere(r.ok && r.dados.modo === 'recorte' && abriu === 1 && fs.readdirSync(pasta0).length === 0, 'abre a Ferramenta de Captura (nada salvo)');
    s = new Sistema({ abrirRecorte: async () => { throw new Error('sem handler'); }, capturarTela: async () => Buffer.from('png'), pastaPrints: pasta0 });
    r = await s.print();
    confere(r.ok && r.dados.modo === 'arquivo' && fs.readdirSync(pasta0).length === 1, 'sem a ferramenta: salva a tela em Imagens\\Nexo');
  } finally {
    fs.rmSync(pasta0, { recursive: true, force: true });
  }

  console.log('Preferências');
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-teste-pref-'));
  try {
    const p = new Preferencias(pasta);
    confere(p.obter('duplicarAoBloquear') === true, 'duplicar ao bloquear vem ligado');
    confere(p.definir('duplicarAoBloquear', false) && new Preferencias(pasta).obter('duplicarAoBloquear') === false, 'desligar fica salvo');
    confere(!p.definir('duplicarAoBloquear', 'sim') && !p.definir('qualquer', true), 'recusa tipo errado e chave desconhecida');
    fs.writeFileSync(path.join(pasta, 'preferencias.json'), '{"duplicarAoBloquear": "x", "extra": 1}');
    confere(new Preferencias(pasta).obter('duplicarAoBloquear') === true && !('extra' in new Preferencias(pasta).todas()), 'arquivo editado com lixo volta ao padrão');
    confere(p.definir('atalho', 'CommandOrControl+Alt+N') && !p.definir('atalho', 'N') && !p.definir('atalho', 'Shift+Shift+A') && !p.definir('atalho', 'Ctrl+&& calc'), 'atalho: precisa de modificador e tecla válida');
    confere(p.definir('ordemAbas', ['sistema', 'inicio', 'foco', 'casa', 'musica']) && !p.definir('ordemAbas', ['inicio', 'foco', 'foco', 'casa', 'musica']) && !p.definir('ordemAbas', ['foco']), 'ordem das abas: só permutações dos módulos');
    fs.writeFileSync(path.join(pasta, 'preferencias.json'), '{"ordemAbas": ["sistema", "foco", "casa", "musica"]}');
    confere(JSON.stringify(new Preferencias(pasta).obter('ordemAbas')) === JSON.stringify(['inicio', 'sistema', 'foco', 'casa', 'musica']), 'ordem salva antes da aba Início: mantida, com o Início na frente');
    confere(p.definir('cidade', 'Recife') && !p.definir('cidade', '<script>') && !p.definir('cidade', 'x'.repeat(81)), 'cidade: texto curto, sem < >');
    confere(p.definir('casaApelidos', { abc_1: { nome: 'Luz do quarto', icone: 'lampada' } }) && !p.definir('casaApelidos', { 'x y': { nome: 'a' } }) && !p.definir('casaApelidos', { a: { icone: '<svg>' } }), 'apelidos da Casa validados');
    confere(!p.definir('pilulaMostra', 'tudo') && p.definir('pilulaMostra', 'timer'), 'pílula mostra: só opções conhecidas');
    confere(p.definir('monitor', '2528732444') && !p.definir('monitor', '../x'), 'monitor: principal ou id numérico');
    confere(p.obter('somAtivacao') === true && p.definir('somAtivacao', false) && !p.definir('somAtivacao', 'nao'), 'som ao ativar: ligado por padrão e só booleano');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

(async () => {
  testarLista();
  await testarBloqueio();
  await testarMusica();
  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
