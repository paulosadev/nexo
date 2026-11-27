import { useCallback, useEffect, useState } from 'react';
import { definirPreferencia, usePreferencias } from '../../core/usePreferencias';
import { ICONES_ESCOLHA } from '../../modules/casa/PainelCasa';
import { IconeAr, IconeEnergia, IconeLampada, IconeProjetor, IconeTomada } from '../../core/icones';
import { Botao, Cabecalho, Escolha, Grupo, Linha, Texto } from '../controles';

const ICONE_TIPO = { light: IconeLampada, switch: IconeTomada, cloud_ac: IconeAr, ir_remote: IconeProjetor };
const OPCOES_ICONE = [
  { valor: '', rotulo: 'Padrão do tipo' },
  { valor: 'lampada', rotulo: 'Lâmpada' },
  { valor: 'tomada', rotulo: 'Tomada' },
  { valor: 'ventilador', rotulo: 'Ventilador' },
  { valor: 'ar', rotulo: 'Ar-condicionado' },
  { valor: 'projetor', rotulo: 'Projetor' },
  { valor: 'tv', rotulo: 'TV' },
  { valor: 'energia', rotulo: 'Energia' },
];
const ROTULO = { online: 'Conectado', iniciando: 'Iniciando…', offline: 'Offline', parado: 'Offline' };

export default function Casa() {
  const prefs = usePreferencias();
  const [status, setStatus] = useState({ estado: 'iniciando' });
  const [aparelhos, setAparelhos] = useState(null);
  const [erro, setErro] = useState(null);

  const carregar = useCallback(async () => {
    const r = await window.nexo.casa.dispositivos();
    if (r.ok) {
      setAparelhos(r.dados.devices);
      setErro(null);
    } else setErro(r.erro);
  }, []);

  useEffect(() => {
    window.nexo.casa.status().then(setStatus);
    return window.nexo.casa.aoMudarStatus(setStatus);
  }, []);

  useEffect(() => {
    if (status.estado === 'online') carregar();
  }, [status.estado, carregar]);

  // nome/ícone ficam nas preferências (o devices.json, com as chaves, não é tocado)
  const salvar = (id, mudanca) => {
    const atual = { ...prefs.casaApelidos };
    const a = { ...atual[id], ...mudanca };
    for (const k of Object.keys(a)) if (!a[k]) delete a[k];
    if (Object.keys(a).length) atual[id] = a;
    else delete atual[id];
    return definirPreferencia('casaApelidos', atual);
  };

  return (
    <>
      <Cabecalho titulo="Casa" descricao="Aparelhos Tuya pela rede local e por infravermelho." />
      <Grupo titulo="Conexão">
        <Linha
          titulo={
            <span className={`cfg-status status-${status.estado}`}>
              <i aria-hidden="true" />
              {ROTULO[status.estado] ?? status.estado}
            </span>
          }
          descricao={status.motivo || 'Servidor local da Casa (127.0.0.1).'}
        >
          <Botao onClick={() => window.nexo.casa.reconectar()} disabled={status.estado === 'iniciando'}>
            Reconectar
          </Botao>
        </Linha>
      </Grupo>

      <Grupo titulo="Aparelhos">
        {erro && <p className="cfg-erro bloco">{erro}</p>}
        {status.estado === 'online' && !aparelhos && !erro && <p className="cfg-dica">Carregando aparelhos…</p>}
        {status.estado !== 'online' && <p className="cfg-dica">Conecte a Casa para ver os aparelhos.</p>}
        {aparelhos?.map((d) => {
          const apelido = prefs.casaApelidos[d.id] ?? {};
          const Icone = ICONES_ESCOLHA[apelido.icone] ?? ICONE_TIPO[d.tipo] ?? IconeEnergia;
          const temIcone = d.tipo === 'light' || d.tipo === 'switch';
          return (
            <Linha
              key={d.id}
              icone={Icone}
              titulo={
                <Texto
                  valor={apelido.nome ?? d.nome}
                  rotulo={`Nome de ${d.nome}`}
                  largura="100%"
                  maxLength={40}
                  aoSalvar={(nome) => salvar(d.id, { nome: nome && nome !== d.nome ? nome : undefined })}
                />
              }
              descricao={`${d.conexao === 'local' ? 'Rede local' : 'Infravermelho'}${d.online === false ? ' · sem conexão' : ''}${apelido.nome ? ` · no devices.json: ${d.nome}` : ''}`}
              classe="cfg-linha-editavel"
            >
              <Escolha
                valor={temIcone ? apelido.icone ?? '' : ''}
                opcoes={OPCOES_ICONE}
                rotulo={`Ícone de ${d.nome}`}
                desabilitado={!temIcone}
                aoMudar={(icone) => salvar(d.id, { icone: icone || undefined })}
              />
            </Linha>
          );
        })}
      </Grupo>
    </>
  );
}
