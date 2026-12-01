import { useCallback, useEffect, useRef, useState } from 'react';
import { registrarAcao } from '../../core/acoes';
import { mostrarAviso } from '../../core/avisos';
import { IconeTarefa } from '../../core/icones';
import { usePreferencias } from '../../core/usePreferencias';

const todoist = () => window.nexo?.todoist;
const semPonte = { ok: false, erro: 'Todoist indisponível' };
const ATUALIZAR_ABERTO_MS = 60 * 1000;
const ATUALIZAR_FECHADO_MS = 10 * 60 * 1000; // a ilha mostra a próxima tarefa ao espiar
const DESFAZER_MS = 5000;
const CLIMA_MS = 15 * 60 * 1000;

const sem = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

// tarefa pelo nome falado: igual, começa com, ou contém (só se for uma)
function acharTarefa(lista, nome) {
  const alvo = sem(nome);
  if (!alvo) return { erro: 'Qual tarefa?' };
  for (const teste of [(t) => sem(t.titulo) === alvo, (t) => sem(t.titulo).startsWith(alvo), (t) => sem(t.titulo).includes(alvo)]) {
    const achadas = lista.filter(teste);
    if (achadas.length === 1) return { tarefa: achadas[0] };
    if (achadas.length > 1) return { erro: `Tem mais de uma: ${achadas.slice(0, 3).map((t) => t.titulo).join(', ')}.` };
  }
  return { erro: `Não achei "${nome}" nas tarefas de hoje.` };
}

// Aba Início: tarefas do Todoist (hoje + atrasadas) e o clima da cidade escolhida.
export function useInicio({ painelAberto }) {
  const { cidade } = usePreferencias();
  const [situacao, setSituacao] = useState(null); // { conectado }
  const [tarefas, setTarefas] = useState(null); // null = ainda não carregou
  const [erro, setErro] = useState(null);
  const [concluidas, setConcluidas] = useState({}); // { [id]: true } durante o "Desfazer"
  const [clima, setClima] = useState(null);
  const [erroClima, setErroClima] = useState(null);
  const timers = useRef({});
  const tarefasRef = useRef(tarefas);
  tarefasRef.current = tarefas;

  const carregarSituacao = useCallback(async () => {
    const r = await (todoist()?.situacao() ?? semPonte);
    setSituacao(r.ok ? r.dados : { conectado: false });
    return r.ok && r.dados.conectado;
  }, []);

  // a lista da aba Início é a visão Hoje do Todoist (atrasadas + hoje)
  const carregar = useCallback(async () => {
    const r = await (todoist()?.tarefas() ?? semPonte);
    if (r.ok) {
      setTarefas(r.dados);
      setErro(null);
    } else {
      setErro(r.erro);
      if (r.status === 401) setSituacao({ conectado: false });
    }
    return r;
  }, []);

  // ao abrir a aba (e de tempos em tempos), relê; fechado, devagar (a ilha mostra a próxima)
  useEffect(() => {
    let vivo = true;
    let id = 0;
    (async () => {
      if (!(await carregarSituacao()) || !vivo) return;
      carregar();
      id = setInterval(carregar, painelAberto ? ATUALIZAR_ABERTO_MS : ATUALIZAR_FECHADO_MS);
    })();
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, [painelAberto, carregar, carregarSituacao]);

  // concluir: some da lista na hora, com "Desfazer" por alguns segundos
  const concluir = useCallback(async (id) => {
    setConcluidas((c) => ({ ...c, [id]: true }));
    const r = await (todoist()?.concluir(id) ?? semPonte);
    if (!r.ok) {
      setConcluidas(({ [id]: _, ...resto }) => resto);
      setErro(r.erro);
      return r;
    }
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => {
      setTarefas((lista) => lista?.filter((t) => t.id !== id) ?? lista);
      setConcluidas(({ [id]: _, ...resto }) => resto);
    }, DESFAZER_MS);
    return r;
  }, []);

  const desfazer = useCallback(async (id) => {
    clearTimeout(timers.current[id]);
    const r = await (todoist()?.reabrir(id) ?? semPonte);
    if (r.ok) setConcluidas(({ [id]: _, ...resto }) => resto);
    else setErro(r.erro);
    return r;
  }, []);

  const adicionar = useCallback(
    async (texto, quando) => {
      const r = await (todoist()?.adicionar(texto, quando) ?? semPonte);
      if (r.ok) carregar();
      else setErro(r.erro);
      return r;
    },
    [carregar],
  );

  // criar tarefa: no próprio Todoist (o app abre na tela de nova tarefa)
  const abrirTodoist = useCallback((tela) => todoist()?.abrirApp(tela) ?? semPonte, []);

  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  // clima da cidade das Configurações (o assistente guarda 10 min em cache)
  useEffect(() => {
    if (!cidade?.trim()) {
      setClima(null);
      return undefined;
    }
    let vivo = true;
    const ler = async () => {
      const r = await (window.nexo?.assistente?.clima(cidade) ?? semPonte);
      if (!vivo) return;
      if (r.ok) {
        setClima(r.dados);
        setErroClima(null);
      } else setErroClima(r.erro);
    };
    if (painelAberto) ler();
    const id = painelAberto ? setInterval(ler, CLIMA_MS) : 0;
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, [cidade, painelAberto]);

  // ações de voz: o que tenho pra hoje, adicionar e concluir (a IA confirma antes de concluir)
  const conectado = !!situacao?.conectado;
  useEffect(() => {
    if (!conectado) return undefined;
    const desfazerTudo = [
      registrarAcao('todoist.hoje', {
        rotulo: 'Tarefas de hoje',
        descricao: 'Lista as tarefas de hoje e as atrasadas do Todoist do usuário.',
        parametros: { type: 'object', properties: {} },
        executar: async () => {
          const r = await (todoist()?.hoje() ?? semPonte); // a voz responde só o de hoje
          if (!r.ok) return r;
          return {
            ok: true,
            dados: {
              total: r.dados.length,
              atrasadas: r.dados.filter((t) => t.atrasada).length,
              tarefas: r.dados.slice(0, 8).map((t) => ({ titulo: t.titulo, hora: t.hora, atrasada: t.atrasada })),
            },
          };
        },
      }),
      registrarAcao('todoist.adicionar', {
        rotulo: 'Adicionar tarefa',
        descricao:
          'Adiciona uma tarefa no Todoist. "texto" é só a tarefa; "quando", se o usuário disser, é a data em português como ele falou (ex.: "amanhã às 9", "sexta").',
        parametros: {
          type: 'object',
          properties: { texto: { type: 'string', maxLength: 300 }, quando: { type: 'string', maxLength: 100 } },
          required: ['texto'],
        },
        executar: async ({ texto, quando } = {}) => {
          const r = await adicionar(texto, quando);
          if (r.ok) mostrarAviso({ chave: 'todoist', icone: IconeTarefa, texto: `Adicionada: ${r.dados.titulo}` });
          return r;
        },
      }),
      registrarAcao('todoist.abrir', {
        rotulo: 'Abrir o Todoist',
        descricao: 'Abre o app do Todoist (na tela de nova tarefa, se o usuário quiser criar uma com detalhes; senão, no Hoje).',
        parametros: { type: 'object', properties: { novaTarefa: { type: 'boolean' } } },
        executar: async ({ novaTarefa } = {}) => abrirTodoist(novaTarefa ? 'nova' : 'hoje'),
      }),
      registrarAcao('todoist.concluir', {
        rotulo: 'Concluir tarefa',
        descricao:
          'Marca como feita uma tarefa de hoje do Todoist, pelo nome. ANTES de chamar, confirme com o usuário usando `perguntar` ("Concluo X?"); só chame depois do "sim".',
        parametros: { type: 'object', properties: { tarefa: { type: 'string', maxLength: 200 } }, required: ['tarefa'] },
        executar: async ({ tarefa } = {}) => {
          const lista = tarefasRef.current ?? (await carregar()).dados ?? [];
          const achada = acharTarefa(lista, tarefa);
          if (!achada.tarefa) return { ok: false, erro: achada.erro };
          const r = await concluir(achada.tarefa.id);
          if (r.ok) mostrarAviso({ chave: 'todoist', icone: IconeTarefa, texto: `Feita: ${achada.tarefa.titulo}` });
          return r.ok ? { ok: true, dados: { titulo: achada.tarefa.titulo } } : r;
        },
      }),
    ];
    return () => desfazerTudo.forEach((f) => f());
  }, [conectado, carregar, adicionar, concluir, abrirTodoist]);

  const pendentes = tarefas?.filter((t) => !concluidas[t.id]) ?? null;
  return {
    situacao,
    conectado,
    tarefas,
    pendentes,
    proxima: pendentes?.[0] ?? null,
    concluidas,
    erro,
    concluir,
    desfazer,
    adicionar,
    abrirTodoist,
    recarregar: carregar,
    cidade,
    clima,
    erroClima,
    abrirConfiguracoes: (secao) => window.nexo?.app?.configuracoes(secao),
  };
}
