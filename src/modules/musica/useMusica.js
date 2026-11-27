import { useCallback, useEffect, useRef, useState } from 'react';
import { registrarAcao } from '../../core/acoes';

// Acesso pela ponte do Electron: os tokens do Spotify nunca chegam à interface.
// Tudo resolve { ok, dados?, erro? } e nunca lança.
const ponte = () => window.nexo?.musica;
const semPonte = { ok: false, erro: 'Música indisponível' };
const chamar = (fn) => (ponte() ? fn(ponte()) : Promise.resolve(semPonte));

const ATUALIZAR_MS = 3000;
const ERRO_SOME_MS = 6000;

export function useMusica({ painelAberto }) {
  const [situacao, setSituacao] = useState(null); // { configurado, conectado, redirectUri }
  const [estado, setEstado] = useState(null); // { tocando, item, volume, dispositivo }
  const [erro, setErro] = useState(null);
  const [ocupado, setOcupado] = useState(null);
  const [conectando, setConectando] = useState(false);
  const timerErro = useRef(null);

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

  // só consulta o player com o painel aberto (poupa chamadas à API)
  useEffect(() => {
    if (!painelAberto || !conectado) return undefined;
    atualizar();
    const id = setInterval(atualizar, ATUALIZAR_MS);
    return () => clearInterval(id);
  }, [painelAberto, conectado, atualizar]);

  // roda um comando, mostra o erro (se houver) e relê o player logo depois
  const comando = useCallback(
    async (chave, fn) => {
      setOcupado(chave);
      const r = await chamar(fn);
      setOcupado(null);
      if (!r.ok) {
        mostrarErro(r.erro);
        if (r.status === 401) carregarSituacao();
      } else {
        setTimeout(atualizar, 400); // o Spotify demora um instante para refletir
      }
      return r;
    },
    [atualizar, carregarSituacao, mostrarErro],
  );

  const tocar = useCallback((busca, tipo = 'track') => comando('tocar', (p) => p.tocar({ busca, tipo })), [comando]);
  const continuar = useCallback(() => comando('playpause', (p) => p.continuar()), [comando]);
  const pausar = useCallback(() => comando('playpause', (p) => p.pausar()), [comando]);
  const proxima = useCallback(() => comando('proxima', (p) => p.proxima()), [comando]);
  const anterior = useCallback(() => comando('anterior', (p) => p.anterior()), [comando]);
  const volume = useCallback((nivel) => comando('volume', (p) => p.volume(nivel)), [comando]);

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

  // ações para o assistente e as Rotinas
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
      registrarAcao('musica.volume', {
        rotulo: 'Volume do Spotify',
        descricao: 'Define o volume do Spotify, de 0 a 100 (não é o volume geral do Windows).',
        parametros: { type: 'object', properties: { nivel: { type: 'integer', minimum: 0, maximum: 100 } }, required: ['nivel'] },
        executar: ({ nivel }) => chamar((p) => p.volume(nivel)),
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
    erro,
    ocupado,
    conectando,
    tocar,
    continuar,
    pausar,
    proxima,
    anterior,
    volume,
    salvarClientId,
    conectar,
    desconectar,
  };
}
