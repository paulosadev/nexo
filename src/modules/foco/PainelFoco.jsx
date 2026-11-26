import { configurado, supabase } from './supabase';
import Login from './components/Login';
import ColunaTimer from './components/ColunaTimer';
import ColunaHoje from './components/ColunaHoje';
import ColunaAjustes from './components/ColunaAjustes';

// painel largo e baixo: timer | o dia | ajustes, tudo à vista, sem abas
export default function PainelFoco({ estado }) {
  const { session, pronto, pomodoro, hoje } = estado;

  if (!pronto) return <p className="dica centro painel-carregando">Carregando…</p>;

  return (
    <div className="painel-modulo">
      {!configurado ? (
        <div className="aviso">
          Falta configurar o Supabase. Crie o arquivo <code>.env</code> a partir do <code>.env.example</code> com os
          mesmos valores do app e rode de novo.
        </div>
      ) : !session ? (
        <Login />
      ) : (
        <div className="foco-colunas">
          <ColunaTimer pomodoro={pomodoro} />
          <ColunaHoje hoje={hoje} />
          <ColunaAjustes pomodoro={pomodoro} />
        </div>
      )}

      <footer className="painel-rodape">
        <button className="link link-icone" onClick={() => window.nexo?.app.abrirWebFoco()} title="focoaprova.vercel.app">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 4h6v6" />
            <path d="M20 4l-9 9" />
            <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
          </svg>
          FocoAprova na web
        </button>
        <div className="rodape-acoes">
          {session && (
            <button className="link" onClick={() => supabase.auth.signOut()}>
              Sair da conta
            </button>
          )}
          <button className="link" onClick={() => window.nexo?.app.sair()}>
            Fechar o Nexo
          </button>
        </div>
      </footer>
    </div>
  );
}
