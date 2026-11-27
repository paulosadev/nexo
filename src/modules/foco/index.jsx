import { useEffect, useRef, useState } from 'react';
import { registrarAcao } from '../../core/acoes';
import { formatarTimer } from './lib/data';
import { useHoje } from './lib/useHoje';
import { usePomodoro } from './lib/usePomodoro';
import { configurado, supabase } from './supabase';
import PainelFoco from './PainelFoco';
import { IconeFoco } from '../../core/icones';

// sessão do Supabase + Pomodoro + dados de hoje. Fica vivo com o painel
// fechado: o timer continua contando e aparece na barra.
function usarEstado({ painelAberto }) {
  const [session, setSession] = useState(null);
  const [pronto, setPronto] = useState(!configurado);

  useEffect(() => {
    if (!configurado) return undefined;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setPronto(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, nova) => setSession(nova));
    return () => data.subscription.unsubscribe();
  }, []);

  const hoje = useHoje(session, painelAberto);
  const pomodoro = usePomodoro(session, hoje.carregar);

  // ações para as Rotinas (fase 2). A ref evita registrar de novo a cada tick do timer.
  const pomodoroRef = useRef(pomodoro);
  pomodoroRef.current = pomodoro;
  useEffect(() => {
    const p = () => pomodoroRef.current;
    const desfazer = [
      registrarAcao('foco.iniciarPomodoro', {
        rotulo: 'Iniciar Pomodoro',
        descricao: 'Inicia (ou continua) o timer do Pomodoro.',
        parametros: { type: 'object', properties: {} },
        executar: () => {
          if (!p().rodando) p().iniciar();
          return { ok: true, dados: { minutos: Math.round(p().segundos / 60) } };
        },
      }),
      registrarAcao('foco.pausarPomodoro', {
        rotulo: 'Pausar Pomodoro',
        descricao: 'Pausa o timer do Pomodoro.',
        parametros: { type: 'object', properties: {} },
        executar: () => {
          if (p().rodando) p().pausar();
          return { ok: true };
        },
      }),
    ];
    return () => desfazer.forEach((f) => f());
  }, []);

  return { session, pronto, pomodoro, hoje };
}

// timer na barra fechada, só quando o Pomodoro está em andamento
function indicadorAtivo({ session, pomodoro }) {
  if (!session) return false;
  const { modo, rodando, restante, config } = pomodoro;
  return rodando || restante < config.focoMin * 60 || modo !== 'foco';
}

function Indicador({ estado }) {
  if (!indicadorAtivo(estado)) return null;
  const { modo, rodando, segundos } = estado.pomodoro;
  const tipo = !rodando ? 'parado' : modo === 'foco' ? 'foco' : 'pausa';
  return <span className={`indicador-timer timer-${tipo}`}>{formatarTimer(segundos)}</span>;
}

// barrinha de progresso no pé do notch enquanto o timer roda
function Progresso({ estado }) {
  const { session, pomodoro } = estado;
  if (!session || !pomodoro.rodando) return null;
  const tipo = pomodoro.modo === 'foco' ? 'foco' : 'pausa';
  return (
    <div className={`notch-progresso progresso-${tipo}`}>
      <span className="notch-progresso-barra" style={{ transform: `scaleX(${pomodoro.progresso})` }} />
    </div>
  );
}

export default {
  id: 'foco',
  nome: 'Foco',
  Icone: IconeFoco,
  usarEstado,
  Indicador,
  indicadorAtivo,
  Progresso,
  Painel: PainelFoco,
};
