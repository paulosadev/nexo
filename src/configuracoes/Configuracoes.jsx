import { useEffect, useState } from 'react';
import { IconeCasa, IconeEngrenagem, IconeFoco, IconeMusica, IconeSistema, IconeTarefa, LogoNexo } from '../core/icones';
import { IconeAparencia, IconeAssistente, IconeSobre } from './icones';
import Geral from './secoes/Geral';
import Aparencia from './secoes/Aparencia';
import Foco from './secoes/Foco';
import Casa from './secoes/Casa';
import Musica from './secoes/Musica';
import Sistema from './secoes/Sistema';
import Assistente from './secoes/Assistente';
import Todoist from './secoes/Todoist';
import Sobre from './secoes/Sobre';

const SECOES = [
  { id: 'geral', nome: 'Geral', Icone: IconeEngrenagem, Componente: Geral },
  { id: 'aparencia', nome: 'Aparência', Icone: IconeAparencia, Componente: Aparencia },
  { id: 'foco', nome: 'Foco', Icone: IconeFoco, Componente: Foco },
  { id: 'casa', nome: 'Casa', Icone: IconeCasa, Componente: Casa },
  { id: 'musica', nome: 'Música', Icone: IconeMusica, Componente: Musica },
  { id: 'sistema', nome: 'Sistema', Icone: IconeSistema, Componente: Sistema },
  { id: 'assistente', nome: 'Assistente', Icone: IconeAssistente, Componente: Assistente },
  { id: 'todoist', nome: 'Todoist', Icone: IconeTarefa, Componente: Todoist },
  { id: 'sobre', nome: 'Sobre', Icone: IconeSobre, Componente: Sobre },
];

const inicial = () => {
  const pedida = new URLSearchParams(location.search).get('secao');
  return SECOES.some((s) => s.id === pedida) ? pedida : 'geral';
};

// Janela nativa (Mica + barra de título própria; os botões minimizar/maximizar/
// fechar são os do Windows, via titleBarOverlay). Lateral à esquerda, conteúdo à direita.
export default function Configuracoes() {
  const [secao, setSecao] = useState(inicial);
  useEffect(() => window.nexo?.config?.aoMudarSecao?.((s) => SECOES.some((x) => x.id === s) && setSecao(s)), []);
  const atual = SECOES.find((s) => s.id === secao);

  return (
    <div className="cfg">
      <div className="cfg-titulo">
        <LogoNexo tamanho={14} />
        <span>Configurações do Nexo</span>
      </div>

      <nav className="cfg-lateral" aria-label="Seções">
        {SECOES.map(({ id, nome, Icone }) => (
          <button
            key={id}
            className={id === secao ? 'cfg-nav ativo' : 'cfg-nav'}
            aria-current={id === secao ? 'page' : undefined}
            onClick={() => setSecao(id)}
          >
            <Icone tamanho={17} />
            {nome}
          </button>
        ))}
      </nav>

      <main className="cfg-conteudo" key={secao}>
        <atual.Componente irPara={setSecao} />
      </main>
    </div>
  );
}
