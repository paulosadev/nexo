import { useEffect, useState } from 'react';

// Ondas que reagem ao som de verdade (5 faixas de frequência, com "mola": sobem
// rápido e descem devagar). O áudio do sistema vem do loopback do Windows: o
// processo principal só libera ÁUDIO para a pílula, nunca imagem da tela. Nada é
// gravado nem sai do PC: só o nível de cada faixa vira a altura de uma barra.
//
// Liga só enquanto `ativo` (música tocando, pílula fechada e a opção ligada) e
// escreve direto no estilo das barras (sem re-renderizar o React), a ~20 quadros
// por segundo, e só quando a altura muda de forma visível (cada quadro custa GPU).
// Sem captura (erro/negado), devolve 'falhou' e o equalizador animado assume.
// Desligar espera 4 s: na troca de faixa o Spotify às vezes "pausa" por um instante,
// e reabrir a captura a cada faixa seria desperdício.
const QUADRO_MS = 50;
const PASSO = 0.05; // alturas arredondadas: menos escritas, mesma sensação
const LIMITES_HZ = [60, 250, 700, 1800, 4500, 11000]; // 5 faixas entre esses limites

function faixas(taxa, tamanhoFft) {
  const hzPorBin = taxa / tamanhoFft;
  return LIMITES_HZ.slice(0, -1).map((ini, i) => [
    Math.max(1, Math.floor(ini / hzPorBin)),
    Math.max(2, Math.ceil(LIMITES_HZ[i + 1] / hzPorBin)),
  ]);
}

export function useOndasDoSom(ativoAgora, refBarras) {
  const [situacao, setSituacao] = useState('parado'); // parado | real | falhou
  const [ativo, setAtivo] = useState(ativoAgora);
  useEffect(() => {
    if (ativoAgora) {
      setAtivo(true);
      return undefined;
    }
    const id = setTimeout(() => setAtivo(false), 4000);
    return () => clearTimeout(id);
  }, [ativoAgora]);

  useEffect(() => {
    if (!ativo) {
      setSituacao('parado');
      return undefined;
    }
    let cancelado = false;
    let quadro = 0;
    let fonte = null;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: false });
        if (cancelado) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const ctx = new AudioContext();
        const analisador = ctx.createAnalyser();
        analisador.fftSize = 1024;
        analisador.smoothingTimeConstant = 0.35;
        // faixa de dB da música no volume do dia a dia (o padrão deixava tudo no alto)
        analisador.minDecibels = -75;
        analisador.maxDecibels = -18;
        ctx.createMediaStreamSource(stream).connect(analisador);
        fonte = { stream, ctx };
        const dados = new Uint8Array(analisador.frequencyBinCount);
        const bandas = faixas(ctx.sampleRate, analisador.fftSize);
        const niveis = bandas.map(() => 0);
        const escritos = bandas.map(() => -1);
        let ultimo = 0;
        const passo = (t) => {
          quadro = requestAnimationFrame(passo);
          if (t - ultimo < QUADRO_MS) return;
          ultimo = t;
          analisador.getByteFrequencyData(dados);
          bandas.forEach(([a, b], i) => {
            let pico = 0;
            for (let k = a; k < b; k++) if (dados[k] > pico) pico = dados[k];
            const alvo = Math.min(1, Math.max(0, (pico - 40) / 215)) ** 1.5;
            // sobe rápido, desce devagar (parece mola)
            niveis[i] = alvo > niveis[i] ? niveis[i] + (alvo - niveis[i]) * 0.65 : niveis[i] * 0.84 + alvo * 0.16;
            const escala = Math.round((0.2 + niveis[i] * 0.8) / PASSO) * PASSO;
            if (Math.abs(escala - escritos[i]) > 0.01 && refBarras.current[i]) {
              refBarras.current[i].style.transform = `scaleY(${escala.toFixed(2)})`;
              escritos[i] = escala;
            }
          });
        };
        quadro = requestAnimationFrame(passo);
        setSituacao('real');
      } catch {
        if (!cancelado) setSituacao('falhou');
      }
    })();
    return () => {
      cancelado = true;
      cancelAnimationFrame(quadro);
      fonte?.stream.getTracks().forEach((t) => t.stop());
      fonte?.ctx.close().catch(() => {});
      refBarras.current.forEach((el) => el && (el.style.transform = ''));
    };
  }, [ativo, refBarras]);
  return situacao;
}
