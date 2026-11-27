// Ícone original de um site/programa (data URL vinda do processo principal) ou,
// sem ícone, a inicial num círculo com a cor do site/app.
export default function IconeAtalho({ nome, icone, tamanho = 26 }) {
  const estilo = { width: tamanho, height: tamanho };
  if (icone?.img) {
    return <img className="icone-atalho" src={icone.img} alt="" draggable="false" style={estilo} />;
  }
  const inicial = (nome ?? '?').trim().charAt(0).toLocaleUpperCase('pt-BR');
  return (
    <span
      className="icone-atalho letra"
      aria-hidden="true"
      style={{ ...estilo, background: icone?.cor ?? '#2a3a4a', fontSize: Math.round(tamanho * 0.5) }}
    >
      {inicial}
    </span>
  );
}
