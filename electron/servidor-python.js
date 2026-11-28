// Ciclo de vida dos servidores Python do Nexo: a Casa (casa-server/nexo_casa,
// porta 8765) e o assistente (assistente-server/nexo_assistente, porta 8766).
// São processos separados de propósito: se um cair, o outro segue no ar.
//
// - Ao abrir o Nexo: procura um Python com as dependências, sobe o servidor e
//   espera o /health. Se já houver um servidor nosso na porta, reaproveita.
// - Ao fechar: encerra a árvore de processos (taskkill /T).
// - Qualquer falha vira estado "offline" com o motivo; nunca lança pra cima,
//   então o resto do Nexo segue funcionando sem aquele servidor.
//
// Não depende do Electron (dá pra testar com `node`). Só este processo lê o
// token: a interface pede tudo por IPC e nunca vê o segredo.
const { spawn, execFile, spawnSync } = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

const HOST = '127.0.0.1';
const ESPERA_SUBIDA_MS = 20000;
const TIMEOUT_REQ_MS = 20000; // comando IR pela nuvem pode demorar alguns segundos

// o que muda entre um servidor e outro
const PERFIS = {
  casa: {
    rotulo: 'Casa',
    de: 'da Casa',
    app: 'nexo-casa',
    modulo: 'nexo_casa',
    porta: 8765,
    imports: 'import fastapi, uvicorn, tinytuya',
    envDir: 'NEXO_CASA_DIR',
    envPorta: 'NEXO_CASA_PORTA',
  },
  assistente: {
    rotulo: 'assistente',
    de: 'do assistente',
    app: 'nexo-assistente',
    modulo: 'nexo_assistente',
    porta: 8766,
    imports: 'import fastapi, uvicorn, pycaw',
    envDir: 'NEXO_ASSISTENTE_DIR',
    envPorta: 'NEXO_ASSISTENTE_PORTA',
  },
};

function executar(cmd, args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, windowsHide: true }, (erro, stdout, stderr) =>
      resolve({ ok: !erro, codigo: erro?.code, stdout: String(stdout), stderr: String(stderr) }),
    );
  });
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

class ServidorPython extends EventEmitter {
  constructor({ perfil, pastaServidor, pastaDados, porta, python, dev } = {}) {
    super();
    this.perfil = PERFIS[perfil];
    if (!this.perfil) throw new Error(`Perfil de servidor desconhecido: ${perfil}`);
    porta ??= this.perfil.porta;
    this.pastaServidor = pastaServidor;
    this.pastaDados = pastaDados;
    this.porta = porta;
    this.pythonPreferido = python || process.env.NEXO_PYTHON || null;
    this.dev = !!dev;
    this.base = `http://${HOST}:${porta}`;
    this.proc = null;
    this.pidServidor = null;
    this.token = null;
    this.saidaErro = '';
    this.encerrando = false;
    this.iniciando = null;
    this.status = { estado: 'parado', motivo: null };
  }

  setStatus(estado, motivo = null) {
    this.status = { estado, motivo };
    this.emit('status', this.status);
  }

  // ------------------------------------------------------------ subida
  iniciar() {
    // chamadas repetidas (ex.: botão "tentar de novo") esperam a mesma tentativa
    if (!this.iniciando) {
      this.iniciando = this._iniciar().finally(() => {
        this.iniciando = null;
      });
    }
    return this.iniciando;
  }

  async _iniciar() {
    this.encerrando = false;
    this.setStatus('iniciando');
    try {
      const existente = await this.health();
      if (existente?.app === this.perfil.app) {
        this.pidServidor = existente.pid || null;
      } else if (existente) {
        return this.setStatus('offline', `A porta ${this.porta} está ocupada por outro programa.`);
      } else {
        const python = await this.acharPython();
        if (python.erro) return this.setStatus('offline', python.erro);
        await this.subir(python);
      }
      this.token = this.lerToken();
      if (!this.token) return this.setStatus('offline', `Não encontrei o token ${this.perfil.de}.`);
      this.setStatus('online');
    } catch (e) {
      this.setStatus('offline', e.message || String(e));
    }
    return this.status;
  }

  async acharPython() {
    const candidatos = [];
    if (this.pythonPreferido) candidatos.push({ cmd: this.pythonPreferido, args: [] });
    candidatos.push({ cmd: 'py', args: ['-3'] }, { cmd: 'python', args: [] }, { cmd: 'python3', args: [] });

    let achouSemDeps = null;
    for (const c of candidatos) {
      const versao = await executar(c.cmd, [...c.args, '--version'], 8000);
      // o "python.exe" falso da Microsoft Store não responde --version com sucesso
      if (!versao.ok || !/Python 3/.test(versao.stdout + versao.stderr)) continue;
      const deps = await executar(c.cmd, [...c.args, '-c', this.perfil.imports], 20000);
      if (deps.ok) return c;
      achouSemDeps ??= c;
    }
    if (achouSemDeps) {
      return {
        erro:
          'Faltam bibliotecas do Python. Rode: ' +
          `pip install -r "${path.join(this.pastaServidor, 'requirements.txt')}"`,
      };
    }
    return { erro: 'Python 3 não encontrado. Instale em python.org (marque "Add to PATH").' };
  }

  async subir({ cmd, args }) {
    this.saidaErro = '';
    fs.mkdirSync(this.pastaDados, { recursive: true });
    const proc = spawn(cmd, [...args, '-m', this.perfil.modulo], {
      cwd: this.pastaServidor,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        ...process.env,
        [this.perfil.envDir]: this.pastaDados,
        [this.perfil.envPorta]: String(this.porta),
        PYTHONUNBUFFERED: '1',
        PYTHONIOENCODING: 'utf-8',
        // o OpenBLAS (numpy/Vosk) reserva buffers por núcleo: ~870 MB à toa. Aqui o
        // numpy só mede volume; o Kokoro usa as threads do próprio onnxruntime.
        OPENBLAS_NUM_THREADS: '1',
        OMP_NUM_THREADS: '1',
        // dev: o assistente loga o texto reconhecido (nunca áudio); instalado, nada
        ...(this.dev ? { NEXO_DEV: '1' } : {}),
      },
    });
    this.proc = proc;

    let saiu = null;
    proc.stderr.on('data', (d) => {
      this.saidaErro = (this.saidaErro + d.toString()).slice(-2000);
    });
    proc.on('error', (e) => {
      saiu = e.message;
    });
    proc.on('exit', (codigo) => {
      saiu ??= `o servidor fechou (código ${codigo})`;
      if (this.proc === proc) this.proc = null;
      // caiu depois de estar no ar: avisa a interface (ex.: "Casa offline")
      if (!this.encerrando && this.status.estado === 'online') {
        this.setStatus('offline', `O servidor ${this.perfil.de} parou. ${this.ultimaLinhaErro()}`.trim());
      }
    });

    const limite = Date.now() + ESPERA_SUBIDA_MS;
    while (Date.now() < limite) {
      if (saiu) throw new Error(`Não consegui iniciar o servidor ${this.perfil.de}: ${saiu}. ${this.ultimaLinhaErro()}`.trim());
      const h = await this.health(800);
      if (h?.app === this.perfil.app) {
        this.pidServidor = h.pid || proc.pid;
        return;
      }
      await esperar(300);
    }
    this.matar();
    throw new Error(`O servidor ${this.perfil.de} não respondeu a tempo.`);
  }

  ultimaLinhaErro() {
    const linhas = this.saidaErro.trim().split(/\r?\n/).filter(Boolean);
    return linhas.at(-1) || '';
  }

  lerToken() {
    try {
      return fs.readFileSync(path.join(this.pastaDados, 'token'), 'utf8').trim() || null;
    } catch {
      return null;
    }
  }

  // ------------------------------------------------------------ requisições
  async health(timeout = 1500) {
    try {
      const r = await fetch(`${this.base}/health`, { signal: AbortSignal.timeout(timeout) });
      if (!r.ok) return { app: 'desconhecido' };
      return await r.json().catch(() => ({ app: 'desconhecido' }));
    } catch {
      return null; // nada escutando
    }
  }

  // sempre resolve { ok, status, dados?, erro? }: a interface não precisa de try/catch
  async requisitar(metodo, caminho, corpoJson) {
    if (this.status.estado !== 'online') {
      return { ok: false, status: 0, erro: this.status.motivo || `${this.perfil.rotulo} offline` };
    }
    try {
      const headers = { 'X-Nexo-Token': this.token };
      if (corpoJson !== undefined) headers['Content-Type'] = 'application/json';
      const r = await fetch(this.base + caminho, {
        method: metodo,
        headers,
        body: corpoJson === undefined ? undefined : JSON.stringify(corpoJson),
        signal: AbortSignal.timeout(TIMEOUT_REQ_MS),
      });
      const corpo = await r.json().catch(() => ({}));
      if (r.status === 401) {
        // token trocado em disco (ex.: apagaram o arquivo): relê uma vez
        const novo = this.lerToken();
        if (novo && novo !== this.token) {
          this.token = novo;
          return this.requisitar(metodo, caminho, corpoJson);
        }
      }
      if (!r.ok) {
        const detalhe = Array.isArray(corpo.detail) ? 'Pedido inválido' : corpo.detail; // 422 do pydantic
        return { ok: false, status: r.status, erro: detalhe || `Erro ${r.status}` };
      }
      return { ok: true, status: r.status, dados: corpo };
    } catch (e) {
      // servidor sumiu sem o evento exit (ex.: reaproveitado e fechado por fora)
      if (!(await this.health())) this.setStatus('offline', `O servidor ${this.perfil.de} não está respondendo.`);
      const tempo = e.name === 'TimeoutError';
      return { ok: false, status: 0, erro: tempo ? 'O aparelho demorou demais para responder.' : this.status.motivo };
    }
  }

  // ------------------------------------------------------------ encerramento
  // síncrono de propósito: roda no will-quit, antes do processo do Electron morrer
  encerrar() {
    this.encerrando = true;
    this.matar();
    this.setStatus('parado');
  }

  matar() {
    const pids = new Set([this.proc?.pid, this.pidServidor].filter(Boolean));
    for (const pid of pids) {
      if (process.platform === 'win32') {
        // caminho completo: não depende do PATH do usuário
        const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
        spawnSync(taskkill, ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
      } else {
        try {
          process.kill(pid);
        } catch {
          /* já tinha saído */
        }
      }
    }
    this.proc = null;
    this.pidServidor = null;
  }
}

module.exports = { ServidorPython, PERFIS };
