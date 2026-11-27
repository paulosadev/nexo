import { Cabecalho } from '../controles';
import { IconeAssistente } from '../icones';

// Preenchida na etapa (b): microfone, sensibilidade da palavra de ativação, voz e mudo.
export default function Assistente() {
  return (
    <>
      <Cabecalho titulo="Assistente" descricao="Comandos de voz com “Oi, Nexo”." />
      <div className="cfg-em-breve">
        <span className="cfg-em-breve-icone">
          <IconeAssistente tamanho={30} />
        </span>
        <strong>Disponível em breve</strong>
        <p>Aqui vão ficar o microfone, a sensibilidade da palavra de ativação, a voz das respostas e o modo mudo.</p>
      </div>
    </>
  );
}
