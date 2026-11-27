// Módulo Música: Spotify Web API com OAuth PKCE (sem Client Secret).
//
// - Client ID em %APPDATA%\Nexo\musica\config.json (não é segredo, mas fica fora do git).
// - Tokens em %APPDATA%\Nexo\musica\tokens.bin, cifrados com o safeStorage do
//   Electron (DPAPI do Windows: só este usuário, neste PC, consegue ler).
// - Retorno do login em http://127.0.0.1:8767/callback (IP literal, nunca
//   "localhost"; a porta é fixa porque precisa estar cadastrada no app do Spotify).
//
// Sem import do Electron: safeStorage, fetch e o "abrir app" são injetados,
// então dá pra testar com `node` e uma API falsa.
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const PORTA_RETORNO = 8767;
const REDIRECT_URI = `http://127.0.0.1:${PORTA_RETORNO}/callback`;
const ESCOPOS = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'playlist-read-private',
].join(' ');
const CONTAS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const TEMPO_LOGIN_MS = 5 * 60 * 1000;
const ESPERA_APP_MS = 20000;
const CLIENT_ID = /^[0-9a-f]{32}$/i;
const TIPOS = ['track', 'artist', 'album', 'playlist'];

const base64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function gerarPkce() {
  const verificador = base64url(crypto.randomBytes(64));
  const desafio = base64url(crypto.createHash('sha256').update(verificador).digest());
  return { verificador, desafio };
}

// minúsculas, sem acento e sem pontuação: "Músicas p/ Estudar!" -> "musicas p estudar"
function normalizar(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

class ErroSpotify extends Error {
  constructor(mensagem, { status = 0, motivo = null } = {}) {
    super(mensagem);
    this.status = status;
    this.motivo = motivo;
  }
}

function paginaRetorno(titulo, texto) {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${titulo}</title>
  <body style="margin:0;height:100vh;display:grid;place-items:center;background:#0c131b;color:#e4edf7;font-family:Segoe UI,sans-serif">
  <div style="text-align:center"><h2 style="color:#9bcbff;margin:0 0 8px">${titulo}</h2>
  <p style="color:#93aac2;margin:0">${texto}</p></div></body></html>`;
}

class Musica {
  constructor({ pastaDados, cofre, abrirNavegador, abrirAppSpotify, fetch: f = globalThis.fetch, nomePc = os.hostname() }) {
    this.pasta = pastaDados;
    this.cofre = cofre; // { disponivel(), cifrar(texto) -> Buffer, decifrar(Buffer) -> texto }
    this.abrirNavegador = abrirNavegador;
    this.abrirAppSpotify = abrirAppSpotify; // () => Promise<{ok, erro?}>
    this.fetch = f;
    this.nomePc = nomePc;
    this.tokens = undefined; // undefined = não lido ainda; null = desconectado
    this.renovando = null;
    this.servidorLogin = null;
  }

  // ------------------------------------------------------------ arquivos
  get arquivoConfig() {
    return path.join(this.pasta, 'config.json');
  }

  get arquivoTokens() {
    return path.join(this.pasta, 'tokens.bin');
  }

  clientId() {
    try {
      const id = JSON.parse(fs.readFileSync(this.arquivoConfig, 'utf8')).client_id;
      return CLIENT_ID.test(id ?? '') ? id : null;
    } catch {
      return null;
    }
  }

  salvarClientId(id) {
    const limpo = String(id ?? '').trim();
    if (!CLIENT_ID.test(limpo)) return { ok: false, erro: 'O Client ID tem 32 caracteres (letras de a-f e números).' };
    fs.mkdirSync(this.pasta, { recursive: true });
    fs.writeFileSync(this.arquivoConfig, JSON.stringify({ client_id: limpo }, null, 2));
    this.apagarTokens(); // tokens de outro app não servem
    return { ok: true };
  }

  lerTokens() {
    if (this.tokens !== undefined) return this.tokens;
    this.tokens = null;
    try {
      if (fs.existsSync(this.arquivoTokens) && this.cofre.disponivel()) {
        this.tokens = JSON.parse(this.cofre.decifrar(fs.readFileSync(this.arquivoTokens)));
      }
    } catch {
      this.tokens = null; // arquivo de outro usuário/PC ou corrompido: pede login de novo
    }
    return this.tokens;
  }

  salvarTokens(t) {
    this.tokens = t;
    fs.mkdirSync(this.pasta, { recursive: true });
    fs.writeFileSync(this.arquivoTokens, this.cofre.cifrar(JSON.stringify(t)));
  }

  apagarTokens() {
    this.tokens = null;
    fs.rmSync(this.arquivoTokens, { force: true });
  }

  situacao() {
    const configurado = !!this.clientId();
    return { configurado, conectado: configurado && !!this.lerTokens(), redirectUri: REDIRECT_URI };
  }

  // ------------------------------------------------------------ login (PKCE)
  conectar() {
    const clientId = this.clientId();
    if (!clientId) return Promise.resolve({ ok: false, erro: 'Cole o Client ID do app do Spotify primeiro.' });
    if (!this.cofre.disponivel()) return Promise.resolve({ ok: false, erro: 'O Windows não liberou o cofre (DPAPI) para guardar o login.' });
    this.servidorLogin?.close();

    const { verificador, desafio } = gerarPkce();
    const estado = base64url(crypto.randomBytes(16));
    const url = new URL(`${CONTAS}/authorize`);
    url.search = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: REDIRECT_URI,
      code_challenge_method: 'S256',
      code_challenge: desafio,
      state: estado,
      scope: ESCOPOS,
    }).toString();

    return new Promise((resolve) => {
      const fim = (resultado) => {
        clearTimeout(limite);
        this.servidorLogin?.close();
        this.servidorLogin = null;
        resolve(resultado);
      };
      const limite = setTimeout(() => fim({ ok: false, erro: 'Tempo esgotado. Tente conectar de novo.' }), TEMPO_LOGIN_MS);

      const servidor = http.createServer(async (req, res) => {
        const u = new URL(req.url, REDIRECT_URI);
        if (u.pathname !== '/callback') return res.writeHead(404).end();
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        const code = u.searchParams.get('code');
        if (u.searchParams.get('state') !== estado) {
          res.end(paginaRetorno('Não deu certo', 'Resposta de login inesperada. Tente de novo pelo Nexo.'));
          return fim({ ok: false, erro: 'Resposta de login inválida (state).' });
        }
        if (!code) {
          res.end(paginaRetorno('Não deu certo', 'O login foi cancelado.'));
          return fim({ ok: false, erro: 'Login cancelado.' });
        }
        try {
          await this.trocarCodigo(clientId, code, verificador);
          res.end(paginaRetorno('Spotify conectado', 'Pode fechar esta aba e voltar pro Nexo.'));
          fim({ ok: true });
        } catch (e) {
          res.end(paginaRetorno('Não deu certo', 'Não consegui concluir o login.'));
          fim({ ok: false, erro: e.message });
        }
      });
      servidor.on('error', (e) =>
        fim({ ok: false, erro: e.code === 'EADDRINUSE' ? `A porta ${PORTA_RETORNO} está ocupada por outro programa.` : e.message }),
      );
      this.servidorLogin = servidor;
      servidor.listen(PORTA_RETORNO, '127.0.0.1', () => this.abrirNavegador(url.toString()));
    });
  }

  async pedirToken(corpo) {
    const r = await this.fetch(`${CONTAS}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(corpo).toString(),
      signal: AbortSignal.timeout(15000),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new ErroSpotify(json.error_description || json.error || `Erro ${r.status} no login`, { status: r.status, motivo: json.error });
    return json;
  }

  async trocarCodigo(clientId, code, verificador) {
    const t = await this.pedirToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verificador,
    });
    this.salvarTokens({ acesso: t.access_token, renovacao: t.refresh_token, expiraEm: Date.now() + t.expires_in * 1000 });
  }

  // várias chamadas ao mesmo tempo esperam a MESMA renovação
  renovar() {
    if (!this.renovando) {
      this.renovando = (async () => {
        const atual = this.lerTokens();
        if (!atual?.renovacao) throw new ErroSpotify('Conecte o Spotify no painel Música.', { status: 401 });
        try {
          const t = await this.pedirToken({ grant_type: 'refresh_token', refresh_token: atual.renovacao, client_id: this.clientId() });
          // o Spotify pode girar o refresh token; se não mandar um novo, o antigo continua valendo
          this.salvarTokens({ acesso: t.access_token, renovacao: t.refresh_token || atual.renovacao, expiraEm: Date.now() + t.expires_in * 1000 });
        } catch (e) {
          if (e.motivo === 'invalid_grant') {
            this.apagarTokens(); // acesso revogado ou expirado: login de novo
            throw new ErroSpotify('O login do Spotify expirou. Conecte de novo no painel Música.', { status: 401 });
          }
          throw e;
        }
      })().finally(() => {
        this.renovando = null;
      });
    }
    return this.renovando;
  }

  async tokenAcesso() {
    const t = this.lerTokens();
    if (!t) throw new ErroSpotify('Conecte o Spotify no painel Música.', { status: 401 });
    if (Date.now() > t.expiraEm - 60000) await this.renovar();
    return this.tokens.acesso;
  }

  // ------------------------------------------------------------ Web API
  async api(metodo, caminho, { query, corpo, repetiu = false } = {}) {
    const url = new URL(API + caminho);
    if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    let r;
    try {
      r = await this.fetch(url, {
        method: metodo,
        headers: { Authorization: `Bearer ${await this.tokenAcesso()}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) {
      if (e instanceof ErroSpotify) throw e;
      throw new ErroSpotify('Sem conexão com o Spotify.');
    }
    if (r.status === 401 && !repetiu) {
      await this.renovar();
      return this.api(metodo, caminho, { query, corpo, repetiu: true });
    }
    if (r.status === 204 || r.status === 202) return null;
    const json = await r.json().catch(() => null);
    if (r.ok) return json;
    if (r.status === 429) {
      const s = Number(r.headers.get('retry-after')) || 0;
      throw new ErroSpotify(`O Spotify pediu pra esperar${s ? ` ${s}s` : ' um pouco'}.`, { status: 429 });
    }
    const motivo = json?.error?.reason ?? null;
    if (motivo === 'NO_ACTIVE_DEVICE') throw new ErroSpotify('Nenhum dispositivo do Spotify ativo.', { status: r.status, motivo });
    if (motivo === 'PREMIUM_REQUIRED') throw new ErroSpotify('Esse controle exige Spotify Premium.', { status: r.status, motivo });
    throw new ErroSpotify(json?.error?.message || `Erro ${r.status} no Spotify`, { status: r.status, motivo });
  }

  // ------------------------------------------------------------ dispositivo
  // Garante um dispositivo para tocar: o ativo; senão o deste PC (transfere a
  // reprodução para ele); senão abre o app do Spotify e espera o PC aparecer.
  async garantirDispositivo() {
    const buscar = async () => (await this.api('GET', '/me/player/devices'))?.devices ?? [];
    let lista = await buscar();
    const ativo = lista.find((d) => d.is_active && !d.is_restricted);
    if (ativo) return ativo.id;

    const doPc = (ds) =>
      ds.find((d) => d.type === 'Computer' && normalizar(d.name) === normalizar(this.nomePc)) ??
      ds.find((d) => d.type === 'Computer' && !d.is_restricted);

    let pc = doPc(lista);
    if (!pc) {
      const aberto = await this.abrirAppSpotify();
      if (!aberto.ok) throw new ErroSpotify(aberto.erro || 'Não consegui abrir o app do Spotify.');
      const limite = Date.now() + ESPERA_APP_MS;
      while (!pc && Date.now() < limite) {
        await esperar(1000);
        lista = await buscar();
        pc = doPc(lista);
      }
      if (!pc) throw new ErroSpotify('Abri o Spotify, mas ele não apareceu como dispositivo. Tente de novo em instantes.');
    }
    await this.api('PUT', '/me/player', { corpo: { device_ids: [pc.id], play: false } });
    return pc.id;
  }

  // ------------------------------------------------------------ ações
  async minhasPlaylists() {
    const todas = [];
    for (let offset = 0; offset < 200; offset += 50) {
      const pagina = await this.api('GET', '/me/playlists', { query: { limit: 50, offset } });
      todas.push(...(pagina?.items ?? []).filter(Boolean));
      if (!pagina?.next) break;
    }
    return todas;
  }

  // tipo: track | artist | album | playlist (padrão: track)
  async tocar({ busca, tipo = 'track' } = {}) {
    const termo = typeof busca === 'string' ? busca.trim().slice(0, 200) : '';
    if (!termo) throw new ErroSpotify('O que você quer ouvir?');
    if (!TIPOS.includes(tipo)) throw new ErroSpotify('Tipo de busca inválido.');

    let alvo = null;
    if (tipo === 'playlist') {
      // primeiro as suas playlists (nome parecido), depois a busca pública
      const n = normalizar(termo);
      const minhas = await this.minhasPlaylists();
      const p = minhas.find((x) => normalizar(x.name) === n) ?? minhas.find((x) => normalizar(x.name).includes(n));
      if (p) alvo = { uri: p.uri, nome: p.name, tipo };
    }
    if (!alvo) {
      // sem market=from_token: exigiria o escopo user-read-private (o país da conta já vale)
      const r = await this.api('GET', '/search', { query: { q: termo, type: tipo, limit: 5 } });
      const item = (r?.[`${tipo}s`]?.items ?? []).find(Boolean);
      if (!item) throw new ErroSpotify(`Não achei "${termo}" no Spotify.`);
      const artista = item.artists?.[0]?.name;
      alvo = { uri: item.uri, nome: item.name, artista, tipo, album: item.album?.uri ?? null };
    }

    const dispositivo = await this.garantirDispositivo();
    // música avulsa toca dentro do álbum: assim "próxima" tem para onde ir
    let corpo;
    if (tipo !== 'track') corpo = { context_uri: alvo.uri };
    else if (alvo.album) corpo = { context_uri: alvo.album, offset: { uri: alvo.uri } };
    else corpo = { uris: [alvo.uri] };
    await this.api('PUT', '/me/player/play', { query: { device_id: dispositivo }, corpo });
    return { nome: alvo.nome, artista: alvo.artista ?? null, tipo };
  }

  async continuar() {
    const dispositivo = await this.garantirDispositivo();
    await this.api('PUT', '/me/player/play', { query: { device_id: dispositivo } });
  }

  async comDispositivo(fn) {
    try {
      return await fn();
    } catch (e) {
      if (e.motivo !== 'NO_ACTIVE_DEVICE') throw e;
      await this.garantirDispositivo();
      return fn();
    }
  }

  async pausar() {
    try {
      return await this.comDispositivo(() => this.api('PUT', '/me/player/pause'));
    } catch (e) {
      // pausar o que já está pausado: o Spotify responde 403 "Restriction violated"
      if (e.status === 403 && !(await this.estado().catch(() => null))?.tocando) return null;
      throw e;
    }
  }

  // pula para um ponto da música (em ms)
  posicao(ms) {
    const n = Math.round(Number(ms));
    if (!Number.isFinite(n) || n < 0 || n > 24 * 3600 * 1000) throw new ErroSpotify('Posição inválida.');
    return this.comDispositivo(() => this.api('PUT', '/me/player/seek', { query: { position_ms: n } }));
  }

  proxima() {
    return this.comDispositivo(() => this.api('POST', '/me/player/next'));
  }

  anterior() {
    return this.comDispositivo(() => this.api('POST', '/me/player/previous'));
  }

  volume(nivel) {
    const n = Math.round(Number(nivel));
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new ErroSpotify('O volume vai de 0 a 100.');
    return this.comDispositivo(() => this.api('PUT', '/me/player/volume', { query: { volume_percent: n } }));
  }

  async estado() {
    const r = await this.api('GET', '/me/player', { query: { additional_types: 'track,episode' } });
    if (!r?.item) return { tocando: false, item: null, dispositivo: r?.device?.name ?? null };
    const i = r.item;
    const imagens = i.album?.images ?? i.images ?? [];
    // a menor capa com pelo menos 120px (o painel mostra ~96px)
    const capa = [...imagens].sort((a, b) => (a.width ?? 0) - (b.width ?? 0)).find((im) => (im.width ?? 0) >= 120) ?? imagens[0];
    return {
      lidoEm: Date.now(), // a interface avança o tempo localmente a partir daqui
      tocando: !!r.is_playing,
      dispositivo: r.device?.name ?? null,
      volume: r.device?.volume_percent ?? null,
      item: {
        titulo: i.name,
        artista: (i.artists ?? []).map((a) => a.name).join(', ') || i.show?.name || '',
        album: i.album?.name ?? null,
        capa: capa?.url ?? null,
        duracaoMs: i.duration_ms ?? null,
        progressoMs: r.progress_ms ?? null,
      },
    };
  }
}

module.exports = { Musica, ErroSpotify, gerarPkce, normalizar, REDIRECT_URI, ESCOPOS };
