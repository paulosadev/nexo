import { useCallback, useEffect, useState } from 'react';
import { Botao, Cabecalho, Grupo, Linha, Texto } from '../controles';
import { IconeChave, IconeConta, IconeLink } from '../icones';

export default function Musica() {
  const [situacao, setSituacao] = useState(null);
  const [perfil, setPerfil] = useState(null);
  const [erro, setErro] = useState(null);
  const [conectando, setConectando] = useState(false);

  const carregar = useCallback(async () => {
    const r = await window.nexo.musica.situacao();
    if (!r.ok) return;
    setSituacao(r.dados);
    if (r.dados.conectado) {
      const p = await window.nexo.config.musicaPerfil();
      setPerfil(p.ok ? p.dados : null);
    } else setPerfil(null);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function conectar() {
    setConectando(true);
    const r = await window.nexo.musica.conectar();
    setConectando(false);
    setErro(r.ok ? null : r.erro);
    carregar();
  }

  async function salvarClientId(id) {
    const r = await window.nexo.musica.salvarClientId(id);
    setErro(r.ok ? null : r.erro);
    carregar();
  }

  return (
    <>
      <Cabecalho titulo="Música" descricao="Spotify (Premium) controlado pela Web API." />
      {erro && <p className="cfg-erro bloco">{erro}</p>}
      <Grupo titulo="Conta">
        {situacao?.conectado ? (
          <Linha
            icone={perfil?.foto ? null : IconeConta}
            titulo={
              <span className="cfg-perfil">
                {perfil?.foto && <img src={perfil.foto} alt="" />}
                {perfil?.nome ?? 'Conta do Spotify'}
              </span>
            }
            descricao="Conectada. O login fica cifrado só neste PC."
          >
            <Botao onClick={() => window.nexo.musica.desconectar().then(carregar)}>Desconectar</Botao>
          </Linha>
        ) : (
          <Linha icone={IconeConta} titulo="Nenhuma conta conectada" descricao={situacao?.configurado ? 'O navegador abre para você autorizar.' : 'Cole o Client ID abaixo primeiro.'}>
            <Botao primario onClick={conectar} disabled={!situacao?.configurado || conectando}>
              {conectando ? 'Esperando o navegador…' : 'Conectar'}
            </Botao>
          </Linha>
        )}
      </Grupo>

      <Grupo titulo="App do Spotify for Developers">
        <Linha icone={IconeChave} titulo="Client ID" descricao="Trocar o Client ID desconecta a conta atual.">
          <Texto
            valor=""
            placeholder={situacao?.configurado ? '•••••••••••••••• (salvo)' : '32 caracteres'}
            rotulo="Client ID do Spotify"
            largura={280}
            monoespacado
            maxLength={32}
            aoSalvar={(v) => v && salvarClientId(v)}
          />
        </Linha>
        <Linha icone={IconeLink} titulo="Redirect URI" descricao="Cadastre exatamente este endereço no app do Spotify.">
          <code className="cfg-codigo">{situacao?.redirectUri ?? 'http://127.0.0.1:8767/callback'}</code>
        </Linha>
      </Grupo>
    </>
  );
}
