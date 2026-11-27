import { useEffect, useState } from 'react';
import ControleVolume from '../../core/ControleVolume';
import {
  IconeApp,
  IconeBusca,
  IconeCadeado,
  IconeCamera,
  IconeEditar,
  IconeGlobo,
  IconeMudo,
  IconeVolume,
} from '../../core/icones';
import { horaEData } from './useSistema';

// Três colunas: sites e pesquisa · programas · controles do Windows
export default function PainelSistema({ estado }) {
  const { lista, ocupado, aviso } = estado;
  const erros = lista?.erros ?? [];

  return (
    <div className="painel-modulo painel-sistema">
      <div className="sistema-colunas">
        <section className="sistema-coluna">
          <h3 className="sistema-titulo">Sites</h3>
          <Pesquisa estado={estado} />
          <div className="atalhos">
            {lista?.sites.map((s) => (
              <button
                key={s.id}
                className="atalho"
                disabled={ocupado === `site:${s.id}`}
                onClick={() => estado.abrirSite(s.id)}
                title={`Abrir ${s.nome} no Chrome`}
              >
                <IconeGlobo tamanho={14} />
                <span>{s.nome}</span>
              </button>
            ))}
            {lista && !lista.sites.length && <p className="vazio">Nenhum site liberado.</p>}
          </div>
        </section>

        <section className="sistema-coluna">
          <h3 className="sistema-titulo">Programas</h3>
          <div className="atalhos uma-coluna">
            {lista?.apps.map((a) => (
              <button
                key={a.id}
                className="atalho"
                disabled={ocupado === `app:${a.id}`}
                onClick={() => estado.abrirApp(a.id)}
                title={`Abrir ${a.nome}`}
              >
                <IconeApp tamanho={14} />
                <span>{a.nome}</span>
              </button>
            ))}
            {lista && !lista.apps.length && <p className="vazio">Nenhum programa liberado.</p>}
          </div>
        </section>

        <section className="sistema-coluna sistema-controles">
          <h3 className="sistema-titulo">Windows</h3>
          <Volume estado={estado} />
          <div className="sistema-botoes">
            <button className="atalho" onClick={estado.bloquear} disabled={ocupado === 'bloquear'}>
              <IconeCadeado tamanho={14} />
              <span>Bloquear tela</span>
            </button>
            <button className="atalho" onClick={estado.print} disabled={ocupado === 'print'}>
              <IconeCamera tamanho={14} />
              <span>Tirar print</span>
            </button>
          </div>
          <Relogio />
        </section>
      </div>

      <footer className="painel-rodape">
        <span className={aviso ? `sistema-aviso aviso-${aviso.tipo}` : 'sistema-aviso'} role="status">
          {aviso?.texto ??
            (erros.length
              ? `${erros.length} item${erros.length === 1 ? '' : 's'} ignorado${erros.length === 1 ? '' : 's'} no sistema.json: ${erros[0]}`
              : 'Só abre o que está na lista liberada.')}
        </span>
        <button className="link" onClick={estado.editarLista} title={lista?.arquivo}>
          <IconeEditar tamanho={12} /> Editar lista
        </button>
      </footer>
    </div>
  );
}

function Pesquisa({ estado }) {
  const [termo, setTermo] = useState('');
  const pronto = termo.trim().length > 0;
  const ir = (onde) => pronto && estado.pesquisar(onde, termo.trim());

  return (
    <form
      className="pesquisa"
      onSubmit={(e) => {
        e.preventDefault();
        ir('google');
      }}
    >
      <span className="pesquisa-campo">
        <IconeBusca tamanho={14} />
        <input
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Pesquisar…"
          maxLength={200}
          aria-label="Termo da pesquisa"
        />
      </span>
      <div className="pesquisa-onde">
        <button type="button" disabled={!pronto} onClick={() => ir('youtube')}>
          YouTube
        </button>
        <button type="submit" disabled={!pronto}>
          Google
        </button>
      </div>
    </form>
  );
}

function Volume({ estado }) {
  const { volume, erroVolume } = estado;
  if (erroVolume && !volume) {
    return (
      <div className="sistema-volume indisponivel">
        <span>Volume indisponível</span>
        <small title={erroVolume}>{erroVolume}</small>
        <button className="link" onClick={estado.tentarVolume}>
          Tentar de novo
        </button>
      </div>
    );
  }
  const mudo = !!volume?.mudo;
  return (
    <div className={mudo ? 'sistema-volume mudo' : 'sistema-volume'}>
      <button
        className="botao-quadrado"
        onClick={() => estado.mudarVolume({ mudo: !mudo })}
        disabled={!volume}
        aria-pressed={mudo}
        aria-label={mudo ? 'Tirar do mudo' : 'Mutar'}
        title={mudo ? 'Tirar do mudo' : 'Mutar'}
      >
        {mudo ? <IconeMudo tamanho={15} /> : <IconeVolume tamanho={15} />}
      </button>
      <ControleVolume valor={volume?.nivel} desabilitado={!volume} aoMudar={(nivel) => estado.mudarVolume({ nivel })} />
    </div>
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
    <p className="sistema-relogio">
      <strong>{hora.replace('h', ':')}</strong>
      <span>{data}</span>
    </p>
  );
}
