import { useState } from 'react';
import { entrarComEmail, entrarComGoogle } from '../supabase';

// o painel recolhe quando o navegador abre pro login com Google, e o Login
// é desmontado; o erro fica aqui fora pra aparecer quando o painel voltar
let erroPendente = '';

// duas colunas: apresentação + Google | e-mail e senha
export default function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [carregando, setCarregando] = useState(null); // 'email' | 'google' | null
  const [erro, setErroLocal] = useState(erroPendente);
  const setErro = (msg) => {
    erroPendente = msg;
    setErroLocal(msg);
  };

  async function executar(tipo, acao) {
    setErro('');
    setCarregando(tipo);
    try {
      await acao();
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(null);
    }
  }

  function enviar(e) {
    e.preventDefault();
    if (!email || !senha) {
      setErro('Preencha e-mail e senha.');
      return;
    }
    executar('email', () => entrarComEmail(email, senha));
  }

  return (
    <div className="login">
      <div className="login-apresentacao">
        <img src="./logo.png" className="login-logo" alt="" />
        <strong>Entre no FocoAprova</strong>
        <p>Mesma conta do app: o que você estudar aqui aparece no celular e na web.</p>
        <button className="botao botao-google" onClick={() => executar('google', entrarComGoogle)} disabled={!!carregando}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
          {carregando === 'google' ? 'Termine no navegador…' : 'Entrar com Google'}
        </button>
      </div>

      <form onSubmit={enviar} className="login-form">
        <label>
          E-mail
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label>
          Senha
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" />
        </label>
        {erro && <p className="erro">{erro}</p>}
        <button className="botao botao-primario" type="submit" disabled={!!carregando}>
          {carregando === 'email' ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="login-dica">Esqueceu a senha? Redefina pelo app no celular.</p>
      </form>
    </div>
  );
}
