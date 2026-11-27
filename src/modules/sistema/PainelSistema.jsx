import { useEffect, useState } from 'react';
import ControleVolume from '../../core/ControleVolume';
import IconeAtalho from '../../core/IconeAtalho';
import { IconeBusca, IconeCadeado, IconeCamera, IconeMudo, IconeVolume } from '../../core/icones';
import { horaEData } from './useSistema';

// Direção B ("launcher + Controles"): cards de atalho com o ícone original
// grande no centro, um card "Editar" no fim, e o card de Controles à direita
// (volume grande, Bloquear e Print no pé, como o botão de energia da Casa).
export default function PainelSistema({ estado }) {
  const { lista, icones, ocupado, aviso } = estado;
  const erros = lista?.erros ?? [];
  const atalhos = [
    ...(lista?.sites ?? []).map((s) => ({ ...s, tipo: 'site', abrir: () => estado.abrirSite(s.id) })),
    ...(lista?.apps ?? []).map((a) => ({ ...a, tipo: 'app', abrir: () => estado.abrirApp(a.id) })),
  ];

  let status = null;
  if (aviso) status = <p className={`sistema-status aviso-${aviso.tipo}`}>{aviso.texto}</p>;
  else if (erros.length)
    status = (
      <p className="sistema-status aviso-erro" title={erros.join('\n')}>
        {erros.length} item{erros.length === 1 ? '' : 's'} ignorado{erros.length === 1 ? '' : 's'} da lista liberada
      </p>
    );

  return (
    <div className="painel-modulo painel-sistema">
      <header className="casa-topo">
        <div className="casa-titulo">
          <h2>Sistema</h2>
          <Relogio />
        </div>
        <div className="sistema-topo-direita" role="status">
          {status}
          <Pesquisa estado={estado} />
        </div>
      </header>

      <main className="casa-conteudo sistema-conteudo">
        <div className="launcher">
          {atalhos.map((a) => (
            <button
              key={`${a.tipo}:${a.id}`}
              className={ocupado === `${a.tipo}:${a.id}` ? 'atalho ocupado' : 'atalho'}
              disabled={ocupado === `${a.tipo}:${a.id}`}
              onClick={a.abrir}
              title={a.tipo === 'site' ? `Abrir ${a.nome} no Chrome` : `Abrir ${a.nome}`}
            >
              <span className="atalho-icone">
                <IconeAtalho nome={a.nome} icone={icones[a.tipo][a.id]} tamanho={40} />
              </span>
              <span className="atalho-nome">{a.nome}</span>
            </button>
          ))}
          <button className="atalho atalho-editar" onClick={estado.editarLista} title="Editar a lista liberada nas Configurações">
            <span className="atalho-mais" aria-hidden="true">
              +
            </span>
            <span className="atalho-nome">Editar</span>
          </button>
        </div>

        <Controles estado={estado} />
      </main>
    </div>
  );
}

function Controles({ estado }) {
  const { volume, erroVolume, ocupado } = estado;
  const mudo = !!volume?.mudo;
  return (
    <section className={mudo ? 'controles-card mudo' : 'controles-card'}>
      <div className="aparelho-cabecalho">
        <strong>Controles</strong>
        <span title={erroVolume ?? undefined}>{erroVolume && !volume ? 'Volume indisponível' : 'Windows'}</span>
      </div>

      <div className="controles-volume">
        <button
          className="controles-numero"
          onClick={() => estado.mudarVolume({ mudo: !mudo })}
          disabled={!volume}
          aria-pressed={mudo}
          title={mudo ? 'Tirar do mudo' : 'Mutar'}
        >
          {mudo ? (
            <>
              <IconeMudo tamanho={22} strokeWidth="2" />
              <small>Mudo</small>
            </>
          ) : (
            <>
              {volume?.nivel ?? '--'}
              <small>%</small>
            </>
          )}
        </button>
        <span className="controles-slider">
          <IconeVolume tamanho={14} />
          <ControleVolume valor={volume?.nivel} desabilitado={!volume} aoMudar={(nivel) => estado.mudarVolume({ nivel })} rotulo="Volume do Windows" />
        </span>
        {erroVolume && !volume && (
          <button className="link" onClick={estado.tentarVolume}>
            Tentar de novo
          </button>
        )}
      </div>

      <div className="controles-pe">
        <button className="botao-energia" onClick={estado.bloquear} disabled={ocupado === 'bloquear'} title="Bloquear a tela">
          <IconeCadeado tamanho={15} strokeWidth="2.2" />
          Bloquear
        </button>
        <button className="botao-energia" onClick={estado.print} disabled={ocupado === 'print'} title="Recortar a tela (Win+Shift+S)">
          <IconeCamera tamanho={15} strokeWidth="2.2" />
          Print
        </button>
      </div>
    </section>
  );
}

function Pesquisa({ estado }) {
  const [termo, setTermo] = useState('');
  const [onde, setOnde] = useState('youtube');
  const pronto = termo.trim().length > 0;
  return (
    <form
      className="busca-pilula busca-sistema"
      onSubmit={(e) => {
        e.preventDefault();
        if (pronto) estado.pesquisar(onde, termo.trim()).then((r) => r?.ok && setTermo(''));
      }}
    >
      <IconeBusca tamanho={13} />
      <input value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Pesquisar…" maxLength={200} aria-label="Termo da pesquisa" />
      <span className="busca-onde" role="group" aria-label="Onde pesquisar">
        {[
          ['youtube', 'YouTube'],
          ['google', 'Google'],
        ].map(([id, nome]) => (
          <button key={id} type="button" className={onde === id ? 'ativo' : undefined} aria-pressed={onde === id} onClick={() => setOnde(id)}>
            {nome}
          </button>
        ))}
      </span>
    </form>
  );
}

function Relogio() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 15000);
    return () => clearInterval(id);
  }, []);
  const { hora, data } = horaEData(agora);
  return (
    <p>
      {hora.replace('h', ':')} · {data.replace(/ de \d{4}$/, '')}
    </p>
  );
}
