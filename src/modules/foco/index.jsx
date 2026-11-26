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
      registrarAcao('foco.iniciarPomodoro', { rotulo: 'Iniciar Pomodoro', executar: () => !p().rodando && p().iniciar() }),
      registrarAcao('foco.pausarPomodoro', { rotulo: 'Pausar Pomodoro', executar: () => p().rodando && p().pausar() }),
    ];
    return () => desfazer.forEach((f) => f());
  }, []);

  return { session, pronto, pomodoro, hoje };
}

// timer na barra fechada, só quando o Pomodoro está em andamento
function Indicador({ estado }) {
  const { session, pomodoro } = estado;
  if (!session) return null;
  const { modo, rodando, segundos, restante, config } = pomodoro;
  const emAndamento = rodando || restante < config.focoMin * 60 || modo !== 'foco';
  if (!emAndamento) return null;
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
  Progresso,
  Painel: PainelFoco,
};
