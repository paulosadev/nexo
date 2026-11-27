import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registrarAcao } from '../../core/acoes';
import { casaApi } from './api';
import { usePreferencias } from '../../core/usePreferencias';

const ATUALIZAR_ABERTO_MS = 4000; // o servidor responde do cache, então é barato
const ERRO_SOME_MS = 6000;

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

  // só consulta com o painel aberto: fechado, a barra não mostra nada da Casa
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
      setDispositivos((lista) => lista?.map((d) => (d.id === id ? r.dados : d)) ?? lista);
    } else if (r && !r.ok) {
      mostrarErro(id, r.erro || 'Não deu certo');
    }
    return r;
  }, []);

  const alternar = useCallback((id) => executar(id, () => casaApi.alternar(id)), [executar]);
  const comando = useCallback((id, cmd) => executar(id, () => casaApi.ir(id, cmd)), [executar]);

  // ações para as Rotinas (fase 2)
  useEffect(() => {
    const desfazer = [
      registrarAcao('casa.ligar', { rotulo: 'Ligar aparelho', executar: (id) => executar(id, () => casaApi.ligar(id)) }),
      registrarAcao('casa.desligar', {
        rotulo: 'Desligar aparelho',
        executar: (id) => executar(id, () => casaApi.desligar(id)),
      }),
      registrarAcao('casa.ir', { rotulo: 'Comando infravermelho', executar: (id, cmd) => comando(id, cmd) }),
    ];
    return () => desfazer.forEach((f) => f());
  }, [executar, comando]);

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
