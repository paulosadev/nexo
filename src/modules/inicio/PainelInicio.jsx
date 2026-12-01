import {
  IconeAdicionar,
  IconeAnterior,
  IconeAr,
  IconeCalendario,
  IconeChuva,
  IconeLampada,
  IconeMusica,
  IconeNeblina,
  IconeNuvem,
  IconePausa,
  IconePlay,
  IconeProjetor,
  IconeProxima,
  IconeRepetir,
  IconeSol,
  IconeSolNuvem,
  IconeTarefa,
  IconeTempestade,
  IconeTomada,
} from '../../core/icones';
import { useRelogio } from '../../core/useRelogio';

const dataLonga = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const ICONE_APARELHO = { light: IconeLampada, switch: IconeTomada, cloud_ac: IconeAr, ir_remote: IconeProjetor };

function saudacao(h = new Date().getHours()) {
  if (h < 5) return 'Boa madrugada';
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

function iconeDoClima(condicao = '') {
  const c = condicao.toLowerCase();
  if (c.includes('trovo')) return IconeTempestade;
  if (c.includes('chuva') || c.includes('garoa') || c.includes('pancada')) return IconeChuva;
  if (c.includes('neblina')) return IconeNeblina;
  if (c.includes('parcial') || c.includes('quase')) return IconeSolNuvem;
  if (c.includes('nublado')) return IconeNuvem;
  return IconeSol;
}

// ---------------------------------------------------------------- coluna 1: hora e clima
function Agora({ estado }) {
  const hora = useRelogio();
  const { clima, cidade, erroClima } = estado;
  const Icone = iconeDoClima(clima?.agora?.condicao);
  return (
    <section className="inicio-agora">
      <span className="inicio-saudacao">{saudacao()}</span>
      <strong className="inicio-hora">{hora}</strong>
      <span className="inicio-data">{dataLonga.format(new Date())}</span>

      <div className="inicio-clima">
        {clima ? (
          <>
            <Icone tamanho={26} strokeWidth="1.6" />
            <div>
              <strong>{clima.agora.temperatura}°</strong>
              <span className="inicio-condicao">{clima.agora.condicao}</span>
              <span>
                {clima.hoje.minima}° / {clima.hoje.maxima}° · chuva {clima.hoje.chance_chuva_pct ?? 0}%
              </span>
              <span className="inicio-cidade">{clima.cidade}</span>
            </div>
          </>
        ) : cidade ? (
          <span className="inicio-vazio">{erroClima ?? 'Carregando o clima…'}</span>
        ) : (
          <button className="link" onClick={() => estado.abrirConfiguracoes('geral')}>
            Escolha sua cidade para ver o clima
          </button>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- coluna 2: Todoist
const DIA_SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const DIA_MES = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });

// data como no Todoist: Hoje (verde), Amanhã (laranja), dia da semana (roxo),
// atrasada (vermelho), mais longe (cinza); com o horário quando houver
function rotuloData(t) {
  if (!t.data) return null;
  const [a, m, d] = t.data.split('-').map(Number);
  const dia = new Date(a, m - 1, d);
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const dif = Math.round((dia - hoje) / 864e5);
  let texto;
  let classe;
  if (dif < 0) {
    texto = dif === -1 ? 'Ontem' : DIA_MES.format(dia).replace('.', '');
    classe = 'atrasada';
  } else if (dif === 0) {
    texto = 'Hoje';
    classe = 'hoje';
  } else if (dif === 1) {
    texto = 'Amanhã';
    classe = 'amanha';
  } else if (dif < 7) {
    texto = DIA_SEMANA.format(dia).replace(/^./, (c) => c.toUpperCase());
    classe = 'semana';
  } else {
    texto = DIA_MES.format(dia).replace('.', '');
    classe = 'depois';
  }
  // no grupo Hoje, "Hoje" em cada tarefa é ruído: fica só o horário (como no Todoist)
  if (classe === 'hoje') return t.hora || t.recorrente ? { texto: t.hora ?? '', classe } : null;
  return { texto: t.hora ? `${texto} ${t.hora}` : texto, classe };
}

function Tarefa({ t, feita, estado }) {
  const data = rotuloData(t);
  const onde = t.projeto;
  return (
    <li className={`${feita ? 'feita' : ''} prioridade-${t.prioridade}`}>
      <button
        className="inicio-check"
        aria-label={feita ? `Desfazer: ${t.titulo}` : `Concluir: ${t.titulo}`}
        onClick={() => (feita ? estado.desfazer(t.id) : estado.concluir(t.id))}
      >
        {feita && <IconeTarefa tamanho={18} strokeWidth="2" />}
      </button>
      <span className="inicio-tarefa">
        <span className="inicio-tarefa-titulo">{t.titulo}</span>
        {t.descricao && !feita && <span className="inicio-tarefa-descricao">{t.descricao}</span>}
        {!feita && (data || onde) && (
          <span className="inicio-tarefa-meta">
            {data && (
              <span className={`inicio-data-tarefa ${data.classe}`}>
                <IconeCalendario tamanho={11} />
                {data.texto}
                {t.recorrente && <IconeRepetir tamanho={11} />}
              </span>
            )}
            {onde && <span className="inicio-onde"># {onde}</span>}
          </span>
        )}
      </span>
      {feita && (
        <button className="link inicio-desfazer" onClick={() => estado.desfazer(t.id)}>
          Desfazer
        </button>
      )}
    </li>
  );
}

function Tarefas({ estado }) {
  const { situacao, tarefas, concluidas, erro } = estado;

  if (situacao && !situacao.conectado) {
    return (
      <section className="inicio-tarefas inicio-cartao vazio-todoist">
        <IconeTarefa tamanho={28} strokeWidth="1.5" />
        <strong>Suas tarefas do Todoist aqui</strong>
        <span>A visão Hoje do Todoist, para concluir e adicionar sem abrir o app.</span>
        <button className="botao-pilula" onClick={() => estado.abrirConfiguracoes('todoist')}>
          Conectar o Todoist
        </button>
      </section>
    );
  }

  const pendentes = tarefas?.filter((t) => !concluidas[t.id]).length ?? 0;
  const atrasadas = tarefas?.filter((t) => t.atrasada && !concluidas[t.id]).length ?? 0;



  // como a visão Hoje do Todoist: "Atrasadas" em cima, depois "Hoje"
  const grupos = [
    { nome: 'Atrasadas', itens: (tarefas ?? []).filter((t) => t.atrasada) },
    { nome: tarefas?.some((t) => t.atrasada) ? 'Hoje' : '', itens: (tarefas ?? []).filter((t) => !t.atrasada) },
  ].filter((g) => g.itens.length);

  return (
    <section className="inicio-tarefas inicio-cartao">
      <header>
        <strong>Hoje</strong>
        <span>
          {tarefas == null ? 'Carregando…' : pendentes === 0 ? 'Tudo feito' : `${pendentes} ${pendentes === 1 ? 'tarefa' : 'tarefas'}`}
          {atrasadas > 0 && <em> · {atrasadas} atrasada{atrasadas > 1 ? 's' : ''}</em>}
        </span>
      </header>

      <ul className="inicio-lista">
        {grupos.map((g) => (
          <li key={g.nome || 'sem-secao'} className="inicio-grupo">
            {g.nome && (
              <span className="inicio-secao">
                {g.nome} <small>{g.itens.filter((t) => !concluidas[t.id]).length}</small>
              </span>
            )}
            <ul>
              {g.itens.map((t) => (
                <Tarefa key={t.id} t={t} feita={!!concluidas[t.id]} estado={estado} />
              ))}
            </ul>
          </li>
        ))}
        {tarefas?.length === 0 && <li className="inicio-nada">Nada para hoje. Aproveite.</li>}
      </ul>

      {erro && <p className="inicio-erro">{erro}</p>}

      {/* criar é no Todoist: abre o app na tela de nova tarefa (com tudo que ele tem) */}
      <button className="inicio-adicionar" onClick={() => estado.abrirTodoist()} title="Abre o Todoist para criar a tarefa">
        <IconeAdicionar tamanho={14} />
        Adicionar tarefa
        <span className="inicio-no-todoist">no Todoist ↗</span>
      </button>
    </section>
  );
}

// ---------------------------------------------------------------- coluna 3: música e Casa
function MiniPlayer({ musica }) {
  const item = musica?.estado?.item;
  if (!musica?.conectado || !item) {
    return (
      <div className="inicio-player inicio-cartao parado">
        <IconeMusica tamanho={18} />
        <span>Nada tocando</span>
      </div>
    );
  }
  const tocando = !!musica.estado.tocando;
  return (
    <div className="inicio-player inicio-cartao">
      <span className="inicio-player-capa">{item.capa ? <img src={item.capa} alt="" draggable="false" /> : <IconeMusica tamanho={16} />}</span>
      <span className="inicio-player-texto">
        <strong>{item.titulo}</strong>
        <span>{item.artista}</span>
      </span>
      <span className="inicio-player-controles">
        <button onClick={musica.anterior} aria-label="Anterior">
          <IconeAnterior tamanho={13} />
        </button>
        <button className="principal" onClick={tocando ? musica.pausar : musica.continuar} aria-label={tocando ? 'Pausar' : 'Tocar'}>
          {tocando ? <IconePausa tamanho={13} /> : <IconePlay tamanho={13} />}
        </button>
        <button onClick={musica.proxima} aria-label="Próxima">
          <IconeProxima tamanho={13} />
        </button>
      </span>
    </div>
  );
}

function Aparelhos({ casa }) {
  const lista = (casa?.dispositivos ?? []).filter((d) => d.liga_desliga);
  if (!lista.length) return null;
  return (
    <div className="inicio-aparelhos">
      {lista.slice(0, 4).map((d) => {
        const Icone = ICONE_APARELHO[d.tipo] ?? IconeLampada;
        return (
          <button
            key={d.id}
            className={d.ligado ? 'inicio-aparelho ligado' : 'inicio-aparelho'}
            onClick={() => casa.alternar(d.id)}
            disabled={!!casa.pendentes?.[d.id] || d.online === false}
            aria-pressed={!!d.ligado}
            title={`${d.nome}: ${d.ligado ? 'ligado' : 'desligado'}`}
          >
            <Icone tamanho={16} />
            <span>{d.nome}</span>
            {d.temperatura != null && d.ligado && <small>{d.temperatura}°</small>}
          </button>
        );
      })}
    </div>
  );
}

export default function PainelInicio({ estado, todos }) {
  return (
    <div className="painel-modulo painel-inicio">
      <Agora estado={estado} />
      <Tarefas estado={estado} />
      <section className="inicio-lado">
        <MiniPlayer musica={todos?.musica} />
        <Aparelhos casa={todos?.casa} />
      </section>
    </div>
  );
}
