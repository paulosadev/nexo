"""Bateria do reconhecedor local e da validação dos planos.
Rodar: py -3 assistente-server/testes/teste_entender.py   (não chama o Groq nem executa nada)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import tempfile  # noqa: E402

from nexo_assistente.entender import Entendedor, entender_local, numero, validar_plano  # noqa: E402
from nexo_assistente.memoria import Memoria  # noqa: E402

OBJ = {"type": "object", "properties": {}}
CATALOGO = [
    {"id": "sistema.horaData", "parametros": OBJ},
    {"id": "sistema.abrirSite", "parametros": {"type": "object", "properties": {"site": {"type": "string", "enum": ["youtube", "gmail", "agenda", "focoaprova"]}}, "required": ["site"]}},
    {"id": "sistema.abrirApp", "parametros": {"type": "object", "properties": {"app": {"type": "string", "enum": ["vscode", "whatsapp", "calculadora"]}}, "required": ["app"]}},
    {"id": "sistema.pesquisar", "parametros": {"type": "object", "properties": {"onde": {"type": "string", "enum": ["youtube", "google"]}, "termo": {"type": "string", "maxLength": 200}}, "required": ["onde", "termo"]}},
    {"id": "sistema.definirVolume", "parametros": {"type": "object", "properties": {"nivel": {"type": "integer", "minimum": 0, "maximum": 100}}, "required": ["nivel"]}},
    {"id": "sistema.ajustarVolume", "parametros": {"type": "object", "properties": {"delta": {"type": "integer", "minimum": -100, "maximum": 100}}, "required": ["delta"]}},
    {"id": "sistema.mutar", "parametros": {"type": "object", "properties": {"mudo": {"type": "boolean"}}, "required": ["mudo"]}},
    {"id": "sistema.bloquear", "parametros": OBJ},
    {"id": "sistema.print", "parametros": OBJ},
    {"id": "musica.tocar", "parametros": {"type": "object", "properties": {"busca": {"type": "string", "maxLength": 200}, "tipo": {"type": "string", "enum": ["track", "artist", "album", "playlist"]}}, "required": ["busca"]}},
    *({"id": f"musica.{x}", "parametros": OBJ} for x in ["pausar", "continuar", "proxima", "anterior", "oQueToca"]),
    {"id": "foco.iniciarPomodoro", "parametros": OBJ},
    {"id": "foco.pausarPomodoro", "parametros": OBJ},
    *(
        {"id": f"casa.{x}", "parametros": {"type": "object", "properties": {"aparelho": {"type": "string", "enum": ["luz1", "tomada1", "ar1", "proj1"]}}, "required": ["aparelho"]}}
        for x in ["ligar", "desligar"]
    ),
    {"id": "casa.temperatura", "parametros": {"type": "object", "properties": {"aparelho": {"type": "string", "enum": ["ar1"]}, "graus": {"type": "integer", "minimum": 0, "maximum": 50}}, "required": ["aparelho", "graus"]}},
    {"id": "casa.ir", "parametros": {"type": "object", "properties": {"aparelho": {"type": "string", "enum": ["ar1", "proj1"]}, "comando": {"type": "string", "maxLength": 40}}, "required": ["aparelho", "comando"]}},
]
CTX = {
    "sites": [
        {"id": "youtube", "nome": "YouTube", "apelidos": ["you tube"]},
        {"id": "gmail", "nome": "Gmail", "apelidos": ["email", "e-mail"]},
        {"id": "agenda", "nome": "Google Agenda", "apelidos": ["agenda", "calendário"]},
        {"id": "focoaprova", "nome": "FocoAprova", "apelidos": ["foco aprova"]},
    ],
    "apps": [
        {"id": "vscode", "nome": "VS Code", "apelidos": ["code", "visual studio code"]},
        {"id": "whatsapp", "nome": "WhatsApp", "apelidos": ["zap"]},
        {"id": "calculadora", "nome": "Calculadora", "apelidos": []},
    ],
    "aparelhos": [
        {"id": "luz1", "nome": "Lampada", "tipo": "light", "liga_desliga": True, "comandos": []},
        {"id": "tomada1", "nome": "Ventilador (Tomada)", "tipo": "switch", "liga_desliga": True, "comandos": []},
        {"id": "ar1", "nome": "Ar Condicionado", "tipo": "cloud_ac", "liga_desliga": False, "comandos": [{"id": "ligar"}, {"id": "desligar"}]},
        {"id": "proj1", "nome": "Projetor", "tipo": "ir_remote", "liga_desliga": False, "comandos": [{"id": "PowerOn"}]},
    ],
}

CASOS = [
    ("Que horas são?", [("sistema.horaData", {})]),
    ("Que dia é hoje?", [("sistema.horaData", {})]),
    ("Toca Clair de Lune", [("musica.tocar", {"busca": "clair de lune", "tipo": "track"})]),
    ("Toca a playlist Estudo Profundo no Spotify", [("musica.tocar", {"busca": "estudo profundo", "tipo": "playlist"})]),
    ("Coloca o álbum Abbey Road", [("musica.tocar", {"busca": "abbey road", "tipo": "album"})]),
    ("toca o artista Djavan", [("musica.tocar", {"busca": "djavan", "tipo": "artist"})]),
    ("Pausa a música", [("musica.pausar", {})]),
    ("Próxima", [("musica.proxima", {})]),
    ("Pula essa música", [("musica.proxima", {})]),
    ("Volta a música anterior", [("musica.anterior", {})]),
    ("O que está tocando?", [("musica.oQueToca", {})]),
    ("Volume em cinquenta", [("sistema.definirVolume", {"nivel": 50})]),
    ("Coloca o volume em 30%", [("sistema.definirVolume", {"nivel": 30})]),
    ("Aumenta o volume", [("sistema.ajustarVolume", {"delta": 10})]),
    ("Abaixa o volume vinte", [("sistema.ajustarVolume", {"delta": -20})]),
    ("Muta o som", [("sistema.mutar", {"mudo": True})]),
    ("Tira do mudo", [("sistema.mutar", {"mudo": False})]),
    ("Abre o YouTube", [("sistema.abrirSite", {"site": "youtube"})]),
    ("Abre meu email", [("sistema.abrirSite", {"site": "gmail"})]),
    ("Abrir o VS Code", [("sistema.abrirApp", {"app": "vscode"})]),
    ("abre o zap", [("sistema.abrirApp", {"app": "whatsapp"})]),
    ("Pesquisa no YouTube lofi para estudar", [("sistema.pesquisar", {"onde": "youtube", "termo": "lofi para estudar"})]),
    ("Pesquisa receita de bolo", [("sistema.pesquisar", {"onde": "google", "termo": "receita de bolo"})]),
    ("Procura por clima amanhã no Google", [("sistema.pesquisar", {"onde": "google", "termo": "clima amanha"})]),
    ("Começa o Pomodoro", [("foco.iniciarPomodoro", {})]),
    ("Pausa o pomodoro", [("foco.pausarPomodoro", {})]),
    ("Liga a luz", [("casa.ligar", {"aparelho": "luz1"})]),
    ("Apaga a lâmpada", [("casa.desligar", {"aparelho": "luz1"})]),
    ("Liga o ventilador", [("casa.ligar", {"aparelho": "tomada1"})]),
    ("Liga o ar", [("casa.ir", {"aparelho": "ar1", "comando": "ligar"})]),
    ("Liga o projetor", [("casa.ir", {"aparelho": "proj1", "comando": "PowerOn"})]),
    ("Bloqueia a tela", [("sistema.bloquear", {})]),
    ("Baixa o volume para vinte", [("sistema.definirVolume", {"nivel": 20})]),
    ("Abre o YouTube e baixa o volume para vinte", [("sistema.abrirSite", {"site": "youtube"}), ("sistema.definirVolume", {"nivel": 20})]),
    ("Pausa a música e começa o pomodoro", [("musica.pausar", {}), ("foco.iniciarPomodoro", {})]),
    ("Tira um print", [("sistema.print", {})]),
    # ar-condicionado em temperatura exata
    ("Ar-condicionado em 20 graus.", [("casa.temperatura", {"aparelho": "ar1", "graus": 20})]),
    ("coloca o ar em 20 graus", [("casa.temperatura", {"aparelho": "ar1", "graus": 20})]),
    ("ar em 20", [("casa.temperatura", {"aparelho": "ar1", "graus": 20})]),
    ("vinte graus", [("casa.temperatura", {"aparelho": "ar1", "graus": 20})]),
    ("temperatura 20", [("casa.temperatura", {"aparelho": "ar1", "graus": 20})]),
    ("coloca o ar no 20", [("casa.temperatura", {"aparelho": "ar1", "graus": 20})]),
    ("deixa o ar em vinte", [("casa.temperatura", {"aparelho": "ar1", "graus": 20})]),
    ("deixa o ar em vinte e dois", [("casa.temperatura", {"aparelho": "ar1", "graus": 22})]),
    ("liga o ar em dezoito graus", [("casa.temperatura", {"aparelho": "ar1", "graus": 18})]),
    ("põe a temperatura em 23", [("casa.temperatura", {"aparelho": "ar1", "graus": 23})]),
    ("ar em 12", [("casa.temperatura", {"aparelho": "ar1", "graus": 12})]),  # fora da faixa: a Casa recusa e o Nexo responde
    # "coloca/bota/põe" continua sendo música quando não fala da Casa
    ("coloca uma música do Matuê", [("musica.tocar", {"busca": "matue", "tipo": "track"})]),
    ("bota AC/DC", [("musica.tocar", {"busca": "ac dc", "tipo": "track"})]),
    ("põe minha playlist de estudo", [("musica.tocar", {"busca": "de estudo", "tipo": "playlist"})]),
    ("coloca Farofino do Rei", [("musica.tocar", {"busca": "farofino do rei", "tipo": "track"})]),
]
NAO_LOCAL = [
    # dúvida entre música e Casa: o Groq decide
    "coloca a luz no vermelho", "bota o projetor", "coloca em 20",
    # relativo ou pergunta: o Groq decide
    "aumenta o ar dois graus", "vai fazer 30 graus amanhã?", "qual a temperatura do ar?",
    "Liga a geladeira e começa o Pomodoro", "Abre o Photoshop e toca lofi", "Me conta uma piada", "Abre o Photoshop", "Qual a capital da Austrália?", "Volume", "Liga a geladeira"]

falhas = 0


def confere(ok, desc):
    global falhas
    print(f"{'  ok ' if ok else 'FALHOU'}  {desc}")
    falhas += not ok


print("Reconhecedor local")
for frase, esperado in CASOS:
    plano = entender_local(frase, CTX)
    obtido = [(a["id"], a["args"]) for a in (plano or {}).get("acoes", [])]
    validado = validar_plano(plano or {"acoes": []}, CATALOGO)
    confere(obtido == esperado and len(validado["acoes"]) == len(esperado), f"{frase!r} -> {obtido}")

print("Vai para o Groq (sem chave, responde que precisa dela)")
for frase in NAO_LOCAL:
    confere(entender_local(frase, CTX) is None, f"{frase!r} não é local")

print("Ambiguidade vira pergunta")
ctx2 = {**CTX, "aparelhos": CTX["aparelhos"] + [{"id": "luz2", "nome": "Luz da mesa", "tipo": "light", "liga_desliga": True, "comandos": []}]}
p = entender_local("liga a luz", {**ctx2, "aparelhos": [a for a in ctx2["aparelhos"] if a["tipo"] == "light"][:0] + [{"id": "luz1", "nome": "Lampada", "tipo": "light", "liga_desliga": True}, {"id": "luz2", "nome": "Luminaria", "tipo": "light", "liga_desliga": True}]})
confere(bool(p and p.get("pergunta") and not p["acoes"]), f"duas luzes -> {p and p.get('pergunta')}")

print("Validação do plano (o que viesse do Groq)")
ruim = {"acoes": [
    {"id": "sistema.abrirSite", "args": {"site": "https://malicioso.com"}},
    {"id": "sistema.abrirApp", "args": {"app": "cmd"}},
    {"id": "shell.executar", "args": {"cmd": "del *"}},
    {"id": "sistema.definirVolume", "args": {"nivel": 500}},
    {"id": "sistema.definirVolume", "args": {"nivel": "50"}},
    {"id": "sistema.pesquisar", "args": {"onde": "youtube", "termo": "ok", "extra": 1}},
    {"id": "sistema.abrirSite", "args": {"site": "gmail"}},
]}
v = validar_plano(ruim, CATALOGO)
confere([a["args"] for a in v["acoes"]] == [{"site": "gmail"}], f"só sobra o pedido válido -> {v['acoes']}")

print("Infravermelho: só comandos do aparelho")
v = validar_plano({"acoes": [{"id": "casa.ir", "args": {"aparelho": "ar1", "comando": "PowerOn"}}, {"id": "casa.ir", "args": {"aparelho": "ar1", "comando": "ligar"}}]}, CATALOGO, CTX)
confere([a["args"]["comando"] for a in v["acoes"]] == ["ligar"], f"comando inventado recusado -> {v['acoes']}")

print("Uma frase só")
from nexo_assistente.entender import uma_frase  # noqa: E402
for entrada, saida in [
    ("Imperatriz está com 31°C, sensação de 34°C.Imperatriz está com 31 °C.", "Imperatriz está com 31°C, sensação de 34°C."),
    ("São 20h40. Hora do jantar!", "São 20h40."),
    ("Pronto", "Pronto"),
    ("Volume em 20,5 agora.", "Volume em 20,5 agora."),
]:
    confere(uma_frase(entrada) == saida, f"{entrada!r} -> {uma_frase(entrada)!r}")

print("Números por extenso")
for t, n in [("cinquenta e cinco", 55), ("trinta", 30), ("cem", 100), ("volume dez", 10), ("sem numero", None), ("um pouco", None)]:
    confere(numero(t) == n, f"{t!r} -> {numero(t)}")

print("Sem chave do Groq")
e = Entendedor(Memoria(Path(tempfile.mkdtemp())))
e.atualizar_catalogo(CATALOGO, CTX)
r = e.entender("Me conta uma piada", None)
confere(not r["acoes"] and "chave do Groq" in r["resposta"], r["resposta"])
r = e.entender("Que horas são?", None)
confere(r["acoes"] == [{"id": "sistema.horaData", "args": {}}] and r["origem"] == "local", "hora funciona sem Groq")

print("Memória: o que aprendeu manda a IA decidir")
m = Memoria(Path(tempfile.mkdtemp()))
e2 = Entendedor(m)
e2.atualizar_catalogo(CATALOGO, CTX)
confere(e2.entender("Liga a luz", None)["origem"] == "local", "sem memória: luz é local")
m.lembrar("Quando ele disser 'liga a luz', é a Luz da mesa")
r = e2.entender("Liga a luz", None)
confere(r["origem"] == "local" and "chave do Groq" in (r["resposta"] or ""), "com memória sobre luz: vai para a IA (aqui sem chave)")
confere(m.lembrar("Quando ele disser 'liga a luz', é a Luz da mesa") is None, "não duplica o mesmo fato")
confere(m.esquecer(trecho="luz da mesa") == 1 and not m.fatos, "esquecer por trecho")

print(f"\n{falhas} falha(s)" if falhas else "\nTudo certo.")
sys.exit(1 if falhas else 0)
