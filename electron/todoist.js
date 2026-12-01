// Todoist (API v1): tarefas de hoje e atrasadas, adicionar, concluir e desfazer.
//
// - O token pessoal fica em %APPDATA%\Nexo\todoist\token.bin, cifrado com o
//   safeStorage do Windows (DPAPI). Nunca vai para a interface nem para o git.
// - Só estas rotas são usadas: /user (testar o token), /tasks/filter (hoje),
//   POST /tasks (adicionar), /tasks/{id}/close e /reopen (concluir e desfazer).
// - Nada de tarefa é gravado no PC: o Nexo lê do Todoist na hora.
// Sem import do Electron: o cofre e o fetch são injetados (dá para testar com node).
const fs = require('fs');
const path = require('path');

const API = 'https://api.todoist.com/api/v1';
const TOKEN_VALIDO = /^[0-9a-f]{40}$/i;
const ID_VALIDO = /^[A-Za-z0-9_-]{1,64}$/;
const FILTRO_HOJE = 'today | overdue';
class ErroTodoist extends Error {
  constructor(mensagem, status = 0) {
    super(mensagem);
    this.status = status;
  }
}

class Todoist {
  constructor({ pastaDados, cofre, fetch: f = globalThis.fetch }) {
    this.pasta = pastaDados;
    this.arquivo = path.join(pastaDados, 'token.bin');
    this.cofre = cofre;
    this.fetch = f;
    this.token = undefined; // undefined = ainda não leu do disco
  }

  // ---------------------------------------------------------------- token
  lerToken() {
    if (this.token !== undefined) return this.token;
    this.token = null;
    try {
      if (fs.existsSync(this.arquivo) && this.cofre.disponivel()) this.token = this.cofre.decifrar(fs.readFileSync(this.arquivo));
    } catch {
      this.token = null; // de outro usuário/PC ou corrompido: pede o token de novo
    }
    return this.token;
  }

  situacao() {
    return { conectado: !!this.lerToken(), cofre: this.cofre.disponivel() };
  }

  async salvarToken(token) {
    const limpo = String(token ?? '').trim();
    if (!TOKEN_VALIDO.test(limpo)) return { ok: false, erro: 'O token do Todoist tem 40 caracteres (letras de a-f e números).' };
    if (!this.cofre.disponivel()) return { ok: false, erro: 'O Windows não liberou a criptografia para guardar o token.' };
    try {
      const usuario = await this.chamar('GET', '/user', null, limpo);
      fs.mkdirSync(this.pasta, { recursive: true });
      fs.writeFileSync(this.arquivo, this.cofre.cifrar(limpo));
      this.token = limpo;
      return { ok: true, dados: { nome: usuario?.full_name ?? null } };
    } catch (e) {
      return { ok: false, erro: e.status === 401 || e.status === 403 ? 'O Todoist recusou esse token.' : e.message };
    }
  }

  apagarToken() {
    this.token = null;
    fs.rmSync(this.arquivo, { force: true });
  }

  // ---------------------------------------------------------------- API
  async chamar(metodo, rota, corpo, token = this.lerToken()) {
    if (!token) throw new ErroTodoist('Conecte o Todoist nas Configurações.', 401);
    let r;
    try {
      r = await this.fetch(API + rota, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
        signal: AbortSignal.timeout(12000),
      });
    } catch {
      throw new ErroTodoist('Sem conexão com o Todoist.');
    }
    if (r.status === 401 || r.status === 403) throw new ErroTodoist('O Todoist recusou o token. Conecte de novo nas Configurações.', r.status);
    if (r.status === 429) throw new ErroTodoist('O Todoist pediu uma pausa. Tente em instantes.', 429);
    if (!r.ok) throw new ErroTodoist(`O Todoist respondeu ${r.status}.`, r.status);
    return r.status === 204 ? null : r.json();
  }

  // páginas da API v1 ({ results, next_cursor }), até 500 itens
  async todas(rota, params = {}) {
    const itens = [];
    let cursor = null;
    for (let pagina = 0; pagina < 5; pagina++) {
      const q = new URLSearchParams({ limit: '100', ...params, ...(cursor ? { cursor } : {}) });
      const r = await this.chamar('GET', `${rota}?${q}`);
      itens.push(...(r?.results ?? []));
      cursor = r?.next_cursor;
      if (!cursor) break;
    }
    return itens;
  }

  // nomes de projetos e seções (para mostrar "Meu dia / Prioridade"), 10 min em cache
  async nomes() {
    if (this._nomes && Date.now() - this._nomes.em < 10 * 60 * 1000) return this._nomes;
    const [projetos, secoes] = await Promise.all([this.todas('/projects'), this.todas('/sections')]);
    this._nomes = {
      em: Date.now(),
      projetos: new Map(projetos.map((p) => [String(p.id), { nome: p.name, caixa: !!p.is_inbox_project || !!p.inbox_project }])),
      secoes: new Map(secoes.map((x) => [String(x.id), { nome: x.name, ordem: x.section_order ?? x.order ?? 0, projeto: String(x.project_id) }])),
      ordemProjetos: projetos.map((p) => String(p.id)),
    };
    return this._nomes;
  }

  async projetos() {
    const { projetos } = await this.nomes();
    return [...projetos].map(([id, p]) => ({ id, nome: p.nome, caixa: p.caixa }));
  }

  // filtro: { tipo: 'hoje' | 'semana' | 'projeto', projeto?: id }
  async tarefas(filtro = { tipo: 'hoje' }) {
    const tipo = ['hoje', 'semana', 'projeto'].includes(filtro?.tipo) ? filtro.tipo : 'hoje';
    let brutas;
    if (tipo === 'projeto') {
      if (!ID_VALIDO.test(String(filtro.projeto ?? ''))) throw new ErroTodoist('Escolha o projeto nas Configurações.');
      brutas = await this.todas('/tasks', { project_id: String(filtro.projeto) });
    } else {
      // a sintaxe dos filtros é a do Todoist em inglês
      brutas = await this.todas('/tasks/filter', { query: tipo === 'semana' ? 'overdue | 7 days' : FILTRO_HOJE, lang: 'en' });
    }
    const { projetos, secoes } = await this.nomes().catch(() => ({ projetos: new Map(), secoes: new Map() }));
    const hojeISO = new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD local
    const lista = brutas
      .filter((t) => !t.checked && !t.is_deleted && !t.parent_id) // subtarefas ficam no Todoist
      .map((t) => {
        // "2026-12-10" ou "2026-12-10T14:00:00" (com horário); datetime quando vem com fuso
        const quando = t.due?.datetime ? new Date(t.due.datetime) : null;
        const data = quando ? quando.toLocaleDateString('sv-SE') : (t.due?.date ?? '').slice(0, 10) || null;
        const hora = quando
          ? quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
          : (t.due?.date ?? '').length > 10
            ? t.due.date.slice(11, 16)
            : null;
        const secao = t.section_id ? secoes.get(String(t.section_id)) : null;
        return {
          id: String(t.id),
          titulo: t.content,
          descricao: String(t.description ?? '').split('\n')[0].slice(0, 160) || null,
          prioridade: t.priority ?? 1, // 4 = urgente (p1 no app)
          data,
          hora,
          atrasada: !!data && data < hojeISO,
          recorrente: !!t.due?.is_recurring,
          projeto: projetos.get(String(t.project_id))?.nome ?? null,
          secao: secao?.nome ?? null,
          ordemSecao: secao ? secao.ordem : -1,
          ordem: t.child_order ?? t.order ?? 0,
        };
      });
    if (tipo === 'projeto') {
      // como no quadro do Todoist: por seção, na ordem das tarefas
      return lista.sort((a, b) => a.ordemSecao - b.ordemSecao || a.ordem - b.ordem);
    }
    // atrasadas, depois por dia e horário, depois prioridade
    return lista.sort(
      (a, b) =>
        b.atrasada - a.atrasada ||
        (a.data ?? '9999').localeCompare(b.data ?? '9999') ||
        (a.hora ?? '99').localeCompare(b.hora ?? '99') ||
        b.prioridade - a.prioridade,
    );
  }

  // compatível: só hoje e atrasadas (voz "o que tenho pra hoje?")
  hoje() {
    return this.tarefas({ tipo: 'hoje' });
  }

  // Como a caixa "Adicionar tarefa" do Todoist na visão Hoje: o texto é lido pela
  // adição rápida do próprio Todoist ("pagar a luz amanhã 9h", "#Projeto", "p1"),
  // e sem data a tarefa entra para hoje. `quando` (da voz) vira a data, se vier.
  async adicionar(texto, quando = null) {
    const conteudo = String(texto ?? '').trim().slice(0, 500);
    if (!conteudo) throw new ErroTodoist('Diga o que adicionar.');
    const prazo = String(quando ?? '').trim().slice(0, 100);
    const t = await this.chamar('POST', '/tasks/quick', { text: prazo ? `${conteudo} ${prazo}` : conteudo });
    let due = t?.due ?? null;
    if (!due && t?.id) {
      const atualizada = await this.chamar('POST', `/tasks/${encodeURIComponent(t.id)}`, { due_string: 'today', due_lang: 'en' });
      due = atualizada?.due ?? { string: 'hoje' };
    }
    return { id: String(t.id), titulo: t.content, quando: due?.string ?? null };
  }

  async concluir(id) {
    if (!ID_VALIDO.test(String(id))) throw new ErroTodoist('Tarefa inválida.');
    await this.chamar('POST', `/tasks/${encodeURIComponent(id)}/close`);
    return { id: String(id) };
  }

  async reabrir(id) {
    if (!ID_VALIDO.test(String(id))) throw new ErroTodoist('Tarefa inválida.');
    await this.chamar('POST', `/tasks/${encodeURIComponent(id)}/reopen`);
    return { id: String(id) };
  }
}

module.exports = { Todoist, ErroTodoist, TOKEN_VALIDO };
