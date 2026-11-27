import {
  IconeAr,
  IconeBaixo,
  IconeCima,
  IconeDireita,
  IconeEnergia,
  IconeEsquerda,
  IconeFrio,
  IconeInicio,
  IconeLampada,
  IconeMudo,
  IconeProjetor,
  IconeQuente,
  IconeSetas,
  IconeTomada,
  IconeTv,
  IconeVentilar,
  IconeVoltar,
} from '../../core/icones';

const ICONES = { light: IconeLampada, switch: IconeTomada, cloud_ac: IconeAr, ir_remote: IconeProjetor };
// ícone escolhido nas Configurações (casaApelidos)
export const ICONES_ESCOLHA = {
  lampada: IconeLampada,
  tomada: IconeTomada,
  ventilador: IconeVentilar,
  ar: IconeAr,
  projetor: IconeProjetor,
  tv: IconeTv,
  energia: IconeEnergia,
};
const POWER_IR = ['Power', 'PowerOn', 'PowerOff'];

// modos do ar como ícones (o rótulo vai no title/aria-label)
const MODOS_AR = [
  { id: 'frio', Icone: IconeFrio },
  { id: 'quente', Icone: IconeQuente },
  { id: 'auto', texto: 'A' },
  { id: 'ventilar', Icone: IconeVentilar },
];

// controle remoto 3×3: volume e atalhos nos cantos, direcional em cruz, Início no centro
const TECLADO_IR = [
  { id: 'Volume+', texto: 'Vol+', canto: true },
  { id: 'Up', Icone: IconeCima },
  { id: 'Mute', Icone: IconeMudo, canto: true },
  { id: 'Left', Icone: IconeEsquerda },
  { id: 'Home', Icone: IconeInicio, centro: true },
  { id: 'Right', Icone: IconeDireita },
  { id: 'Volume-', texto: 'Vol−', canto: true },
  { id: 'Down', Icone: IconeBaixo },
  { id: 'Back', Icone: IconeVoltar, canto: true },
];

export default function PainelCasa({ estado }) {
  const { status, online, dispositivos, erroLista } = estado;
  const conectado = status.estado === 'online';

  return (
    <div className="painel-modulo painel-casa">
      <header className="casa-topo">
        <div className="casa-titulo">
          <h2>Casa</h2>
          <p>{resumo(dispositivos, online)}</p>
        </div>
        <p className={`casa-status status-${status.estado}`}>
          <span className="casa-status-ponto" aria-hidden="true" />
          {ROTULO_STATUS[status.estado] ?? status.estado}
        </p>
      </header>

      <main className="casa-conteudo">
        {status.estado === 'iniciando' && <p className="dica centro">Ligando a Casa…</p>}

        {(status.estado === 'offline' || status.estado === 'parado') && (
          <section className="casa-offline">
            <strong>Casa offline</strong>
            <p>{status.motivo || 'O servidor da Casa não está rodando.'}</p>
            <p className="dica">O Foco continua funcionando normalmente.</p>
            <button className="botao botao-secundario botao-pequeno" onClick={estado.reconectar}>
              Tentar de novo
            </button>
          </section>
        )}

        {conectado && !dispositivos && !erroLista && <p className="dica centro">Carregando aparelhos…</p>}
        {conectado && erroLista && (
          <div className="aviso">
            {erroLista}
            <button className="link bloco" onClick={estado.atualizar}>
              Tentar de novo
            </button>
          </div>
        )}
        {conectado && dispositivos?.length === 0 && <p className="vazio centro">Nenhum aparelho no devices.json.</p>}

        {conectado && dispositivos?.length > 0 && (
          <div className="aparelhos" style={{ '--colunas': Math.min(dispositivos.length, 4) }}>
            {dispositivos.map((d) => (
              <Aparelho
                key={d.id}
                aparelho={d}
                ocupado={!!estado.pendentes[d.id]}
                erro={estado.errosAparelho[d.id]}
                onAlternar={() => estado.alternar(d.id)}
                onComando={(cmd) => estado.comando(d.id, cmd)}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

const ROTULO_STATUS = { online: 'Conectado', iniciando: 'Iniciando', offline: 'Offline', parado: 'Offline' };

function resumo(dispositivos, online) {
  if (!online || !dispositivos) return 'Seus aparelhos Tuya';
  const ligados = dispositivos.filter((d) => d.ligado).length;
  const total = dispositivos.length;
  return `${total} aparelho${total === 1 ? '' : 's'} · ${ligados} ligado${ligados === 1 ? '' : 's'}`;
}

function rotuloEnergia(d) {
  if (d.ligado === true) return d.tipo === 'light' ? 'Ligada' : 'Ligado';
  if (d.ligado === false) return d.tipo === 'light' ? 'Desligada' : 'Desligado';
  return 'Liga/desliga';
}

// Card de altura fixa: título em cima, miolo no meio e energia no pé,
// alinhados na mesma linha em todos os cards.
function Aparelho({ aparelho: d, ocupado, erro, onAlternar, onComando }) {
  const origem = d.conexao === 'local' ? 'Rede local' : 'Infravermelho';
  const mensagemErro = erro || (d.online === false ? d.erro || 'Sem conexão' : null);
  const teclaPower = d.tipo === 'ir_remote' ? d.comandos.find((c) => POWER_IR.includes(c.id)) : null;

  const classe = ['aparelho', d.ligado ? 'ligado' : '', d.online === false ? 'sem-conexao' : '', ocupado ? 'ocupado' : '']
    .filter(Boolean)
    .join(' ');

  let miolo;
  if (d.tipo === 'cloud_ac') miolo = <ControlesAr aparelho={d} ocupado={ocupado} onComando={onComando} />;
  else if (d.tipo === 'ir_remote') miolo = <ControlesIR aparelho={d} ocupado={ocupado} onComando={onComando} />;
  else {
    const Icone = ICONES_ESCOLHA[d.icone] ?? ICONES[d.tipo] ?? IconeEnergia;
    miolo = (
      <div className="aparelho-miolo">
        <span className="aparelho-icone" aria-hidden="true">
          <Icone tamanho={36} strokeWidth="1.6" />
        </span>
      </div>
    );
  }

  return (
    <article className={classe}>
      <div className="aparelho-cabecalho">
        <strong title={d.nome}>{d.nome}</strong>
        {mensagemErro ? (
          <span className="aparelho-erro" title={mensagemErro}>
            {mensagemErro}
          </span>
        ) : (
          <span>{origem}</span>
        )}
      </div>

      {miolo}

      {d.liga_desliga ? (
        <button
          className="botao-energia"
          onClick={onAlternar}
          disabled={ocupado}
          aria-pressed={!!d.ligado}
          aria-label={`${d.ligado ? 'Desligar' : 'Ligar'} ${d.nome}`}
        >
          <IconeEnergia tamanho={15} strokeWidth="2.4" />
          {rotuloEnergia(d)}
        </button>
      ) : teclaPower ? (
        <button className="botao-energia" onClick={() => onComando(teclaPower.id)} disabled={ocupado}>
          <IconeEnergia tamanho={15} strokeWidth="2.4" />
          {teclaPower.rotulo}
        </button>
      ) : (
        <span className="botao-energia-vazio" aria-hidden="true" />
      )}
    </article>
  );
}

function ControlesAr({ aparelho: d, ocupado, onComando }) {
  const rotulo = Object.fromEntries(d.comandos.map((c) => [c.id, c.rotulo]));
  const ventos = d.comandos.filter((c) => c.id.startsWith('vento_'));
  const iVento = ventos.findIndex((c) => c.id === d.vento);
  const proximoVento = ventos[(iVento + 1) % ventos.length];
  const ventoAtual = iVento >= 0 ? ventos[iVento].rotulo.replace(/^Vento\s*/i, '') : '—';

  return (
    <div className="aparelho-miolo controles-ar">
      <div className="temperatura">
        <button className="botao-quadrado" disabled={ocupado} onClick={() => onComando('temp_menos')} aria-label="Diminuir temperatura">
          −
        </button>
        <span className="temperatura-valor">
          {d.temperatura ?? '--'}
          <small>°</small>
        </span>
        <button className="botao-quadrado" disabled={ocupado} onClick={() => onComando('temp_mais')} aria-label="Aumentar temperatura">
          +
        </button>
      </div>

      <div className="segmentado" role="group" aria-label="Modo">
        {MODOS_AR.filter((m) => rotulo[m.id]).map(({ id, Icone, texto }) => (
          <button
            key={id}
            className={d.modo === id ? 'ativo' : undefined}
            aria-pressed={d.modo === id}
            aria-label={rotulo[id]}
            title={rotulo[id]}
            disabled={ocupado}
            onClick={() => onComando(id)}
          >
            {Icone ? <Icone tamanho={14} strokeWidth="2" /> : texto}
          </button>
        ))}
      </div>

      {proximoVento && (
        <button
          className="vento"
          disabled={ocupado}
          onClick={() => onComando(proximoVento.id)}
          title={`Trocar para ${proximoVento.rotulo.toLowerCase()}`}
        >
          Vento <strong>{ventoAtual}</strong>
          <IconeSetas tamanho={12} strokeWidth="2.2" />
        </button>
      )}
    </div>
  );
}

function ControlesIR({ aparelho: d, ocupado, onComando }) {
  const botoes = d.comandos.filter((c) => !POWER_IR.includes(c.id));
  const porId = Object.fromEntries(botoes.map((c) => [c.id, c]));
  const cabeNoTeclado = TECLADO_IR.every((t) => porId[t.id]) && botoes.length === TECLADO_IR.length;

  // controle com outros botões: mesma grade, na ordem do devices.json
  const teclas = cabeNoTeclado ? TECLADO_IR : botoes.map((c) => ({ id: c.id, texto: c.rotulo, canto: true }));

  return (
    <div className="aparelho-miolo teclado-ir">
      {teclas.map(({ id, Icone, texto, canto, centro }) => (
        <button
          key={id}
          className={centro ? 'tecla centro' : canto ? 'tecla canto' : 'tecla'}
          disabled={ocupado}
          onClick={() => onComando(id)}
          aria-label={porId[id]?.rotulo ?? id}
          title={porId[id]?.rotulo ?? id}
        >
          {Icone ? <Icone tamanho={14} strokeWidth="2.2" /> : texto}
        </button>
      ))}
    </div>
  );
}
