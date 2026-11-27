// Escuta o canal de eventos do assistente (SSE em /eventos) e repassa cada
// evento ("estado", "ativado", "texto", "erro"...) para quem pediu.
// Reconecta sozinho quando o servidor reinicia. Só o processo principal tem o token.
const http = require('http');

class EventosAssistente {
  constructor({ servidor, aoEvento }) {
    this.servidor = servidor; // ServidorPython do assistente
    this.aoEvento = aoEvento;
    this.req = null;
    this.timer = null;
    this.ativo = false;
    this.ultimoEstado = null;
  }

  iniciar() {
    this.ativo = true;
    this.conectar();
  }

  parar() {
    this.ativo = false;
    clearTimeout(this.timer);
    this.req?.destroy();
    this.req = null;
  }

  tentarDepois(ms = 2000) {
    clearTimeout(this.timer);
    if (this.ativo) this.timer = setTimeout(() => this.conectar(), ms);
  }

  conectar() {
    if (!this.ativo || this.req) return;
    if (this.servidor.status.estado !== 'online' || !this.servidor.token) return this.tentarDepois();
    const req = http.get(
      { host: '127.0.0.1', port: this.servidor.porta, path: '/eventos', headers: { 'X-Nexo-Token': this.servidor.token } },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return;
        }
        res.setEncoding('utf8');
        let buffer = '';
        res.on('data', (parte) => {
          buffer += parte;
          let fim;
          while ((fim = buffer.indexOf('\n\n')) >= 0) {
            const bloco = buffer.slice(0, fim);
            buffer = buffer.slice(fim + 2);
            const linha = bloco.split('\n').find((l) => l.startsWith('data: '));
            if (!linha) continue; // ping
            try {
              const ev = JSON.parse(linha.slice(6));
              if (ev.tipo === 'estado') this.ultimoEstado = ev.dados;
              this.aoEvento(ev);
            } catch {
              /* evento malformado: ignora */
            }
          }
        });
      },
    );
    this.req = req;
    const fechou = () => {
      if (this.req !== req) return;
      this.req = null;
      this.tentarDepois();
    };
    req.on('error', fechou);
    req.on('close', fechou);
  }
}

module.exports = { EventosAssistente };
