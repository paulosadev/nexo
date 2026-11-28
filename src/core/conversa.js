import { useEffect, useRef } from 'react';
import { aoMudarAcoes, executarAcao, listarAcoes } from './acoes';
import { INFORMATIVAS, fraseDoPlano } from './frases';
import { usePreferencias } from './usePreferencias';

// Etapas (c) e (d) na pílula: recebe o PLANO do assistente, executa pelo
// registro de ações, monta uma frase curta com o resultado e fala.
const ponte = () => window.nexo?.assistente;
const MAX_TURNOS = 3;

// pedido "de verdade": fez algo, consultou algo, perguntou de volta ou encerrou.
// Conversa solta (só uma resposta da IA) não prova que alguém falou com o Nexo.
const acionavel = (p) => (p.acoes?.length ?? 0) > 0 || (p.consultas?.length ?? 0) > 0 || !!p.pergunta || !!p.fim;

// Toca o WAV (PCM 16 bits mono) que chega em pedaços pelo nexo-voz://: cada
// pedaço é agendado no Web Audio assim que chega, sem esperar o resto (o <audio>
// do Chromium segurava o início até juntar dados). Resolve quando o som termina.
let contexto = null;
async function tocarEmStreaming(url) {
  const resposta = await fetch(url);
  if (!resposta.ok || !resposta.body) return;
  contexto ??= new AudioContext();
  if (contexto.state === 'suspended') await contexto.resume();
  const leitor = resposta.body.getReader();
  let cabecalho = null; // primeiros 44 bytes
  let resto = new Uint8Array(0);
  let taxa = 24000;
  let proximo = contexto.currentTime + 0.05;
  let ultimaFonte = null;

  const agendar = (bytes) => {
    const n = Math.floor(bytes.length / 2);
    if (!n) return;
    const amostras = new Int16Array(bytes.buffer, bytes.byteOffset, n);
    const buffer = contexto.createBuffer(1, n, taxa);
    const canal = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) canal[i] = amostras[i] / 32768;
    const fonte = contexto.createBufferSource();
    fonte.buffer = buffer;
    fonte.connect(contexto.destination);
    proximo = Math.max(proximo, contexto.currentTime + 0.02);
    fonte.start(proximo);
    proximo += buffer.duration;
    ultimaFonte = fonte;
  };

  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    let bytes = new Uint8Array(resto.length + value.length);
    bytes.set(resto);
    bytes.set(value, resto.length);
    if (!cabecalho) {
      if (bytes.length < 44) {
        resto = bytes;
        continue;
      }
      cabecalho = bytes.slice(0, 44);
      taxa = new DataView(cabecalho.buffer).getUint32(24, true);
      bytes = bytes.slice(44);
    }
    const par = bytes.length - (bytes.length % 2); // amostra de 16 bits não pode ficar partida
    agendar(bytes.slice(0, par));
    resto = bytes.slice(par);
  }
  if (ultimaFonte) await new Promise((ok) => (ultimaFonte.onended = ok));
}

// fala a frase (voz local, em streaming); enquanto fala, o assistente não
// escuta a palavra de ativação
async function falar(texto) {
  await ponte()?.falando(true);
  try {
    await tocarEmStreaming(`nexo-voz://falar?texto=${encodeURIComponent(texto)}`);
  } catch {
    /* sem áudio: a frase continua na pílula */
  } finally {
    setTimeout(() => ponte()?.falando(false), 250); // a cauda do som não acorda o Nexo
  }
}

// resultado enxuto para a IA (sem nada além do que a ação devolveu)
function resumo({ acao, resultado }) {
  let dados = resultado?.dados ?? null;
  // grande demais (ex.: estado completo do player): fica só com os campos simples e o "item"
  if (dados && typeof dados === 'object' && JSON.stringify(dados).length > 600) {
    const simples = Object.fromEntries(Object.entries(dados).filter(([, v]) => v === null || typeof v !== 'object'));
    if (dados.item && typeof dados.item === 'object') simples.item = { titulo: dados.item.titulo, artista: dados.item.artista };
    dados = simples;
  }
  return { acao: acao.id, args: acao.args ?? {}, ok: resultado?.ok !== false, dados, erro: resultado?.erro ?? null };
}

async function falaDaIa(texto, plano, execucoes) {
  const r = await ponte()?.responder({
    texto,
    // consultas que o próprio assistente fez (ex.: clima) entram como resultado
    execucoes: [...execucoes.map(resumo), ...(plano.consultas ?? [])].slice(0, 10),
    rascunho: plano.resposta ?? null,
    pergunta: plano.pergunta ?? null,
    aprendeu: plano.aprendeu ?? [],
  });
  return r?.ok && r.dados?.fala ? r.dados.fala : null;
}

// contexto = { sites, apps, aparelhos } (dados das listas, sem caminhos)
export function useConversa(voz, contexto) {
  const contextoRef = useRef(contexto);
  contextoRef.current = contexto;

  // catálogo de ações -> assistente (reconhecedor local e tools do Groq)
  const assinatura = JSON.stringify(contexto);
  useEffect(() => {
    let timer = null;
    const enviar = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const catalogo = listarAcoes()
          .filter((a) => a.parametros)
          .map(({ id, rotulo, descricao, parametros }) => ({ id, rotulo, descricao, parametros }));
        ponte()?.catalogo(catalogo, contextoRef.current);
      }, 400);
    };
    enviar();
    const desfazer = aoMudarAcoes(enviar);
    // o assistente reiniciou: manda de novo
    const desfazerStatus = ponte()?.aoMudarStatus?.((s) => s.estado === 'online' && enviar());
    return () => {
      clearTimeout(timer);
      desfazer();
      desfazerStatus?.();
    };
  }, [assinatura]);

  // plano -> executar -> falar
  const { mostrar } = voz;
  const { conversaContinua } = usePreferencias();
  const continuaRef = useRef(conversaContinua);
  continuaRef.current = conversaContinua;
  // turnos seguidos sem "Oi, Nexo" (evita ficar conversando com a TV ou uma conversa de fundo)
  const turnos = useRef(0);
  const perguntou = useRef(false); // o turno anterior terminou com uma pergunta do Nexo
  useEffect(() => {
    const p = ponte();
    if (!p?.aoEvento) return undefined;
    return p.aoEvento(async ({ tipo, dados }) => {
      if (tipo === 'ativado' && !dados?.continuacao) {
        turnos.current = 0;
        perguntou.current = false;
      }
      if (tipo !== 'plano') return;
      const plano = dados.plano ?? { acoes: [] };
      const origem = dados.origem ?? 'palavra'; // palavra | botao | continuacao
      // na conversa contínua, só responde o que for pedido ao Nexo (ou a resposta à
      // pergunta que ele fez); o resto é conversa de fundo: encerra calado
      if (origem === 'continuacao' && !perguntou.current && !acionavel(plano)) {
        perguntou.current = false;
        mostrar(null);
        return;
      }
      perguntou.current = !!plano.pergunta;
      mostrar('pensando', { texto: dados.texto });
      const execucoes = [];
      for (const acao of plano.acoes ?? []) {
        let resultado;
        try {
          resultado = await executarAcao(acao.id, acao.args ?? {});
        } catch (e) {
          resultado = { ok: false, erro: e.message };
        }
        execucoes.push({ acao, resultado });
      }
      // Ações simples (luz, tocar, volume, abrir...) que deram certo: só a confirmação na
      // pílula, sem voz (mais rápido). Fala quando há o que dizer: informação, pergunta,
      // conversa, erro ou o fim da conversa.
      const deuErro = execucoes.some((x) => x.resultado?.ok === false);
      const informa = execucoes.some((x) => INFORMATIVAS.has(x.acao.id)) || (plano.consultas?.length ?? 0) > 0;
      const silencioso = execucoes.length > 0 && !deuErro && !informa && !plano.pergunta && !plano.fim;
      if (silencioso) {
        mostrar('falou', { texto: fraseDoPlano(plano, execucoes) });
      } else {
        // a resposta do planejamento já basta quando não há resultado novo a contar
        // (consultou algo, como o clima? então a fala é escrita a partir dos números)
        const pronta = !execucoes.length && !plano.consultas?.length && plano.resposta && !deuErro ? plano.resposta : null;
        const frase = pronta ?? (await falaDaIa(dados.texto, plano, execucoes)) ?? fraseDoPlano(plano, execucoes);
        mostrar('falando', { texto: frase });
        await falar(frase);
        mostrar('falou', { texto: frase });
      }
      // perguntou de volta, ou conversa contínua (como a Siri): continua ouvindo sem
      // "Oi, Nexo"; se ninguém falar, volta a esperar a palavra. "Obrigado" encerra.
      // no máximo MAX_TURNOS seguidos; depois, só com "Oi, Nexo" de novo
      // a conversa contínua só começa depois de uma ativação real: botão/atalho, ou
      // "Oi, Nexo" seguido de um pedido de verdade
      const ativacaoReal = origem !== 'palavra' || acionavel(plano);
      const seguir = plano.pergunta || (continuaRef.current && !plano.fim && ativacaoReal);
      if (seguir && turnos.current < MAX_TURNOS) {
        turnos.current += 1;
        setTimeout(() => ponte()?.ativar(true), 300);
      }
    });
  }, [mostrar]);
}
