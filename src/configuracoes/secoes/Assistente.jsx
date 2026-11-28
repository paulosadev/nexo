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
  const [ativacoes, setAtivacoes] = useState(null);
  const carregarAtivacoes = useCallback(() => a().ativacoes().then((r) => r?.ok && setAtivacoes(r.dados.ativacoes)), []);
  useEffect(() => {
    carregarAtivacoes();
    return a().aoEvento?.(({ tipo }) => tipo === 'ativacoes' && carregarAtivacoes());
  }, [carregarAtivacoes]);
  const marcar = (id, falso) => a().marcarAtivacao(id, falso).then((r) => r?.ok && setAtivacoes(r.dados.ativacoes));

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

      <Grupo titulo="Ativações pelo “Oi, Nexo” (últimos 7 dias)">
        <HistoricoAtivacoes itens={ativacoes} aoMarcar={marcar} />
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

// Cada "Oi, Nexo" detectado (só a hora; nada de texto ou áudio), agrupado por dia.
// "Não fui eu" marca o alarme falso, para medir se a ativação está acordando sozinha.
const DIA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

function rotuloDia(data) {
  const hoje = new Date();
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
  const mesmoDia = (x, y) => x.toDateString() === y.toDateString();
  const nome = DIA.format(data);
  if (mesmoDia(data, hoje)) return `Hoje · ${nome}`;
  if (mesmoDia(data, ontem)) return `Ontem · ${nome}`;
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function HistoricoAtivacoes({ itens, aoMarcar }) {
  if (!itens) return null;
  if (itens.length === 0) {
    return <p className="cfg-dica">Nenhum “Oi, Nexo” detectado nos últimos 7 dias.</p>;
  }
  const dias = [];
  for (const it of itens) {
    const data = new Date(it.em * 1000);
    const chave = data.toDateString();
    if (dias.at(-1)?.chave !== chave) dias.push({ chave, data, itens: [] });
    dias.at(-1).itens.push({ ...it, data });
  }
  const falsosTotal = itens.filter((i) => i.falso).length;
  return (
    <>
      <p className="cfg-dica">
        {plural(itens.length, 'ativação', 'ativações')} na semana, {plural(falsosTotal, 'marcada', 'marcadas')} como “não fui eu”. Guarda só o
        horário.
      </p>
      {dias.map((d, i) => {
        const falsos = d.itens.filter((x) => x.falso).length;
        return (
          <details key={d.chave} className="cfg-ativ-dia" open={i === 0}>
            <summary>
              <strong>{rotuloDia(d.data)}</strong>
              <span>
                {plural(d.itens.length, 'ativação', 'ativações')}
                {falsos > 0 && <em> · {plural(falsos, 'falsa', 'falsas')}</em>}
              </span>
            </summary>
            <ul>
              {d.itens.map((x) => (
                <li key={x.id} className={x.falso ? 'falso' : ''}>
                  <time dateTime={x.data.toISOString()}>{HORA.format(x.data)}</time>
                  {x.falso && <span className="cfg-ativ-marca">Não fui eu</span>}
                  <Botao onClick={() => aoMarcar(x.id, !x.falso)}>{x.falso ? 'Desfazer' : 'Não fui eu'}</Botao>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </>
  );
}
