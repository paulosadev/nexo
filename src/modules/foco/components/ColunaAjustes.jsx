import { minutosParaHHMM } from '../lib/data';

// avanço automático e tempos do Pomodoro (mesmas regras do app)
export default function ColunaAjustes({ pomodoro }) {
  const { config } = pomodoro;
  return (
    <section className="coluna coluna-ajustes">
      <h3 className="titulo-coluna">Ajustes</h3>

      <label className="linha-interruptor">
        <div>
          <strong>Avançar sozinho</strong>
          <span>Segue até a pausa longa sem clicar em Iniciar</span>
        </div>
        <input
          type="checkbox"
          className="interruptor"
          checked={config.avancoAutomatico}
          onChange={pomodoro.alternarAvancoAutomatico}
        />
      </label>

      <div className="tempos">
        <SeletorDuracao rotulo="Foco" minutos={config.focoMin} onAlterar={(v) => pomodoro.alterarConfig('focoMin', v)} />
        <SeletorDuracao rotulo="Pausa" minutos={config.pausaMin} onAlterar={(v) => pomodoro.alterarConfig('pausaMin', v)} />
        <SeletorDuracao
          rotulo="Pausa longa"
          minutos={config.pausaLongaMin}
          onAlterar={(v) => pomodoro.alterarConfig('pausaLongaMin', v)}
        />
      </div>

      <p className="dica">Cada bloco de foco concluído vai para o seu Progresso no app.</p>
    </section>
  );
}

// duração em HH:MM (lida como duração, nunca como horário do dia); 00:00 é ignorado
function SeletorDuracao({ rotulo, minutos, onAlterar }) {
  function alterar(e) {
    const [h, m] = e.target.value.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return;
    const total = h * 60 + m;
    if (total > 0) onAlterar(total);
  }

  return (
    <label className="seletor-duracao">
      <span>{rotulo}</span>
      <input type="time" value={minutosParaHHMM(minutos)} onChange={alterar} />
    </label>
  );
}
