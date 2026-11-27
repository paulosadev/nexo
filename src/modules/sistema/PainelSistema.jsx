import { useEffect, useState } from 'react';
import ControleVolume from '../../core/ControleVolume';
import IconeAtalho from '../../core/IconeAtalho';
import { IconeBusca, IconeCadeado, IconeCamera, IconeEditar, IconeMudo, IconeVolume } from '../../core/icones';
import { horaEData } from './useSistema';

// Mesmo desenho da Casa: cabeçalho, grade de cards (atalhos com o ícone
// original) e uma faixa separada com volume, bloquear e print.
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
        <div className="sistema-grade">
          {atalhos.map((a) => (
            <button
              key={`${a.tipo}:${a.id}`}
              className={ocupado === `${a.tipo}:${a.id}` ? 'atalho ocupado' : 'atalho'}
              disabled={ocupado === `${a.tipo}:${a.id}`}
              onClick={a.abrir}
              title={a.tipo === 'site' ? `Abrir ${a.nome} no Chrome` : `Abrir ${a.nome}`}
            >
              <IconeAtalho nome={a.nome} icone={icones[a.tipo][a.id]} tamanho={28} />
              <span>{a.nome}</span>
            </button>
          ))}
          {lista && !atalhos.length && <p className="vazio">Nada liberado ainda. Adicione em Editar lista.</p>}
        </div>

        <div className="sistema-faixa">
          <Volume estado={estado} />
          <button className="controle" onClick={estado.bloquear} disabled={ocupado === 'bloquear'}>
            <IconeCadeado tamanho={17} strokeWidth="2" />
            Bloquear
          </button>
          <button className="controle" onClick={estado.print} disabled={ocupado === 'print'}>
            <IconeCamera tamanho={17} strokeWidth="2" />
            Print
          </button>
          <button className="controle controle-discreto" onClick={estado.editarLista} title="Abrir o editor da lista nas Configurações">
            <IconeEditar tamanho={16} strokeWidth="2" />
            Editar lista
          </button>
        </div>
      </main>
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
      <button type="button" disabled={!pronto} onClick={() => ir('youtube')}>
        YouTube
      </button>
      <button type="submit" disabled={!pronto}>
        Google
      </button>
    </form>
  );
}

function Volume({ estado }) {
  const { volume, erroVolume } = estado;
  if (erroVolume && !volume) {
    return (
      <div className="controle controle-volume-card indisponivel">
        <span title={erroVolume}>Volume indisponível</span>
        <button className="link" onClick={estado.tentarVolume}>
          Tentar de novo
        </button>
      </div>
    );
  }
  const mudo = !!volume?.mudo;
  return (
    <div className={mudo ? 'controle controle-volume-card mudo' : 'controle controle-volume-card'}>
      <button
        className="botao-mudo"
        onClick={() => estado.mudarVolume({ mudo: !mudo })}
        disabled={!volume}
        aria-pressed={mudo}
        aria-label={mudo ? 'Tirar do mudo' : 'Mutar'}
        title={mudo ? 'Tirar do mudo' : 'Mutar'}
      >
        {mudo ? <IconeMudo tamanho={17} strokeWidth="2" /> : <IconeVolume tamanho={17} strokeWidth="2" />}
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
    <p>
      {hora.replace('h', ':')} · {data.replace(/ de \d{4}$/, '')}
    </p>
  );
}
