import { useCallback, useEffect, useMemo, useState } from 'react';
import IconeAtalho from '../../core/IconeAtalho';
import { IconeCadeado } from '../../core/icones';
import { definirPreferencia, usePreferencias } from '../../core/usePreferencias';
import { Botao, Cabecalho, Dialogo, Grupo, Interruptor, Linha, Texto } from '../controles';
import { IconeDescer, IconeLixo, IconeMais, IconeSubir } from '../icones';

const cfg = () => window.nexo.config;

// id estável a partir do nome: "Google Agenda" -> "google-agenda" (único na lista)
function novoId(nome, usados) {
  const base =
    String(nome)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'item';
  let id = base;
  for (let n = 2; usados.has(id); n++) id = `${base}-${n}`;
  return id;
}

const apelidosTexto = (a) => (a ?? []).join(', ');
const apelidosLista = (t) =>
  t
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 15);

export default function Sistema() {
  const prefs = usePreferencias();
  const [lista, setLista] = useState(null); // { sites, apps, erros } como no arquivo
  const [icones, setIcones] = useState({ site: {}, app: {} });
  const [erro, setErro] = useState(null);
  const [remover, setRemover] = useState(null); // { tipo, item } aguardando confirmação

  const carregarIcones = useCallback(() => window.nexo.sistema.icones().then((r) => r?.ok && setIcones(r.dados)), []);

  useEffect(() => {
    cfg().sistemaLista().then((r) => r.ok && setLista(r.dados));
    carregarIcones();
    return window.nexo.sistema.aoMudarIcone(({ tipo, id, img, cor }) =>
      setIcones((a) => ({ ...a, [tipo]: { ...a[tipo], [id]: { img, cor } } })),
    );
  }, [carregarIcones]);

  const usados = useMemo(() => new Set([...(lista?.sites ?? []), ...(lista?.apps ?? [])].map((x) => x.id)), [lista]);

  // grava a lista inteira; o processo principal valida tudo antes (se falhar, nada muda)
  const salvar = useCallback(
    async (nova) => {
      const r = await cfg().sistemaSalvar({ sites: nova.sites, apps: nova.apps });
      if (r.ok) {
        setLista(r.dados);
        setErro(null);
        carregarIcones(); // busca o ícone dos itens novos/alterados
      } else {
        setErro(r.erro);
      }
      return r;
    },
    [carregarIcones],
  );

  const alterar = (tipo, i, mudanca) => {
    const itens = lista[tipo].map((x, j) => (j === i ? { ...x, ...mudanca } : x));
    return salvar({ ...lista, [tipo]: itens });
  };
  const mover = (tipo, i, delta) => {
    const itens = [...lista[tipo]];
    [itens[i], itens[i + delta]] = [itens[i + delta], itens[i]];
    return salvar({ ...lista, [tipo]: itens });
  };
  const confirmarRemocao = async () => {
    const { tipo, item } = remover;
    setRemover(null);
    await salvar({ ...lista, [tipo]: lista[tipo].filter((x) => x.id !== item.id) });
  };

  return (
    <>
      <Cabecalho titulo="Sistema" descricao="O Nexo só abre os sites e programas desta lista (por botão ou por voz)." />
      <Grupo>
        <Linha icone={IconeCadeado} titulo="Ao bloquear: duplicar telas" descricao="Antes de bloquear, muda a projeção para Duplicar (como o seu atalho BloquearDuplicado).">
          <Interruptor
            ligado={prefs.duplicarAoBloquear}
            rotulo="Ao bloquear, duplicar telas"
            aoMudar={(v) => definirPreferencia('duplicarAoBloquear', v)}
          />
        </Linha>
      </Grupo>

      {erro && (
        <p className="cfg-erro bloco" role="alert">
          Não salvei: {erro}
        </p>
      )}

      <Grupo titulo="Sites (abrem no Chrome)">
        {lista?.sites.map((s, i) => (
          <ItemLista
            key={s.id}
            item={s}
            icone={icones.site[s.id]}
            primeiro={i === 0}
            ultimo={i === lista.sites.length - 1}
            aoMover={(d) => mover('sites', i, d)}
            aoRemover={() => setRemover({ tipo: 'sites', item: s })}
            aoAlterar={(m) => alterar('sites', i, m)}
            destino={
              <Texto valor={s.url} rotulo={`Endereço de ${s.nome}`} largura="100%" maxLength={500} aoSalvar={(url) => url && alterar('sites', i, { url })} />
            }
          />
        ))}
        <NovoSite
          aoAdicionar={(nome, url) => salvar({ ...lista, sites: [...lista.sites, { id: novoId(nome, usados), nome, url }] })}
        />
      </Grupo>

      <Grupo titulo="Programas">
        {lista?.apps.map((a, i) => (
          <ItemLista
            key={a.id}
            item={a}
            icone={icones.app[a.id]}
            primeiro={i === 0}
            ultimo={i === lista.apps.length - 1}
            aoMover={(d) => mover('apps', i, d)}
            aoRemover={() => setRemover({ tipo: 'apps', item: a })}
            aoAlterar={(m) => alterar('apps', i, m)}
            destino={
              <span className="cfg-destino" title={a.exe ?? a.loja}>
                {a.loja ? 'App da Microsoft Store' : a.exe}
              </span>
            }
          />
        ))}
        <NovoPrograma
          aoAdicionar={(p) =>
            salvar({
              ...lista,
              apps: [...lista.apps, { id: novoId(p.nome, usados), nome: p.nome.slice(0, 60), ...(p.exe ? { exe: p.exe } : { loja: p.loja }) }],
            })
          }
        />
      </Grupo>

      <Dialogo
        aberto={!!remover}
        titulo={`Remover ${remover?.item.nome ?? ''}?`}
        texto="Ele sai da lista liberada: o Nexo deixa de abrir esse item, inclusive por voz."
        confirmar="Remover"
        aoConfirmar={confirmarRemocao}
        aoCancelar={() => setRemover(null)}
      />
    </>
  );
}

function ItemLista({ item, icone, destino, primeiro, ultimo, aoMover, aoRemover, aoAlterar }) {
  return (
    <div className="cfg-linha cfg-item">
      <IconeAtalho nome={item.nome} icone={icone} tamanho={28} />
      <div className="cfg-item-campos">
        <Texto valor={item.nome} rotulo="Nome" maxLength={60} aoSalvar={(nome) => nome && aoAlterar({ nome })} />
        {destino}
        <Texto
          valor={apelidosTexto(item.apelidos)}
          placeholder="Apelidos para a voz, separados por vírgula"
          rotulo={`Apelidos de ${item.nome}`}
          maxLength={400}
          aoSalvar={(t) => aoAlterar({ apelidos: apelidosLista(t) })}
        />
      </div>
      <div className="cfg-item-acoes">
        <button className="cfg-icone-botao" onClick={() => aoMover(-1)} disabled={primeiro} aria-label={`Subir ${item.nome}`}>
          <IconeSubir tamanho={15} />
        </button>
        <button className="cfg-icone-botao" onClick={() => aoMover(1)} disabled={ultimo} aria-label={`Descer ${item.nome}`}>
          <IconeDescer tamanho={15} />
        </button>
        <button className="cfg-icone-botao perigo" onClick={aoRemover} aria-label={`Remover ${item.nome}`} title="Remover">
          <IconeLixo tamanho={15} />
        </button>
      </div>
    </div>
  );
}

function NovoSite({ aoAdicionar }) {
  const [nome, setNome] = useState('');
  const [url, setUrl] = useState('https://');
  const pronto = nome.trim() && /^https:\/\/[^\s/]+\.[^\s]+/.test(url.trim());
  return (
    <form
      className="cfg-linha cfg-novo"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!pronto) return;
        const r = await aoAdicionar(nome.trim(), url.trim());
        if (r?.ok) {
          setNome('');
          setUrl('https://');
        }
      }}
    >
      <span className="cfg-novo-icone" aria-hidden="true">
        <IconeMais tamanho={16} />
      </span>
      <input className="cfg-texto" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do site" maxLength={60} aria-label="Nome do novo site" />
      <input
        className="cfg-texto"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://…"
        maxLength={500}
        spellCheck={false}
        aria-label="Endereço do novo site"
      />
      <Botao primario type="submit" disabled={!pronto}>
        Adicionar
      </Botao>
    </form>
  );
}

// seletor de programa instalado (Menu Iniciar e Microsoft Store) ou um .exe escolhido à mão
function NovoPrograma({ aoAdicionar }) {
  const [programas, setProgramas] = useState(null);
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (aberto && !programas) cfg().programas().then((r) => setProgramas(r.ok ? r.dados : []));
  }, [aberto, programas]);

  const filtrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (programas ?? []).filter((p) => !t || p.nome.toLowerCase().includes(t)).slice(0, 80);
  }, [programas, busca]);

  async function escolher(p) {
    const r = await aoAdicionar(p);
    if (r?.ok) {
      setAberto(false);
      setBusca('');
    }
  }

  async function procurar() {
    const r = await cfg().escolherExe();
    if (r.ok) escolher(r.dados);
  }

  if (!aberto) {
    return (
      <div className="cfg-linha cfg-novo">
        <span className="cfg-novo-icone" aria-hidden="true">
          <IconeMais tamanho={16} />
        </span>
        <span className="cfg-novo-texto">Adicionar programa</span>
        <Botao onClick={procurar}>Procurar .exe…</Botao>
        <Botao primario onClick={() => setAberto(true)}>
          Escolher instalado
        </Botao>
      </div>
    );
  }

  return (
    <div className="cfg-linha cfg-seletor-programa">
      <div className="cfg-seletor-topo">
        <input
          className="cfg-texto"
          autoFocus
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar programa instalado…"
          aria-label="Buscar programa instalado"
        />
        <Botao onClick={() => setAberto(false)}>Fechar</Botao>
      </div>
      <ul className="cfg-programas" role="listbox" aria-label="Programas instalados">
        {!programas && <li className="cfg-dica">Lendo o Menu Iniciar…</li>}
        {programas && !filtrados.length && <li className="cfg-dica">Nada encontrado.</li>}
        {filtrados.map((p) => (
          <li key={`${p.nome}|${p.exe ?? p.loja}`}>
            <button onClick={() => escolher(p)} title={p.exe ?? p.loja}>
              <strong>{p.nome}</strong>
              <span>{p.loja ? 'Microsoft Store' : p.exe}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
