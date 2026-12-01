import { useEffect, useRef, useState } from 'react';
import { registrarAcao } from '../../core/acoes';
import { formatarTimer } from './lib/data';
import { useHoje } from './lib/useHoje';
import { usePomodoro } from './lib/usePomodoro';
import { configurado, supabase } from './supabase';
import PainelFoco from './PainelFoco';
import { IconeFoco, IconePausa, IconePlay, IconeVoltar } from '../../core/icones';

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

const tipoTimer = ({ modo, rodando }) => (!rodando ? 'parado' : modo === 'foco' ? 'foco' : 'pausa');

// anel de progresso (esquerda da ilha, e dentro da bolha no split)
function Anel({ estado, tamanho = 18, children }) {
  const { pomodoro } = estado;
  const r = tamanho / 2 - 1.75;
  const volta = 2 * Math.PI * r;
  return (
    <span className={`ilha-anel timer-${tipoTimer(pomodoro)}`} style={{ width: tamanho, height: tamanho }}>
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} aria-hidden="true">
        <circle cx={tamanho / 2} cy={tamanho / 2} r={r} className="ilha-anel-trilho" />
        <circle
          cx={tamanho / 2}
          cy={tamanho / 2}
          r={r}
          className="ilha-anel-progresso"
          strokeDasharray={volta}
          strokeDashoffset={volta * (1 - (pomodoro.progresso ?? 0))}
        />
      </svg>
      {children}
    </span>
  );
}

const AnelIlha = ({ estado }) => <Anel estado={estado} />;

// split: com a música na ilha, o Pomodoro vai para a bolha ao lado (anel + minutos)
function Bolha({ estado }) {
  const { segundos } = estado.pomodoro;
  return (
    <Anel estado={estado} tamanho={20}>
      <span className="ilha-anel-minutos">{Math.ceil(segundos / 60)}</span>
    </Anel>
  );
}

// controles do clique na ilha: param no botão (não abrem o painel)
function noBotao(fn) {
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

const NOME_MODO = { foco: 'Foco', pausa: 'Pausa', pausaLonga: 'Pausa longa' };

// "espiar" (mouse parado sobre a ilha): timer grande, ciclo e controles
function Espiar({ estado }) {
  const { pomodoro } = estado;
  const { rodando, segundos, modo, ciclos, config } = pomodoro;
  return (
    <span className="espiar espiar-foco">
      <Anel estado={estado} tamanho={30} />
      <span className="espiar-texto">
        <strong className={`timer-${tipoTimer(pomodoro)}`}>{formatarTimer(segundos)}</strong>
        <span>
          {NOME_MODO[modo] ?? 'Foco'} · {Math.min(ciclos + (modo === 'foco' ? 1 : 0), config.ciclosParaLonga)}/{config.ciclosParaLonga}
        </span>
      </span>
      <span className="espiar-controles">
        <span className="espiar-botao" aria-label={rodando ? 'Pausar' : 'Continuar'} title={rodando ? 'Pausar' : 'Continuar'} {...noBotao(pomodoro.alternar)}>
          {rodando ? <IconePausa tamanho={13} /> : <IconePlay tamanho={13} />}
        </span>
        <span className="espiar-botao" aria-label="Reiniciar" title="Reiniciar" {...noBotao(pomodoro.reiniciar)}>
          <IconeVoltar tamanho={13} />
        </span>
      </span>
    </span>
  );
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
  // na ilha: o timer no centro (no lugar da hora)
  ilha: { esquerda: AnelIlha, centro: Indicador, bolha: Bolha, espiar: Espiar },
  indicadorAtivo,
  Progresso,
  Painel: PainelFoco,
};
