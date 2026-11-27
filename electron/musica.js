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
  'user-library-read', // Sua Biblioteca: curtidas, álbuns, podcasts e episódios salvos
  'user-follow-read', // Sua Biblioteca: artistas que você segue
  'user-read-recently-played', // busca: "Tocadas recentemente"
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

// a menor imagem com pelo menos 120px (listas e cards não precisam de 640px)
function menorCapa(imagens) {
  const l = (imagens ?? []).filter(Boolean);
  return ([...l].sort((a, b) => (a.width ?? 0) - (b.width ?? 0)).find((im) => (im.width ?? 300) >= 120) ?? l[0])?.url ?? null;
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
  constructor({ pastaDados, cofre, abrirNavegador, abrirAppSpotify, fetch: f = globalThis.fetch, nomePc = os.hostname(), mercado = 'BR' }) {
    this.pasta = pastaDados;
    this.cofre = cofre; // { disponivel(), cifrar(texto) -> Buffer, decifrar(Buffer) -> texto }
    this.abrirNavegador = abrirNavegador;
    this.abrirAppSpotify = abrirAppSpotify; // () => Promise<{ok, erro?}>
    this.fetch = f;
    this.nomePc = nomePc;
    this.mercado = /^[A-Z]{2}$/.test(mercado) ? mercado : 'BR'; // país do Windows (top músicas do artista)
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
    const tokens = configurado ? this.lerTokens() : null;
    // login antigo, feito antes de novos escopos: pede para reconectar (a biblioteca precisa)
    const concedidos = new Set(String(tokens?.escopos ?? '').split(' ').filter(Boolean));
    const faltando = tokens?.escopos === undefined ? [] : ESCOPOS.split(' ').filter((e) => !concedidos.has(e));
    return { configurado, conectado: !!tokens, faltandoEscopos: faltando, redirectUri: REDIRECT_URI };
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
    this.salvarTokens({
      acesso: t.access_token,
      renovacao: t.refresh_token,
      expiraEm: Date.now() + t.expires_in * 1000,
      escopos: t.scope ?? '',
    });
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
          this.salvarTokens({
            acesso: t.access_token,
            renovacao: t.refresh_token || atual.renovacao,
            expiraEm: Date.now() + t.expires_in * 1000,
            escopos: t.scope ?? atual.escopos ?? '',
          });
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
      if (p) alvo = { uri: p.uri, nome: p.name, tipo, capa: menorCapa(p.images) };
    }
    if (!alvo) {
      // sem market=from_token: exigiria o escopo user-read-private (o país da conta já vale)
      const r = await this.api('GET', '/search', { query: { q: termo, type: tipo, limit: 5 } });
      const item = (r?.[`${tipo}s`]?.items ?? []).find(Boolean);
      if (!item) throw new ErroSpotify(`Não achei "${termo}" no Spotify.`);
      const artista = item.artists?.[0]?.name;
      alvo = { uri: item.uri, nome: item.name, artista, tipo, album: item.album?.uri ?? null, capa: menorCapa(item.album?.images ?? item.images) };
    }

    const dispositivo = await this.garantirDispositivo();
    // música avulsa toca dentro do álbum: assim "próxima" tem para onde ir
    let corpo;
    if (tipo !== 'track') corpo = { context_uri: alvo.uri };
    else if (alvo.album) corpo = { context_uri: alvo.album, offset: { uri: alvo.uri } };
    else corpo = { uris: [alvo.uri] };
    await this.api('PUT', '/me/player/play', { query: { device_id: dispositivo }, corpo });
    return { nome: alvo.nome, artista: alvo.artista ?? null, tipo, uri: alvo.uri, album: alvo.album ?? null, capa: alvo.capa ?? null };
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

  // ------------------------------------------------------------ fila e biblioteca
  async fila() {
    const r = await this.api('GET', '/me/player/queue');
    const p = r?.queue?.[0];
    if (!p) return { proxima: null };
    return { proxima: { titulo: p.name, artista: (p.artists ?? []).map((a) => a.name).join(', ') || p.show?.name || '', capa: menorCapa(p.album?.images ?? p.images) } };
  }

  // Todas as páginas de um endpoint de biblioteca (com limite para não exagerar)
  async todas(caminho, query = {}, chave = 'items', max = 500) {
    const itens = [];
    let proximo = { ...query, limit: 50, offset: 0 };
    for (let i = 0; i < Math.ceil(max / 50); i++) {
      const r = await this.api('GET', caminho, { query: proximo });
      const bloco = chave === 'artists' ? r?.artists : r;
      itens.push(...(bloco?.items ?? []).filter(Boolean));
      if (!bloco?.next) break;
      if (chave === 'artists') proximo = { ...query, limit: 50, after: bloco.cursors?.after };
      else proximo = { ...proximo, offset: proximo.offset + 50 };
    }
    return itens;
  }

  // "Sua Biblioteca": a mesma mistura do app (curtidas, playlists, álbuns,
  // artistas, podcasts e episódios salvos), com `em` = quando entrou na biblioteca
  async biblioteca() {
    const [eu, curtidas, playlists, albuns, artistas, podcasts, episodios] = await Promise.all([
      this.api('GET', '/me').catch(() => null),
      this.api('GET', '/me/tracks', { query: { limit: 1 } }),
      this.todas('/me/playlists'),
      this.todas('/me/albums'),
      this.todas('/me/following', { type: 'artist' }, 'artists'),
      this.todas('/me/shows'),
      this.api('GET', '/me/episodes', { query: { limit: 1 } }).catch(() => null),
    ]);
    const agora = Date.now();
    const quando = (iso, i) => (iso ? Date.parse(iso) : agora - (i + 1) * 3600 * 1000); // sem data: mantém a ordem da API
    const itens = [];
    itens.push({ tipo: 'curtidas', id: 'curtidas', nome: 'Músicas Curtidas', subtitulo: `Playlist • ${curtidas?.total ?? 0} músicas`, capa: null, fixo: true, em: agora });
    if (episodios?.total) itens.push({ tipo: 'episodios', id: 'episodios', nome: 'Seus Episódios', subtitulo: `Episódios salvos • ${episodios.total}`, capa: null, fixo: true, em: agora - 1 });
    playlists.forEach((p, i) =>
      itens.push({ tipo: 'playlist', id: p.id, uri: p.uri, nome: p.name, subtitulo: `Playlist • ${p.owner?.display_name ?? ''}`, capa: menorCapa(p.images), em: quando(null, i) }),
    );
    albuns.forEach(({ album: a, added_at }, i) =>
      a && itens.push({ tipo: 'album', id: a.id, uri: a.uri, nome: a.name, subtitulo: `Álbum • ${(a.artists ?? []).map((x) => x.name).join(', ')}`, capa: menorCapa(a.images), em: quando(added_at, i) }),
    );
    artistas.forEach((a, i) => itens.push({ tipo: 'artista', id: a.id, uri: a.uri, nome: a.name, subtitulo: 'Artista', capa: menorCapa(a.images), em: quando(null, i + playlists.length) }));
    podcasts.forEach(({ show: sh, added_at }, i) =>
      sh && itens.push({ tipo: 'podcast', id: sh.id, uri: sh.uri, nome: sh.name, subtitulo: `Podcast • ${sh.publisher ?? ''}`, capa: menorCapa(sh.images), em: quando(added_at, i) }),
    );
    return { usuario: eu?.id ?? null, itens, lidoEm: agora };
  }

  // faixas de um item da biblioteca (para escolher de onde começar)
  async abrirItem(tipo, id) {
    const faixa = (t, extra = {}) =>
      t && { uri: t.uri, nome: t.name, artista: (t.artists ?? []).map((a) => a.name).join(', ') || t.show?.name || '', duracaoMs: t.duration_ms ?? null, capa: menorCapa(t.album?.images ?? t.images), ...extra };
    if (tipo === 'curtidas') return { faixas: (await this.todas('/me/tracks', {}, 'items', 200)).map((x) => faixa(x.track)).filter(Boolean) };
    if (tipo === 'episodios') return { faixas: (await this.todas('/me/episodes', {}, 'items', 100)).map((x) => faixa(x.episode)).filter(Boolean) };
    if (tipo === 'playlist') {
      // o endpoint novo é /items; contas antigas ainda respondem em /tracks
      // Apps em modo de desenvolvimento só leem as faixas das playlists do próprio
      // usuário; nas de outras pessoas o Spotify responde 403 (tocar funciona).
      let itens;
      try {
        itens = await this.todas(`/playlists/${id}/items`, {}, 'items', 300);
      } catch (e) {
        if (e.status === 403) return { faixas: [], restrito: true };
        try {
          itens = await this.todas(`/playlists/${id}/tracks`, {}, 'items', 300);
        } catch (e2) {
          if (e2.status === 403) return { faixas: [], restrito: true };
          throw e2;
        }
      }
      return { faixas: itens.map((x) => faixa(x.item ?? x.track)).filter(Boolean) };
    }
    if (tipo === 'album') {
      const a = await this.api('GET', `/albums/${id}`);
      return { faixas: (await this.todas(`/albums/${id}/tracks`, {}, 'items', 200)).map((t) => faixa(t, { capa: menorCapa(a?.images) })).filter(Boolean) };
    }
    if (tipo === 'artista') {
      // "top músicas" é bloqueado para apps pessoais: usa a busca por artista
      const a = await this.api('GET', `/artists/${id}`);
      const r = await this.api('GET', '/search', { query: { q: `artist:"${String(a?.name ?? '').replace(/"/g, '')}"`, type: 'track', limit: 10 } });
      return { faixas: (r?.tracks?.items ?? []).filter((t) => t?.artists?.some((x) => x.id === id)).map((t) => faixa(t)) };
    }
    if (tipo === 'podcast') return { faixas: (await this.todas(`/shows/${id}/episodes`, {}, 'items', 100)).map((e) => faixa(e)).filter(Boolean) };
    throw new ErroSpotify('Item desconhecido.');
  }

  // toca um item (do começo ou a partir de uma faixa), transferindo para o PC se preciso
  async tocarItem({ tipo, uri, usuario, aPartirDe, faixas }) {
    const dispositivo = await this.garantirDispositivo();
    let corpo;
    if (tipo === 'curtidas') corpo = { context_uri: `spotify:user:${usuario}:collection` };
    else if (tipo === 'artista' && aPartirDe && faixas?.length) corpo = { uris: faixas.slice(0, 50) };
    else if (tipo === 'episodios') corpo = { uris: (faixas ?? []).slice(0, 50) };
    else corpo = { context_uri: uri };
    if (aPartirDe) corpo.offset = { uri: aPartirDe };
    if (!corpo.context_uri && !corpo.uris?.length) throw new ErroSpotify('Nada para tocar aqui.');
    await this.api('PUT', '/me/player/play', { query: { device_id: dispositivo }, corpo });
  }

  // "Tocadas recentemente" (as buscas recentes do app não são expostas pela API)
  async tocadasRecentemente() {
    const r = await this.api('GET', '/me/player/recently-played', { query: { limit: 30 } });
    const vistos = new Set();
    const lista = [];
    for (const { track: t } of r?.items ?? []) {
      if (!t?.uri || vistos.has(t.uri)) continue;
      vistos.add(t.uri);
      lista.push({ uri: t.uri, nome: t.name, artista: (t.artists ?? []).map((a) => a.name).join(', '), capa: menorCapa(t.album?.images), album: t.album?.uri ?? null, tipo: 'track' });
      if (lista.length >= 10) break;
    }
    return lista;
  }

  // toca um resultado conhecido (busca recente ou tocada recentemente)
  async tocarUri(uri, album = null) {
    const dispositivo = await this.garantirDispositivo();
    let corpo;
    if (/^spotify:(track|episode):/.test(uri)) corpo = album ? { context_uri: album, offset: { uri } } : { uris: [uri] };
    else corpo = { context_uri: uri };
    await this.api('PUT', '/me/player/play', { query: { device_id: dispositivo }, corpo });
  }
}

module.exports = { Musica, ErroSpotify, gerarPkce, normalizar, REDIRECT_URI, ESCOPOS };
