import { useEffect, useRef, useState } from 'react';
import { IconeAnterior, IconeMusica, IconePausa, IconePlay, IconeProxima } from '../../core/icones';
import { useOndasDoSom } from '../../core/useOndasDoSom';
import { usePreferencias } from '../../core/usePreferencias';
import { useRelogio } from '../../core/useRelogio';
import { posicaoAgora } from './useMusica';

// a música aparece na pílula fechada enquanto toca e por alguns segundos depois de pausar
export const indicadorAtivo = (estado) => !!estado?.conectado && !!estado.estado?.item && (estado.estado.tocando || estado.recemPausado);

// cor da capa (r, g, b): tinge as ondas e o brilho embaixo da ilha
export const corDaIlha = (estado) => (estado?.estado?.item ? estado.corCapa ?? null : null);

// O que muda no centro da ilha quando a faixa troca (mostra o nome por alguns segundos)
export const chaveDestaque = (estado) => estado?.estado?.item?.titulo ?? null;

// Os controles ficam DENTRO do botão da pílula (que abre o painel), então são
// spans com role="button": o mousedown é parado aqui para não abrir o painel.
function acaoNaPilula(fn) {
  return {
    role: 'button',
    onMouseDown: (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      fn();
    },
    onClick: (e) => e.stopPropagation(),
  };
}

const BARRAS = 5;

// esquerda da ilha: ondas que reagem ao som de verdade (ou um equalizador
// animado, se a opção estiver desligada ou a captura do áudio falhar)
export function Ondas({ estado, ativa = true }) {
  const tocando = !!estado.estado?.tocando;
  const { ondasReais } = usePreferencias();
  const barras = useRef([]);
  const situacao = useOndasDoSom(tocando && ativa && ondasReais, barras);
  const classe = ['ilha-ondas', tocando ? 'tocando' : 'pausado', situacao === 'real' ? 'reais' : 'animadas'].join(' ');
  return (
    <span className={classe} aria-hidden="true">
      {Array.from({ length: BARRAS }, (_, i) => (
        <i key={i} ref={(el) => (barras.current[i] = el)} />
      ))}
    </span>
  );
}

// direita da ilha: a capa; clicar pausa/continua
export function Capa({ estado, mudo }) {
  const item = estado.estado?.item;
  const tocando = !!estado.estado?.tocando;
  if (!item) return null;
  return (
    <span
      className={tocando ? 'ilha-capa' : 'ilha-capa pausada'}
      aria-label={tocando ? 'Pausar música' : 'Tocar música'}
      title={tocando ? 'Pausar' : 'Tocar'}
      {...acaoNaPilula(tocando ? estado.pausar : estado.continuar)}
    >
      {item.capa ? <img src={item.capa} alt="" draggable="false" /> : <IconeMusica tamanho={11} />}
      <span className="ilha-capa-acao" aria-hidden="true">
        {tocando ? <IconePausa tamanho={9} /> : <IconePlay tamanho={9} />}
      </span>
      {mudo && <span className="ilha-selo-mudo" title="Microfone mudo" />}
    </span>
  );
}

// centro da ilha, no hover ou quando a faixa troca: nome e artista
export function Titulo({ estado }) {
  const item = estado.estado?.item;
  if (!item) return null;
  return (
    <span className="ilha-titulo" title={item.artista ? `${item.titulo} · ${item.artista}` : item.titulo}>
      <strong>{item.titulo}</strong>
      {item.artista && <span>{item.artista}</span>}
    </span>
  );
}

// "espiar" (mouse parado sobre a ilha): mini player
export function Espiar({ estado }) {
  const item = estado.estado?.item;
  const tocando = !!estado.estado?.tocando;
  if (!item) return null;
  return (
    <span className="espiar espiar-musica">
      <span className="espiar-capa">{item.capa ? <img src={item.capa} alt="" draggable="false" /> : <IconeMusica tamanho={14} />}</span>
      <span className="espiar-texto">
        <strong>{item.titulo}</strong>
        {item.artista && <span>{item.artista}</span>}
      </span>
      <span className="espiar-controles">
        <span className="espiar-botao" aria-label="Anterior" title="Anterior" {...acaoNaPilula(estado.anterior)}>
          <IconeAnterior tamanho={13} />
        </span>
        <span className="espiar-botao principal" aria-label={tocando ? 'Pausar' : 'Tocar'} title={tocando ? 'Pausar' : 'Tocar'} {...acaoNaPilula(tocando ? estado.pausar : estado.continuar)}>
          {tocando ? <IconePausa tamanho={13} /> : <IconePlay tamanho={13} />}
        </span>
        <span className="espiar-botao" aria-label="Próxima" title="Próxima" {...acaoNaPilula(estado.proxima)}>
          <IconeProxima tamanho={13} />
        </span>
      </span>
    </span>
  );
}

// ---------------------------------------------------------------- letra na ilha
// Letra sincronizada (LRCLIB) da faixa atual. Busca uma vez por faixa e agenda a
// troca de linha pelo tempo da música (um timer por linha, não por quadro).
function useLetra(estado, ativa) {
  const item = estado?.estado?.item;
  const tocando = !!estado?.estado?.tocando;
  const [letra, setLetra] = useState(null); // { chave, linhas } | null
  const [linha, setLinha] = useState(null);
  const chave = item ? `${item.titulo}|${item.artista}` : null;

  useEffect(() => {
    if (!ativa || !item) return undefined;
    if (letra?.chave === chave) return undefined;
    let vivo = true;
    window.nexo?.musica
      ?.letra({ titulo: item.titulo, artista: item.artista, album: item.album ?? null, duracaoMs: item.duracaoMs ?? null })
      .then((r) => vivo && setLetra({ chave, linhas: r?.ok ? r.dados?.linhas ?? null : null }));
    return () => {
      vivo = false;
    };
  }, [ativa, chave]); // eslint-disable-line react-hooks/exhaustive-deps

  const linhas = letra?.chave === chave ? letra.linhas : null;
  useEffect(() => {
    if (!ativa || !tocando || !linhas?.length) {
      setLinha(null);
      return undefined;
    }
    let timer = 0;
    const atualizar = () => {
      const pos = posicaoAgora(estado.estado);
      let i = -1;
      while (i + 1 < linhas.length && linhas[i + 1].t <= pos + 150) i++;
      setLinha(i >= 0 && linhas[i].texto ? { i, texto: linhas[i].texto } : null);
      const proxima = linhas[i + 1];
      if (proxima) timer = setTimeout(atualizar, Math.max(120, proxima.t - pos));
    };
    atualizar();
    return () => clearTimeout(timer);
  }, [ativa, tocando, linhas, estado.estado]);
  return linha;
}

// centro da ilha com música: a linha atual da letra, ou a hora (sem letra)
export function LetraOuHora({ estado }) {
  const { letraNaIlha } = usePreferencias();
  const linha = useLetra(estado, letraNaIlha);
  const hora = useRelogio();
  if (!linha) return <span className="ilha-hora">{hora}</span>;
  return (
    <span className="ilha-letra" title={linha.texto}>
      <span key={linha.i}>{linha.texto}</span>
    </span>
  );
}

