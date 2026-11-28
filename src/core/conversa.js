import { useEffect, useRef } from 'react';
import { aoMudarAcoes, executarAcao, listarAcoes } from './acoes';
import { INFORMATIVAS, fraseDoPlano } from './frases';
import { usePreferencias } from './usePreferencias';

// Etapas (c) e (d) na pílula: recebe o PLANO do assistente, executa pelo
// registro de ações, monta uma frase curta com o resultado e fala.
const ponte = () => window.nexo?.assistente;

// fala a frase em streaming (começa a tocar no primeiro pedaço do áudio);
// enquanto fala, o assistente não escuta a palavra de ativação
async function falar(texto) {
  await ponte()?.falando(true);
  try {
    await new Promise((resolve) => {
      const audio = new Audio(`nexo-voz://falar?texto=${encodeURIComponent(texto)}`);
      audio.onended = resolve;
      audio.onerror = resolve;
      audio.play().catch(resolve);
    });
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
  useEffect(() => {
    const p = ponte();
    if (!p?.aoEvento) return undefined;
    return p.aoEvento(async ({ tipo, dados }) => {
      if (tipo !== 'plano') return;
      const plano = dados.plano ?? { acoes: [] };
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
      if (plano.pergunta || (continuaRef.current && !plano.fim)) setTimeout(() => ponte()?.ativar(true), 300);
    });
  }, [mostrar]);
}
