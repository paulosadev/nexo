import { useCallback, useEffect, useRef, useState } from 'react';
import { registrarAcao } from '../../core/acoes';

// Acesso pela ponte do Electron. Tudo resolve { ok, dados?, erro? } e nunca lança.
const ponte = () => window.nexo?.sistema;
const semPonte = { ok: false, erro: 'Sistema indisponível' };
const chamar = (fn) => (ponte() ? fn(ponte()) : Promise.resolve(semPonte));

const ATUALIZAR_VOLUME_MS = 3000;
const AVISO_SOME_MS = 5000;

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

// "São 14h05 de sexta-feira, 27 de novembro de 2026." (hora local, sem internet)
export function horaEData(agora = new Date()) {
  const h = agora.getHours();
  const m = String(agora.getMinutes()).padStart(2, '0');
  const verbo = h === 1 ? 'É' : 'São';
  return {
    hora: `${h}h${m}`,
    data: `${DIAS[agora.getDay()]}, ${agora.getDate()} de ${MESES[agora.getMonth()]} de ${agora.getFullYear()}`,
    texto: `${verbo} ${h}h${m} de ${DIAS[agora.getDay()]}, ${agora.getDate()} de ${MESES[agora.getMonth()]}.`,
  };
}

export function useSistema({ painelAberto }) {
  const [lista, setLista] = useState(null); // { sites, apps, pesquisas, erros, arquivo }
  const [volume, setVolume] = useState(null); // { nivel, mudo }
  const [erroVolume, setErroVolume] = useState(null);
  const [aviso, setAviso] = useState(null); // { tipo: 'ok' | 'erro', texto }
  const [ocupado, setOcupado] = useState(null); // id do botão em andamento
  const timerAviso = useRef(null);

  const avisar = useCallback((tipo, texto) => {
    clearTimeout(timerAviso.current);
    setAviso({ tipo, texto });
    timerAviso.current = setTimeout(() => setAviso(null), AVISO_SOME_MS);
  }, []);
  useEffect(() => () => clearTimeout(timerAviso.current), []);

  const carregarLista = useCallback(async () => {
    const r = await chamar((p) => p.lista());
    if (r.ok) setLista(r.dados);
  }, []);

  const carregarVolume = useCallback(async () => {
    const r = await chamar((p) => p.volume());
    if (r.ok) {
      setVolume(r.dados);
      setErroVolume(null);
    } else {
      setErroVolume(r.erro);
    }
  }, []);

  // a lista é lida ao abrir o Nexo (para o assistente) e de novo a cada abertura do painel
  useEffect(() => {
    carregarLista();
  }, [carregarLista]);

  useEffect(() => {
    if (!painelAberto) return undefined;
    carregarLista();
    carregarVolume();
    const id = setInterval(carregarVolume, ATUALIZAR_VOLUME_MS);
    return () => clearInterval(id);
  }, [painelAberto, carregarLista, carregarVolume]);

  // roda uma ação marcando o botão como ocupado e mostrando o resultado
  const executar = useCallback(
    async (chave, fn, sucesso) => {
      setOcupado(chave);
      const r = await fn();
      setOcupado(null);
      if (!r?.ok) avisar('erro', r?.erro || 'Não deu certo');
      else if (r.aviso) avisar('ok', r.aviso);
      else if (sucesso) avisar('ok', typeof sucesso === 'function' ? sucesso(r) : sucesso);
      return r;
    },
    [avisar],
  );

  const abrirSite = useCallback(
    (id) => executar(`site:${id}`, () => chamar((p) => p.abrirSite(id)), (r) => `Abrindo ${r.dados?.nome ?? id}`),
    [executar],
  );
  const abrirApp = useCallback(
    (id) => executar(`app:${id}`, () => chamar((p) => p.abrirApp(id)), (r) => `Abrindo ${r.dados?.nome ?? id}`),
    [executar],
  );
  const pesquisar = useCallback(
    (onde, termo) => executar(`pesquisa:${onde}`, () => chamar((p) => p.pesquisar(onde, termo)), 'Pesquisando'),
    [executar],
  );
  const bloquear = useCallback(() => executar('bloquear', () => chamar((p) => p.bloquear())), [executar]);
  const print = useCallback(
    () => executar('print', () => chamar((p) => p.print()), 'Print salvo em Imagens\\Nexo'),
    [executar],
  );
  const editarLista = useCallback(() => executar('editar', () => chamar((p) => p.editarLista())), [executar]);

  const mudarVolume = useCallback(async (pedido) => {
    const r = await chamar((p) => p.mudarVolume(pedido));
    if (r.ok) {
      setVolume(r.dados);
      setErroVolume(null);
    } else {
      setErroVolume(r.erro);
    }
    return r;
  }, []);

  // ações para o assistente e as Rotinas. Os enums vêm da lista liberada, então
  // registra de novo quando ela muda.
  const idsSites = lista?.sites.map((s) => s.id).join(',') ?? '';
  const idsApps = lista?.apps.map((a) => a.id).join(',') ?? '';
  useEffect(() => {
    const sites = idsSites ? idsSites.split(',') : [];
    const apps = idsApps ? idsApps.split(',') : [];
    const desfazer = [
      registrarAcao('sistema.abrirSite', {
        rotulo: 'Abrir site',
        descricao: 'Abre no Chrome um site da lista liberada.',
        parametros: { type: 'object', properties: { site: { type: 'string', enum: sites } }, required: ['site'] },
        executar: ({ site }) => chamar((p) => p.abrirSite(site)),
      }),
      registrarAcao('sistema.pesquisar', {
        rotulo: 'Pesquisar',
        descricao: 'Pesquisa um termo no YouTube ou no Google, abrindo o Chrome já na busca.',
        parametros: {
          type: 'object',
          properties: { onde: { type: 'string', enum: ['youtube', 'google'] }, termo: { type: 'string', maxLength: 200 } },
          required: ['onde', 'termo'],
        },
        executar: ({ onde, termo }) => chamar((p) => p.pesquisar(onde, termo)),
      }),
      registrarAcao('sistema.abrirApp', {
        rotulo: 'Abrir programa',
        descricao: 'Abre um programa da lista liberada.',
        parametros: { type: 'object', properties: { app: { type: 'string', enum: apps } }, required: ['app'] },
        executar: ({ app }) => chamar((p) => p.abrirApp(app)),
      }),
      registrarAcao('sistema.definirVolume', {
        rotulo: 'Definir volume',
        descricao: 'Define o volume geral do Windows, de 0 a 100.',
        parametros: { type: 'object', properties: { nivel: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['nivel'] },
        executar: ({ nivel }) => mudarVolume({ nivel }),
      }),
      registrarAcao('sistema.ajustarVolume', {
        rotulo: 'Aumentar ou diminuir o volume',
        descricao: 'Aumenta (delta positivo) ou diminui (delta negativo) o volume geral do Windows.',
        parametros: { type: 'object', properties: { delta: { type: 'integer', minimum: -100, maximum: 100 } }, required: ['delta'] },
        executar: ({ delta }) => mudarVolume({ delta }),
      }),
      registrarAcao('sistema.mutar', {
        rotulo: 'Mutar ou desmutar',
        descricao: 'Muta (true) ou desmuta (false) o som do Windows.',
        parametros: { type: 'object', properties: { mudo: { type: 'boolean' } }, required: ['mudo'] },
        executar: ({ mudo }) => mudarVolume({ mudo }),
      }),
      registrarAcao('sistema.bloquear', {
        rotulo: 'Bloquear a tela',
        descricao: 'Bloqueia a tela do Windows.',
        parametros: { type: 'object', properties: {} },
        executar: () => chamar((p) => p.bloquear()),
      }),
      registrarAcao('sistema.print', {
        rotulo: 'Tirar print',
        descricao: 'Tira um print da tela principal e salva em Imagens\\Nexo.',
        parametros: { type: 'object', properties: {} },
        executar: () => chamar((p) => p.print()),
      }),
      registrarAcao('sistema.horaData', {
        rotulo: 'Hora e data',
        descricao: 'Diz a hora e a data de agora.',
        parametros: { type: 'object', properties: {} },
        executar: () => ({ ok: true, dados: horaEData() }),
      }),
    ];
    return () => desfazer.forEach((f) => f());
  }, [idsSites, idsApps, mudarVolume]);

  return {
    lista,
    volume,
    erroVolume,
    aviso,
    ocupado,
    abrirSite,
    abrirApp,
    pesquisar,
    bloquear,
    print,
    editarLista,
    mudarVolume,
    tentarVolume: () => window.nexo?.assistente?.reconectar().then(carregarVolume),
  };
}
