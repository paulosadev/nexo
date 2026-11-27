import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IconeEngrenagem, IconeMicrofone, IconeMicrofoneMudo, IconeSeta, LogoNexo } from './icones';
import IndicadorVoz, { vozNaPilula } from './IndicadorVoz';

const api = () => window.nexo?.janela;
const DURACAO_TROCA_MS = 260;

// informa ao processo principal onde está a pílula (ele usa isso pra deixar o
// clique passar em todo o resto da janela transparente quando ela está fechada)
// e devolve a largura dela (o recorte do notch fechado acompanha essa largura)
function useAreaDaPilula(ref) {
  const [largura, setLargura] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const informar = () => {
      const r = el.getBoundingClientRect();
      setLargura(Math.ceil(r.width));
      api()?.areaBarra({ x: r.x, y: r.y, width: r.width, height: r.height });
    };
    const observador = new ResizeObserver(informar);
    observador.observe(el);
    informar();
    return () => observador.disconnect();
  }, [ref]);
  return largura;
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

// Troca de painel com direção: o antigo sai para um lado e o novo entra pelo
// lado da aba escolhida. Cada módulo mantém a mesma key (sem remontar).
function usePaineis(modulos, expandida, modulo) {
  const [estado, setEstado] = useState({ atual: modulo, saindo: null, direcao: 0 });
  const estavaAberto = useRef(expandida);
  useEffect(() => {
    const jaAberto = estavaAberto.current;
    estavaAberto.current = expandida;
    if (!expandida || modulo === estado.atual) return undefined;
    // abrindo direto em outro módulo: só troca, sem deslizar (a abertura já anima)
    if (!jaAberto) {
      setEstado({ atual: modulo, saindo: null, direcao: 0 });
      return undefined;
    }
    const de = modulos.findIndex((m) => m.id === estado.atual);
    const para = modulos.findIndex((m) => m.id === modulo);
    setEstado({ atual: modulo, saindo: estado.atual, direcao: Math.sign(para - de) || 1 });
    const id = setTimeout(() => setEstado((e) => ({ ...e, saindo: null })), DURACAO_TROCA_MS);
    return () => clearTimeout(id);
  }, [expandida, modulo]); // eslint-disable-line react-hooks/exhaustive-deps
  return estado;
}

// O "notch": uma peça só, colada no topo da tela. Ele tem SEMPRE o tamanho do
// painel aberto; o que se vê é recortado por clip-path (pílula fechada ↔ painel).
// Abrir e fechar anima só o recorte, opacidade e transform: nada de layout, então
// o conteúdo não treme. Duas camadas: o conteúdo da pílula e o do painel.
export default function Notch({ modulos, estados, janela, voz }) {
  const { expandida, modulo } = janela;
  const refPilula = useRef(null);
  const larguraPilula = useAreaDaPilula(refPilula);
  const paineis = usePaineis(modulos, expandida, modulo);

  // indicadores da pílula fechada (timer, música...). Com mais de um, ficam lado
  // a lado com um divisor fino e os que têm versão compacta usam essa versão.
  const indicadores = modulos.filter((m) => m.Indicador && (m.indicadorAtivo ? m.indicadorAtivo(estados[m.id]) : true));
  // a voz (ouvindo, entendendo, texto, erro) tem prioridade: os outros somem enquanto ela fala
  const infoVoz = vozNaPilula(voz);
  const vozEmFoco = infoVoz && !infoVoz.discreto;
  const compacto = indicadores.length > 1 || !!infoVoz;
  const indiceAtivo = Math.max(0, modulos.findIndex((m) => m.id === modulo));

  const menu = (e) => {
    e?.preventDefault();
    api()?.menu();
  };

  const visiveis = [paineis.saindo, paineis.atual].filter(Boolean);

  return (
    // aberto, a janela inteira recebe cliques: clicar na área transparente recolhe
    <div
      className="tela"
      onMouseDown={(e) => {
        if (expandida && e.target === e.currentTarget) api()?.recolher();
      }}
    >
      <div className="notch-sombra" style={{ '--pw': `${larguraPilula}px` }}>
        <span className="ombro ombro-esq" aria-hidden="true" />
        <span className="ombro ombro-dir" aria-hidden="true" />

        <div className={expandida ? 'notch aberto' : 'notch'} onContextMenu={menu}>
          {/* camada da pílula fechada */}
          <div className="camada-fechada" aria-hidden={expandida} inert={expandida}>
            <div ref={refPilula} className="pilula">
              <button
                className="marca"
                {...acionar(() => api()?.abrir())}
                title="Abrir o Nexo (Ctrl+Shift+Espaço) · botão direito: menu"
              >
                <LogoNexo />
                <span className="marca-nome">Nexo</span>
                <span className="indicadores">
                  {infoVoz && <IndicadorVoz info={infoVoz} />}
                  {!vozEmFoco && indicadores.map((m, i) => (
                    <Fragment key={m.id}>
                      {(i > 0 || infoVoz) && <span className="indicador-divisor" />}
                      <m.Indicador estado={estados[m.id]} compacto={compacto} />
                    </Fragment>
                  ))}
                </span>
                <IconeSeta tamanho={10} className="seta-abrir" />
              </button>
              {modulos.map((m) => m.Progresso && <m.Progresso key={m.id} estado={estados[m.id]} />)}
            </div>
          </div>

          {/* camada do painel aberto */}
          <div className="camada-aberta" aria-hidden={!expandida} inert={!expandida}>
            <div className="barra">
              <button className="marca" {...acionar(() => api()?.recolher())} title="Recolher (Esc)" aria-expanded={expandida}>
                <LogoNexo />
                <span className="marca-nome">Nexo</span>
              </button>

              {/* com o painel aberto, a voz aparece por cima das abas */}
              {vozEmFoco && (
                <div className="voz-aberta" key={voz.fase?.tipo}>
                  <IndicadorVoz info={infoVoz} />
                </div>
              )}
              <nav
                className={vozEmFoco ? 'seletor escondido' : 'seletor'}
                aria-label="Módulos"
                style={{ '--n': modulos.length, '--i': indiceAtivo }}
              >
                <span className="seletor-indicador" aria-hidden="true" />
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

              <span className="barra-acoes">
              <button
                className={`botao-menu botao-voz${voz?.servidor?.mudo ? ' mudo' : ''}${voz?.servidor?.estado === 'indisponivel' ? ' indisponivel' : ''}`}
                onClick={voz?.alternarMudo}
                aria-pressed={!!voz?.servidor?.mudo}
                aria-label={voz?.servidor?.mudo ? 'Ligar o microfone' : 'Silenciar o microfone'}
                title={
                  voz?.servidor?.estado === 'indisponivel'
                    ? 'Microfone indisponível'
                    : voz?.servidor?.mudo
                      ? 'Microfone mudo (clique para ligar)'
                      : 'Ouvindo "Oi, Nexo" (clique para silenciar)'
                }
              >
                {voz?.servidor?.mudo || voz?.servidor?.estado === 'indisponivel' ? <IconeMicrofoneMudo tamanho={16} /> : <IconeMicrofone tamanho={16} />}
              </button>
              <button
                className="botao-menu"
                onClick={() => window.nexo?.app?.configuracoes()}
                aria-label="Configurações"
                title="Configurações (Ctrl+Shift+,)"
              >
                <IconeEngrenagem tamanho={16} />
              </button>
              </span>
            </div>

            <div className="notch-painel">
              {visiveis.map((id) => {
                const m = modulos.find((x) => x.id === id) ?? modulos[0];
                const saindo = id === paineis.saindo;
                const classe = paineis.direcao
                  ? `painel-camada ${saindo ? 'saindo' : 'entrando'}`
                  : 'painel-camada';
                return (
                  <div key={m.id} className={classe} style={{ '--d': paineis.direcao }} inert={saindo}>
                    <m.Painel estado={estados[m.id]} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
