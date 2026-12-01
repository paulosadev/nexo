import { useEffect, useRef, useState } from 'react';

// Avisos rápidos no centro da ilha (volume, "Luz da mesa ligada", "Ar em 20°"...),
// como os avisos do sistema no iPhone. Qualquer parte do app chama mostrarAviso;
// a ilha mostra o último por alguns segundos.
//   { chave, icone, texto, valor? (0..1, desenha uma barrinha), duracao? (ms) }
const ouvintes = new Set();

export function mostrarAviso(aviso) {
  ouvintes.forEach((f) => f(aviso));
}

export function useAviso() {
  const [aviso, setAviso] = useState(null);
  const timer = useRef(0);
  useEffect(() => {
    const receber = (a) => {
      setAviso(a);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setAviso(null), a.duracao ?? 2200);
    };
    ouvintes.add(receber);
    return () => {
      ouvintes.delete(receber);
      clearTimeout(timer.current);
    };
  }, []);
  return aviso;
}
