import { useState } from 'react';
import ControleVolume from '../../core/ControleVolume';
import { IconeAnterior, IconeBusca, IconeMusica, IconePausa, IconePlay, IconeProxima } from '../../core/icones';

const TIPOS = [
  { id: 'track', rotulo: 'Música' },
  { id: 'artist', rotulo: 'Artista' },
  { id: 'album', rotulo: 'Álbum' },
  { id: 'playlist', rotulo: 'Playlist' },
];

export default function PainelMusica({ estado }) {
  const { situacao } = estado;

  let conteudo;
  if (!situacao) conteudo = <p className="dica centro musica-meio">Carregando…</p>;
  else if (!situacao.configurado) conteudo = <Configurar estado={estado} />;
  else if (!situacao.conectado) conteudo = <Conectar estado={estado} />;
  else conteudo = <Player estado={estado} />;

  return (
    <div className="painel-modulo painel-musica">
      {conteudo}
      <footer className="painel-rodape">
        <span className={estado.erro ? 'sistema-aviso aviso-erro' : 'sistema-aviso'} role="status">
          {estado.erro ?? (estado.estado?.dispositivo ? `Tocando em ${estado.estado.dispositivo}` : 'Spotify')}
        </span>
        {situacao?.conectado && (
          <button className="link" onClick={estado.desconectar}>
            Desconectar
          </button>
        )}
      </footer>
    </div>
  );
}

function Configurar({ estado }) {
  const [id, setId] = useState('');
  return (
    <div className="musica-config">
      <div>
        <h3>Conectar o Spotify</h3>
        <ol>
          <li>
            Em <strong>developer.spotify.com/dashboard</strong>, crie um app (Web API).
          </li>
          <li>
            Redirect URI: <code>{estado.situacao.redirectUri}</code>
          </li>
          <li>
            Copie o <strong>Client ID</strong> e cole aqui. O Client Secret não é usado.
          </li>
        </ol>
      </div>
      <form
        className="musica-form"
        onSubmit={(e) => {
          e.preventDefault();
          estado.salvarClientId(id);
        }}
      >
        <input
          value={id}
          onChange={(e) => setId(e.target.value.trim())}
          placeholder="Client ID (32 caracteres)"
          maxLength={32}
          spellCheck={false}
          aria-label="Client ID do Spotify"
        />
        <button className="botao botao-primario botao-pequeno" disabled={id.length !== 32}>
          Salvar
        </button>
      </form>
    </div>
  );
}

function Conectar({ estado }) {
  return (
    <div className="musica-config musica-meio">
      <div className="centro">
        <h3>Entrar no Spotify</h3>
        <p className="dica">O navegador abre para você autorizar. O login fica guardado só neste PC.</p>
        <button className="botao botao-primario" onClick={estado.conectar} disabled={estado.conectando}>
          {estado.conectando ? 'Esperando o navegador…' : 'Conectar com o Spotify'}
        </button>
      </div>
    </div>
  );
}

function Player({ estado }) {
  const atual = estado.estado;
  const item = atual?.item;
  const tocando = !!atual?.tocando;
  const progresso = item?.duracaoMs ? Math.min(1, (item.progressoMs ?? 0) / item.duracaoMs) : 0;

  return (
    <div className="musica-player">
      <section className="musica-agora">
        <div className="musica-capa">
          {item?.capa && /^(https:\/\/|data:image\/)/.test(item.capa) ? (
            <img src={item.capa} alt="" draggable="false" />
          ) : (
            <IconeMusica tamanho={34} strokeWidth="1.5" />
          )}
        </div>
        <div className="musica-info">
          <strong title={item?.titulo}>{item?.titulo ?? 'Nada tocando'}</strong>
          <span title={item?.artista}>{item ? item.artista : 'Busque algo ao lado ou dê play'}</span>
          <div className="musica-progresso" aria-hidden="true">
            <span style={{ transform: `scaleX(${progresso})` }} />
          </div>
          <div className="musica-controles">
            <button onClick={estado.anterior} disabled={estado.ocupado === 'anterior'} aria-label="Anterior" title="Anterior">
              <IconeAnterior tamanho={16} />
            </button>
            <button
              className="musica-play"
              onClick={tocando ? estado.pausar : estado.continuar}
              disabled={estado.ocupado === 'playpause'}
              aria-label={tocando ? 'Pausar' : 'Tocar'}
              title={tocando ? 'Pausar' : 'Tocar'}
            >
              {tocando ? <IconePausa tamanho={18} /> : <IconePlay tamanho={18} />}
            </button>
            <button onClick={estado.proxima} disabled={estado.ocupado === 'proxima'} aria-label="Próxima" title="Próxima">
              <IconeProxima tamanho={16} />
            </button>
            <ControleVolume
              valor={atual?.volume ?? null}
              desabilitado={atual?.volume === null || atual?.volume === undefined}
              aoMudar={estado.volume}
              rotulo="Volume do Spotify"
            />
          </div>
        </div>
      </section>
      <Busca estado={estado} />
    </div>
  );
}

function Busca({ estado }) {
  const [termo, setTermo] = useState('');
  const [tipo, setTipo] = useState('track');
  const pronto = termo.trim().length > 0 && estado.ocupado !== 'tocar';

  return (
    <form
      className="musica-busca"
      onSubmit={(e) => {
        e.preventDefault();
        if (pronto) estado.tocar(termo.trim(), tipo);
      }}
    >
      <h3 className="sistema-titulo">Tocar</h3>
      <div className="segmentado" role="group" aria-label="Tipo de busca">
        {TIPOS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tipo === t.id ? 'ativo' : undefined}
            aria-pressed={tipo === t.id}
            onClick={() => setTipo(t.id)}
          >
            {t.rotulo}
          </button>
        ))}
      </div>
      <span className="pesquisa-campo">
        <IconeBusca tamanho={14} />
        <input
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder={tipo === 'playlist' ? 'Nome da playlist…' : 'Buscar no Spotify…'}
          maxLength={200}
          aria-label="Buscar no Spotify"
        />
      </span>
      <button className="botao botao-primario botao-pequeno" disabled={!pronto}>
        {estado.ocupado === 'tocar' ? 'Procurando…' : 'Tocar'}
      </button>
    </form>
  );
}
