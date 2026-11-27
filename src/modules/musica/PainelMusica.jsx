import { useState } from 'react';
import ControleVolume from '../../core/ControleVolume';
import {
  IconeAnterior,
  IconeBusca,
  IconeMudo,
  IconeMusica,
  IconePausa,
  IconePlay,
  IconeProxima,
  IconeVolume,
} from '../../core/icones';
import BarraProgresso from './BarraProgresso';

const TIPOS = [
  { id: 'track', rotulo: 'Música' },
  { id: 'artist', rotulo: 'Artista' },
  { id: 'album', rotulo: 'Álbum' },
  { id: 'playlist', rotulo: 'Playlist' },
];

const capaValida = (url) => !!url && /^(https:\/\/|data:image\/)/.test(url);

// Mesmo desenho da Casa: cabeçalho com status e uma faixa de cards da mesma altura.
export default function PainelMusica({ estado }) {
  const { situacao, erro } = estado;
  const conectado = !!situacao?.conectado;

  let resumo = 'Spotify';
  if (conectado && estado.estado?.dispositivo) resumo = `Tocando em ${estado.estado.dispositivo}`;
  else if (situacao && !situacao.configurado) resumo = 'Falta configurar o app do Spotify';
  else if (situacao && !conectado) resumo = 'Falta entrar na sua conta';

  return (
    <div className="painel-modulo painel-musica">
      <header className="casa-topo">
        <div className="casa-titulo">
          <h2>Música</h2>
          <p>{resumo}</p>
        </div>
        <div className="sistema-topo-direita">
          {erro && <p className="sistema-status aviso-erro">{erro}</p>}
          {conectado && (
            <button className="link discreto" onClick={estado.desconectar}>
              Desconectar
            </button>
          )}
          <p className={`casa-status status-${conectado ? 'online' : 'parado'}`}>
            <span className="casa-status-ponto" aria-hidden="true" />
            {conectado ? 'Conectado' : 'Desconectado'}
          </p>
        </div>
      </header>

      <main className="casa-conteudo">
        {!situacao && <p className="dica centro">Carregando…</p>}
        {situacao && !situacao.configurado && <Configurar estado={estado} />}
        {situacao?.configurado && !conectado && <Conectar estado={estado} />}
        {conectado && (
          <div className="musica-faixa">
            <Player estado={estado} />
            <Busca estado={estado} />
          </div>
        )}
      </main>
    </div>
  );
}

function Configurar({ estado }) {
  const [id, setId] = useState('');
  return (
    <section className="musica-card musica-config">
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
    </section>
  );
}

function Conectar({ estado }) {
  return (
    <section className="musica-card musica-config musica-centro">
      <h3>Entrar no Spotify</h3>
      <p className="dica">O navegador abre para você autorizar. O login fica guardado só neste PC.</p>
      <button className="botao botao-primario" onClick={estado.conectar} disabled={estado.conectando}>
        {estado.conectando ? 'Esperando o navegador…' : 'Conectar com o Spotify'}
      </button>
    </section>
  );
}

function Player({ estado }) {
  const atual = estado.estado;
  const item = atual?.item;
  const tocando = !!atual?.tocando;
  const [r, g, b] = estado.corCapa ?? [155, 203, 255];
  const brilho = { '--brilho': `${r} ${g} ${b}` };

  return (
    <section className={tocando ? 'musica-card musica-player tocando' : 'musica-card musica-player'} style={brilho}>
      <div className="musica-capa">
        {capaValida(item?.capa) ? (
          <img src={item.capa} alt="" draggable="false" />
        ) : (
          <IconeMusica tamanho={38} strokeWidth="1.5" />
        )}
      </div>

      <div className="musica-info">
        <div className="musica-titulos">
          <strong title={item?.titulo}>{item?.titulo ?? 'Nada tocando'}</strong>
          <span title={item?.artista}>{item ? item.artista : 'Busque algo ao lado ou dê play'}</span>
        </div>

        <BarraProgresso estado={atual} aoBuscar={estado.posicao} desabilitado={!item} />

        <div className="musica-controles">
          <div className="musica-botoes">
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
          </div>
          <VolumeWindows estado={estado} />
        </div>
      </div>
    </section>
  );
}

// volume geral do Windows (o mesmo da barra de tarefas), não o interno do Spotify
function VolumeWindows({ estado }) {
  const { volume, erroVolume } = estado;
  const mudo = !!volume?.mudo;
  return (
    <div className={mudo ? 'musica-volume mudo' : 'musica-volume'} title={erroVolume ?? 'Volume do Windows'}>
      <button
        className="botao-mudo"
        onClick={() => estado.mudarVolume({ mudo: !mudo })}
        disabled={!volume}
        aria-pressed={mudo}
        aria-label={mudo ? 'Tirar do mudo' : 'Mutar'}
      >
        {mudo ? <IconeMudo tamanho={16} strokeWidth="2" /> : <IconeVolume tamanho={16} strokeWidth="2" />}
      </button>
      <ControleVolume
        valor={volume?.nivel}
        desabilitado={!volume}
        aoMudar={(nivel) => estado.mudarVolume({ nivel })}
        rotulo="Volume do Windows"
      />
    </div>
  );
}

function Busca({ estado }) {
  const [termo, setTermo] = useState('');
  const [tipo, setTipo] = useState('track');
  const pronto = termo.trim().length > 0 && estado.ocupado !== 'tocar';

  return (
    <form
      className="musica-card musica-busca"
      onSubmit={(e) => {
        e.preventDefault();
        if (pronto) estado.tocar(termo.trim(), tipo);
      }}
    >
      <div className="aparelho-cabecalho">
        <strong>Tocar</strong>
        <span>Busca no Spotify</span>
      </div>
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
          placeholder={tipo === 'playlist' ? 'Nome da playlist…' : 'O que você quer ouvir?'}
          maxLength={200}
          aria-label="Buscar no Spotify"
        />
      </span>
      <button className="botao-energia" disabled={!pronto}>
        <IconePlay tamanho={13} />
        {estado.ocupado === 'tocar' ? 'Procurando…' : 'Tocar'}
      </button>
    </form>
  );
}
