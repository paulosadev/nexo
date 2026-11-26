import { useState } from 'react';
import { diaSemanaHoje, diasRestantes } from '../lib/data';
import { fraseDoDia } from '../lib/frases';

// a tela Início do app, compactada numa coluna: saudação, prova, matérias e revisões
export default function ColunaHoje({ hoje }) {
  const [perguntandoAssunto, setPerguntandoAssunto] = useState(null);
  const [assunto, setAssunto] = useState('');

  const nome = hoje.perfil?.nome;
  const faltam = diasRestantes(hoje.perfil?.data_prova);
  const frase = fraseDoDia();
  const pendentes = hoje.anotacoesPendentes;
  const feitas = hoje.materiasHoje.filter((m) => hoje.concluidas[m.id]).length;

  function alternar(materia) {
    if (hoje.concluidas[materia.id]) {
      hoje.desmarcar(materia.id);
    } else {
      // marcar como estudado pergunta o assunto (pode pular)
      setAssunto('');
      setPerguntandoAssunto(materia.id);
    }
  }

  function confirmar(pular) {
    hoje.marcarEstudada(perguntandoAssunto, pular ? null : assunto);
    setPerguntandoAssunto(null);
  }

  return (
    <section className="coluna coluna-hoje">
      <header className="hoje-topo">
        <div>
          <strong className="hoje-saudacao">Olá{nome ? `, ${nome}` : ''}!</strong>
          <p className="hoje-frase" title={`${frase.texto} — ${frase.autor}`}>
            “{frase.texto}”
          </p>
        </div>
        {faltam !== null && faltam >= 0 && (
          <span className="chip-prova">
            <strong>{faltam === 0 ? 'Hoje' : faltam}</strong>
            {faltam === 0 ? 'é a prova' : faltam === 1 ? 'dia p/ prova' : 'dias p/ prova'}
          </span>
        )}
      </header>

      <div className="linha-titulo-coluna">
        <h3 className="titulo-coluna">{diaSemanaHoje()}</h3>
        {hoje.materiasHoje.length > 0 && (
          <span className="contagem">
            {feitas}/{hoje.materiasHoje.length}
          </span>
        )}
      </div>

      {hoje.carregando ? (
        <p className="vazio">Carregando seu dia…</p>
      ) : (
        <ul className="materias">
          {hoje.materiasHoje.length === 0 && <li className="vazio">Nenhuma disciplina pra hoje.</li>}
          {hoje.materiasHoje.map((m) => {
            const feita = !!hoje.concluidas[m.id];
            return (
              <li key={m.id}>
                <label className="linha-materia">
                  <input type="checkbox" className="marcador" checked={feita} onChange={() => alternar(m)} />
                  <div className="coluna-materia">
                    <span className={feita ? 'nome-materia feita' : 'nome-materia'}>{m.nome}</span>
                    {hoje.ultimoAssunto[m.id] && <span className="ultimo-assunto">Parou em: {hoje.ultimoAssunto[m.id]}</span>}
                  </div>
                </label>

                {perguntandoAssunto === m.id && (
                  <div className="assunto">
                    <input
                      autoFocus
                      placeholder="Qual assunto você estudou?"
                      value={assunto}
                      onChange={(e) => setAssunto(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && confirmar(false)}
                    />
                    <button className="link" onClick={() => confirmar(true)}>
                      Pular
                    </button>
                    <button className="botao botao-primario botao-pequeno" onClick={() => confirmar(false)}>
                      Salvar
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {pendentes.length > 0 && (
        <p className="revisoes" title={pendentes.map((p) => `${p.disciplina_nome || 'Sem disciplina'}${p.assunto ? ` · ${p.assunto}` : ''}`).join('\n')}>
          <span className="contador-ambar">{pendentes.length}</span>
          {pendentes.length === 1 ? 'anotação para revisar hoje' : 'anotações para revisar hoje'}
        </p>
      )}
    </section>
  );
}
