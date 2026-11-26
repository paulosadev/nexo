// Registro de ações dos módulos: a base das Rotinas (fase 2, ainda não implementada).
//
// Cada módulo registra o que sabe fazer com um id estável, por exemplo:
//   foco.iniciarPomodoro      casa.ligar(deviceId)      casa.ir(deviceId, comando)
//
// Uma rotina como "Modo estudo" será só dados, sem código novo por rotina:
//   [{ acao: 'foco.iniciarPomodoro' },
//    { acao: 'casa.ligar', args: ['<id da luz da mesa>'] },
//    { acao: 'casa.ir',    args: ['<id do ar>', 'ligar'] }]
// e um executor que chama executarAcao() em sequência.

const acoes = new Map();

// devolve a função que desfaz o registro (pra usar no cleanup de um useEffect)
export function registrarAcao(id, { rotulo, executar }) {
  acoes.set(id, { id, rotulo, executar });
  return () => {
    if (acoes.get(id)?.executar === executar) acoes.delete(id);
  };
}

export async function executarAcao(id, ...args) {
  const acao = acoes.get(id);
  if (!acao) throw new Error(`Ação desconhecida: ${id}`);
  return acao.executar(...args);
}

export function listarAcoes() {
  return [...acoes.values()].map(({ id, rotulo }) => ({ id, rotulo }));
}
