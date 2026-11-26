import { formatarRelogio } from '../lib/data';
import { ROTULOS } from '../lib/usePomodoro';
import { IconePausa, IconePlay } from './Icones';

// relógio com anel de progresso + Iniciar/Pausar e Reiniciar (mesmo Timer do app)
export default function ColunaTimer({ pomodoro }) {
  const { modo, rodando, segundos, progresso, ciclos, config } = pomodoro;
  const pontos = Array.from({ length: config.ciclosParaLonga }, (_, i) => i < ciclos % config.ciclosParaLonga);

  const raio = 92;
  const circunferencia = 2 * Math.PI * raio;

  return (
    <section className="coluna coluna-timer">
      <div className={`relogio relogio-${modo}`}>
        <svg viewBox="0 0 200 200" className="relogio-anel">
          <circle cx="100" cy="100" r={raio} className="anel-fundo" />
          <circle
            cx="100"
            cy="100"
            r={raio}
            className="anel-progresso"
            strokeDasharray={circunferencia}
            strokeDashoffset={circunferencia * (1 - progresso)}
          />
        </svg>
        <div className="relogio-centro">
          <span className="relogio-modo">{ROTULOS[modo]}</span>
          <span className="relogio-tempo">{formatarRelogio(segundos)}</span>
          <div className="pontos">
            {pontos.map((cheio, i) => (
              <span key={i} className={cheio ? 'ponto cheio' : 'ponto'} />
            ))}
          </div>
        </div>
      </div>

      <div className="controles">
        <button className="botao botao-primario" onClick={pomodoro.alternar}>
          {rodando ? <IconePausa /> : <IconePlay />}
          {rodando ? 'Pausar' : 'Iniciar'}
        </button>
        <button className="botao botao-secundario" onClick={pomodoro.reiniciar}>
          Reiniciar
        </button>
      </div>
    </section>
  );
}
