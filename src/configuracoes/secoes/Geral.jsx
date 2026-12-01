import { useCallback, useEffect, useState } from 'react';
import { definirPreferencia, usePreferencias } from '../../core/usePreferencias';
import { Cabecalho, Escolha, GravadorAtalho, Grupo, Interruptor, Linha, Texto } from '../controles';
import { IconeSol } from '../../core/icones';
import { IconeIniciar, IconeMonitor, IconeMovimento, IconeTeclado } from '../icones';

export function useEstadoApp() {
  const [estado, setEstado] = useState(null);
  const recarregar = useCallback(() => window.nexo?.config?.estado().then((r) => r?.ok && setEstado(r.dados)), []);
  useEffect(() => {
    recarregar();
  }, [recarregar]);
  return [estado, recarregar];
}

export default function Geral() {
  const prefs = usePreferencias();
  const [app, recarregar] = useEstadoApp();

  const monitores = [
    { valor: 'principal', rotulo: 'Tela principal do Windows' },
    ...(app?.monitores ?? []).map((m, i) => ({
      valor: m.id,
      rotulo: `${m.nome || `Tela ${i + 1}`} (${m.tamanho})${m.principal ? ' · principal' : ''}`,
    })),
  ];

  return (
    <>
      <Cabecalho titulo="Geral" />
      <Grupo>
        <Linha
          icone={IconeIniciar}
          titulo="Iniciar com o Windows"
          descricao={app?.empacotado === false ? 'Disponível só na versão instalada.' : 'Abre o Nexo na bandeja quando você entra no Windows.'}
        >
          <Interruptor
            ligado={app?.iniciarComWindows}
            desabilitado={!app?.empacotado}
            rotulo="Iniciar com o Windows"
            aoMudar={(v) => window.nexo.config.iniciarComWindows(v).then(recarregar)}
          />
        </Linha>
        <Linha icone={IconeTeclado} titulo="Atalho para abrir a pílula" descricao="Funciona em qualquer programa. Precisa de Ctrl, Alt, Shift ou Win.">
          <GravadorAtalho valor={prefs.atalho} aoMudar={(a) => definirPreferencia('atalho', a)} />
        </Linha>
        <Linha icone={IconeMonitor} titulo="Monitor da pílula" descricao="Se a tela escolhida não estiver conectada, a pílula vai para a principal.">
          <Escolha
            valor={monitores.some((m) => m.valor === prefs.monitor) ? prefs.monitor : 'principal'}
            opcoes={monitores}
            rotulo="Monitor da pílula"
            aoMudar={(v) => definirPreferencia('monitor', v)}
          />
        </Linha>
        <Linha
          icone={IconeMovimento}
          titulo="Reduzir animações"
          descricao="Abre, fecha e troca de painel sem movimento. Também segue a opção de efeitos de animação do Windows."
        >
          <Interruptor
            ligado={prefs.reduzirAnimacoes}
            rotulo="Reduzir animações"
            aoMudar={(v) => definirPreferencia('reduzirAnimacoes', v)}
          />
        </Linha>
        <Linha icone={IconeSol} titulo="Cidade" descricao="Para o clima na aba Início. Só o nome da cidade sai do PC (Open-Meteo, sem cadastro).">
          <Texto valor={prefs.cidade} placeholder="Ex.: Recife" rotulo="Cidade" largura={200} maxLength={80} aoSalvar={(v) => definirPreferencia('cidade', v)} />
        </Linha>
      </Grupo>
    </>
  );
}
