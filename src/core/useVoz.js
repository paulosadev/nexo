import { useCallback, useEffect, useRef, useState } from 'react';
import { usePreferencias } from './usePreferencias';

// Estado da voz vindo do servidor do assistente (via processo principal):
//   estado: iniciando | baixando_modelo | ouvindo | gravando | transcrevendo | mudo | indisponivel | erro
// e a "fase" do último pedido, para a pílula: ativado -> transcrevendo -> texto/erro/nada.
const TEMPO_FASE = { erro: 7000, nada: 3500, falou: 2500, pensando: 20000, falando: 30000 }; // pensando/falando: só segurança
const ponte = () => window.nexo?.assistente;

let bipe = null;
function tocarBipe() {
  try {
    bipe ??= new Audio('./beep.wav');
    bipe.currentTime = 0;
    bipe.volume = 0.6;
    bipe.play().catch(() => {});
  } catch {
    /* sem áudio: segue sem o bipe */
  }
}

export function useVoz() {
  const [servidor, setServidor] = useState(null); // resumo do servidor
  const [fase, setFase] = useState(null); // { tipo, texto?, mensagem? }
  const timer = useRef(null);
  // bipe ao ouvir "Oi, Nexo": desligável no menu da bandeja e nas Configurações
  const { somAtivacao } = usePreferencias();
  const comSom = useRef(somAtivacao);
  comSom.current = somAtivacao;

  const mostrar = useCallback((tipo, dados = {}) => {
    clearTimeout(timer.current);
    if (!tipo) return setFase(null);
    setFase({ tipo, ...dados });
    if (TEMPO_FASE[tipo]) timer.current = setTimeout(() => setFase(null), TEMPO_FASE[tipo]);
  }, []);

  useEffect(() => {
    const p = ponte();
    if (!p?.aoEvento) return undefined;
    p.voz?.().then((r) => r?.ok && setServidor(r.dados));
    const desfazer = p.aoEvento(({ tipo, dados }) => {
      if (tipo === 'estado') return setServidor(dados);
      if (tipo === 'ativado') {
        if (dados?.continuacao) return mostrar('ativado', { continuacao: true });
        if (comSom.current) tocarBipe();
        return mostrar('ativado');
      }
      if (tipo === 'fim_conversa') return mostrar(null);
      if (tipo === 'transcrevendo') return mostrar('transcrevendo');
      if (tipo === 'texto') return mostrar('pensando', { texto: dados.texto });
      if (tipo === 'erro') return mostrar('erro', { mensagem: dados.mensagem, erroTipo: dados.tipo });
      if (tipo === 'nada') return mostrar('nada', { mensagem: dados.mensagem });
    });
    return () => {
      desfazer?.();
      clearTimeout(timer.current);
    };
  }, [mostrar]);

  const alternarMudo = useCallback(() => ponte()?.configurar({ mudo: !servidor?.mudo }), [servidor?.mudo]);

  return { servidor, fase, mostrar, alternarMudo, ativar: () => ponte()?.ativar() };
}
