import { Fragment, useEffect, useRef, useState } from 'react';
import { IconeMenu, IconeSeta, LogoNexo } from './icones';

const api = () => window.nexo?.janela;

// informa ao processo principal onde está a pílula (ele usa isso pra deixar o
// clique passar em todo o resto da janela transparente quando ela está fechada)
function useAreaDaBarra(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const informar = () => {
      const r = el.getBoundingClientRect();
      api()?.areaBarra({ x: r.x, y: r.y, width: r.width, height: r.height });
    };
    const observador = new ResizeObserver(informar);
    observador.observe(el);
    el.addEventListener('transitionend', informar);
    informar();
    return () => {
      observador.disconnect();
      el.removeEventListener('transitionend', informar);
    };
  }, [ref]);
}

// Aciona no mousedown: ao sair do modo "clique atravessa", o Windows reenvia o
// botão solto e geraria um segundo click que fecharia o painel na hora.
// O click fica só para o teclado (Enter/Espaço chegam com detail 0).
function acionar(fn) {
  return {
    onMouseDown: (e) => e.button === 0 && fn(),
    onClick: (e) => e.detail === 0 && fn(),
  };
}

// O "notch": uma peça só, colada no topo da tela, topo reto e cantos de baixo
// arredondados. Fechado, é uma pílula pequena com a marca (e o timer, se
// rodando); aberto, a mesma peça cresce para baixo com o painel do módulo.
export default function Notch({ modulos, estados, janela }) {
  const { expandida, modulo } = janela;

  // ao fechar, o painel continua renderizado durante a animação de recolher
  const [exibido, setExibido] = useState(modulo);
  useEffect(() => {
    if (expandida) setExibido(modulo);
  }, [expandida, modulo]);

  const refNotch = useRef(null);
  useAreaDaBarra(refNotch);

  const ativo = modulos.find((m) => m.id === exibido) ?? modulos[0];
  const Painel = ativo.Painel;

  // indicadores da pílula fechada (timer, música...). Com mais de um, ficam lado
  // a lado com um divisor fino e os que têm versão compacta usam essa versão.
  const indicadores = modulos.filter(
    (m) => m.Indicador && (m.indicadorAtivo ? m.indicadorAtivo(estados[m.id]) : true),
  );
  const compacto = indicadores.length > 1;

  const menu = (e) => {
    e?.preventDefault();
    api()?.menu();
  };

  return (
    // aberto, a janela inteira recebe cliques: clicar na área transparente recolhe
    <div
      className="tela"
      onMouseDown={(e) => {
        if (expandida && e.target === e.currentTarget) api()?.recolher();
      }}
    >
      <div ref={refNotch} className={expandida ? 'notch aberto' : 'notch'} onContextMenu={menu}>
        <div className="barra">
          <button
            className="marca"
            {...acionar(() => (expandida ? api()?.recolher() : api()?.abrir()))}
            title={expandida ? 'Recolher (Esc)' : 'Abrir o Nexo (Ctrl+Shift+Espaço) · botão direito: menu'}
            aria-expanded={expandida}
          >
            <LogoNexo />
            <span className="marca-nome">Nexo</span>
            {/* timer e outros indicadores dos módulos, só com a pílula fechada */}
            <span className="indicadores" aria-hidden={expandida}>
              {indicadores.map((m, i) => (
                <Fragment key={m.id}>
                  {i > 0 && <span className="indicador-divisor" />}
                  <m.Indicador estado={estados[m.id]} compacto={compacto} />
                </Fragment>
              ))}
            </span>
            <IconeSeta tamanho={10} className="seta-abrir" />
          </button>

          <nav className="seletor" aria-label="Módulos" aria-hidden={!expandida} inert={!expandida}>
            {modulos.map((m) => {
              const selecionado = m.id === modulo;
              return (
                <button
                  key={m.id}
                  className={selecionado ? 'seletor-item ativo' : 'seletor-item'}
                  {...acionar(() => api()?.alternar(m.id))}
                  aria-pressed={selecionado}
                >
                  <m.Icone tamanho={14} />
                  {m.nome}
                </button>
              );
            })}
          </nav>

          <button
            className="botao-menu"
            onClick={menu}
            aria-label="Menu do Nexo"
            title="Menu"
            aria-hidden={!expandida}
            inert={!expandida}
          >
            <IconeMenu tamanho={16} />
          </button>
        </div>

        <div className="notch-painel" aria-hidden={!expandida} inert={!expandida}>
          <Painel estado={estados[ativo.id]} />
        </div>

        {modulos.map((m) => m.Progresso && <m.Progresso key={m.id} estado={estados[m.id]} />)}
      </div>
    </div>
  );
}
