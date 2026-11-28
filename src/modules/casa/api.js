// Acesso à Casa pela ponte do Electron. A interface nunca fala direto com o
// servidor Python (nem conhece o token): tudo passa pelo processo principal.
// Todas as funções resolvem { ok, dados?, erro? } e nunca lançam.
const ponte = () => window.nexo?.casa;
const semPonte = { ok: false, erro: 'Casa indisponível' };

export const casaApi = {
  status: () => ponte()?.status() ?? Promise.resolve({ estado: 'offline', motivo: 'Casa indisponível' }),
  reconectar: () => ponte()?.reconectar(),
  dispositivos: () => ponte()?.dispositivos() ?? Promise.resolve(semPonte),
  ligar: (id) => ponte()?.acao(id, 'on') ?? Promise.resolve(semPonte),
  desligar: (id) => ponte()?.acao(id, 'off') ?? Promise.resolve(semPonte),
  alternar: (id) => ponte()?.acao(id, 'toggle') ?? Promise.resolve(semPonte),
  ir: (id, comando) => ponte()?.ir(id, comando) ?? Promise.resolve(semPonte),
  temperatura: (id, graus) => ponte()?.temperatura(id, graus) ?? Promise.resolve(semPonte),
  aoMudarStatus: (cb) => ponte()?.aoMudarStatus(cb) ?? (() => {}),
};
