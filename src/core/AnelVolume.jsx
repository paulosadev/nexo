import { useEffect, useRef, useState } from 'react';

const RAIO = 42;
const VOLTA = 2 * Math.PI * RAIO;
const ENVIO_MS = 150;

// Volume em anel (0 a 100), começando no topo e indo no sentido horário.
// Arrastar em volta, rolar a roda do mouse (±2) ou usar as setas (±5).
// Enquanto arrasta, mostra o valor local e envia no máximo a cada ENVIO_MS.
export default function AnelVolume({ valor, mudo, aoMudar, desabilitado, tamanho = 104, rotulo = 'Volume' }) {
  const [local, setLocal] = useState(valor ?? 0);
  const arrastando = useRef(false);
  const timer = useRef(null);
  const pendente = useRef(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!arrastando.current && valor !== null && valor !== undefined) setLocal(valor);
  }, [valor]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function enviar(n) {
    const v = Math.max(0, Math.min(100, Math.round(n)));
    setLocal(v);
    pendente.current = v;
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      aoMudar(pendente.current);
    }, ENVIO_MS);
  }

  // ângulo do ponteiro a partir do topo, no sentido horário -> 0..100
  function valorNoPonto(e) {
    const r = ref.current.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    let ang = Math.atan2(dx, -dy); // 0 no topo
    if (ang < 0) ang += 2 * Math.PI;
    const v = (ang / (2 * Math.PI)) * 100;
    // perto do topo, não "pula" de 100 para 0 (nem de 0 para 100)
    if (local > 80 && v < 20) return 100;
    if (local < 20 && v > 80) return 0;
    return v;
  }

  const fracao = (mudo ? 0 : local) / 100;
  return (
    <div
      ref={ref}
      className={['anel-volume', mudo ? 'mudo' : '', desabilitado ? 'desabilitado' : ''].filter(Boolean).join(' ')}
      style={{ width: tamanho, height: tamanho }}
      role="slider"
      tabIndex={desabilitado ? -1 : 0}
      aria-label={rotulo}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={local}
      aria-valuetext={mudo ? 'Mudo' : `${local}%`}
      onPointerDown={(e) => {
        if (desabilitado || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        arrastando.current = true;
        enviar(valorNoPonto(e));
      }}
      onPointerMove={(e) => arrastando.current && enviar(valorNoPonto(e))}
      onPointerUp={() => {
        arrastando.current = false;
      }}
      onPointerCancel={() => {
        arrastando.current = false;
      }}
      onWheel={(e) => !desabilitado && enviar(local + (e.deltaY < 0 ? 2 : -2))}
      onKeyDown={(e) => {
        const d = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key];
        if (d && !desabilitado) {
          e.preventDefault();
          enviar(local + d);
        }
      }}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="anel-trilho" cx="50" cy="50" r={RAIO} />
        <circle
          className="anel-cheio"
          cx="50"
          cy="50"
          r={RAIO}
          strokeDasharray={VOLTA}
          strokeDashoffset={VOLTA * (1 - fracao)}
          transform="rotate(-90 50 50)"
        />
        <circle
          className="anel-bolinha"
          cx={50 + RAIO * Math.sin(fracao * 2 * Math.PI)}
          cy={50 - RAIO * Math.cos(fracao * 2 * Math.PI)}
          r="5"
        />
      </svg>
      <span className="anel-valor">{mudo ? 'Mudo' : local}</span>
    </div>
  );
}
