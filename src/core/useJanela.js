import { useEffect, useState } from 'react';

// quem decide se está aberto (e qual módulo) é o processo principal:
// clique nos ícones, atalho, bandeja, Esc e clique fora passam todos por lá
export function useJanela() {
  const [janela, setJanela] = useState({ expandida: false, modulo: 'foco' });

  useEffect(() => {
    const api = window.nexo?.janela;
    if (!api) return undefined;
    api.estado().then(setJanela);
    return api.aoMudar(setJanela);
  }, []);

  return janela;
}
