// Frases faladas pelo Nexo a partir do plano e do resultado de cada ação.
// Sem dependências (testável com `node`).
const ONDE = { youtube: 'YouTube', google: 'Google' };

// frase de uma ação a partir do resultado ({ ok, dados, erro })
export function fraseDaAcao({ id, args = {} }, r) {
  if (r && r.ok === false) return `Não deu: ${String(r.erro || 'algo falhou').replace(/\.$/, '')}.`;
  const d = r?.dados ?? {};
  switch (id) {
    case 'sistema.horaData':
      return d.hora ? `São ${d.hora}.` : 'Não consegui ver a hora.';
    case 'musica.oQueToca':
      return d.item ? `${d.tocando ? 'Tocando' : 'Pausado em'} ${d.item.titulo}${d.item.artista ? `, de ${d.item.artista}` : ''}.` : 'Nada tocando agora.';
    case 'musica.tocar':
      return d.nome ? `Tocando ${d.nome}${d.artista ? `, de ${d.artista}` : ''}.` : 'Tocando.';
    case 'musica.pausar':
      return 'Pausado.';
    case 'musica.continuar':
      return 'Voltando.';
    case 'musica.proxima':
      return 'Próxima.';
    case 'musica.anterior':
      return 'Voltei uma.';
    case 'sistema.definirVolume':
      return `Volume em ${args.nivel}.`;
    case 'sistema.ajustarVolume':
      return d.nivel !== undefined ? `Volume em ${d.nivel}.` : 'Pronto.';
    case 'sistema.mutar':
      return args.mudo ? 'Mudo.' : 'Som de volta.';
    case 'sistema.abrirSite':
    case 'sistema.abrirApp':
      return `Abrindo ${d.nome ?? 'isso'}.`;
    case 'sistema.pesquisar':
      return `Pesquisando ${args.termo} no ${ONDE[args.onde] ?? 'Google'}.`;
    case 'sistema.bloquear':
      return 'Bloqueando. Até já.';
    case 'sistema.print':
      return d.modo === 'arquivo' ? 'Print salvo em Imagens.' : 'Pode recortar.';
    case 'foco.iniciarPomodoro':
      return 'Pomodoro rodando. Bom foco.';
    case 'foco.pausarPomodoro':
      return 'Pomodoro pausado.';
    case 'casa.ligar':
      return d.nome ? `${d.nome} ligado.` : 'Ligado.';
    case 'todoist.hoje':
      if (!d.total) return 'Nada para hoje no Todoist.';
      return `${d.total} ${d.total === 1 ? 'tarefa' : 'tarefas'} hoje${d.atrasadas ? `, ${d.atrasadas} atrasada${d.atrasadas > 1 ? 's' : ''}` : ''}: ${d.tarefas.slice(0, 3).map((t) => t.titulo).join(', ')}.`;
    case 'todoist.adicionar':
      return d.titulo ? `Adicionei ${d.titulo}.` : 'Adicionei.';
    case 'todoist.concluir':
      return d.titulo ? `${d.titulo}: feita.` : 'Feita.';
    case 'casa.desligar':
      return d.nome ? `${d.nome} desligado.` : 'Desligado.';
    case 'casa.temperatura':
      return `${d.nome ?? 'Ar'} em ${d.temperatura ?? args.graus}°.`;
    default:
      return 'Feito.';
  }
}

export const INFORMATIVAS = new Set(['sistema.horaData', 'musica.oQueToca', 'todoist.hoje']);

// frase final: erro primeiro; ações que informam algo; a frase do Groq; ou as frases das ações
export function fraseDoPlano(plano, execucoes) {
  if (plano.pergunta) return plano.pergunta;
  const erro = execucoes.find((e) => e.resultado?.ok === false);
  if (erro) return fraseDaAcao(erro.acao, erro.resultado);
  const info = execucoes.filter((e) => INFORMATIVAS.has(e.acao.id));
  if (info.length) return info.map((e) => fraseDaAcao(e.acao, e.resultado)).join(' ');
  if (plano.resposta) return plano.resposta;
  if (!execucoes.length) return 'Ainda não sei fazer isso.';
  return execucoes
    .slice(0, 2)
    .map((e) => fraseDaAcao(e.acao, e.resultado))
    .join(' ');
}
