import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registrarAcao } from '../../core/acoes';
import { casaApi } from './api';
import { usePreferencias } from '../../core/usePreferencias';
import { mostrarAviso } from '../../core/avisos';
import { IconeAr, IconeLampada, IconeProjetor, IconeTomada } from '../../core/icones';

const ATUALIZAR_ABERTO_MS = 4000; // o servidor responde do cache, então é barato
const ERRO_SOME_MS = 6000;
const ICONE_TIPO = { light: IconeLampada, switch: IconeTomada, cloud_ac: IconeAr, ir_remote: IconeProjetor };

// aviso rápido na ilha com o que mudou ("Luz da mesa ligada", "Ar-condicionado em 20°")
function avisarMudanca(antes, depois) {
  if (!depois) return;
  const icone = ICONE_TIPO[depois.tipo];
  if (antes?.temperatura !== depois.temperatura && depois.temperatura != null) {
    mostrarAviso({ chave: `casa-${depois.id}`, icone, texto: `${depois.nome} em ${depois.temperatura}°` });
  } else if (antes?.ligado !== depois.ligado && depois.ligado != null) {
    const fem = /^(luz|l[aâ]mpada|tomada|tv|televis)/i.test(depois.nome);
    mostrarAviso({ chave: `casa-${depois.id}`, icone, texto: `${depois.nome} ${depois.ligado ? (fem ? 'ligada' : 'ligado') : fem ? 'desligada' : 'desligado'}` });
  }
}

export function useCasa({ painelAberto }) {
  const [status, setStatus] = useState({ estado: 'iniciando', motivo: null });
  const [dispositivos, setDispositivos] = useState(null); // null = ainda não carregou
  const [erroLista, setErroLista] = useState(null);
  const [pendentes, setPendentes] = useState({}); // { [id]: true } enquanto o comando vai
  const [errosAparelho, setErrosAparelho] = useState({}); // { [id]: mensagem }
  const timersErro = useRef({});

  useEffect(() => {
    casaApi.status().then(setStatus);
    return casaApi.aoMudarStatus(setStatus);
  }, []);

  const online = status.estado === 'online';

  const carregar = useCallback(async () => {
    const r = await casaApi.dispositivos();
    if (r.ok) {
      setDispositivos(r.dados.devices);
      setErroLista(null);
    } else {
      setErroLista(r.erro);
    }
  }, []);

  // a voz precisa dos nomes dos aparelhos: lê uma vez assim que a Casa fica online
  useEffect(() => {
    if (online) carregar();
  }, [online, carregar]);

  // com o painel aberto, mantém atualizado (fechado, a barra não mostra nada da Casa)
  useEffect(() => {
    if (!painelAberto || !online) return undefined;
    carregar();
    const id = setInterval(carregar, ATUALIZAR_ABERTO_MS);
    return () => clearInterval(id);
  }, [painelAberto, online, carregar]);

  function mostrarErro(id, mensagem) {
    clearTimeout(timersErro.current[id]);
    setErrosAparelho((e) => ({ ...e, [id]: mensagem }));
    timersErro.current[id] = setTimeout(() => {
      setErrosAparelho(({ [id]: _, ...resto }) => resto);
    }, ERRO_SOME_MS);
  }

  // aplica a resposta do servidor (o aparelho já com o estado novo) na lista
  const executar = useCallback(async (id, chamada) => {
    setPendentes((p) => ({ ...p, [id]: true }));
    const r = await chamada();
    setPendentes(({ [id]: _, ...resto }) => resto);
    if (r?.ok && r.dados?.id) {
      setDispositivos((lista) => {
        avisarMudanca(lista?.find((d) => d.id === id), r.dados);
        return lista?.map((d) => (d.id === id ? r.dados : d)) ?? lista;
      });
    } else if (r && !r.ok) {
      mostrarErro(id, r.erro || 'Não deu certo');
    }
    return r;
  }, []);

  const alternar = useCallback((id) => executar(id, () => casaApi.alternar(id)), [executar]);
  const comando = useCallback((id, cmd) => executar(id, () => casaApi.ir(id, cmd)), [executar]);

  // ações para o assistente e as Rotinas. Aceitam ({ aparelho }) ou (id) posicional.
  // Os enums vêm dos aparelhos atuais: registra de novo quando a lista muda.
  const idsAparelhos = dispositivos?.map((d) => d.id).join(',') ?? '';
  const idsIr = dispositivos?.filter((d) => d.comandos?.length).map((d) => d.id).join(',') ?? '';
  const ares = dispositivos?.filter((d) => d.tipo === 'cloud_ac') ?? [];
  const idsAr = ares.map((d) => d.id).join(',');
  const faixaAr = ares.length ? `${ares[0].temp_min ?? 16}-${ares[0].temp_max ?? 30}` : '16-30';
  useEffect(() => {
    const ids = idsAparelhos ? idsAparelhos.split(',') : [];
    const comIr = idsIr ? idsIr.split(',') : [];
    const comAr = idsAr ? idsAr.split(',') : [];
    const [tMin, tMax] = faixaAr.split('-').map(Number);
    const alvo = (a) => (typeof a === 'object' && a ? a.aparelho : a);
    const esquema = (enumIds) => ({ type: 'object', properties: { aparelho: { type: 'string', enum: enumIds } }, required: ['aparelho'] });
    const desfazer = [
      registrarAcao('casa.ligar', {
        rotulo: 'Ligar aparelho',
        descricao: 'Liga um aparelho da casa que tem liga/desliga (luz, tomada).',
        parametros: esquema(ids),
        executar: (a) => executar(alvo(a), () => casaApi.ligar(alvo(a))),
      }),
      registrarAcao('casa.desligar', {
        rotulo: 'Desligar aparelho',
        descricao: 'Desliga um aparelho da casa que tem liga/desliga (luz, tomada).',
        parametros: esquema(ids),
        executar: (a) => executar(alvo(a), () => casaApi.desligar(alvo(a))),
      }),
      registrarAcao('casa.ir', {
        rotulo: 'Comando infravermelho',
        descricao:
          'Envia um comando infravermelho (ar-condicionado, projetor). Comandos comuns: ligar, desligar, temp_mais, temp_menos, frio, quente, PowerOn, Power, Volume+, Volume-. Para uma temperatura exata do ar, use casa.temperatura.',
        parametros: {
          type: 'object',
          properties: { aparelho: { type: 'string', enum: comIr }, comando: { type: 'string', maxLength: 40 } },
          required: ['aparelho', 'comando'],
        },
        executar: (a, cmd) => (typeof a === 'object' && a ? comando(a.aparelho, a.comando) : comando(a, cmd)),
      }),
      registrarAcao('casa.temperatura', {
        rotulo: 'Temperatura do ar',
        descricao: `Coloca o ar-condicionado numa temperatura exata (ex.: "ar em 20 graus"). Se estiver desligado, liga antes. Aceita de ${tMin} a ${tMax} graus.`,
        parametros: {
          type: 'object',
          properties: { aparelho: { type: 'string', enum: comAr }, graus: { type: 'integer', minimum: 0, maximum: 50 } },
          required: ['aparelho', 'graus'],
        },
        executar: (a, g) => {
          const id = alvo(a);
          const graus = typeof a === 'object' && a ? a.graus : g;
          return executar(id, () => casaApi.temperatura(id, graus));
        },
      }),
    ];
    return () => desfazer.forEach((f) => f());
  }, [executar, comando, idsAparelhos, idsIr, idsAr, faixaAr]);

  useEffect(() => () => Object.values(timersErro.current).forEach(clearTimeout), []);

  // nome e ícone escolhidos nas Configurações (não mexem no devices.json)
  const { casaApelidos } = usePreferencias();
  const comApelidos = useMemo(
    () =>
      dispositivos?.map((d) => {
        const a = casaApelidos[d.id];
        return a ? { ...d, nome: a.nome ?? d.nome, icone: a.icone ?? null } : d;
      }) ?? null,
    [dispositivos, casaApelidos],
  );

  return {
    status,
    online,
    dispositivos: comApelidos,
    erroLista,
    pendentes,
    errosAparelho,
    alternar,
    comando,
    reconectar: () => casaApi.reconectar(),
    atualizar: carregar,
  };
}
