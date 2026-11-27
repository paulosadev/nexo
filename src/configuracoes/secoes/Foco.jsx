import { useEffect, useState } from 'react';
import { definirPreferencia, usePreferencias } from '../../core/usePreferencias';
import { CHAVE_CONFIG_POMODORO, CONFIG_PADRAO } from '../../modules/foco/lib/usePomodoro';
import { configurado, supabase } from '../../modules/foco/supabase';
import { Botao, Cabecalho, Grupo, Interruptor, Linha, Numero } from '../controles';
import { IconeConta, IconeRelogio, IconeSino } from '../icones';

// Os tempos ficam no localStorage (mesma origem da pílula): ao gravar aqui, a
// pílula recebe o evento "storage" e atualiza na hora.
function lerTempos() {
  try {
    return { ...CONFIG_PADRAO, ...JSON.parse(localStorage.getItem(CHAVE_CONFIG_POMODORO) || '{}') };
  } catch {
    return { ...CONFIG_PADRAO };
  }
}

export default function Foco() {
  const prefs = usePreferencias();
  const [tempos, setTempos] = useState(lerTempos);
  const [sessao, setSessao] = useState(undefined);

  useEffect(() => {
    if (!configurado) return setSessao(null);
    supabase.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const mudar = (campo, valor) => {
    const novo = { ...lerTempos(), [campo]: valor };
    localStorage.setItem(CHAVE_CONFIG_POMODORO, JSON.stringify(novo));
    setTempos(novo);
  };

  const email = sessao?.user?.email;

  return (
    <>
      <Cabecalho titulo="Foco" descricao="Estudos e Pomodoro, com a mesma conta do FocoAprova." />
      <Grupo titulo="Conta">
        <Linha
          icone={IconeConta}
          titulo={email ?? (sessao === undefined ? 'Carregando…' : 'Nenhuma conta conectada')}
          descricao={email ? 'Conectada ao FocoAprova' : configurado ? 'Entre pelo painel Foco da pílula.' : 'O Supabase não está configurado no .env.'}
        >
          {email ? (
            <Botao onClick={() => supabase.auth.signOut()}>Sair</Botao>
          ) : (
            <Botao onClick={() => window.nexo?.janela?.abrir('foco')}>Abrir o Foco</Botao>
          )}
        </Linha>
      </Grupo>

      <Grupo titulo="Pomodoro">
        <Linha icone={IconeRelogio} titulo="Foco" descricao="Duração de cada bloco de estudo.">
          <Numero valor={tempos.focoMin} min={1} max={240} sufixo="min" rotulo="minutos de foco" aoMudar={(v) => mudar('focoMin', v)} />
        </Linha>
        <Linha icone={IconeRelogio} titulo="Pausa curta">
          <Numero valor={tempos.pausaMin} min={1} max={120} sufixo="min" rotulo="minutos de pausa curta" aoMudar={(v) => mudar('pausaMin', v)} />
        </Linha>
        <Linha icone={IconeRelogio} titulo="Pausa longa">
          <Numero
            valor={tempos.pausaLongaMin}
            min={1}
            max={180}
            sufixo="min"
            rotulo="minutos de pausa longa"
            aoMudar={(v) => mudar('pausaLongaMin', v)}
          />
        </Linha>
        <Linha icone={IconeRelogio} titulo="Blocos até a pausa longa">
          <Numero valor={tempos.ciclosParaLonga} min={2} max={12} rotulo="blocos até a pausa longa" aoMudar={(v) => mudar('ciclosParaLonga', v)} />
        </Linha>
        <Linha icone={IconeRelogio} titulo="Avançar sozinho" descricao="Ao terminar um bloco, já começa o próximo (até a pausa longa).">
          <Interruptor ligado={tempos.avancoAutomatico} rotulo="Avançar sozinho" aoMudar={(v) => mudar('avancoAutomatico', v)} />
        </Linha>
      </Grupo>

      <Grupo titulo="Notificações">
        <Linha icone={IconeSino} titulo="Avisar ao fim de cada bloco" descricao="Notificação do Windows quando o foco ou a pausa terminam.">
          <Interruptor
            ligado={prefs.notificacoesFoco}
            rotulo="Notificações do Pomodoro"
            aoMudar={(v) => definirPreferencia('notificacoesFoco', v)}
          />
        </Linha>
      </Grupo>
    </>
  );
}
