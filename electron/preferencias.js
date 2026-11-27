// Preferências do Nexo em %APPDATA%\Nexo\preferencias.json.
// Só chaves conhecidas, com tipo e valor padrão: o arquivo nunca injeta outra coisa.
const fs = require('fs');
const path = require('path');

const PADROES = {
  duplicarAoBloquear: true, // Sistema: "Ao bloquear: duplicar telas"
};

class Preferencias {
  constructor(pasta) {
    this.arquivo = path.join(pasta, 'preferencias.json');
    this.valores = { ...PADROES };
    try {
      const salvo = JSON.parse(fs.readFileSync(this.arquivo, 'utf8'));
      for (const [k, padrao] of Object.entries(PADROES)) {
        if (typeof salvo?.[k] === typeof padrao) this.valores[k] = salvo[k];
      }
    } catch {
      /* primeira vez ou arquivo inválido: fica com os padrões */
    }
  }

  todas() {
    return { ...this.valores };
  }

  obter(chave) {
    return this.valores[chave];
  }

  // devolve false se a chave ou o tipo não forem válidos
  definir(chave, valor) {
    if (!(chave in PADROES) || typeof valor !== typeof PADROES[chave]) return false;
    this.valores[chave] = valor;
    fs.mkdirSync(path.dirname(this.arquivo), { recursive: true });
    fs.writeFileSync(this.arquivo, JSON.stringify(this.valores, null, 2));
    return true;
  }
}

module.exports = { Preferencias, PADROES };
