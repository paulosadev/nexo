import { useEffect, useRef, useState } from 'react';

// Controles no padrão do Windows 11 (WinUI), com a identidade azul do Nexo.

// título da seção ("Geral", "Aparência"...) com descrição opcional
export function Cabecalho({ titulo, descricao }) {
  return (
    <header className="cfg-cabecalho">
      <h1>{titulo}</h1>
      {descricao && <p>{descricao}</p>}
    </header>
  );
}

export function Grupo({ titulo, children }) {
  return (
    <section className="cfg-grupo">
      {titulo && <h2>{titulo}</h2>}
      <div className="cfg-cartoes">{children}</div>
    </section>
  );
}

// uma linha de configuração: ícone, título/descrição à esquerda e o controle à direita
export function Linha({ icone: Icone, titulo, descricao, children, classe = '' }) {
  return (
    <div className={`cfg-linha ${classe}`}>
      {Icone && (
        <span className="cfg-linha-icone" aria-hidden="true">
          <Icone tamanho={18} />
        </span>
      )}
      <div className="cfg-linha-texto">
        <strong>{titulo}</strong>
        {descricao && <span>{descricao}</span>}
      </div>
      <div className="cfg-linha-controle">{children}</div>
    </div>
  );
}

// interruptor (ToggleSwitch): "Ativado/Desativado" ao lado, como no Windows
export function Interruptor({ ligado, aoMudar, desabilitado, rotulo }) {
  return (
    <label className={desabilitado ? 'cfg-interruptor desabilitado' : 'cfg-interruptor'}>
      <span className="cfg-interruptor-texto">{ligado ? 'Ativado' : 'Desativado'}</span>
      <input
        type="checkbox"
        role="switch"
        checked={!!ligado}
        disabled={desabilitado}
        aria-label={rotulo}
        onChange={(e) => aoMudar(e.target.checked)}
      />
      <span className="cfg-interruptor-trilho" aria-hidden="true">
        <span className="cfg-interruptor-bolinha" />
      </span>
    </label>
  );
}

// ComboBox: select nativo com aparência do Windows 11
export function Escolha({ valor, opcoes, aoMudar, rotulo, desabilitado }) {
  return (
    <span className="cfg-escolha">
      <select value={valor} onChange={(e) => aoMudar(e.target.value)} aria-label={rotulo} disabled={desabilitado}>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </span>
  );
}

// NumberBox com − e +; salva ao sair do campo ou ao clicar nos botões
export function Numero({ valor, min, max, sufixo, aoMudar, rotulo }) {
  const [texto, setTexto] = useState(String(valor));
  useEffect(() => setTexto(String(valor)), [valor]);
  const aplicar = (n) => {
    const v = Math.min(max, Math.max(min, Math.round(Number(n) || min)));
    setTexto(String(v));
    if (v !== valor) aoMudar(v);
  };
  return (
    <span className="cfg-numero">
      <button type="button" onClick={() => aplicar(valor - 1)} disabled={valor <= min} aria-label={`Diminuir ${rotulo}`}>
        −
      </button>
      <input
        inputMode="numeric"
        value={texto}
        aria-label={rotulo}
        onChange={(e) => setTexto(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onBlur={() => aplicar(texto)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      {sufixo && <span className="cfg-numero-sufixo">{sufixo}</span>}
      <button type="button" onClick={() => aplicar(valor + 1)} disabled={valor >= max} aria-label={`Aumentar ${rotulo}`}>
        +
      </button>
    </span>
  );
}

export function Botao({ children, primario, perigo, ...resto }) {
  const classe = ['cfg-botao', primario ? 'primario' : '', perigo ? 'perigo' : ''].filter(Boolean).join(' ');
  return (
    <button type="button" className={classe} {...resto}>
      {children}
    </button>
  );
}

// Campo de texto que salva ao sair (Enter também). Esc desfaz.
export function Texto({ valor, aoSalvar, placeholder, rotulo, largura, monoespacado, maxLength = 200 }) {
  const [texto, setTexto] = useState(valor ?? '');
  useEffect(() => setTexto(valor ?? ''), [valor]);
  return (
    <input
      className={monoespacado ? 'cfg-texto mono' : 'cfg-texto'}
      style={largura ? { width: largura } : undefined}
      value={texto}
      placeholder={placeholder}
      aria-label={rotulo}
      maxLength={maxLength}
      spellCheck={false}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => texto !== (valor ?? '') && aoSalvar(texto.trim())}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setTexto(valor ?? '');
      }}
    />
  );
}

// ---------------------------------------------------------------- atalho
const TECLAS = {
  Space: 'Space',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Insert: 'Insert',
  Delete: 'Delete',
};

// KeyboardEvent -> acelerador do Electron (null enquanto só há modificadores)
function acelerador(e) {
  let tecla = null;
  if (/^Key[A-Z]$/.test(e.code)) tecla = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) tecla = e.code.slice(5);
  else if (/^F([1-9]|1\d|2[0-4])$/.test(e.code)) tecla = e.code;
  else tecla = TECLAS[e.code] ?? null;
  if (!tecla) return null;
  const mods = [];
  if (e.ctrlKey) mods.push('CommandOrControl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  return mods.length ? [...mods, tecla].join('+') : null;
}

export const atalhoLegivel = (a) =>
  String(a ?? '')
    .replace('CommandOrControl', 'Ctrl')
    .replace('Super', 'Win')
    .replace('Space', 'Espaço')
    .split('+');

// mostra a combinação como "teclas" e grava uma nova ao clicar em "Gravar"
export function GravadorAtalho({ valor, aoMudar }) {
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!gravando) return undefined;
    const aoTeclar = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return setGravando(false);
      const a = acelerador(e);
      if (!a) return;
      setGravando(false);
      const r = await aoMudar(a);
      setErro(r?.ok === false ? r.erro : null);
    };
    window.addEventListener('keydown', aoTeclar, true);
    return () => window.removeEventListener('keydown', aoTeclar, true);
  }, [gravando, aoMudar]);

  return (
    <span className="cfg-atalho">
      {erro && <span className="cfg-erro">{erro}</span>}
      <span className={gravando ? 'cfg-teclas gravando' : 'cfg-teclas'} aria-live="polite">
        {gravando ? (
          <em>Pressione a combinação… (Esc cancela)</em>
        ) : (
          atalhoLegivel(valor).map((t) => <kbd key={t}>{t}</kbd>)
        )}
      </span>
      <Botao ref={ref} onClick={() => setGravando((g) => !g)}>
        {gravando ? 'Cancelar' : 'Gravar'}
      </Botao>
    </span>
  );
}

// ---------------------------------------------------------------- diálogo (ContentDialog)
// Toda exclusão passa por aqui antes de executar.
export function Dialogo({ aberto, titulo, texto, confirmar = 'Excluir', aoConfirmar, aoCancelar }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog ref={ref} className="cfg-dialogo" onCancel={aoCancelar} onClose={aoCancelar}>
      <div className="cfg-dialogo-corpo">
        <h3>{titulo}</h3>
        <p>{texto}</p>
      </div>
      <footer>
        <Botao primario perigo onClick={aoConfirmar} autoFocus>
          {confirmar}
        </Botao>
        <Botao onClick={aoCancelar}>Cancelar</Botao>
      </footer>
    </dialog>
  );
}

// Slider (WinUI): trilho fino, parte cheia em azul; salva ao soltar
export function Deslizante({ valor, min = 0, max = 100, aoMudar, rotulo, rotulosPontas }) {
  const [local, setLocal] = useState(valor ?? min);
  useEffect(() => setLocal(valor ?? min), [valor, min]);
  const pct = ((local - min) / (max - min)) * 100;
  return (
    <span className="cfg-deslizante">
      {rotulosPontas && <small>{rotulosPontas[0]}</small>}
      <input
        type="range"
        min={min}
        max={max}
        value={local}
        aria-label={rotulo}
        style={{ '--pct': `${pct}%` }}
        onChange={(e) => setLocal(Number(e.target.value))}
        onPointerUp={() => local !== valor && aoMudar(local)}
        onKeyUp={() => local !== valor && aoMudar(local)}
      />
      {rotulosPontas && <small>{rotulosPontas[1]}</small>}
      <output>{local}</output>
    </span>
  );
}
