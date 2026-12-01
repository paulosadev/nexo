import { useEffect } from 'react';
import { MODULOS } from './core/modulos';
import { useJanela } from './core/useJanela';
import { usePreferencias } from './core/usePreferencias';
import { useVoz } from './core/useVoz';
import { useConversa } from './core/conversa';
import Notch from './core/Notch';
import { mostrarAviso } from './core/avisos';
import { IconeMudo, IconeVolume } from './core/icones';

// o que cada opção de "o que mostrar na pílula fechada" deixa aparecer
const NA_PILULA = {
  ambos: ['foco', 'musica'],
  timer: ['foco'],
  musica: ['musica'],
  nada: [],
};

export default function App() {
  const janela = useJanela();
  const prefs = usePreferencias();
  const voz = useVoz();

  // volume mudou (teclas, Windows, outro app): aviso rápido na ilha com a barrinha
  useEffect(
    () =>
      window.nexo?.assistente?.aoEvento?.(({ tipo, dados }) => {
        if (tipo !== 'volume') return;
        mostrarAviso({
          chave: 'volume',
          icone: dados.mudo ? IconeMudo : IconeVolume,
          texto: dados.mudo ? 'Sem som' : `${dados.nivel}%`,
          valor: dados.mudo ? 0 : dados.nivel / 100,
          duracao: 1600,
        });
      }),
    [],
  );

  // MODULOS é uma lista fixa, então os hooks são chamados sempre na mesma ordem
  const estados = {};
  for (const m of MODULOS) {
    estados[m.id] = m.usarEstado({ painelAberto: janela.expandida && janela.modulo === m.id });
  }

  // conversa por voz: o catálogo de ações e as listas (sem caminhos) vão para o assistente
  const lista = estados.sistema?.lista;
  useConversa(voz, {
    sites: (lista?.sites ?? []).map(({ id, nome, apelidos }) => ({ id, nome, apelidos })),
    apps: (lista?.apps ?? []).map(({ id, nome, apelidos }) => ({ id, nome, apelidos })),
    aparelhos: (estados.casa?.dispositivos ?? []).map((d) => ({
      id: d.id,
      nome: d.nome,
      tipo: d.tipo,
      liga_desliga: !!d.liga_desliga,
      ...(d.tipo === 'cloud_ac' ? { temp_min: d.temp_min, temp_max: d.temp_max } : {}),
      comandos: (d.comandos ?? []).map((c) => ({ id: c.id, rotulo: c.rotulo })),
    })),
  });

  // reduzir animações: a preferência do Nexo soma com a do Windows (prefers-reduced-motion)
  useEffect(() => {
    document.documentElement.classList.toggle('sem-animacao', !!prefs.reduzirAnimacoes);
  }, [prefs.reduzirAnimacoes]);

  // ordem das abas e quais indicadores aparecem na pílula fechada (só exibição)
  const permitidos = NA_PILULA[prefs.pilulaMostra] ?? NA_PILULA.ambos;
  const modulos = prefs.ordemAbas
    .map((id) => MODULOS.find((m) => m.id === id))
    .filter(Boolean)
    .map((m) => (m.ilha && !permitidos.includes(m.id) ? { ...m, ilha: null } : m));

  return <Notch modulos={modulos} estados={estados} janela={janela} voz={voz} />;
}
