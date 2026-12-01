// Preferências do Nexo em %APPDATA%\Nexo\preferencias.json.
// Só chaves conhecidas, cada uma com valor padrão e validador: o arquivo (ou a
// tela de Configurações) nunca injeta outra coisa.
const fs = require('fs');
const path = require('path');

const MODULOS = ['inicio', 'foco', 'casa', 'musica', 'sistema'];
const ICONES_CASA = ['lampada', 'tomada', 'ventilador', 'ar', 'projetor', 'tv', 'energia'];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
// acelerador do Electron com pelo menos um modificador: "CommandOrControl+Shift+Space"
const MODIFICADOR = /^(CommandOrControl|Control|Ctrl|Alt|Shift|Super)$/;
const TECLA = /^([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Tab|Backspace|Delete|Insert|Return|Enter|Up|Down|Left|Right|Home|End|PageUp|PageDown|Escape|Plus|[,.;/\\'`\[\]=-])$/;

function atalhoValido(v) {
  if (typeof v !== 'string' || v.length > 80) return false;
  const partes = v.split('+');
  if (partes.length < 2) return false;
  const tecla = partes.pop();
  return TECLA.test(tecla) && partes.every((p) => MODIFICADOR.test(p)) && new Set(partes).size === partes.length;
}

function apelidosValidos(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const entradas = Object.entries(v);
  return (
    entradas.length <= 60 &&
    entradas.every(
      ([id, a]) =>
        ID.test(id) &&
        a &&
        typeof a === 'object' &&
        (a.nome === undefined || (typeof a.nome === 'string' && a.nome.trim().length > 0 && a.nome.length <= 40)) &&
        (a.icone === undefined || ICONES_CASA.includes(a.icone)),
    )
  );
}

const CHAVES = {
  // Geral
  atalho: { padrao: 'CommandOrControl+Shift+Space', valido: atalhoValido },
  monitor: { padrao: 'principal', valido: (v) => typeof v === 'string' && /^(principal|\d{1,20})$/.test(v) },
  reduzirAnimacoes: { padrao: false, valido: (v) => typeof v === 'boolean' },
  ondasReais: { padrao: true, valido: (v) => typeof v === 'boolean' },
  // letra sincronizada da música no centro da ilha (LRCLIB)
  letraNaIlha: { padrao: true, valido: (v) => typeof v === 'boolean' },
  // cidade do clima na aba Início (texto livre, só o nome vai para o Open-Meteo)
  cidade: { padrao: '', valido: (v) => typeof v === 'string' && v.length <= 80 && !/[<>]/.test(v) },
  // Aparência
  pilulaMostra: { padrao: 'ambos', valido: (v) => ['ambos', 'timer', 'musica', 'nada'].includes(v) },
  ordemAbas: {
    padrao: MODULOS,
    valido: (v) => Array.isArray(v) && v.length === MODULOS.length && MODULOS.every((m) => v.includes(m)),
  },
  // Foco
  notificacoesFoco: { padrao: true, valido: (v) => typeof v === 'boolean' },
  // Casa: nome e ícone por aparelho, sem tocar no devices.json (que tem as chaves)
  casaApelidos: { padrao: {}, valido: apelidosValidos },
  // Assistente: bipe quando ouve "Oi, Nexo"
  somAtivacao: { padrao: true, valido: (v) => typeof v === 'boolean' },
  // depois de responder, continua ouvindo alguns segundos sem precisar de "Oi, Nexo"
  conversaContinua: { padrao: true, valido: (v) => typeof v === 'boolean' },
  // Sistema
  duplicarAoBloquear: { padrao: true, valido: (v) => typeof v === 'boolean' },
};

const copia = (v) => JSON.parse(JSON.stringify(v));

class Preferencias {
  constructor(pasta) {
    this.arquivo = path.join(pasta, 'preferencias.json');
    this.valores = Object.fromEntries(Object.entries(CHAVES).map(([k, c]) => [k, copia(c.padrao)]));
    try {
      const salvo = JSON.parse(fs.readFileSync(this.arquivo, 'utf8'));
      // aba Início nova: a ordem salva antes dela continua valendo, com o Início na frente
      if (Array.isArray(salvo?.ordemAbas) && !salvo.ordemAbas.includes('inicio')) salvo.ordemAbas = ['inicio', ...salvo.ordemAbas];
      for (const [k, c] of Object.entries(CHAVES)) {
        if (salvo && c.valido(salvo[k])) this.valores[k] = salvo[k];
      }
    } catch {
      /* primeira vez ou arquivo inválido: fica com os padrões */
    }
  }

  todas() {
    return copia(this.valores);
  }

  obter(chave) {
    return copia(this.valores[chave]);
  }

  // devolve false se a chave ou o valor não forem válidos
  definir(chave, valor) {
    const c = CHAVES[chave];
    if (!c || !c.valido(valor)) return false;
    this.valores[chave] = copia(valor);
    fs.mkdirSync(path.dirname(this.arquivo), { recursive: true });
    fs.writeFileSync(this.arquivo, JSON.stringify(this.valores, null, 2));
    return true;
  }
}

module.exports = { Preferencias, CHAVES, ICONES_CASA, atalhoValido };
