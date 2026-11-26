// Login com Google (mesmo fluxo do FocoAprova Desktop): abre o navegador na URL
// do Supabase e sobe um servidor local que só espera o ?code= voltar. A interface
// troca esse code pela sessão (PKCE).
//
// A porta 47811 é a mesma já cadastrada no Supabase em
// Authentication > URL Configuration > Redirect URLs.
const http = require('http');

const PORTA_LOGIN = 47811;
const TEMPO_MAXIMO_MS = 5 * 60 * 1000;

let servidor = null;

function paginaRetorno(titulo, texto) {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>${titulo}</title>
  <body style="margin:0;height:100vh;display:grid;place-items:center;background:#0c131b;color:#e4edf7;font-family:Segoe UI,sans-serif">
  <div style="text-align:center"><h2 style="color:#9bcbff;margin:0 0 8px">${titulo}</h2>
  <p style="color:#93aac2;margin:0">${texto}</p></div></body></html>`;
}

// abrirNavegador(url) e aoTerminar() vêm do main.js (shell.openExternal e mostrar o painel)
function loginGoogle(urlLogin, { abrirNavegador, aoTerminar }) {
  if (servidor) servidor.close();

  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      encerrar();
      resolve({ erro: 'Tempo esgotado. Tente entrar de novo.' });
    }, TEMPO_MAXIMO_MS);

    function encerrar() {
      clearTimeout(timeout);
      if (servidor) servidor.close();
      servidor = null;
    }

    servidor = http.createServer((req, res) => {
      const url = new URL(req.url, `http://127.0.0.1:${PORTA_LOGIN}`);
      if (url.pathname !== '/callback') {
        res.writeHead(404).end();
        return;
      }

      const code = url.searchParams.get('code');
      const erro = url.searchParams.get('error_description') || url.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });

      if (code) {
        res.end(paginaRetorno('Login concluído', 'Pode fechar esta aba e voltar pro Nexo.'));
        resolve({ code });
      } else {
        res.end(paginaRetorno('Não deu certo', erro || 'O login foi cancelado.'));
        resolve({ erro: erro || 'Login cancelado.' });
      }

      encerrar();
      aoTerminar?.();
    });

    servidor.on('error', (err) => {
      encerrar();
      const ocupada = err.code === 'EADDRINUSE' ? ' Feche o FocoAprova Desktop se estiver fazendo login nele.' : '';
      resolve({ erro: `Não consegui abrir a porta ${PORTA_LOGIN} (${err.code}).${ocupada}` });
    });

    servidor.listen(PORTA_LOGIN, '127.0.0.1', () => abrirNavegador(urlLogin));
  });
}

module.exports = { loginGoogle };
