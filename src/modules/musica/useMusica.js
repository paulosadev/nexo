import { useCallback, useEffect, useRef, useState } from 'react';
import { registrarAcao } from '../../core/acoes';
import { useVolumeWindows } from '../../core/useVolumeWindows';

// Acesso pela ponte do Electron: os tokens do Spotify nunca chegam à interface.
// Tudo resolve { ok, dados?, erro? } e nunca lança.
const ponte = () => window.nexo?.musica;
const semPonte = { ok: false, erro: 'Música indisponível' };
const chamar = (fn) => (ponte() ? fn(ponte()) : Promise.resolve(semPonte));

// Painel aberto: lê o player a cada 3 s (o tempo avança localmente entre as
// leituras). Fechado: a cada 5 s, só para a pílula mostrar o que está tocando.
const ATUALIZAR_ABERTO_MS = 3000;
const ATUALIZAR_FECHADO_MS = 5000;
const ERRO_SOME_MS = 6000;
const PAUSADO_NA_PILULA_MS = 5000; // depois de pausar, a pílula mostra a capa apagada por este tempo

// posição atual estimada a partir da última leitura (sem chamar a API a cada segundo)
export function posicaoAgora(estado, agora = Date.now()) {
  const item = estado?.item;
  if (!item?.duracaoMs) return 0;
  const base = item.progressoMs ?? 0;
  const andou = estado.tocando ? agora - (estado.lidoEm ?? agora) : 0;
  return Math.max(0, Math.min(item.duracaoMs, base + andou));
}

export function useMusica({ painelAberto }) {
  const [situacao, setSituacao] = useState(null); // { configurado, conectado, redirectUri }
  const [estado, setEstado] = useState(null); // { tocando, item, dispositivo, lidoEm }
  const [corCapa, setCorCapa] = useState(null); // [r, g, b] da capa atual
  const [aSeguir, setASeguir] = useState(null); // próxima da fila { titulo, artista, capa }
  const [recemPausado, setRecemPausado] = useState(false); // a pílula mostra a capa apagada por uns segundos
  const [erro, setErro] = useState(null);
  const [ocupado, setOcupado] = useState(null);
  const [conectando, setConectando] = useState(false);
  const timerErro = useRef(null);
  const tocandoAntes = useRef(false);
  const vol = useVolumeWindows(painelAberto);

  const mostrarErro = useCallback((texto) => {
    clearTimeout(timerErro.current);
    setErro(texto);
    timerErro.current = setTimeout(() => setErro(null), ERRO_SOME_MS);
  }, []);
  useEffect(() => () => clearTimeout(timerErro.current), []);

  const carregarSituacao = useCallback(async () => {
    const r = await chamar((p) => p.situacao());
    if (r.ok) setSituacao(r.dados);
    return r.dados;
  }, []);

  const atualizar = useCallback(async () => {
    const r = await chamar((p) => p.estado());
    if (r.ok) setEstado(r.dados);
    else if (r.status === 401) carregarSituacao(); // login caiu: o painel volta para "Conectar"
    return r;
  }, [carregarSituacao]);

  useEffect(() => {
    carregarSituacao();
  }, [carregarSituacao]);

  const conectado = !!situacao?.conectado;

  useEffect(() => {
    if (!conectado) return undefined;
    atualizar();
    const id = setInterval(atualizar, painelAberto ? ATUALIZAR_ABERTO_MS : ATUALIZAR_FECHADO_MS);
    return () => clearInterval(id);
  }, [painelAberto, conectado, atualizar]);

  // acabou a música antes da próxima leitura: relê logo para trocar a faixa
  useEffect(() => {
    if (!estado?.tocando || !estado.item?.duracaoMs) return undefined;
    const falta = estado.item.duracaoMs - posicaoAgora(estado);
    const id = setTimeout(atualizar, Math.max(500, falta + 800));
    return () => clearTimeout(id);
  }, [estado, atualizar]);

  // marca quando parou de tocar
  const tocando = !!estado?.tocando;
  useEffect(() => {
    const pausou = tocandoAntes.current && !tocando;
    tocandoAntes.current = tocando;
    setRecemPausado(pausou);
    if (!pausou) return undefined;
    const id = setTimeout(() => setRecemPausado(false), PAUSADO_NA_PILULA_MS);
    return () => clearTimeout(id);
  }, [tocando]);

  // próxima da fila: só relê quando a música muda e o painel está aberto
  const faixaAtual = estado?.item?.titulo ?? null;
  useEffect(() => {
    if (!painelAberto || !conectado || !faixaAtual) return;
    chamar((p) => p.fila()).then((r) => r.ok && setASeguir(r.dados.proxima));
  }, [painelAberto, conectado, faixaAtual]);

  // brilho do card: cor média da capa, calculada no processo principal
  const capa = estado?.item?.capa ?? null;
  useEffect(() => {
    if (!capa || !/^https:\/\//.test(capa)) {
      setCorCapa(null);
      return;
    }
    let vivo = true;
    chamar((p) => p.corDaCapa(capa)).then((r) => vivo && setCorCapa(r.ok ? r.dados : null));
    return () => {
      vivo = false;
    };
  }, [capa]);

  // roda um comando, mostra o erro (se houver) e relê o player logo depois
  const comando = useCallback(
    async (chave, fn, otimista) => {
      setOcupado(chave);
      if (otimista) setEstado((e) => (e ? otimista(e) : e));
      const r = await chamar(fn);
      setOcupado(null);
      if (!r.ok) {
        mostrarErro(r.erro);
        if (r.status === 401) carregarSituacao();
      }
      setTimeout(atualizar, 450); // o Spotify demora um instante para refletir
      return r;
    },
    [atualizar, carregarSituacao, mostrarErro],
  );

  const agoraNaFaixa = (e) => ({ ...e, item: e.item && { ...e.item, progressoMs: posicaoAgora(e) }, lidoEm: Date.now() });
  const tocar = useCallback((busca, tipo = 'track') => comando('tocar', (p) => p.tocar({ busca, tipo })), [comando]);
  const continuar = useCallback(
    () => comando('playpause', (p) => p.continuar(), (e) => ({ ...agoraNaFaixa(e), tocando: true })),
    [comando],
  );
  const pausar = useCallback(
    () => comando('playpause', (p) => p.pausar(), (e) => ({ ...agoraNaFaixa(e), tocando: false })),
    [comando],
  );
  const proxima = useCallback(() => comando('proxima', (p) => p.proxima()), [comando]);
  const anterior = useCallback(() => comando('anterior', (p) => p.anterior()), [comando]);
  const posicao = useCallback(
    (ms) =>
      comando('posicao', (p) => p.posicao(Math.round(ms)), (e) => ({
        ...e,
        item: e.item && { ...e.item, progressoMs: ms },
        lidoEm: Date.now(),
      })),
    [comando],
  );

  const salvarClientId = useCallback(
    async (id) => {
      const r = await chamar((p) => p.salvarClientId(id));
      if (!r.ok) mostrarErro(r.erro);
      await carregarSituacao();
      return r;
    },
    [carregarSituacao, mostrarErro],
  );

  const conectar = useCallback(async () => {
    setConectando(true);
    const r = await chamar((p) => p.conectar());
    setConectando(false);
    if (!r.ok) mostrarErro(r.erro);
    await carregarSituacao();
  }, [carregarSituacao, mostrarErro]);

  const desconectar = useCallback(async () => {
    const r = await chamar((p) => p.desconectar());
    if (r.ok) setEstado(null);
    await carregarSituacao();
  }, [carregarSituacao]);

  // ações para o assistente e as Rotinas. O volume é o do Windows (sistema.*).
  useEffect(() => {
    const semArgs = { type: 'object', properties: {} };
    const desfazer = [
      registrarAcao('musica.tocar', {
        rotulo: 'Tocar no Spotify',
        descricao:
          'Busca e toca no Spotify. tipo: track (música), artist (artista), album (álbum) ou playlist (procura primeiro nas playlists do usuário).',
        parametros: {
          type: 'object',
          properties: {
            busca: { type: 'string', maxLength: 200 },
            tipo: { type: 'string', enum: ['track', 'artist', 'album', 'playlist'] },
          },
          required: ['busca'],
        },
        executar: ({ busca, tipo }) => chamar((p) => p.tocar({ busca, tipo: tipo ?? 'track' })),
      }),
      registrarAcao('musica.pausar', {
        rotulo: 'Pausar a música',
        descricao: 'Pausa o Spotify.',
        parametros: semArgs,
        executar: () => chamar((p) => p.pausar()),
      }),
      registrarAcao('musica.continuar', {
        rotulo: 'Continuar a música',
        descricao: 'Continua a reprodução no Spotify.',
        parametros: semArgs,
        executar: () => chamar((p) => p.continuar()),
      }),
      registrarAcao('musica.proxima', {
        rotulo: 'Próxima música',
        descricao: 'Pula para a próxima música.',
        parametros: semArgs,
        executar: () => chamar((p) => p.proxima()),
      }),
      registrarAcao('musica.anterior', {
        rotulo: 'Música anterior',
        descricao: 'Volta para a música anterior.',
        parametros: semArgs,
        executar: () => chamar((p) => p.anterior()),
      }),
      registrarAcao('musica.oQueToca', {
        rotulo: 'O que está tocando',
        descricao: 'Diz qual música está tocando agora no Spotify.',
        parametros: semArgs,
        executar: () => chamar((p) => p.estado()),
      }),
    ];
    return () => desfazer.forEach((f) => f());
  }, []);

  return {
    situacao,
    conectado,
    estado,
    corCapa,
    aSeguir,
    recarregarSituacao: carregarSituacao,
    mostrarErro,
    recemPausado,
    erro,
    ocupado,
    conectando,
    volume: vol.volume,
    erroVolume: vol.erro,
    mudarVolume: vol.mudar,
    tocar,
    continuar,
    pausar,
    proxima,
    anterior,
    posicao,
    salvarClientId,
    conectar,
    desconectar,
  };
}
