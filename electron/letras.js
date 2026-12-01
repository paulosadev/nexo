// Letras sincronizadas do LRCLIB (lrclib.net: gratuito, sem chave e sem cadastro).
// Só o nome da música, do artista, do álbum e a duração saem do PC. As letras
// ficam em memória (por faixa) enquanto o Nexo está aberto; nada vai para o disco.
const API = 'https://lrclib.net/api';
const MAX_CACHE = 60;

// "[01:02.34] texto" -> { t: 62340, texto }
function lerLrc(lrc) {
  const linhas = [];
  for (const bruta of String(lrc ?? '').split(/\r?\n/)) {
    const marcas = [...bruta.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!marcas.length) continue;
    const texto = bruta.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of marcas) {
      const ms = (Number(m[1]) * 60 + Number(m[2])) * 1000 + Number((m[3] ?? '0').padEnd(3, '0').slice(0, 3));
      linhas.push({ t: ms, texto });
    }
  }
  return linhas.sort((a, b) => a.t - b.t).slice(0, 600);
}

class Letras {
  constructor({ fetch: f = globalThis.fetch } = {}) {
    this.fetch = f;
    this.cache = new Map(); // chave -> { linhas } | { semLetra: true }
  }

  async pedir(caminho) {
    const r = await this.fetch(`${API}${caminho}`, {
      headers: { 'User-Agent': 'Nexo (assistente pessoal para Windows)' },
      signal: AbortSignal.timeout(10000),
    });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`O LRCLIB respondeu ${r.status}.`);
    return r.json();
  }

  async buscar({ titulo, artista, album, duracaoMs }) {
    const t = String(titulo ?? '').trim().slice(0, 200);
    const a = String(artista ?? '').trim().slice(0, 200);
    if (!t || !a) return { semLetra: true };
    const chave = `${t}\u0000${a}`.toLowerCase();
    if (this.cache.has(chave)) return this.cache.get(chave);

    // 1) busca exata (nome, artista, álbum e duração); 2) busca por texto
    const q = new URLSearchParams({ track_name: t, artist_name: a });
    if (album) q.set('album_name', String(album).slice(0, 200));
    if (duracaoMs) q.set('duration', String(Math.round(duracaoMs / 1000)));
    let achado = await this.pedir(`/get?${q}`);
    if (!achado?.syncedLyrics) {
      const lista = await this.pedir(`/search?${new URLSearchParams({ track_name: t, artist_name: a })}`);
      achado = (Array.isArray(lista) ? lista : []).find((x) => x.syncedLyrics) ?? achado;
    }
    const resultado = achado?.instrumental
      ? { instrumental: true }
      : achado?.syncedLyrics
        ? { linhas: lerLrc(achado.syncedLyrics) }
        : { semLetra: true };

    this.cache.set(chave, resultado);
    if (this.cache.size > MAX_CACHE) this.cache.delete(this.cache.keys().next().value);
    return resultado;
  }
}

module.exports = { Letras, lerLrc };
