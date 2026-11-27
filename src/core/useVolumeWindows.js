import { useCallback, useEffect, useState } from 'react';

// Volume geral do Windows (o mesmo do ícone de som da barra de tarefas), lido e
// alterado pelo servidor do assistente (Core Audio). Enquanto `ativo`, relê a
// cada INTERVALO_MS: mudanças feitas pelo Windows ou pelas teclas de volume
// aparecem no Nexo em até 1 s.
const INTERVALO_MS = 800;
const ponte = () => window.nexo?.sistema;
const semPonte = { ok: false, erro: 'Volume indisponível' };

export function useVolumeWindows(ativo) {
  const [volume, setVolume] = useState(null); // { nivel, mudo }
  const [erro, setErro] = useState(null);

  const aplicar = useCallback((r) => {
    if (r?.ok) {
      setVolume((v) => (v && v.nivel === r.dados.nivel && v.mudo === r.dados.mudo ? v : r.dados));
      setErro(null);
    } else {
      setErro(r?.erro ?? 'Volume indisponível');
    }
    return r;
  }, []);

  const ler = useCallback(async () => aplicar(await (ponte()?.volume() ?? semPonte)), [aplicar]);

  // pedido: { nivel } | { delta } | { mudo }
  const mudar = useCallback(async (pedido) => aplicar(await (ponte()?.mudarVolume(pedido) ?? semPonte)), [aplicar]);

  useEffect(() => {
    if (!ativo) return undefined;
    ler();
    const id = setInterval(ler, INTERVALO_MS);
    return () => clearInterval(id);
  }, [ativo, ler]);

  return {
    volume,
    erro,
    mudar,
    tentarDeNovo: () => window.nexo?.assistente?.reconectar().then(ler),
  };
}
