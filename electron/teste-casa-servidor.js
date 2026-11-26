// Teste do ciclo de vida do servidor da Casa, sem Electron: `npm run test:casa`.
// Só faz leituras (GET /devices); não liga nem desliga nenhum aparelho.
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { ServidorCasa } = require('./casa-servidor');

const PORTA = 18765; // porta de teste, pra não colidir com um Nexo aberto
const pastaServidor = path.join(__dirname, '..', 'casa-server');
const pastaDados = path.join(process.env.APPDATA, 'Nexo', 'casa');

let falhas = 0;
function confere(condicao, descricao, extra = '') {
  console.log(`${condicao ? '  ok ' : 'FALHOU'}  ${descricao}${extra ? `  (${extra})` : ''}`);
  if (!condicao) falhas++;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const novo = (opcoes = {}) => new ServidorCasa({ pastaServidor, pastaDados, porta: PORTA, ...opcoes });

async function pidVivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  console.log('1) Sobe, responde e encerra');
  let s = novo();
  let t = Date.now();
  await s.iniciar();
  confere(s.status.estado === 'online', 'ficou online', `${Date.now() - t} ms, motivo: ${s.status.motivo}`);
  const pid = s.pidServidor;
  const r = await s.requisitar('GET', '/devices');
  confere(r.ok && Array.isArray(r.dados.devices), 'GET /devices com token', `${r.dados?.devices?.length} aparelhos`);
  const semToken = await fetch(`http://127.0.0.1:${PORTA}/devices`);
  confere(semToken.status === 401, 'sem token dá 401');
  s.encerrar();
  await esperar(500);
  confere(!(await s.health()), 'porta liberada depois de encerrar');
  confere(!(await pidVivo(pid)), 'processo Python encerrado', `pid ${pid}`);

  console.log('2) Reaproveita servidor que sobrou (app fechado à força) e encerra ao sair');
  const orfao = spawn('py', ['-3', '-m', 'nexo_casa'], {
    cwd: pastaServidor,
    windowsHide: true,
    env: { ...process.env, NEXO_CASA_DIR: pastaDados, NEXO_CASA_PORTA: String(PORTA) },
  });
  for (let i = 0; i < 40 && !(await novo().health()); i++) await esperar(250);
  s = novo();
  t = Date.now();
  await s.iniciar();
  confere(s.status.estado === 'online', 'reaproveitou o servidor existente', `${Date.now() - t} ms`);
  s.encerrar();
  await esperar(500);
  confere(!(await s.health()), 'encerrou o servidor reaproveitado');
  confere(orfao.exitCode !== null || orfao.signalCode !== null || !(await pidVivo(orfao.pid)), 'processo órfão morreu');

  console.log('3) Servidor cai depois de online -> vira offline');
  s = novo();
  await s.iniciar();
  const eventos = [];
  s.on('status', (st) => eventos.push(st));
  s.matar(); // simula crash (sem marcar "encerrando")
  await esperar(800);
  confere(s.status.estado === 'offline', 'status offline após queda', s.status.motivo);
  const depois = await s.requisitar('GET', '/devices');
  confere(!depois.ok && depois.erro, 'requisição offline devolve erro sem lançar', depois.erro);
  s.encerrar();

  console.log('4) Python inexistente');
  const pathOriginal = process.env.PATH;
  process.env.PATH = ''; // nem py nem python acháveis
  s = novo({ python: 'C:\\nao\\existe\\python.exe' });
  await s.iniciar();
  process.env.PATH = pathOriginal;
  confere(s.status.estado === 'offline', 'offline sem Python', s.status.motivo);

  console.log('5) Porta ocupada por outro programa');
  const intruso = http.createServer((_q, res) => res.writeHead(404).end()).listen(PORTA, '127.0.0.1');
  await esperar(200);
  s = novo();
  await s.iniciar();
  confere(s.status.estado === 'offline', 'offline com porta ocupada', s.status.motivo);
  intruso.close();

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
  process.exit(falhas ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
