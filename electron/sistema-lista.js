// Lista liberada do módulo Sistema (%APPDATA%\Nexo\sistema.json).
//
// SEGURANÇA: o Nexo só abre sites e programas que estão nesta lista. Quem pede
// (botão, reconhecedor de voz ou o Groq) só consegue escolher um *id*; o
// destino real (URL, caminho do .exe ou id do app da Store) vem daqui, nunca
// do pedido. Texto falado só entra como termo de pesquisa, codificado num
// modelo de URL fixo. Nada passa por shell.
//
// Sem dependência do Electron: dá pra testar com `node`.
const path = require('path');

const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
// id de app da Store (AUMID): Família_hashDoPublicador!IdDoApp
const AUMID = /^[A-Za-z0-9.-]{1,100}_[a-z0-9]{1,20}![A-Za-z0-9._-]{1,60}$/;
const MAX_TERMO = 200;

// Pesquisas: modelos fixos no código, não configuráveis (o termo é o único dado variável)
const PESQUISAS = {
  youtube: { nome: 'YouTube', modelo: 'https://www.youtube.com/results?search_query=' },
  google: { nome: 'Google', modelo: 'https://www.google.com/search?q=' },
};

function texto(valor, max) {
  return typeof valor === 'string' && valor.trim() && valor.length <= max ? valor.trim() : null;
}

function apelidos(valor) {
  if (!Array.isArray(valor)) return [];
  return valor.map((a) => texto(a, 60)).filter(Boolean).slice(0, 15);
}

// só https, sem usuário/senha embutidos (https://user:pass@...)
function urlSegura(valor) {
  if (typeof valor !== 'string' || valor.length > 500) return null;
  let url;
  try {
    url = new URL(valor);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname) return null;
  return url.href;
}

// expande só %NOME% de variáveis de ambiente que existem; o resultado tem de
// ser um caminho absoluto de .exe
function caminhoExe(valor, env) {
  if (typeof valor !== 'string' || valor.length > 300) return null;
  let faltou = false;
  const expandido = valor.replace(/%([A-Za-z0-9_()]+)%/g, (_m, nome) => {
    const chave = Object.keys(env).find((k) => k.toLowerCase() === nome.toLowerCase());
    if (!chave) faltou = true;
    return chave ? env[chave] : '';
  });
  if (faltou || /[%"<>|*?\r\n]/.test(expandido)) return null;
  const normal = path.win32.normalize(expandido);
  if (!path.win32.isAbsolute(normal) || !/^[A-Za-z]:\\/.test(normal)) return null; // sem \\rede\...
  if (!/\.exe$/i.test(normal)) return null;
  return normal;
}

// Valida o JSON inteiro. Itens inválidos são ignorados (e listados em `erros`)
// em vez de derrubar a lista toda.
function validarLista(json, env = process.env) {
  const erros = [];
  const sites = [];
  const apps = [];
  const ids = new Set();

  if (!json || typeof json !== 'object') return { sites, apps, erros: ['O arquivo não é um objeto JSON.'] };

  const idOk = (item, onde, i) => {
    if (!item || typeof item !== 'object') {
      erros.push(`${onde}[${i}]: não é um objeto.`);
      return false;
    }
    if (!ID.test(item.id ?? '')) {
      erros.push(`${onde}[${i}]: id inválido (use letras minúsculas, números, "-" ou "_").`);
      return false;
    }
    if (ids.has(item.id)) {
      erros.push(`${onde}[${i}]: id "${item.id}" repetido.`);
      return false;
    }
    if (!texto(item.nome, 60)) {
      erros.push(`${item.id}: falta o "nome".`);
      return false;
    }
    return true;
  };

  (Array.isArray(json.sites) ? json.sites : []).forEach((s, i) => {
    if (!idOk(s, 'sites', i)) return;
    const url = urlSegura(s.url);
    if (!url) return erros.push(`${s.id}: a "url" precisa começar com https://.`);
    // "icone" opcional: URL https de uma imagem para usar no lugar do favicon
    const icone = s.icone === undefined ? null : urlSegura(s.icone);
    if (s.icone !== undefined && !icone) erros.push(`${s.id}: o "icone" precisa começar com https:// (ignorado).`);
    ids.add(s.id);
    sites.push({ id: s.id, nome: s.nome.trim(), apelidos: apelidos(s.apelidos), url, icone });
  });

  (Array.isArray(json.apps) ? json.apps : []).forEach((a, i) => {
    if (!idOk(a, 'apps', i)) return;
    const temExe = a.exe !== undefined;
    const temLoja = a.loja !== undefined;
    if (temExe === temLoja) return erros.push(`${a.id}: use "exe" OU "loja" (um dos dois).`);
    let abrir;
    if (temExe) {
      const exe = caminhoExe(a.exe, env);
      if (!exe) return erros.push(`${a.id}: "exe" precisa ser o caminho completo de um .exe.`);
      abrir = { tipo: 'exe', exe };
    } else {
      if (typeof a.loja !== 'string' || !AUMID.test(a.loja)) return erros.push(`${a.id}: "loja" não é um id de app válido.`);
      abrir = { tipo: 'loja', aumid: a.loja };
    }
    ids.add(a.id);
    apps.push({ id: a.id, nome: a.nome.trim(), apelidos: apelidos(a.apelidos), abrir });
  });

  return { sites, apps, erros };
}

// Monta a URL de pesquisa. O termo é só texto: controle removido, tamanho
// limitado e codificado como parâmetro.
function urlPesquisa(onde, termo) {
  const p = PESQUISAS[onde];
  if (!p) return null;
  if (typeof termo !== 'string') return null;
  const limpo = termo.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TERMO);
  if (!limpo) return null;
  return p.modelo + encodeURIComponent(limpo);
}

// visão pública da lista (para a interface e para o reconhecedor): sem caminhos
function resumo(lista) {
  return {
    sites: lista.sites.map(({ id, nome, apelidos: a }) => ({ id, nome, apelidos: a })),
    apps: lista.apps.map(({ id, nome, apelidos: a }) => ({ id, nome, apelidos: a })),
    pesquisas: Object.entries(PESQUISAS).map(([id, { nome }]) => ({ id, nome })),
    erros: lista.erros,
  };
}

module.exports = { validarLista, urlPesquisa, urlSegura, caminhoExe, resumo, ID, AUMID, PESQUISAS };
