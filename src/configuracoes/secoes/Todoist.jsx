import { useCallback, useEffect, useState } from 'react';
import { IconeTarefa } from '../../core/icones';
import { Botao, Cabecalho, Grupo, Linha } from '../controles';
import { IconeChave } from '../icones';

const t = () => window.nexo.todoist;

// Todoist: token pessoal (fica cifrado neste PC) para a aba Início e a voz.
export default function Todoist() {
  const [situacao, setSituacao] = useState(null);
  const [token, setToken] = useState('');
  const [msg, setMsg] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const carregar = useCallback(() => t().situacao().then((r) => r?.ok && setSituacao(r.dados)), []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar() {
    setSalvando(true);
    const r = await t().salvarToken(token.trim());
    setSalvando(false);
    setMsg(r.ok ? { ok: true, texto: r.dados?.nome ? `Conectado como ${r.dados.nome}.` : 'Conectado.' } : { ok: false, texto: r.erro });
    if (r.ok) setToken('');
    carregar();
  }

  async function desconectar() {
    const r = await t().desconectar();
    if (r.ok) {
      setMsg(null);
      carregar();
    }
  }

  const conectado = !!situacao?.conectado;
  return (
    <>
      <Cabecalho
        titulo="Todoist"
        descricao="A visão Hoje do Todoist na aba Início (atrasadas e de hoje) e pela voz (“o que tenho pra hoje?”, “adiciona pagar a luz amanhã”). Tarefa nova sem data entra para hoje. As tarefas não ficam salvas no PC."
      />
      <Grupo titulo="Conexão">
        <Linha
          icone={IconeTarefa}
          titulo={conectado ? 'Todoist conectado' : 'Todoist não conectado'}
          descricao={
            msg?.texto ??
            (conectado
              ? 'O token está guardado neste PC, cifrado pelo Windows.'
              : 'No Todoist: Configurações > Integrações > Desenvolvedor > Copiar token de API.')
          }
        >
          {conectado && <Botao onClick={desconectar}>Desconectar</Botao>}
        </Linha>
        <Linha icone={IconeChave} titulo={conectado ? 'Trocar o token' : 'Token de API'} descricao="Cole aqui, não em outro lugar: ele dá acesso às suas tarefas.">
          <input
            className="cfg-texto mono"
            type="password"
            style={{ width: 220 }}
            value={token}
            placeholder={conectado ? '•••••••••••••• (salvo)' : 'Cole o token'}
            onChange={(e) => setToken(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && token.trim() && salvar()}
            autoComplete="off"
            spellCheck={false}
            aria-label="Token do Todoist"
          />
          <Botao primario onClick={salvar} disabled={!token.trim() || salvando}>
            {salvando ? 'Testando…' : 'Salvar'}
          </Botao>
        </Linha>
      </Grupo>
    </>
  );
}
