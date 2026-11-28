"""Entendimento dos pedidos (etapa c).

1. Reconhecedor LOCAL por padrões (sem internet, sem gastar cota): hora/data,
   música, volume, abrir site/app, pesquisa, Pomodoro, aparelhos, bloquear, print.
2. Se não reconhecer, o Groq com tool calling. As tools vêm do catálogo de ações
   que a pílula manda (registro de ações: foco.*, casa.*, musica.*, sistema.*).

SEGURANÇA: o resultado é sempre um PLANO de ações do catálogo, com argumentos
validados contra o schema (enum, tipo, faixa). Nada aqui executa comandos,
abre caminhos ou URLs: quem executa é a pílula, pelo registro de ações, e o
Sistema só abre o que está na lista liberada.
"""
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request

from .clima import ErroClima, clima

GROQ_CHAT = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODELOS = "https://api.groq.com/openai/v1/models"
# preferência: modelos do plano gratuito com bom tool calling
# (medido em 27/11/2026: gpt-oss-120b é o mais rápido e acerta as ferramentas; gpt-oss-20b erra o formato das chamadas)
PREFERIDOS = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "llama-3.3-70b-versatile", "qwen/qwen3-32b"]
LIMITE_429 = "Atingi meu limite por agora, tenta de novo em instantes."

PERSONALIDADE = (
    "Você é o Nexo, assistente de voz de um PC com Windows. Personalidade: calma, direta e com um pouco de humor leve, "
    "sem exagero; não imita nenhum personagem nem pessoa real. Responda SEMPRE em português do Brasil, em UMA frase curta "
    "(até ~15 palavras), sem emojis nem markdown, porque a resposta é falada.\n"
    "Regras:\n"
    "- Para agir, use SOMENTE as ferramentas disponíveis.\n"
    "- Pedido com várias partes (\"liga X e começa Y\"): chame TODAS as ferramentas necessárias, uma por vez.\n"
    "- Nunca invente ids: use exatamente os valores dos enums.\n"
    "- Se o pedido for ambíguo (ex.: mais de um aparelho possível) ou faltar informação, NÃO chute: chame `perguntar`.\n"
    "- Pergunta geral ou conversa (curiosidade, conta, definição): responda você mesma, em uma frase, sem ferramenta.\n"
    "- Pedido de AÇÃO que nenhuma ferramenta faz: diga em uma frase que ainda não sabe fazer isso.\n"
    "- casa.ir: use SOMENTE um comando da lista daquele aparelho.\n"
    "- Volume do Windows é sistema.*; o Spotify toca com musica.tocar."
)


# ---------------------------------------------------------------- texto
def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s))
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = re.sub(r"[^a-z0-9%]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


UNIDADES = {"zero": 0, "um": 1, "uma": 1, "dois": 2, "duas": 2, "tres": 3, "quatro": 4, "cinco": 5, "seis": 6, "sete": 7, "oito": 8, "nove": 9}
ESPECIAIS = {"dez": 10, "onze": 11, "doze": 12, "treze": 13, "catorze": 14, "quatorze": 14, "quinze": 15, "dezesseis": 16, "dezessete": 17, "dezoito": 18, "dezenove": 19}
DEZENAS = {"vinte": 20, "trinta": 30, "quarenta": 40, "cinquenta": 50, "sessenta": 60, "setenta": 70, "oitenta": 80, "noventa": 90, "cem": 100}


def numero(texto: str):
    """'cinquenta e cinco' -> 55, '30%' -> 30, 'cem' -> 100. None se não houver número."""
    m = re.search(r"\b(\d{1,3})\b", texto)
    if m:
        return int(m.group(1))
    total, achou = 0, False
    for p in texto.split():
        if p in DEZENAS:
            total += DEZENAS[p]
            achou = True
        elif p in ESPECIAIS:
            total += ESPECIAIS[p]
            achou = True
        elif p in UNIDADES and (achou or p not in ("um", "uma")):
            total += UNIDADES[p]
            achou = True
    return total if achou else None


def melhor(alvo: str, itens):
    """Itens [{id, nome, apelidos}] cujo nome/apelido aparece no alvo (ou o alvo neles). Devolve a lista dos melhores."""
    a = norm(alvo)
    if not a:
        return []
    pontos = []
    for it in itens:
        nomes = [norm(it.get("nome", ""))] + [norm(x) for x in it.get("apelidos", [])]
        p = 0
        for n in nomes:
            if not n:
                continue
            if n == a:
                p = max(p, 100)
            elif re.search(rf"\b{re.escape(n)}\b", a):
                p = max(p, 50 + len(n))
            elif re.search(rf"\b{re.escape(a)}\b", n):
                p = max(p, 30 + len(a))
        if p:
            pontos.append((p, it))
    if not pontos:
        return []
    topo = max(p for p, _ in pontos)
    return [it for p, it in pontos if p == topo]


def acao(id_, **args):
    return {"id": id_, "args": args}


# ---------------------------------------------------------------- local
# palavras que indicam o tipo de aparelho
TIPO_POR_PALAVRA = [
    (r"\b(luz|luzes|lampada|abajur)\b", "light"),
    (r"\b(ar|ar condicionado|arcondicionado|split)\b", "cloud_ac"),
    (r"\b(projetor|data show)\b", "ir_remote"),
]
VERBO_LIGAR = r"(liga|ligar|ligue|acende|acender|acenda)"
VERBOS_ACAO = r"\b(liga|ligar|ligue|acende|desliga|desligar|apaga|toca|tocar|coloca|pausa|abre|abrir|pesquisa|procura|busca|aumenta|abaixa|baixa|diminui|sobe|bloqueia|inicia|comeca|muta|pula|desmuta)\b"
VERBO_DESLIGAR = r"(desliga|desligar|desligue|apaga|apagar|apague)"


# ar-condicionado em temperatura exata ("ar em 20", "vinte graus", "deixa o ar em vinte")
PALAVRA_AR = r"\b(ar|ar condicionado|arcondicionado|split)\b"
VERBO_AJUSTE = r"(coloca|colocar|coloque|bota|botar|bote|poe|por|deixa|deixar|deixe|muda|mudar|mude|ajusta|ajustar|ajuste|define|definir|defina|seta|setar|regula|regular|liga|ligar|ligue)"
RELATIVO = r"\b(aumenta|aumentar|aumente|sobe|subir|suba|abaixa|abaixar|baixa|baixar|diminui|diminuir|diminua|mais|menos)\b"
PERGUNTA = r"^(qual|quanto|quantos|quantas|como|vai|esta|ta|sera|que)\b"
SO_TEMPERATURA = re.compile(
    rf"({VERBO_AJUSTE}\s+)?(a\s+)?(temperatura\s+)?((em|pra|para|no|na)\s+)?"
    r"(\d{1,2}|[a-z]+(\s+e\s+[a-z]+)?)(\s+graus?)?"
)


def pedido_temperatura(t: str, aparelhos):
    """Plano para "ar em N graus", ou None. Relativo ("aumenta 2 graus") e pergunta
    ("vai fazer 30 graus?") ficam para o Groq."""
    if re.search(RELATIVO, t) or re.match(PERGUNTA, t):
        return None
    graus = numero(t)
    if graus is None:
        return None
    if not re.search(PALAVRA_AR, t):
        # sem a palavra "ar": só frases que são claramente de ajuste ("vinte graus", "temperatura 20")
        if not re.search(r"\b(graus?|temperatura)\b", t) or not SO_TEMPERATURA.fullmatch(t):
            return None
    ares = [a for a in aparelhos if a.get("tipo") == "cloud_ac"]
    if not ares:
        return None
    if len(ares) > 1:
        nomes = [a["nome"] for a in ares]
        return {"acoes": [], "resposta": None, "pergunta": f"Em qual: {', '.join(nomes[:-1])} ou {nomes[-1]}?"}
    return {"acoes": [acao("casa.temperatura", aparelho=ares[0]["id"], graus=graus)], "resposta": None}


def menciona_casa(resto: str, aparelhos) -> bool:
    """"coloca a luz...", "bota o ar no 20": a frase fala de aparelho ou de temperatura."""
    if re.search(r"\b(graus?|temperatura)\b", resto) or re.fullmatch(r"(em|no|na|pra|para)\s+\w+", resto):
        return True
    if any(re.search(padrao, resto) for padrao, _ in TIPO_POR_PALAVRA):
        return True
    return bool(melhor(resto, aparelhos))


def aparelho_alvo(resto: str, aparelhos):
    achados = melhor(resto, aparelhos)
    if achados:
        return achados
    for padrao, tipo in TIPO_POR_PALAVRA:
        if re.search(padrao, resto):
            return [a for a in aparelhos if a.get("tipo") == tipo]
    return []


def comando_ir_energia(ap, ligar: bool):
    ids = [c.get("id") for c in ap.get("comandos", [])]
    for c in (["ligar", "PowerOn", "Power", "power"] if ligar else ["desligar", "PowerOff", "Power", "power"]):
        if c in ids:
            return c
    return None


def entender_local(texto: str, ctx: dict):
    """Plano ou None (None = manda para o Groq)."""
    t = norm(texto)
    t = re.sub(r"^(nexo|oi nexo|por favor|ei)\s+", "", t)
    t = re.sub(r"\s+(por favor|pra mim|para mim)$", "", t)
    sites, apps, aparelhos = ctx.get("sites", []), ctx.get("apps", []), ctx.get("aparelhos", [])

    # pedido composto ("abre o youtube e baixa o volume"): se TODAS as partes forem
    # reconhecidas aqui, junta as ações; senão, o Groq monta tudo
    partes = [x for x in re.split(r"\s+(?:e depois|e tambem|e|depois)\s+", t) if x]
    if len(partes) > 1 and len(re.findall(VERBOS_ACAO, t)) > 1:
        planos = [entender_local(x, ctx) for x in partes]
        if all(pl and pl.get("acoes") and not pl.get("pergunta") for pl in planos):
            return {"acoes": [a for pl in planos for a in pl["acoes"]], "resposta": None}
        return None

    # fim da conversa contínua: a IA responde e o Nexo para de ouvir
    if re.fullmatch(r"(obrigad[oa]( nexo)?|valeu|vlw|so isso|era so isso|e so isso|tchau|ate mais|pode parar|nada|nao|deixa|esquece|tudo certo|beleza)", t):
        return {"acoes": [], "resposta": None, "fim": True}

    # hora e data
    if re.search(r"\b(que horas|que hora|horas sao|me diz a hora|qual a hora)\b", t) or re.search(r"\b(que dia e hoje|qual a data|que data|dia de hoje)\b", t):
        return {"acoes": [acao("sistema.horaData")], "resposta": None}

    # música: controles
    if re.fullmatch(r"(pausa|pausar|pause|para|parar|pare)( a)?( musica| o spotify| a musica)?", t):
        return {"acoes": [acao("musica.pausar")], "resposta": None}
    if re.fullmatch(r"(continua|continuar|continue|despausa|volta a tocar|play|toca de novo|retoma)( a musica| o spotify)?", t):
        return {"acoes": [acao("musica.continuar")], "resposta": None}
    if re.fullmatch(r"(proxima|pula|pular|passa|passar|avanca)( a| essa| esta)?( musica| faixa)?", t) or t in ("proxima musica", "musica seguinte"):
        return {"acoes": [acao("musica.proxima")], "resposta": None}
    if re.fullmatch(r"(anterior|volta|voltar)( a| uma)?( musica| faixa)?( anterior)?", t) and "volume" not in t:
        return {"acoes": [acao("musica.anterior")], "resposta": None}
    if re.search(r"\b(o que (esta|ta) tocando|que musica e essa|qual (e )?essa musica|que musica (esta|ta) tocando)\b", t):
        return {"acoes": [acao("musica.oQueToca")], "resposta": None}

    # ar-condicionado: temperatura exata (antes da música: "coloca o ar no 20")
    plano = pedido_temperatura(t, aparelhos)
    if plano:
        return plano

    # música: tocar
    m = re.fullmatch(r"(toca|tocar|toque|coloca|colocar|coloque|bota|botar|poe|quero ouvir)\s+(.+?)(\s+no spotify)?", t)
    if m and not re.search(r"\b(volume|som)\b", m.group(2)):  # "coloca o volume em 30" é volume
        resto = m.group(2)
        # "coloca/bota/põe" + aparelho ou temperatura: na dúvida entre música e Casa, o Groq decide
        if m.group(1) not in ("toca", "tocar", "toque", "quero ouvir") and menciona_casa(resto, aparelhos):
            return None
        tipo = "track"
        for padrao, tp in ((r"^(a |minha )?playlist\s+", "playlist"), (r"^(o )?album\s+", "album"), (r"^(o |a )?(artista|banda|cantor|cantora)\s+", "artist"), (r"^(uma |a )?(musica|cancao)\s+(do|da|dos|das|de)\s+", "track"), (r"^(a )?(musica|cancao)\s+", "track")):
            if re.match(padrao, resto):
                tipo, resto = tp, re.sub(padrao, "", resto)
                break
        resto = re.sub(r"^(um |uma |o |a )", "", resto).strip()
        if resto and resto not in ("musica", "algo", "alguma coisa"):
            return {"acoes": [acao("musica.tocar", busca=resto, tipo=tipo)], "resposta": None}
        return {"acoes": [acao("musica.continuar")], "resposta": None}

    # volume do Windows
    if re.search(r"\b(desmuta|desmutar|tira do mudo|volta o som|liga o som)\b", t):
        return {"acoes": [acao("sistema.mutar", mudo=False)], "resposta": None}
    if re.search(r"\b(muta|mutar|silencia|silenciar|tira o som|sem som)\b", t):
        return {"acoes": [acao("sistema.mutar", mudo=True)], "resposta": None}
    if "volume" in t or re.search(r"\b(aumenta|abaixa|diminui|sobe|baixa)\b.*\b(som|volume)\b", t):
        n = numero(t)
        # "baixa o volume PARA vinte" / "volume EM 30": é definir, não ajustar
        if n is not None and 0 <= n <= 100 and re.search(r"\b(para|pra|em|no|ate)\b", t):
            return {"acoes": [acao("sistema.definirVolume", nivel=n)], "resposta": None}
        if re.search(r"\b(aumenta|aumentar|sobe|subir|mais alto)\b", t):
            return {"acoes": [acao("sistema.ajustarVolume", delta=min(n or 10, 100))], "resposta": None}
        if re.search(r"\b(abaixa|abaixar|diminui|diminuir|baixa|baixar|mais baixo)\b", t):
            return {"acoes": [acao("sistema.ajustarVolume", delta=-min(n or 10, 100))], "resposta": None}
        if n is not None and 0 <= n <= 100:
            return {"acoes": [acao("sistema.definirVolume", nivel=n)], "resposta": None}
        return None  # "volume" sem saber o quê: Groq decide/pergunta

    # pesquisa
    m = re.fullmatch(r"(pesquisa|pesquisar|pesquise|procura|procurar|procure|busca|buscar|busque)(\s+no\s+(youtube|google))?\s+(.+?)(\s+no\s+(youtube|google))?", t)
    if m:
        onde = m.group(3) or m.group(6) or "google"
        termo = re.sub(r"^(por|sobre)\s+", "", m.group(4)).strip()
        if termo:
            return {"acoes": [acao("sistema.pesquisar", onde=onde, termo=termo)], "resposta": None}

    # Pomodoro
    if re.search(r"\b(pomodoro|modo foco|sessao de foco)\b", t):
        if re.search(r"\b(pausa|pausar|para|parar|pare)\b", t):
            return {"acoes": [acao("foco.pausarPomodoro")], "resposta": None}
        if re.search(r"\b(inicia|iniciar|comeca|comecar|liga|ligar|bora|vamos|start)\b", t):
            return {"acoes": [acao("foco.iniciarPomodoro")], "resposta": None}

    # bloquear e print
    if re.search(r"\b(bloqueia|bloquear|bloqueie|trava|travar)\b.*\b(tela|pc|computador|windows)\b", t) or t in ("bloqueia", "bloquear"):
        return {"acoes": [acao("sistema.bloquear")], "resposta": None}
    if re.search(r"\b(print|printa|captura de tela|recorte|recortar a tela|tira um print)\b", t):
        return {"acoes": [acao("sistema.print")], "resposta": None}

    # abrir site ou programa da lista liberada
    m = re.fullmatch(r"(abre|abrir|abra|entra no|entra na|entrar no|vai no|vai pro|vai para o)\s+(o |a |meu |minha )?(.+)", t)
    if m:
        alvo = m.group(3)
        s, a = melhor(alvo, sites), melhor(alvo, apps)
        if len(s) == 1 and not a:
            return {"acoes": [acao("sistema.abrirSite", site=s[0]["id"])], "resposta": None}
        if len(a) == 1 and not s:
            return {"acoes": [acao("sistema.abrirApp", app=a[0]["id"])], "resposta": None}
        if s or a:
            nomes = [x["nome"] for x in s + a]
            return {"acoes": [], "resposta": None, "pergunta": f"Qual deles: {', '.join(nomes[:-1])} ou {nomes[-1]}?" if len(nomes) > 1 else None}
        return None  # pode ser algo fora da lista: o Groq explica

    # aparelhos da Casa
    for verbo, ligar in ((VERBO_LIGAR, True), (VERBO_DESLIGAR, False)):
        m = re.fullmatch(rf"{verbo}\s+(o |a |os |as )?(.+)", t)
        if not m:
            continue
        alvos = aparelho_alvo(m.group(3), aparelhos)
        if len(alvos) > 1:
            nomes = [x["nome"] for x in alvos]
            return {"acoes": [], "resposta": None, "pergunta": f"{'Ligo' if ligar else 'Desligo'} qual: {', '.join(nomes[:-1])} ou {nomes[-1]}?"}
        if len(alvos) == 1:
            ap = alvos[0]
            if ap.get("liga_desliga"):
                return {"acoes": [acao("casa.ligar" if ligar else "casa.desligar", aparelho=ap["id"])], "resposta": None}
            cmd = comando_ir_energia(ap, ligar)
            if cmd:
                return {"acoes": [acao("casa.ir", aparelho=ap["id"], comando=cmd)], "resposta": None}
        return None
    return None


# ---------------------------------------------------------------- validação
def valido(valor, schema) -> bool:
    if not isinstance(schema, dict):
        return False
    tipo = schema.get("type")
    if "enum" in schema and valor not in schema["enum"]:
        return False
    if tipo == "string":
        return isinstance(valor, str) and 0 < len(valor) <= schema.get("maxLength", 200)
    if tipo == "integer":
        return isinstance(valor, int) and not isinstance(valor, bool) and schema.get("minimum", -10**9) <= valor <= schema.get("maximum", 10**9)
    if tipo == "boolean":
        return isinstance(valor, bool)
    if tipo == "object":
        props = schema.get("properties", {})
        return isinstance(valor, dict) and all(k in props and valido(v, props[k]) for k, v in valor.items()) and all(k in valor for k in schema.get("required", []))
    return False


def validar_plano(plano, catalogo, contexto=None):
    """Mantém só ações do catálogo com argumentos que batem com o schema
    (e, no infravermelho, só comandos que aquele aparelho tem)."""
    por_id = {a["id"]: a for a in catalogo}
    comandos = {a["id"]: {c.get("id") for c in a.get("comandos", [])} for a in (contexto or {}).get("aparelhos", [])}
    acoes = []
    for a in plano.get("acoes", []):
        defn = por_id.get(a.get("id"))
        args = a.get("args") or {}
        if not defn or not valido(args, defn.get("parametros") or {"type": "object", "properties": {}}):
            continue
        if a["id"] == "casa.ir" and contexto is not None and args.get("comando") not in comandos.get(args.get("aparelho"), set()):
            continue
        acoes.append({"id": a["id"], "args": args})
    return {**plano, "acoes": acoes}


# ---------------------------------------------------------------- Groq
class ErroEntender(Exception):
    pass


class LimiteGroq(ErroEntender):
    """429: o modelo bateu na cota do plano grátis (tenta o próximo da lista)."""


def _groq(chave, caminho, corpo=None, timeout=20):
    req = urllib.request.Request(
        caminho,
        data=json.dumps(corpo).encode() if corpo is not None else None,
        method="POST" if corpo is not None else "GET",
        headers={"Authorization": f"Bearer {chave}", "Content-Type": "application/json", "User-Agent": "Nexo"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if os.environ.get("NEXO_DEV") == "1":  # só em desenvolvimento: o detalhe do erro no log
            print(f"[groq] {e.code}: {e.read().decode('utf-8', 'replace')[:800]}", file=sys.stderr, flush=True)
        if e.code == 429:
            raise LimiteGroq(LIMITE_429) from e
        if e.code == 401:
            raise ErroEntender("A chave do Groq foi recusada.") from e
        raise ErroEntender(f"O Groq respondeu {e.code}.") from e
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise ErroEntender("Estou sem internet para entender esse pedido.") from e


_modelo_cache = {"nome": None, "em": 0}
# a fala é curta: um modelo pequeno e muito rápido basta (cai no modelo principal se não houver)
RAPIDOS = ["openai/gpt-oss-20b", "llama-3.1-8b-instant", "qwen/qwen3.8-27b"]
_rapido_cache = {"nome": None, "em": 0}


def modelo_rapido(chave):
    lista = modelos_groq(chave, RAPIDOS)
    return lista[0] if lista else modelo_groq(chave)


def _extra_raciocinio(modelo):
    # modelos de raciocínio (gpt-oss): pouco raciocínio = resposta bem mais rápida
    return {"reasoning_effort": "low"} if modelo.startswith("openai/gpt-oss") else {}


_disponiveis = {"ids": None, "em": 0}
_esgotado_ate = {}  # modelo -> quando volta a tentar (depois de um 429)


def modelos_groq(chave, preferencia):
    """Modelos disponíveis na ordem de preferência, pulando os que bateram no limite há pouco."""
    if not _disponiveis["ids"] or time.time() - _disponiveis["em"] > 6 * 3600:
        _disponiveis.update(ids={m.get("id") for m in _groq(chave, GROQ_MODELOS).get("data", [])}, em=time.time())
    lista = [m for m in preferencia if m in _disponiveis["ids"]]
    livres = [m for m in lista if _esgotado_ate.get(m, 0) < time.time()]
    return livres or lista


def com_cascata(chave, preferencia, fazer):
    """Chama fazer(modelo) no primeiro modelo livre; no 429, marca e tenta o próximo."""
    ultimo = None
    for modelo in modelos_groq(chave, preferencia):
        try:
            return fazer(modelo)
        except LimiteGroq as e:
            _esgotado_ate[modelo] = time.time() + 60
            ultimo = e
    raise ultimo or ErroEntender("Nenhum modelo do Groq disponível.")


def modelo_groq(chave):
    lista = modelos_groq(chave, PREFERIDOS)
    if not lista:
        raise ErroEntender("Nenhum modelo do Groq com ferramentas disponível.")
    return lista[0]


def nome_tool(acao_id: str) -> str:
    return acao_id.replace(".", "__")


def tools_do_catalogo(catalogo):
    tools = [
        {
            "type": "function",
            "function": {
                "name": nome_tool(a["id"]),
                "description": (a.get("descricao") or a.get("rotulo") or a["id"])[:300],
                "parameters": a.get("parametros") or {"type": "object", "properties": {}},
            },
        }
        for a in catalogo
    ]
    extras = [
        ("perguntar", "Pergunta ao usuário quando o pedido é ambíguo ou falta informação.", {"pergunta": {"type": "string", "maxLength": 200}}, ["pergunta"]),
        (
            "lembrar",
            "Guarda algo que o usuário ensinou para usar nas próximas vezes (preferência, apelido, como chamar, o que fazer quando ele disser X). "
            "Escreva o fato completo e curto, em terceira pessoa (ex.: 'Quando ele disser modo estudo: ligar a Lampada e iniciar o Pomodoro').",
            {"fato": {"type": "string", "maxLength": 240}},
            ["fato"],
        ),
        ("esquecer", "Apaga da memória o que contém este trecho, quando o usuário pede para esquecer algo.", {"trecho": {"type": "string", "maxLength": 120}}, ["trecho"]),
        (
            "clima",
            "Consulta o clima de uma cidade (agora, hoje e amanhã: temperatura, sensação, máxima, mínima, chance de chuva). "
            "Use a cidade que o usuário disser; se ele não disser, use a da memória; se não souber, pergunte e depois chame `lembrar` com a cidade dele.",
            {"cidade": {"type": "string", "maxLength": 80}},
            ["cidade"],
        ),
    ]
    for nome, desc, props, obrig in extras:
        tools.append({"type": "function", "function": {"name": nome, "description": desc, "parameters": {"type": "object", "properties": props, "required": obrig}}})
    return tools


def _sistema(ctx, memoria_txt, tarefa):
    contexto = (
        f"Agora: {time.strftime('%H:%M')}. "
        f"Sites liberados: {', '.join(s['nome'] for s in ctx.get('sites', []))}. "
        f"Programas liberados: {', '.join(a['nome'] for a in ctx.get('apps', []))}. "
        "Aparelhos da casa: "
        + "; ".join(
            f"{a['nome']} (id {a['id']}, tipo {a.get('tipo')}"
            + (f", comandos IR: {', '.join(c['id'] for c in a.get('comandos', []))}" if a.get("comandos") else ", liga/desliga")
            + ")"
            for a in ctx.get("aparelhos", [])
        )
        + "."
    )
    memoria = f"\nO que você já aprendeu com o usuário (siga sempre):\n{memoria_txt}" if memoria_txt else ""
    return {"role": "system", "content": f"{PERSONALIDADE}\n{tarefa}\n{contexto}{memoria}"}


TAREFA_PLANO = (
    "Agora decida o que fazer com o pedido. Use as ferramentas para agir; pode chamar uma de cada vez, "
    "e depois de cada uma eu digo se foi agendada, até você terminar. Quando o usuário ensinar algo, chame `lembrar`."
)


def entender_groq(chave, texto, catalogo, ctx, historico, memoria):
    """Laço de agente: o modelo pede uma ferramenta por vez até terminar (máx. 4 rodadas)."""
    mensagens = [_sistema(ctx, memoria.texto(), TAREFA_PLANO), *historico, {"role": "user", "content": texto}]
    por_nome = {nome_tool(a["id"]): a["id"] for a in catalogo}
    acoes, pergunta, aprendeu, resposta, consultas = [], None, [], None, []
    for _ in range(4):
        corpo = {"messages": mensagens, "tools": tools_do_catalogo(catalogo), "tool_choice": "auto", "temperature": 0.3, "max_tokens": 500}
        r = com_cascata(chave, PREFERIDOS, lambda m: _groq(chave, GROQ_CHAT, {"model": m, **corpo, **_extra_raciocinio(m)}))
        msg = (r.get("choices") or [{}])[0].get("message", {})
        chamadas = msg.get("tool_calls") or []
        if not chamadas:
            resposta = (msg.get("content") or "").strip() or None
            break
        mensagens.append({"role": "assistant", "content": msg.get("content") or "", "tool_calls": chamadas})
        for c in chamadas:
            f = c.get("function", {})
            try:
                args = json.loads(f.get("arguments") or "{}")
            except ValueError:
                args = {}
            nome = f.get("name")
            retorno = "agendado"
            if nome == "perguntar":
                pergunta = str(args.get("pergunta", ""))[:200] or None
            elif nome == "lembrar":
                novo = memoria.lembrar(args.get("fato", ""))
                if novo:
                    aprendeu.append(novo["fato"])
                retorno = "guardado na memória"
            elif nome == "clima":
                try:
                    dados = clima(args.get("cidade", ""))
                    consultas.append({"acao": "clima", "args": args, "ok": True, "dados": dados})
                    retorno = json.dumps(dados, ensure_ascii=False)
                except ErroClima as e:
                    consultas.append({"acao": "clima", "args": args, "ok": False, "erro": str(e)})
                    retorno = str(e)
            elif nome == "esquecer":
                n = memoria.esquecer(trecho=str(args.get("trecho", ""))[:120])
                retorno = f"{n} item(ns) apagado(s) da memória"
            elif nome in por_nome:
                acoes.append({"id": por_nome[nome], "args": args})
            else:
                retorno = "ferramenta desconhecida"
            mensagens.append({"role": "tool", "tool_call_id": c.get("id", ""), "content": retorno})
        if pergunta:
            break
    if resposta:
        resposta = uma_frase(re.sub(r"[*_`#]+", "", resposta))
    return {"acoes": acoes, "resposta": resposta, "pergunta": pergunta, "aprendeu": aprendeu, "consultas": consultas}


TAREFA_FALA = (
    "Agora escreva a FALA do Nexo para o usuário: uma frase curta e natural, como alguém próximo falaria, respondendo ao pedido "
    "com base nos resultados reais abaixo. Responda só o que foi perguntado (ex.: 'que horas são?' -> a hora, sem a data). "
    "Não repita a mesma forma das suas últimas falas (estão no histórico): varie a construção. "
    "NÃO use o nome dele (no máximo, raramente num cumprimento) e nunca termine a frase com o nome. "
    "(ex.: horário de dormir, hora do almoço), sem passar de uma frase. "
    "Se algo falhou, diga com naturalidade e, se fizer sentido, o que dá para fazer. "
    "Se houver pergunta a fazer, faça a pergunta. Devolva só a frase, sem aspas."
)


def responder_groq(chave, texto, execucoes, rascunho, pergunta, aprendeu, ctx, historico, memoria):
    resumo = json.dumps(
        {"pedido": texto, "resultados": execucoes, "rascunho": rascunho, "pergunta_a_fazer": pergunta, "aprendeu_agora": aprendeu},
        ensure_ascii=False,
    )[:3000]
    mensagens = [_sistema(ctx, memoria.texto(), TAREFA_FALA), *historico, {"role": "user", "content": resumo}]
    corpo = {"messages": mensagens, "temperature": 0.9, "max_tokens": 120}
    r = com_cascata(chave, RAPIDOS + PREFERIDOS, lambda m: _groq(chave, GROQ_CHAT, {"model": m, **corpo, **_extra_raciocinio(m)}))
    fala = ((r.get("choices") or [{}])[0].get("message", {}).get("content") or "").strip()
    fala = re.sub(r"[*_`#]+", "", fala).strip().strip('"').strip()
    return uma_frase(fala) or None


COMUNS = set(
    "quando disser diga dizer ele ela voce nexo quero queria para pela pelo isso essa esse este esta sempre nunca "
    "fala falar chama chamar mais menos como agora porque entao tambem depois antes favor coisa".split()
)


def uma_frase(texto):
    """Só a primeira frase (o modelo às vezes repete a resposta colada: "...limpo.Imperatriz está...")."""
    texto = " ".join((texto or "").split())
    m = re.match(r"(.+?[.!?])(\s|[A-ZÁÉÍÓÚÂÊÔÃÕÇ]|$)", texto)
    return (m.group(1) if m else texto)[:240]


def palavras(s):
    return {p for p in norm(s).split() if len(p) >= 4 and p not in COMUNS}


class Entendedor:
    """Catálogo, memória (o que aprendeu) e histórico curto da conversa."""

    def __init__(self, memoria):
        self.catalogo = []
        self.contexto = {}
        self.memoria = memoria
        self.historico = []  # [{role, content}] das últimas trocas
        self.historico_em = 0

    def atualizar_catalogo(self, catalogo, contexto):
        self.catalogo = catalogo
        self.contexto = contexto

    def _historico(self):
        if time.time() - self.historico_em > 15 * 60:
            self.historico = []
        return self.historico[-8:]

    def lembrar_troca(self, pedido, fala):
        self.historico = (self._historico() + [{"role": "user", "content": pedido}, {"role": "assistant", "content": fala}])[-8:]
        self.historico_em = time.time()

    def entender(self, texto, chave):
        hist = self._historico()
        aguardando_resposta = bool(hist) and hist[-1]["content"].rstrip().endswith("?")
        # algo que ele aprendeu mexe com este pedido? então a IA decide (a memória vale mais que os padrões)
        memoria_relevante = bool(palavras(texto) & palavras(self.memoria.texto()))
        plano = None
        if not aguardando_resposta and not memoria_relevante:
            plano = entender_local(texto, self.contexto)
            if plano:
                plano["origem"] = "local"
        if plano is None:
            if not chave:
                return {"acoes": [], "resposta": "Para isso eu preciso da chave do Groq nas Configurações.", "origem": "local"}
            try:
                plano = entender_groq(chave, texto, self.catalogo, self.contexto, hist, self.memoria)
                plano["origem"] = "groq"
            except ErroEntender as e:
                return {"acoes": [], "resposta": str(e), "origem": "erro"}
        tinha = len(plano.get("acoes", []))
        plano = validar_plano(plano, self.catalogo, self.contexto)
        if tinha and not plano["acoes"] and not plano.get("pergunta"):
            plano["resposta"] = "Não consegui fazer isso com segurança. Tenta de outro jeito?"
        return plano

    def responder(self, texto, execucoes, rascunho, pergunta, aprendeu, chave):
        """Fala escrita pela IA a partir dos resultados. None = use a reserva local."""
        if not chave:
            return None
        try:
            fala = responder_groq(chave, texto, execucoes, rascunho, pergunta, aprendeu, self.contexto, self._historico(), self.memoria)
        except ErroEntender:
            return None
        if fala:
            self.lembrar_troca(texto, fala)
        return fala
