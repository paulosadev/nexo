import { useInicio } from './useInicio';
import PainelInicio from './PainelInicio';
import { IconeVisao, LogoNexo } from '../../core/icones';
import { useRelogio } from '../../core/useRelogio';

const dataCurta = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' });

// espiar da ilha sem nada tocando: a hora, a data e a próxima tarefa do Todoist
function EspiarPadrao({ estado }) {
  const hora = useRelogio();
  const { proxima, pendentes } = estado;
  return (
    <span className="espiar espiar-data">
      <LogoNexo />
      <span className="espiar-texto">
        <strong>{hora}</strong>
        <span>{dataCurta.format(new Date())}</span>
      </span>
      {proxima && (
        <span className="espiar-tarefa" title={proxima.titulo}>
          <span className={proxima.atrasada ? 'espiar-tarefa-ponto atrasada' : 'espiar-tarefa-ponto'} />
          <span className="espiar-tarefa-texto">
            <strong>{proxima.titulo}</strong>
            <span>{pendentes.length > 1 ? `+${pendentes.length - 1} hoje` : proxima.hora ?? 'hoje'}</span>
          </span>
        </span>
      )}
    </span>
  );
}

// Início: um resumo do dia (hora e clima, tarefas do Todoist, música e Casa)
export default {
  id: 'inicio',
  nome: 'Início',
  Icone: IconeVisao,
  usarEstado: useInicio,
  // não ocupa a ilha; só dá o "espiar" quando nada está tocando
  ilha: { espiarPadrao: EspiarPadrao },
  indicadorAtivo: () => false,
  Painel: PainelInicio,
};
