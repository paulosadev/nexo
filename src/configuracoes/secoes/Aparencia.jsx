import { IconeCasa, IconeFoco, IconeMusica, IconeSistema } from '../../core/icones';
import { definirPreferencia, usePreferencias } from '../../core/usePreferencias';
import { Cabecalho, Escolha, Grupo, Linha } from '../controles';
import { IconeDescer, IconeOrdem, IconePilula, IconeSubir } from '../icones';

const ABAS = {
  foco: { nome: 'Foco', Icone: IconeFoco },
  casa: { nome: 'Casa', Icone: IconeCasa },
  musica: { nome: 'Música', Icone: IconeMusica },
  sistema: { nome: 'Sistema', Icone: IconeSistema },
};

const NA_PILULA = [
  { valor: 'ambos', rotulo: 'Timer e música' },
  { valor: 'timer', rotulo: 'Só o timer do Pomodoro' },
  { valor: 'musica', rotulo: 'Só a música' },
  { valor: 'nada', rotulo: 'Nada (só a marca)' },
];

export default function Aparencia() {
  const prefs = usePreferencias();
  const ordem = prefs.ordemAbas;

  const mover = (i, delta) => {
    const nova = [...ordem];
    const j = i + delta;
    [nova[i], nova[j]] = [nova[j], nova[i]];
    definirPreferencia('ordemAbas', nova);
  };

  return (
    <>
      <Cabecalho titulo="Aparência" />
      <Grupo>
        <Linha icone={IconePilula} titulo="Na pílula fechada" descricao="O que aparece ao lado da marca quando a pílula está recolhida.">
          <Escolha
            valor={prefs.pilulaMostra}
            opcoes={NA_PILULA}
            rotulo="O que mostrar na pílula fechada"
            aoMudar={(v) => definirPreferencia('pilulaMostra', v)}
          />
        </Linha>
      </Grupo>

      <Grupo titulo="Ordem das abas">
        <Linha icone={IconeOrdem} titulo="Abas do painel" descricao="A primeira é a que abre por padrão." classe="cfg-linha-lista">
          <ol className="cfg-ordem">
            {ordem.map((id, i) => {
              const { nome, Icone } = ABAS[id];
              return (
                <li key={id}>
                  <span className="cfg-ordem-numero">{i + 1}</span>
                  <Icone tamanho={16} />
                  <span className="cfg-ordem-nome">{nome}</span>
                  <button className="cfg-icone-botao" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir ${nome}`}>
                    <IconeSubir tamanho={15} />
                  </button>
                  <button
                    className="cfg-icone-botao"
                    onClick={() => mover(i, 1)}
                    disabled={i === ordem.length - 1}
                    aria-label={`Descer ${nome}`}
                  >
                    <IconeDescer tamanho={15} />
                  </button>
                </li>
              );
            })}
          </ol>
        </Linha>
      </Grupo>
    </>
  );
}
