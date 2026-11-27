import { useEffect, useRef, useState } from 'react';

const ENVIO_MS = 180;

// Slider de volume (0 a 100). Enquanto arrasta, mostra o valor local e envia
// no máximo a cada ENVIO_MS; o valor de fora (lido do sistema) só volta a
// mandar quando o usuário solta.
export default function ControleVolume({ valor, aoMudar, desabilitado, rotulo = 'Volume' }) {
  const [local, setLocal] = useState(valor ?? 0);
  const arrastando = useRef(false);
  const timer = useRef(null);
  const pendente = useRef(null);

  useEffect(() => {
    if (!arrastando.current && valor !== null && valor !== undefined) setLocal(valor);
  }, [valor]);

  useEffect(() => () => clearTimeout(timer.current), []);

  function enviar(n) {
    pendente.current = n;
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      aoMudar(pendente.current);
    }, ENVIO_MS);
  }

  function soltar() {
    arrastando.current = false;
  }

  return (
    <label className="controle-volume" style={{ '--nivel': `${local}%` }}>
      <span className="sr-only">{rotulo}</span>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        value={local}
        disabled={desabilitado}
        aria-valuetext={`${local}%`}
        onPointerDown={() => {
          arrastando.current = true;
        }}
        onPointerUp={soltar}
        onBlur={soltar}
        onChange={(e) => {
          const n = Number(e.target.value);
          setLocal(n);
          enviar(n);
        }}
      />
      <output>{local}</output>
    </label>
  );
}
