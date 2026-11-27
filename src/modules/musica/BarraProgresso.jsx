import { useEffect, useRef, useState } from 'react';
import { posicaoAgora } from './useMusica';

export function formatarTempo(ms) {
  const s = Math.max(0, Math.floor((ms ?? 0) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const PASSO_TECLADO_MS = 5000;

// Barra fina com tempo atual e total. O tempo anda localmente (sem chamar a API);
// clicar ou arrastar escolhe o ponto da música, mostrando o tempo enquanto arrasta.
export default function BarraProgresso({ estado, aoBuscar, desabilitado }) {
  const duracao = estado?.item?.duracaoMs ?? 0;
  const [, setTick] = useState(0);
  const [arrasto, setArrasto] = useState(null); // ms escolhido enquanto arrasta
  const trilho = useRef(null);

  // re-renderiza 4x por segundo enquanto toca (só esta barra)
  useEffect(() => {
    if (!estado?.tocando || arrasto !== null) return undefined;
    const id = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [estado?.tocando, arrasto]);

  const atual = arrasto ?? posicaoAgora(estado);
  const fracao = duracao ? atual / duracao : 0;
  const ativo = !desabilitado && duracao > 0;

  function msNoPonto(clientX) {
    const r = trilho.current.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * duracao);
  }

  return (
    <div className={arrasto !== null ? 'progresso arrastando' : 'progresso'}>
      <span className="progresso-tempo">{formatarTempo(atual)}</span>
      <div
        ref={trilho}
        className={ativo ? 'progresso-trilho' : 'progresso-trilho desativado'}
        style={{ '--fracao': fracao }}
        role="slider"
        tabIndex={ativo ? 0 : -1}
        aria-label="Posição na música"
        aria-valuemin={0}
        aria-valuemax={Math.round(duracao / 1000)}
        aria-valuenow={Math.round(atual / 1000)}
        aria-valuetext={`${formatarTempo(atual)} de ${formatarTempo(duracao)}`}
        onPointerDown={(e) => {
          if (!ativo || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setArrasto(msNoPonto(e.clientX));
        }}
        onPointerMove={(e) => {
          if (arrasto !== null) setArrasto(msNoPonto(e.clientX));
        }}
        onPointerUp={(e) => {
          if (arrasto === null) return;
          const ms = msNoPonto(e.clientX);
          setArrasto(null);
          aoBuscar(ms);
        }}
        onPointerCancel={() => setArrasto(null)}
        onKeyDown={(e) => {
          if (!ativo) return;
          const delta = { ArrowRight: PASSO_TECLADO_MS, ArrowLeft: -PASSO_TECLADO_MS }[e.key];
          if (delta) {
            e.preventDefault();
            aoBuscar(Math.min(duracao, Math.max(0, atual + delta)));
          }
        }}
      >
        <span className="progresso-cheio" />
        <span className="progresso-bolinha" />
        {arrasto !== null && <span className="progresso-dica">{formatarTempo(arrasto)}</span>}
      </div>
      <span className="progresso-tempo">{formatarTempo(duracao)}</span>
    </div>
  );
}
