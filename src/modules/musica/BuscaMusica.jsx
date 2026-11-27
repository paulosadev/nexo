import { useEffect, useRef, useState } from 'react';
import { IconeBusca, IconeMusica, IconePlay } from '../../core/icones';

const ponte = () => window.nexo?.musica;
const capaValida = (url) => !!url && /^https:\/\//.test(url);
const TIPO = { track: 'Música', artist: 'Artista', album: 'Álbum', playlist: 'Playlist' };

// Campo de busca do painel Música. Vazio e com foco, mostra "Buscas recentes"
// (do Nexo, guardadas no PC) e "Tocadas recentemente" (do Spotify).
export default function BuscaMusica({ estado }) {
  const [termo, setTermo] = useState('');
  const [aberto, setAberto] = useState(false);
  const [buscas, setBuscas] = useState(null);
  const [tocadas, setTocadas] = useState(null);
  const [erroTocadas, setErroTocadas] = useState(null);
  const caixa = useRef(null);

  useEffect(() => {
    if (!aberto) return;
    ponte()?.buscas().then((r) => r.ok && setBuscas(r.dados));
    ponte()
      ?.tocadasRecentemente()
      .then((r) => {
        if (r.ok) {
          setTocadas(r.dados);
          setErroTocadas(null);
        } else setErroTocadas(r.erro);
      });
  }, [aberto]);

  // fecha ao clicar fora (o foco pode ir para os botões da lista sem fechar)
  useEffect(() => {
    if (!aberto) return undefined;
    const fora = (e) => !caixa.current?.contains(e.target) && setAberto(false);
    window.addEventListener('mousedown', fora);
    return () => window.removeEventListener('mousedown', fora);
  }, [aberto]);

  async function buscar(e) {
    e.preventDefault();
    if (!termo.trim() || estado.ocupado === 'tocar') return;
    const r = await estado.tocar(termo.trim(), 'track');
    if (r?.ok) {
      setTermo('');
      setAberto(false);
    }
  }

  async function tocar(uri, album) {
    setAberto(false);
    const r = await ponte()?.tocarUri(uri, album);
    if (r && !r.ok) estado.mostrarErro?.(r.erro);
  }

  const mostrarLista = aberto && !termo.trim();

  return (
    <div className="busca-musica" ref={caixa}>
      <form className="busca-pilula" onSubmit={buscar}>
        <IconeBusca tamanho={13} />
        <input
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          onFocus={() => setAberto(true)}
          onKeyDown={(e) => e.key === 'Escape' && (setAberto(false), e.currentTarget.blur())}
          placeholder={estado.ocupado === 'tocar' ? 'Procurando…' : 'Tocar no Spotify…'}
          maxLength={200}
          aria-label="Buscar e tocar no Spotify"
          aria-expanded={mostrarLista}
        />
      </form>

      {mostrarLista && (
        <div className="busca-suspensa" role="dialog" aria-label="Buscas recentes e tocadas recentemente">
          <section>
            <header>
              <strong>Buscas recentes</strong>
              {buscas?.length > 0 && (
                <button className="link discreto" onClick={() => ponte()?.limparBuscas().then((r) => r.ok && setBuscas(r.dados))}>
                  Limpar tudo
                </button>
              )}
            </header>
            {buscas?.length === 0 && <p className="dica">Suas buscas pelo Nexo aparecem aqui.</p>}
            <ul>
              {buscas?.map((b) => (
                <li key={b.termo}>
                  <button className="biblioteca-item" onClick={() => tocar(b.resultado.uri, b.resultado.album)} title={`Tocar ${b.resultado.nome}`}>
                    <Capa url={b.resultado.capa} redonda={b.resultado.tipo === 'artist'} />
                    <span className="biblioteca-textos">
                      <strong>{b.termo}</strong>
                      <span>
                        {TIPO[b.resultado.tipo] ?? 'Música'} • {b.resultado.nome}
                        {b.resultado.artista ? ` • ${b.resultado.artista}` : ''}
                      </span>
                    </span>
                  </button>
                  <button
                    className="busca-remover"
                    onClick={() => ponte()?.removerBusca(b.termo).then((r) => r.ok && setBuscas(r.dados))}
                    aria-label={`Remover ${b.termo} das buscas recentes`}
                    title="Remover"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <header>
              <strong>Tocadas recentemente</strong>
            </header>
            {erroTocadas && <p className="dica">{/scope|403/i.test(erroTocadas) ? 'Reconecte o Spotify para ver o histórico.' : erroTocadas}</p>}
            {!tocadas && !erroTocadas && <p className="dica">Carregando…</p>}
            <ul>
              {tocadas?.map((t) => (
                <li key={t.uri}>
                  <button className="biblioteca-item" onClick={() => tocar(t.uri, t.album)} title={`Tocar ${t.nome}`}>
                    <Capa url={t.capa} />
                    <span className="biblioteca-textos">
                      <strong>{t.nome}</strong>
                      <span>{t.artista}</span>
                    </span>
                  </button>
                  <span className="busca-play" aria-hidden="true">
                    <IconePlay tamanho={11} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}

function Capa({ url, redonda }) {
  return capaValida(url) ? (
    <img className={redonda ? 'capa-item redonda' : 'capa-item'} src={url} alt="" style={{ width: 38, height: 38 }} loading="lazy" draggable="false" />
  ) : (
    <span className="capa-item vazia" style={{ width: 38, height: 38 }} aria-hidden="true">
      <IconeMusica tamanho={15} />
    </span>
  );
}
