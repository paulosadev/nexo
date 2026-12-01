import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IconeEngrenagem, IconeMicrofone, IconeMicrofoneMudo, LogoNexo } from './icones';
import IndicadorVoz, { vozNaPilula } from './IndicadorVoz';
import { useAviso } from './avisos';
import { useRelogio } from './useRelogio';

const api = () => window.nexo?.janela;
const DURACAO_TROCA_MS = 260;
const DESTAQUE_MS = 4000; // quanto tempo o nome da música nova fica no centro
const ESPIAR_MS = 320; // mouse parado sobre a ilha por esse tempo: ela cresce e mostra controles

const dataCurta = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' });

// informa ao processo principal onde estão a ilha e a bolha (ele usa isso pra
// deixar o clique passar em todo o resto da janela transparente quando fechada)
// e devolve a largura da ilha (o recorte do notch fechado acompanha essa largura)
function useAreaDaPilula(ref, refBolha, temBolha) {
  const [largura, setLargura] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const informar = () => {
      const r = el.getBoundingClientRect();
      setLargura(Math.ceil(r.width));
      const b = refBolha.current?.getBoundingClientRect();
      const direita = b && b.width ? Math.max(r.right, b.right) : r.right;
      api()?.areaBarra({ x: r.x, y: r.y, width: direita - r.x, height: Math.max(r.height, b?.height ?? 0) });
    };
    const observador = new ResizeObserver(informar);
    observador.observe(el);
    if (refBolha.current) observador.observe(refBolha.current);
    informar();
    return () => observador.disconnect();
  }, [ref, refBolha, temBolha]);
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

// Zonas da ilha (pílula fechada): cada uma vem do primeiro módulo ativo que a
// oferece; sem nenhum, fica o padrão (logo | hora | microfone).
function zonasDaIlha(ativos) {
  const primeira = (zona) => ativos.find((m) => m.ilha[zona]);
  return { esquerda: primeira('esquerda'), centro: primeira('centro'), direita: primeira('direita'), destaque: primeira('destaque') };
}

// o "destaque" (ex.: nome da música) aparece por DESTAQUE_MS quando a chave muda
function useDestaque(modulo, estado) {
  const chave = modulo?.ilha.chaveDestaque?.(estado) ?? null;
  const [visivel, setVisivel] = useState(false);
  const anterior = useRef(chave);
  useEffect(() => {
    if (!chave || chave === anterior.current) {
      anterior.current = chave;
      return undefined;
    }
    anterior.current = chave;
    setVisivel(true);
    const id = setTimeout(() => setVisivel(false), DESTAQUE_MS);
    return () => clearTimeout(id);
  }, [chave]);
  return visivel;
}

// mouse parado sobre a ilha por ESPIAR_MS: o estágio "espiar" (controles rápidos)
function useEspiar() {
  const [sobre, setSobre] = useState(false);
  const [espiando, setEspiando] = useState(false);
  const timer = useRef(0);
  const entrar = () => {
    setSobre(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setEspiando(true), ESPIAR_MS);
  };
  const sair = () => {
    setSobre(false);
    clearTimeout(timer.current);
    setEspiando(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return { sobre, espiando, entrar, sair };
}

// O "notch": uma peça só, colada no topo da tela. Ele tem SEMPRE o tamanho do
// painel aberto; o que se vê é recortado por clip-path (pílula fechada ↔ painel).
// Abrir e fechar anima só o recorte, opacidade e transform: nada de layout, então
// o conteúdo não treme. Duas camadas: o conteúdo da pílula e o do painel.
export default function Notch({ modulos, estados, janela, voz }) {
  const { expandida, modulo } = janela;
  const refPilula = useRef(null);
  const refBolha = useRef(null);
  const paineis = usePaineis(modulos, expandida, modulo);

  // ilha: o que cada módulo ativo oferece para a esquerda, o centro e a direita.
  // Com duas atividades (música + Pomodoro), a que tem `bolha` vai para a bolha
  // ao lado ("split", como no iPhone) e a ilha fica com a outra.
  const ativos = modulos.filter((m) => m.ilha && (m.indicadorAtivo ? m.indicadorAtivo(estados[m.id]) : true));
  const modBolha = ativos.length > 1 ? ativos.find((m) => m.ilha.bolha) : null;
  const naIlha = modBolha ? ativos.filter((m) => m !== modBolha) : ativos;
  const zonas = zonasDaIlha(naIlha);
  const modEspiar = naIlha.find((m) => m.ilha.espiar);
  const modPadrao = modulos.find((m) => m.ilha?.espiarPadrao); // espiar sem nada tocando (Início)
  const modCor = naIlha.find((m) => m.ilha.cor?.(estados[m.id]));
  const cor = modCor?.ilha.cor(estados[modCor.id]);
  const larguraPilula = useAreaDaPilula(refPilula, refBolha, !!modBolha && !expandida);
  const hora = useRelogio();
  const { sobre, espiando, entrar, sair } = useEspiar();
  const aviso = useAviso();
  const destaqueNovo = useDestaque(zonas.destaque, zonas.destaque && estados[zonas.destaque.id]);
  // a voz (ouvindo, entendendo, texto, erro) tem prioridade no centro
  const infoVoz = vozNaPilula(voz);
  const vozEmFoco = infoVoz && !infoVoz.discreto;
  const mudo = !!voz?.servidor?.mudo;
  const micIndisponivel = voz?.servidor?.estado === 'indisponivel' || voz?.servidor?.estado === 'erro';
  const indiceAtivo = Math.max(0, modulos.findIndex((m) => m.id === modulo));

  const menu = (e) => {
    e?.preventDefault();
    api()?.menu();
  };

  const visiveis = [paineis.saindo, paineis.atual].filter(Boolean);

  // roda do mouse na barra: próxima/anterior aba (uma por gesto)
  const ultimaRoda = useRef(0);
  const trocarPelaRoda = (e) => {
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(delta) < 8 || e.timeStamp - ultimaRoda.current < 380) return;
    ultimaRoda.current = e.timeStamp;
    const proximo = modulos[indiceAtivo + Math.sign(delta)];
    if (proximo) api()?.alternar(proximo.id);
  };

  return (
    // aberto, a janela inteira recebe cliques: clicar na área transparente recolhe
    <div
      className="tela"
      onMouseDown={(e) => {
        if (expandida && e.target === e.currentTarget) api()?.recolher();
      }}
    >
      <div
        className={`notch-sombra${cor ? ' com-cor' : ''}${espiando && !vozEmFoco && !aviso ? ' espiando' : ''}`}
        style={{ '--pw': `${larguraPilula}px`, ...(cor ? { '--cor-ilha': cor.join(' ') } : {}) }}
      >
        <span className="ombro ombro-esq" aria-hidden="true" />
        <span className="ombro ombro-dir" aria-hidden="true" />

        {/* split: a segunda atividade numa bolha ao lado da ilha (clique abre o módulo) */}
        <button
          ref={refBolha}
          className={modBolha && !expandida ? 'ilha-bolha visivel' : 'ilha-bolha'}
          aria-hidden={!modBolha || expandida}
          tabIndex={modBolha && !expandida ? 0 : -1}
          title={modBolha?.nome}
          {...acionar(() => modBolha && api()?.alternar(modBolha.id))}
        >
          {modBolha && <modBolha.ilha.bolha estado={estados[modBolha.id]} />}
        </button>

        <div className={expandida ? 'notch aberto' : 'notch'} onContextMenu={menu}>
          {/* camada da pílula fechada */}
          <div className="camada-fechada" aria-hidden={expandida} inert={expandida}>
            <div
              ref={refPilula}
              className="pilula"
              onMouseEnter={entrar}
              onMouseLeave={sair}
            >
              <button
                className={espiando && !vozEmFoco && !aviso ? 'marca ilha espiar-ativo' : 'marca ilha'}
                {...acionar(() => api()?.abrir())}
                title="Abrir o Nexo (Ctrl+Shift+Espaço) · botão direito: menu"
              >
                {aviso ? (
                  /* aviso rápido (volume, Casa...): ocupa a ilha inteira por alguns segundos */
                  <span className="ilha-aviso" key={`aviso-${aviso.chave ?? aviso.texto}`}>
                    {aviso.icone && <aviso.icone tamanho={13} />}
                    <span className="ilha-aviso-texto">{aviso.texto}</span>
                    {aviso.valor !== undefined && (
                      <span className="ilha-aviso-barra">
                        <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, aviso.valor))})` }} />
                      </span>
                    )}
                  </span>
                ) : espiando && !vozEmFoco ? (
                  /* espiar: controles rápidos do módulo (ou a data, sem nada tocando) */
                  <span className="ilha-espiar" key={`espiar-${modEspiar?.id ?? modPadrao?.id ?? 'data'}`}>
                    {modEspiar ? (
                      <modEspiar.ilha.espiar estado={estados[modEspiar.id]} />
                    ) : modPadrao ? (
                      <modPadrao.ilha.espiarPadrao estado={estados[modPadrao.id]} />
                    ) : (
                      <span className="espiar espiar-data">
                        <LogoNexo />
                        <span className="espiar-texto">
                          <strong>{hora}</strong>
                          <span>{dataCurta.format(new Date())}</span>
                        </span>
                      </span>
                    )}
                  </span>
                ) : (
                  <>
                    {/* esquerda: ondas da música, anel do Pomodoro, ou o logo */}
                    <span className="ilha-lado">
                      {zonas.esquerda ? <zonas.esquerda.ilha.esquerda estado={estados[zonas.esquerda.id]} ativa={!expandida} /> : <LogoNexo />}
                    </span>

                    {/* centro: voz > nome da música (hover/troca) > timer > hora */}
                    <span className="ilha-centro" key={vozEmFoco ? `voz-${voz.fase?.tipo}` : zonas.destaque && (sobre || destaqueNovo) ? 'destaque' : zonas.centro ? 'centro' : 'hora'}>
                      {vozEmFoco ? (
                        <IndicadorVoz info={infoVoz} />
                      ) : zonas.destaque && (sobre || destaqueNovo) ? (
                        <zonas.destaque.ilha.destaque estado={estados[zonas.destaque.id]} />
                      ) : zonas.centro ? (
                        <zonas.centro.ilha.centro estado={estados[zonas.centro.id]} />
                      ) : (
                        <span className="ilha-hora">{hora}</span>
                      )}
                    </span>

                    {/* direita: capa da música (com selo se o microfone estiver mudo), ou o microfone */}
                    <span className="ilha-lado">
                      {zonas.direita ? (
                        <zonas.direita.ilha.direita estado={estados[zonas.direita.id]} mudo={mudo} />
                      ) : (
                        <span
                          className={`ilha-mic${mudo ? ' mudo' : ''}${micIndisponivel ? ' indisponivel' : ''}`}
                          title={mudo ? 'Microfone mudo' : micIndisponivel ? 'Microfone indisponível' : 'Ouvindo “Oi, Nexo”'}
                        >
                          {mudo || micIndisponivel ? <IconeMicrofoneMudo tamanho={12} /> : <IconeMicrofone tamanho={12} />}
                        </span>
                      )}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* camada do painel aberto */}
          <div className="camada-aberta" aria-hidden={!expandida} inert={!expandida}>
            <div className="barra" onWheel={trocarPelaRoda}>
              <button className="marca" {...acionar(() => api()?.recolher())} title="Recolher (Esc)" aria-expanded={expandida} aria-label="Recolher o Nexo">
                <LogoNexo />
              </button>

              {/* com o painel aberto, a voz aparece por cima das abas */}
              {vozEmFoco && (
                <div className="voz-aberta" key={voz.fase?.tipo}>
                  <IndicadorVoz info={infoVoz} />
                </div>
              )}
              {/* abas compactas: só o ícone; a ativa se abre com o nome (mola).
                  A roda do mouse sobre a barra troca de aba, como os modos da ilha. */}
              <nav className={vozEmFoco ? 'seletor escondido' : 'seletor'} aria-label="Módulos">
                {modulos.map((m) => {
                  const selecionado = m.id === modulo;
                  return (
                    <button
                      key={m.id}
                      className={selecionado ? 'seletor-item ativo' : 'seletor-item'}
                      {...acionar(() => api()?.alternar(m.id))}
                      aria-pressed={selecionado}
                      aria-label={m.nome}
                      title={m.nome}
                    >
                      <m.Icone tamanho={15} />
                      <span className="seletor-rotulo">{m.nome}</span>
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
                    <m.Painel estado={estados[m.id]} todos={estados} />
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
