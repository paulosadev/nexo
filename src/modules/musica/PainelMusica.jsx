import { useEffect, useState } from 'react';
import AnelVolume from '../../core/AnelVolume';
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
import BarraProgresso, { formatarTempo } from './BarraProgresso';
import { FILTROS, useBiblioteca, useItem } from './useBiblioteca';

const capaValida = (url) => !!url && /^(https:\/\/|data:image\/)/.test(url);

// Direção B ("capa imersiva"): card principal tomado pela cor do álbum, com a
// capa grande, título, barra e controles redondos; ao lado, volume do Windows
// em anel e "A seguir" com o botão da biblioteca no pé. A biblioteca e o item
// aberto trocam o conteúdo do painel (com a mesma animação de entrada).
export default function PainelMusica({ estado }) {
  const { situacao } = estado;
  const conectado = !!situacao?.conectado;
  const [vista, setVista] = useState({ nome: 'player' }); // player | biblioteca | item

  // ao perder a conexão, volta para o início
  useEffect(() => {
    if (!conectado) setVista({ nome: 'player' });
  }, [conectado]);

  if (!situacao) return <Moldura estado={estado} conteudo={<p className="dica centro">Carregando…</p>} />;
  if (!situacao.configurado) return <Moldura estado={estado} conteudo={<Configurar estado={estado} />} />;
  if (!conectado) return <Moldura estado={estado} conteudo={<Conectar estado={estado} />} />;
  if (vista.nome === 'biblioteca')
    return <Biblioteca estado={estado} aoVoltar={() => setVista({ nome: 'player' })} aoAbrir={(item) => setVista({ nome: 'item', item })} />;
  if (vista.nome === 'item')
    return <ItemAberto estado={estado} item={vista.item} aoVoltar={() => setVista({ nome: 'biblioteca' })} />;
  return <Moldura estado={estado} conteudo={<Player estado={estado} aoBiblioteca={() => setVista({ nome: 'biblioteca' })} />} />;
}

// cabeçalho no padrão da Casa + conteúdo
function Moldura({ estado, conteudo, titulo = 'Música', subtitulo, voltar, direita }) {
  const { situacao, erro } = estado;
  const conectado = !!situacao?.conectado;
  let resumo = subtitulo;
  if (!resumo) {
    if (conectado && estado.estado?.dispositivo) resumo = `Tocando em ${estado.estado.dispositivo}`;
    else if (situacao && !situacao.configurado) resumo = 'Falta configurar o app do Spotify';
    else if (situacao && !conectado) resumo = 'Falta entrar na sua conta';
    else resumo = 'Spotify';
  }
  return (
    <div className="painel-modulo painel-musica">
      <header className="casa-topo">
        <div className="casa-titulo">
          {voltar && (
            <button className="musica-voltar" onClick={voltar.acao} aria-label={voltar.rotulo} title={voltar.rotulo}>
              <IconeAnterior tamanho={12} />
            </button>
          )}
          <h2>{titulo}</h2>
          <p>{resumo}</p>
        </div>
        <div className="sistema-topo-direita">
          {erro && <p className="sistema-status aviso-erro">{erro}</p>}
          {direita ??
            (conectado ? (
              <BuscaSpotify estado={estado} />
            ) : (
              <p className="casa-status status-parado">
                <span className="casa-status-ponto" aria-hidden="true" />
                Desconectado
              </p>
            ))}
        </div>
      </header>
      <main className="casa-conteudo musica-vista">{conteudo}</main>
    </div>
  );
}

// busca no catálogo (tocar algo que não está na biblioteca)
function BuscaSpotify({ estado }) {
  const [termo, setTermo] = useState('');
  return (
    <form
      className="busca-pilula"
      onSubmit={(e) => {
        e.preventDefault();
        if (termo.trim() && estado.ocupado !== 'tocar') estado.tocar(termo.trim(), 'track').then((r) => r?.ok && setTermo(''));
      }}
    >
      <IconeBusca tamanho={13} />
      <input
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        placeholder={estado.ocupado === 'tocar' ? 'Procurando…' : 'Tocar no Spotify…'}
        maxLength={200}
        aria-label="Buscar e tocar no Spotify"
      />
    </form>
  );
}

function Player({ estado, aoBiblioteca }) {
  const atual = estado.estado;
  const item = atual?.item;
  const tocando = !!atual?.tocando;
  const [r, g, b] = estado.corCapa ?? [74, 128, 180];
  const faltam = estado.situacao?.faltandoEscopos?.length > 0;

  return (
    <div className="musica-faixa" style={{ '--capa': `${r} ${g} ${b}` }}>
      <section className={tocando ? 'musica-palco tocando' : 'musica-palco'}>
        <div className="musica-capa-grande">
          {capaValida(item?.capa) ? <img src={item.capa} alt="" draggable="false" /> : <IconeMusica tamanho={46} strokeWidth="1.4" />}
        </div>
        <div className="musica-palco-info">
          <div className="musica-titulos">
            <span className="musica-agora">
              {tocando ? 'Tocando agora' : item ? 'Pausado' : 'Nada tocando'}
              {tocando && (
                <span className="im-equalizador" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </span>
            <strong title={item?.titulo}>{item?.titulo ?? 'Escolha algo para ouvir'}</strong>
            <span title={item?.artista}>{item ? item.artista : 'Na sua biblioteca ou pela busca acima'}</span>
          </div>
          <BarraProgresso estado={atual} aoBuscar={estado.posicao} desabilitado={!item} />
          <div className="musica-botoes">
            <button onClick={estado.anterior} disabled={estado.ocupado === 'anterior'} aria-label="Anterior" title="Anterior">
              <IconeAnterior tamanho={18} />
            </button>
            <button
              className="musica-play"
              onClick={tocando ? estado.pausar : estado.continuar}
              disabled={estado.ocupado === 'playpause'}
              aria-label={tocando ? 'Pausar' : 'Tocar'}
              title={tocando ? 'Pausar' : 'Tocar'}
            >
              {tocando ? <IconePausa tamanho={22} /> : <IconePlay tamanho={22} />}
            </button>
            <button onClick={estado.proxima} disabled={estado.ocupado === 'proxima'} aria-label="Próxima" title="Próxima">
              <IconeProxima tamanho={18} />
            </button>
          </div>
        </div>
      </section>

      <div className="musica-lateral">
        <section className="musica-card musica-volume-card">
          <AnelVolume
            valor={estado.volume?.nivel}
            mudo={!!estado.volume?.mudo}
            desabilitado={!estado.volume}
            aoMudar={(nivel) => estado.mudarVolume({ nivel })}
            tamanho={92}
            rotulo="Volume do Windows"
          />
          <div className="musica-volume-texto">
            <div className="aparelho-cabecalho">
              <strong>Volume</strong>
              <span title={estado.erroVolume ?? undefined}>{estado.erroVolume ? 'Indisponível' : 'Windows'}</span>
            </div>
            <button
              className="botao-energia"
              onClick={() => estado.mudarVolume({ mudo: !estado.volume?.mudo })}
              disabled={!estado.volume}
              aria-pressed={!!estado.volume?.mudo}
            >
              {estado.volume?.mudo ? <IconeMudo tamanho={14} strokeWidth="2.2" /> : <IconeVolume tamanho={14} strokeWidth="2.2" />}
              {estado.volume?.mudo ? 'Mudo' : 'Mutar'}
            </button>
          </div>
        </section>

        <section className="musica-card musica-seguir">
          <div className="aparelho-cabecalho">
            <strong>A seguir</strong>
            <span title={estado.aSeguir ? `${estado.aSeguir.titulo} · ${estado.aSeguir.artista}` : undefined}>
              {estado.aSeguir ? `${estado.aSeguir.titulo} · ${estado.aSeguir.artista}` : 'Fila vazia'}
            </span>
          </div>
          <button className="botao-energia" onClick={faltam ? () => window.nexo?.musica?.conectar().then(estado.recarregarSituacao) : aoBiblioteca}>
            {faltam ? 'Reconectar para a biblioteca' : 'Sua Biblioteca'}
          </button>
        </section>
      </div>
    </div>
  );
}

function CapaItem({ item, tamanho = 44 }) {
  const redonda = item.tipo === 'artista';
  const estilo = { width: tamanho, height: tamanho };
  if (item.tipo === 'curtidas' || item.tipo === 'episodios') {
    return (
      <span className={`capa-item especial ${item.tipo}`} style={estilo} aria-hidden="true">
        {item.tipo === 'curtidas' ? '♥' : '≡'}
      </span>
    );
  }
  return capaValida(item.capa) ? (
    <img className={redonda ? 'capa-item redonda' : 'capa-item'} src={item.capa} alt="" style={estilo} loading="lazy" draggable="false" />
  ) : (
    <span className={redonda ? 'capa-item redonda vazia' : 'capa-item vazia'} style={estilo} aria-hidden="true">
      <IconeMusica tamanho={tamanho * 0.4} />
    </span>
  );
}

function Biblioteca({ estado, aoVoltar, aoAbrir }) {
  const b = useBiblioteca(true);
  const [tocando, setTocando] = useState(null);
  const [falha, setFalha] = useState(null);

  async function tocar(item) {
    setTocando(item.id);
    const r = await b.tocar(item);
    setTocando(null);
    setFalha(r && !r.ok ? r.erro : null);
  }

  return (
    <Moldura
      estado={estado}
      titulo="Sua Biblioteca"
      subtitulo={falha ?? (b.atualizando ? 'Atualizando…' : `${b.dados?.itens.length ?? 0} itens`)}
      voltar={{ acao: aoVoltar, rotulo: 'Voltar para Tocando agora' }}
      direita={
        <form className="busca-pilula" onSubmit={(e) => e.preventDefault()}>
          <IconeBusca tamanho={13} />
          <input value={b.busca} onChange={(e) => b.setBusca(e.target.value)} placeholder="Buscar na biblioteca" aria-label="Buscar na biblioteca" />
        </form>
      }
      conteudo={
        <div className="biblioteca">
          <div className="biblioteca-filtros">
            <div className="chips" role="group" aria-label="Filtrar">
              {FILTROS.map((f) => (
                <button
                  key={f.id}
                  className={b.filtro === f.id ? 'chip ativo' : 'chip'}
                  aria-pressed={b.filtro === f.id}
                  onClick={() => b.setFiltro(b.filtro === f.id ? null : f.id)}
                >
                  {f.rotulo}
                </button>
              ))}
            </div>
            <button className="chip ordem" onClick={() => b.setOrdem(b.ordem === 'recentes' ? 'alfabetica' : 'recentes')}>
              {b.ordem === 'recentes' ? 'Recentes' : 'Ordem alfabética'}
            </button>
          </div>
          {b.erro && !b.dados && (
            <div className="biblioteca-erro">
              <p className="dica centro">
                {/scope|permiss|403/i.test(b.erro) ? 'Falta autorizar a biblioteca no Spotify (login feito antes dela existir).' : b.erro}
              </p>
              <button className="botao-energia ativo" onClick={() => window.nexo?.musica?.conectar().then(estado.recarregarSituacao)}>
                Reconectar o Spotify
              </button>
            </div>
          )}
          {!b.dados && !b.erro && <p className="dica centro">Lendo sua biblioteca…</p>}
          <ul className="biblioteca-lista">
            {b.itens.map((item) => (
              <li key={`${item.tipo}:${item.id}`}>
                <button className="biblioteca-item" onClick={() => aoAbrir(item)} title={`Abrir ${item.nome}`}>
                  <CapaItem item={item} />
                  <span className="biblioteca-textos">
                    <strong>{item.nome}</strong>
                    <span>{item.subtitulo}</span>
                  </span>
                </button>
                <button
                  className={tocando === item.id ? 'biblioteca-play ocupado' : 'biblioteca-play'}
                  onClick={() => tocar(item)}
                  aria-label={`Tocar ${item.nome}`}
                  title="Tocar"
                >
                  <IconePlay tamanho={13} />
                </button>
              </li>
            ))}
            {b.dados && !b.itens.length && <li className="dica centro">Nada encontrado.</li>}
          </ul>
        </div>
      }
    />
  );
}

function ItemAberto({ estado, item, aoVoltar }) {
  const { faixas, erro } = useItem(item);
  const b = useBiblioteca(false);
  const [falha, setFalha] = useState(null);
  const tocar = async (aPartirDe = null) => {
    const r = await b.tocar(item, aPartirDe, faixas);
    setFalha(r && !r.ok ? r.erro : null);
  };
  const atual = estado.estado?.item?.titulo;

  return (
    <Moldura
      estado={estado}
      titulo={item.nome}
      subtitulo={item.subtitulo}
      voltar={{ acao: aoVoltar, rotulo: 'Voltar para Sua Biblioteca' }}
      direita={falha ? <p className="sistema-status aviso-erro">{falha}</p> : <span />}
      conteudo={
        <div className="item-aberto">
          <section className="musica-card item-capa">
            <CapaItem item={item} tamanho={150} />
            <button className="botao-energia ativo" onClick={() => tocar()} disabled={!faixas?.length && item.tipo !== 'artista'}>
              <IconePlay tamanho={13} />
              Tocar
            </button>
          </section>
          <ol className="item-faixas">
            {!faixas && !erro && <li className="dica">Carregando…</li>}
            {erro && <li className="dica">{erro}</li>}
            {faixas?.map((f, i) => (
              <li key={`${f.uri}-${i}`}>
                <button className={f.nome === atual ? 'faixa atual' : 'faixa'} onClick={() => tocar(f.uri)} title={`Tocar a partir de ${f.nome}`}>
                  <span className="faixa-numero">{i + 1}</span>
                  <span className="faixa-play" aria-hidden="true">
                    <IconePlay tamanho={11} />
                  </span>
                  <span className="biblioteca-textos">
                    <strong>{f.nome}</strong>
                    <span>{f.artista}</span>
                  </span>
                  <span className="faixa-duracao">{f.duracaoMs ? formatarTempo(f.duracaoMs) : ''}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      }
    />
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
