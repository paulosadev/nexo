// Registro de ações dos módulos: a base das Rotinas e do assistente de voz.
//
// Cada módulo registra o que sabe fazer com um id estável, por exemplo:
//   foco.iniciarPomodoro      casa.ligar(deviceId)      musica.tocar({ busca, tipo })
//
// Uma rotina como "Modo estudo" será só dados, sem código novo por rotina:
//   [{ acao: 'foco.iniciarPomodoro' },
//    { acao: 'casa.ligar', args: ['<id da luz da mesa>'] },
//    { acao: 'casa.ir',    args: ['<id do ar>', 'ligar'] }]
// e um executor que chama executarAcao() em sequência.
//
// Para o assistente, cada ação também pode descrever o que faz:
//   descricao   frase curta em português (vira a descrição da tool do Groq)
//   parametros  JSON Schema de UM objeto de argumentos; ações com parametros
//               são chamadas como executar({ ...args })
// Os enums podem ser dinâmicos (ex.: os sites da lista liberada): o módulo
// registra de novo quando a lista muda.

const acoes = new Map();
const ouvintes = new Set();

function avisar() {
  for (const f of ouvintes) f();
}

// devolve a função que desfaz o registro (pra usar no cleanup de um useEffect)
export function registrarAcao(id, { rotulo, descricao = null, parametros = null, executar }) {
  const acao = { id, rotulo, descricao, parametros, executar };
  acoes.set(id, acao);
  avisar();
  return () => {
    if (acoes.get(id) === acao) {
      acoes.delete(id);
      avisar();
    }
  };
}

export async function executarAcao(id, ...args) {
  const acao = acoes.get(id);
  if (!acao) throw new Error(`Ação desconhecida: ${id}`);
  return acao.executar(...args);
}

export function listarAcoes() {
  return [...acoes.values()].map(({ id, rotulo, descricao, parametros }) => ({ id, rotulo, descricao, parametros }));
}

// avisa quando o catálogo muda (o assistente reenvia as tools ao servidor)
export function aoMudarAcoes(callback) {
  ouvintes.add(callback);
  return () => ouvintes.delete(callback);
}
