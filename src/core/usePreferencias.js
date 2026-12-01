import { useEffect, useState } from 'react';

// Preferências do Nexo (preferencias.json, no processo principal). Qualquer
// mudança feita nas Configurações chega aqui na hora, sem reiniciar.
const PADRAO = {
  atalho: 'CommandOrControl+Shift+Space',
  monitor: 'principal',
  reduzirAnimacoes: false,
  ondasReais: true,
  letraNaIlha: true,
  pilulaMostra: 'ambos',
  ordemAbas: ['inicio', 'foco', 'casa', 'musica', 'sistema'],
  cidade: '',
  notificacoesFoco: true,
  casaApelidos: {},
  duplicarAoBloquear: true,
  somAtivacao: true,
  conversaContinua: true,
};

export function usePreferencias() {
  const [prefs, setPrefs] = useState(PADRAO);
  useEffect(() => {
    const p = window.nexo?.preferencias;
    if (!p) return undefined;
    p.todas().then((r) => r?.ok && setPrefs({ ...PADRAO, ...r.dados }));
    return p.aoMudar?.((dados) => setPrefs({ ...PADRAO, ...dados }));
  }, []);
  return prefs;
}

export const definirPreferencia = (chave, valor) =>
  window.nexo?.preferencias?.definir(chave, valor) ?? Promise.resolve({ ok: false, erro: 'Indisponível' });
