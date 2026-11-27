import { useState } from 'react';
import { LogoNexo } from '../../core/icones';
import { Botao, Cabecalho, Grupo, Linha } from '../controles';
import { IconeLink, IconePasta, IconeRecarregar } from '../icones';
import { useEstadoApp } from './Geral';

const ROTULO = { online: 'no ar', iniciando: 'iniciando', offline: 'offline', parado: 'parado' };

export default function Sobre() {
  const [app] = useEstadoApp();
  const [reiniciando, setReiniciando] = useState(false);
  const [resultado, setResultado] = useState(null);

  async function reiniciar() {
    setReiniciando(true);
    setResultado(null);
    const r = await window.nexo.config.reiniciarServidores();
    setReiniciando(false);
    if (r?.ok) {
      const { casa, assistente } = r.dados;
      setResultado(`Casa ${ROTULO[casa.estado] ?? casa.estado} · Assistente ${ROTULO[assistente.estado] ?? assistente.estado}`);
    }
  }

  return (
    <>
      <Cabecalho titulo="Sobre" />
      <div className="cfg-sobre">
        <span className="cfg-sobre-logo">
          <LogoNexo tamanho={30} />
        </span>
        <div>
          <strong>Nexo</strong>
          <span>Versão {app?.versao ?? '…'}{app && !app.empacotado ? ' · desenvolvimento' : ''}</span>
        </div>
      </div>

      <Grupo>
        <Linha icone={IconeLink} titulo="Código no GitHub" descricao={app?.github}>
          <Botao onClick={() => window.nexo.config.abrirGithub()}>Abrir</Botao>
        </Linha>
        <Linha icone={IconePasta} titulo="Pasta de dados" descricao={app?.pastaDados ?? '%APPDATA%\\Nexo'}>
          <Botao onClick={() => window.nexo.config.abrirPasta()}>Abrir pasta</Botao>
        </Linha>
        <Linha
          icone={IconeRecarregar}
          titulo="Reiniciar servidores"
          descricao={resultado ?? 'Reinicia os servidores locais da Casa e do assistente. Foco e Música não são afetados.'}
        >
          <Botao onClick={reiniciar} disabled={reiniciando}>
            {reiniciando ? 'Reiniciando…' : 'Reiniciar'}
          </Botao>
        </Linha>
      </Grupo>
    </>
  );
}
