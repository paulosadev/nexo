import { useLayoutEffect, useRef, useState } from 'react';
import { IconeMusica, IconePausa, IconePlay, IconeProxima } from '../../core/icones';

// a música aparece na pílula fechada enquanto toca e por alguns segundos depois de pausar
export const indicadorAtivo = (estado) => !!estado?.conectado && !!estado.estado?.item && (estado.estado.tocando || estado.recemPausado);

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

// Pílula fechada: capa pequena, equalizador e o nome da música (rolando se não
// couber). `compacto` (quando o Pomodoro também está na pílula): só capa + equalizador.
export default function Indicador({ estado, compacto }) {
  const atual = estado.estado;
  const item = atual?.item;
  const tocando = !!atual?.tocando;
  if (!indicadorAtivo(estado)) return null;

  const classe = ['indicador-musica', tocando ? 'tocando' : 'pausado', compacto ? 'compacto' : ''].filter(Boolean).join(' ');
  return (
    <span className={classe}>
      <span className="im-capa-area">
        <span
          className="im-capa"
          aria-label={tocando ? 'Pausar música' : 'Tocar música'}
          title={tocando ? 'Pausar' : 'Tocar'}
          {...acaoNaPilula(tocando ? estado.pausar : estado.continuar)}
        >
          {item.capa ? <img src={item.capa} alt="" draggable="false" /> : <IconeMusica tamanho={10} />}
          <span className="im-capa-acao" aria-hidden="true">
            {tocando ? <IconePausa tamanho={9} /> : <IconePlay tamanho={9} />}
          </span>
        </span>
        <span className="im-proxima" aria-label="Próxima música" title="Próxima" {...acaoNaPilula(estado.proxima)}>
          <IconeProxima tamanho={10} />
        </span>
      </span>
      {/* key: a animação recomeça a cada faixa e a cada play */}
      <span key={`${item.uri ?? item.titulo}-${tocando}`} className="im-equalizador" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {!compacto && <Titulo texto={item.titulo} />}
    </span>
  );
}

// nome da música; se for maior que a largura máxima, rola devagar para lá e para cá
function Titulo({ texto }) {
  const caixa = useRef(null);
  const [sobra, setSobra] = useState(0);
  useLayoutEffect(() => {
    const el = caixa.current;
    if (el) setSobra(Math.max(0, el.scrollWidth - el.clientWidth));
  }, [texto]);
  return (
    <span ref={caixa} className={sobra ? 'im-titulo rolando' : 'im-titulo'} title={texto}>
      <span key={texto} style={sobra ? { '--sobra': `-${sobra + 12}px`, '--tempo': `${Math.max(6, sobra / 12)}s` } : undefined}>{texto}</span>
    </span>
  );
}
