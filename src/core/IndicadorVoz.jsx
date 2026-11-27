import { IconeMicrofone, IconeMicrofoneMudo, LogoNexo } from './icones';

// O que a voz mostra na pílula fechada. Enquanto ouve o pedido, transcreve ou
// mostra o texto, tem prioridade sobre o timer e a música.
export function vozNaPilula(voz) {
  const f = voz?.fase?.tipo;
  const e = voz?.servidor?.estado;
  if (f === 'ativado' && e === 'gravando') return { classe: 'gravando', texto: voz.fase.continuacao ? 'Pode falar…' : 'Ouvindo…', icone: 'mic' };
  if (f === 'ativado' || f === 'transcrevendo') return { classe: 'pensando', texto: 'Entendendo…', icone: 'mic' };
  if (f === 'pensando') return { classe: 'pensando', texto: `“${voz.fase.texto}”`, icone: 'mic' };
  if (f === 'falando' || f === 'falou') return { classe: f === 'falando' ? 'falando' : 'texto', texto: voz.fase.texto, icone: 'fala' };
  if (f === 'erro') return { classe: 'erro', texto: voz.fase.mensagem, icone: 'mic' };
  if (f === 'nada') return { classe: 'neutro', texto: voz.fase.mensagem, icone: 'mic' };
  if (e === 'indisponivel') return { classe: 'erro', texto: 'Microfone indisponível', icone: 'mudo', discreto: true };
  if (e === 'erro') return { classe: 'erro', texto: 'Voz com erro', icone: 'mudo', discreto: true };
  if (e === 'mudo') return { classe: 'mudo', texto: null, icone: 'mudo', discreto: true };
  return null;
}

export default function IndicadorVoz({ info }) {
  const Icone = info.icone === 'mudo' ? IconeMicrofoneMudo : info.icone === 'fala' ? LogoNexo : IconeMicrofone;
  return (
    <span className={`indicador-voz voz-${info.classe}`} role="status" aria-live="polite">
      <span className="voz-icone" aria-hidden="true">
        <Icone tamanho={12} strokeWidth="2.2" />
      </span>
      {(info.classe === 'gravando' || info.classe === 'falando') && (
        <span className="voz-ondas" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
      {info.texto && <span className="voz-texto">{info.texto}</span>}
    </span>
  );
}
