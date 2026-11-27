import { useCallback, useEffect, useState } from 'react';
import { useVoz } from '../../core/useVoz';
import { definirPreferencia, usePreferencias } from '../../core/usePreferencias';
import { Botao, Cabecalho, Deslizante, Escolha, Grupo, Interruptor, Linha } from '../controles';
import { IconeAssistente, IconeChave, IconeMovimento } from '../icones';

const a = () => window.nexo.assistente;

const ESTADO = {
  iniciando: 'Iniciando…',
  baixando_modelo: 'Baixando o modelo de voz (uma vez só)…',
  ouvindo: 'Ouvindo "Oi, Nexo" (só aqui no PC)',
  gravando: 'Gravando o pedido…',
  transcrevendo: 'Transcrevendo…',
  mudo: 'Microfone mudo (fechado)',
  indisponivel: 'Microfone indisponível: esperando ele voltar',
  erro: 'Com erro',
};

// Microfone, sensibilidade da palavra de ativação, mudo e chave do Groq.
// A voz das respostas entra numa etapa seguinte.
export default function Assistente() {
  const voz = useVoz();
  const prefs = usePreferencias();
  const s = voz.servidor;
  const [mics, setMics] = useState([]);
  const [chave, setChave] = useState('');
  const [msgChave, setMsgChave] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [pedido, setPedido] = useState('');
  const [aprendido, setAprendido] = useState(null);
  const carregarMemoria = useCallback(() => a().memoria().then((r) => r?.ok && setAprendido(r.dados.fatos)), []);
  useEffect(() => {
    carregarMemoria();
    // conversou? recarrega (a IA pode ter aprendido algo)
    return a().aoEvento?.(({ tipo }) => tipo === 'plano' && setTimeout(carregarMemoria, 1500));
  }, [carregarMemoria]);
  const esquecer = (id) => a().esquecer(id).then((r) => r?.ok && setAprendido(r.dados.fatos));

  const carregarMics = useCallback(() => a().microfones().then((r) => r?.ok && setMics(r.dados.microfones)), []);
  useEffect(() => {
    carregarMics();
  }, [carregarMics, s?.estado]);

  async function salvarChave() {
    setSalvando(true);
    const r = await a().salvarChave(chave.trim());
    setSalvando(false);
    if (r.ok) {
      setMsgChave({ ok: r.dados.ok, texto: r.dados.mensagem });
      setChave('');
    } else setMsgChave({ ok: false, texto: r.erro });
  }

  const opcoesMic = mics.map((m) => ({ valor: m, rotulo: m.replace('�', '®') }));
  if (s?.microfone && !mics.includes(s.microfone)) opcoesMic.unshift({ valor: s.microfone, rotulo: `${s.microfone} (desconectado)` });

  return (
    <>
      <Cabecalho titulo="Assistente" descricao="Diga “Oi, Nexo” e faça o pedido. Enquanto espera a palavra, nenhum áudio sai do PC." />
      {s?.erroBibliotecas && <p className="cfg-erro bloco">{s.erroBibliotecas}</p>}

      <Grupo titulo="Escuta">
        <Linha
          icone={IconeAssistente}
          titulo={ESTADO[s?.estado] ?? 'Conectando ao assistente…'}
          descricao={
            s?.estado === 'erro' || s?.estado === 'indisponivel'
              ? s?.detalhe
              : s?.ultimoTexto
                ? <>Último pedido: <span className="cfg-ultimo-texto">“{s.ultimoTexto}”</span></>
                : 'Também dá para testar sem a palavra de ativação.'
          }
        >
          <Botao onClick={voz.ativar} disabled={s?.estado !== 'ouvindo'}>
            Falar agora
          </Botao>
        </Linha>
        <Linha
          icone={IconeAssistente}
          titulo="Microfone"
          descricao="O Nexo usa sempre este, mesmo se o Windows trocar o padrão (ex.: fone com microfone). Se ele sumir, a escuta pausa até ele voltar."
        >
          <Escolha valor={s?.microfone ?? ''} opcoes={opcoesMic} rotulo="Microfone" aoMudar={(m) => a().configurar({ microfone: m })} />
        </Linha>
        <Linha icone={IconeMovimento} titulo="Sensibilidade do “Oi, Nexo”" descricao="Mais alta: atende mesmo falando baixo, mas pode acordar sem querer.">
          <Deslizante
            valor={s?.sensibilidade}
            rotulo="Sensibilidade"
            rotulosPontas={['Menos', 'Mais']}
            aoMudar={(v) => a().configurar({ sensibilidade: v })}
          />
        </Linha>
        <Linha
          icone={IconeAssistente}
          titulo="Conversa contínua"
          descricao="Depois de responder, continua ouvindo alguns segundos: dá para pedir outra coisa sem dizer “Oi, Nexo”. “Obrigado” encerra."
        >
          <Interruptor
            ligado={prefs.conversaContinua}
            rotulo="Conversa contínua"
            aoMudar={(v) => definirPreferencia('conversaContinua', v)}
          />
        </Linha>
        <Linha icone={IconeAssistente} titulo="Som ao ativar" descricao="Bipe curto quando o Nexo ouve “Oi, Nexo” e começa a gravar o pedido. Também no menu da bandeja.">
          <Interruptor ligado={prefs.somAtivacao} rotulo="Som ao ativar" aoMudar={(v) => definirPreferencia('somAtivacao', v)} />
        </Linha>
        <Linha icone={IconeAssistente} titulo="Microfone mudo" descricao="Fecha o microfone de verdade (o indicador do Windows apaga). Também na pílula e na bandeja.">
          <Interruptor ligado={!!s?.mudo} rotulo="Microfone mudo" aoMudar={(v) => a().configurar({ mudo: v })} />
        </Linha>
      </Grupo>

      <Grupo titulo="Testar sem falar">
        <Linha icone={IconeAssistente} titulo="Digitar um pedido" descricao="Segue o mesmo caminho da voz: o Nexo entende, executa e responde falando.">
          <form
            style={{ display: 'flex', gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (pedido.trim()) a().pedido(pedido.trim()).then(() => setPedido(''));
            }}
          >
            <input
              className="cfg-texto"
              style={{ width: 240 }}
              value={pedido}
              onChange={(e) => setPedido(e.target.value)}
              placeholder="Ex.: que horas são?"
              maxLength={400}
              aria-label="Pedido digitado"
            />
            <Botao primario type="submit" disabled={!pedido.trim()}>
              Enviar
            </Botao>
          </form>
        </Linha>
      </Grupo>

      <Grupo titulo="O que o Nexo aprendeu">
        {aprendido?.length === 0 && (
          <p className="cfg-dica">
            Nada ainda. Ensine falando, por exemplo: “Oi, Nexo, me chama de Paulo” ou “quando eu disser modo estudo, liga a luz e começa o
            Pomodoro”.
          </p>
        )}
        {aprendido?.map((f) => (
          <Linha key={f.id} icone={IconeAssistente} titulo={f.fato} descricao={new Date(f.em * 1000).toLocaleDateString('pt-BR')}>
            <Botao onClick={() => esquecer(f.id)}>Apagar</Botao>
          </Linha>
        ))}
        {aprendido?.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
            <Botao onClick={() => esquecer('*')}>Apagar tudo</Botao>
          </div>
        )}
      </Grupo>

      <Grupo titulo="Transcrição (Groq)">
        <Linha
          icone={IconeChave}
          titulo="Chave do Groq"
          descricao={
            msgChave?.texto ??
            (s?.temChave ? 'Chave salva neste PC (%APPDATA%\\Nexo\\assistente). Cole outra para trocar.' : 'Crie em console.groq.com > API Keys e cole aqui. Ela não sai deste PC.')
          }
        >
          <input
            className="cfg-texto mono"
            type="password"
            style={{ width: 220 }}
            value={chave}
            placeholder={s?.temChave ? '•••••••••••••• (salva)' : 'gsk_…'}
            onChange={(e) => setChave(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-label="Chave do Groq"
          />
          <Botao primario onClick={salvarChave} disabled={!chave.trim() || salvando}>
            {salvando ? 'Testando…' : 'Salvar'}
          </Botao>
        </Linha>
      </Grupo>
    </>
  );
}
