"""API HTTP do assistente. Só escuta em 127.0.0.1 e exige o token no header X-Nexo-Token.

Processo separado do servidor da Casa: se o áudio (driver, onnxruntime) travar
ou derrubar este processo, Casa e Foco continuam funcionando.
Sem CORS de propósito, como na Casa.
"""
import asyncio
import json
import os
import secrets
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import __version__, volume
from .config import CABECALHO_TOKEN, obter_token, pasta_dados
from .entender import Entendedor
from .falar import preparar as preparar_voz
from .falar import sintetizar
from .ativacoes import Ativacoes
from .memoria import Memoria
from .voz import Voz

TOKEN = obter_token()


# ---------------------------------------------------------------- eventos (SSE)
# A thread de áudio publica aqui; cada conexão em /eventos recebe tudo.
class Eventos:
    def __init__(self):
        self.loop = None
        self.filas: set[asyncio.Queue] = set()

    def emitir(self, tipo, dados):  # chamado de qualquer thread
        if not self.loop:
            return
        msg = json.dumps({"tipo": tipo, "dados": dados}, ensure_ascii=False)
        for f in list(self.filas):
            self.loop.call_soon_threadsafe(f.put_nowait, msg)


eventos = Eventos()
memoria = Memoria(pasta_dados())
entendedor = Entendedor(memoria)
ativacoes = Ativacoes(pasta_dados())
voz = Voz(pasta_dados(), eventos.emitir, entendedor, ativacoes)


@asynccontextmanager
async def ciclo_de_vida(_app):
    eventos.loop = asyncio.get_running_loop()
    preparar_voz(pasta_dados())  # carrega a Dora em segundo plano
    volume.vigiar(eventos.emitir)  # aviso de volume na ilha (evento do Windows)
    voz.iniciar()
    yield
    voz.parar()


app = FastAPI(title="Nexo Assistente", version=__version__, docs_url=None, redoc_url=None, openapi_url=None, lifespan=ciclo_de_vida)


def exigir_token(x_nexo_token: str | None = Header(default=None, alias=CABECALHO_TOKEN)):
    if not x_nexo_token or not secrets.compare_digest(x_nexo_token, TOKEN):
        raise HTTPException(status_code=401, detail="Token inválido")


def no_volume(fn, *args):
    try:
        return fn(*args)
    except volume.VolumeIndisponivel as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.get("/health")
def health():
    return {
        "ok": True,
        "app": "nexo-assistente",
        "versao": __version__,
        "pid": os.getpid(),
        "volume": volume.disponivel(),
    }


class PedidoVolume(BaseModel):
    # exatamente um dos três
    nivel: int | None = Field(default=None, ge=0, le=100)
    delta: int | None = Field(default=None, ge=-100, le=100)
    mudo: bool | None = None


@app.get("/volume", dependencies=[Depends(exigir_token)])
def ler_volume():
    return no_volume(volume.ler)


@app.post("/volume", dependencies=[Depends(exigir_token)])
def mudar_volume(pedido: PedidoVolume):
    campos = [c for c in ("nivel", "delta", "mudo") if getattr(pedido, c) is not None]
    if len(campos) != 1:
        raise HTTPException(status_code=422, detail="Envie só um de: nivel, delta, mudo")
    if pedido.nivel is not None:
        return no_volume(volume.definir, pedido.nivel)
    if pedido.delta is not None:
        return no_volume(volume.ajustar, pedido.delta)
    return no_volume(volume.mutar, pedido.mudo)


# ---------------------------------------------------------------- voz
@app.get("/eventos", dependencies=[Depends(exigir_token)])
async def stream_eventos():
    fila: asyncio.Queue = asyncio.Queue(maxsize=100)
    eventos.filas.add(fila)

    async def gerar():
        try:
            yield f"data: {json.dumps({'tipo': 'estado', 'dados': voz.resumo()}, ensure_ascii=False)}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(fila.get(), timeout=15)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": ping\n\n"  # mantém a conexão viva
        finally:
            eventos.filas.discard(fila)

    return StreamingResponse(gerar(), media_type="text/event-stream")


@app.get("/voz", dependencies=[Depends(exigir_token)])
def estado_voz():
    return voz.resumo()


@app.get("/voz/microfones", dependencies=[Depends(exigir_token)])
def microfones():
    return {"microfones": voz.microfones(), "escolhido": voz.config["microfone"]}


class PedidoVoz(BaseModel):
    microfone: str | None = Field(default=None, max_length=200)
    sensibilidade: int | None = Field(default=None, ge=0, le=100)
    mudo: bool | None = None


@app.post("/voz", dependencies=[Depends(exigir_token)])
def configurar_voz(pedido: PedidoVoz):
    if pedido.microfone is not None and pedido.microfone not in voz.microfones():
        raise HTTPException(status_code=422, detail="Microfone não encontrado")
    return voz.configurar(pedido.microfone, pedido.sensibilidade, pedido.mudo)


class PedidoChave(BaseModel):
    chave: str = Field(max_length=200)


@app.post("/voz/chave", dependencies=[Depends(exigir_token)])
def salvar_chave(pedido: PedidoChave):
    ok, mensagem = voz.salvar_chave(pedido.chave)
    if not ok and not voz.chave():
        raise HTTPException(status_code=422, detail=mensagem)
    return {"ok": ok, "mensagem": mensagem, "estado": voz.resumo()}


class PedidoAtivar(BaseModel):
    continuacao: bool = False


@app.post("/voz/ativar", dependencies=[Depends(exigir_token)])
def ativar(pedido: PedidoAtivar | None = None):
    if voz.estado != "ouvindo":
        raise HTTPException(status_code=409, detail="O assistente não está ouvindo agora")
    voz.ativar_agora(continuacao=bool(pedido and pedido.continuacao))
    return {"ok": True}


# ---------------------------------------------------------------- entender e falar (etapas c e d)
class PedidoCatalogo(BaseModel):
    catalogo: list[dict] = Field(max_length=200)
    contexto: dict = Field(default_factory=dict)


@app.post("/voz/catalogo", dependencies=[Depends(exigir_token)])
def catalogo(pedido: PedidoCatalogo):
    # vem da pílula (registro de ações); usado para o reconhecedor local e as tools do Groq
    entendedor.atualizar_catalogo(pedido.catalogo, pedido.contexto)
    return {"ok": True, "acoes": len(pedido.catalogo)}


class PedidoTexto(BaseModel):
    texto: str = Field(min_length=1, max_length=400)


@app.post("/voz/entender", dependencies=[Depends(exigir_token)])
def entender(pedido: PedidoTexto):
    # mesmo caminho da voz, para testar digitando (e para as Rotinas no futuro)
    return entendedor.entender(pedido.texto, voz.chave())


@app.get("/voz/falar-stream", dependencies=[Depends(exigir_token)])
async def falar_stream(texto: str):
    from .falar import em_partes

    texto = texto.strip()[:400]
    if not texto:
        raise HTTPException(status_code=422, detail="Texto vazio")
    partes = em_partes(texto)
    mime, primeiro = await partes.__anext__()  # o tipo (mp3 ou wav) só se sabe no primeiro pedaço

    async def corpo():
        yield primeiro
        async for _, dados in partes:
            yield dados

    return StreamingResponse(corpo(), media_type=mime)


@app.post("/voz/falar", dependencies=[Depends(exigir_token)])
def falar(pedido: PedidoTexto):
    import base64

    audio, mime, nome = sintetizar(pedido.texto)
    return {"audio": base64.b64encode(audio).decode("ascii"), "mime": mime, "voz": nome}


class PedidoFalando(BaseModel):
    ativo: bool


@app.post("/voz/falando", dependencies=[Depends(exigir_token)])
def falando(pedido: PedidoFalando):
    voz.falando = pedido.ativo
    return {"ok": True}


@app.post("/voz/pedido", dependencies=[Depends(exigir_token)])
def pedido_digitado(pedido: PedidoTexto):
    # pedido digitado: mesmo caminho da voz (texto -> plano -> a pílula executa e fala)
    texto = pedido.texto.strip()
    eventos.emitir("texto", {"texto": texto})
    plano = entendedor.entender(texto, voz.chave())
    eventos.emitir("plano", {"texto": texto, "plano": plano, "origem": "botao"})  # digitado: conta como ativação real
    return plano


# ---------------------------------------------------------------- fala escrita pela IA e memória
class PedidoResposta(BaseModel):
    texto: str = Field(min_length=1, max_length=400)
    execucoes: list[dict] = Field(default_factory=list, max_length=10)
    rascunho: str | None = Field(default=None, max_length=400)
    pergunta: str | None = Field(default=None, max_length=400)
    aprendeu: list[str] = Field(default_factory=list, max_length=5)


@app.post("/voz/responder", dependencies=[Depends(exigir_token)])
def responder(pedido: PedidoResposta):
    # a fala vem da IA (sem frases fixas); None = a pílula usa a reserva local
    fala = entendedor.responder(pedido.texto, pedido.execucoes, pedido.rascunho, pedido.pergunta, pedido.aprendeu, voz.chave())
    return {"fala": fala}


@app.get("/voz/memoria", dependencies=[Depends(exigir_token)])
def ver_memoria():
    return {"fatos": memoria.fatos}


class PedidoEsquecer(BaseModel):
    id: str | None = Field(default=None, max_length=20)
    tudo: bool = False


@app.post("/voz/memoria/esquecer", dependencies=[Depends(exigir_token)])
def esquecer(pedido: PedidoEsquecer):
    if pedido.tudo:
        memoria.limpar()
    elif pedido.id:
        memoria.esquecer(id_=pedido.id)
    return {"fatos": memoria.fatos}


# ---------------------------------------------------------------- ativações (últimos 7 dias)
@app.get("/voz/ativacoes", dependencies=[Depends(exigir_token)])
def ver_ativacoes():
    return {"ativacoes": ativacoes.listar()}


class PedidoMarcar(BaseModel):
    id: str = Field(pattern=r"^[0-9a-f]{8}$")
    falso: bool


@app.post("/voz/ativacoes/marcar", dependencies=[Depends(exigir_token)])
def marcar_ativacao(pedido: PedidoMarcar):
    if not ativacoes.marcar(pedido.id, pedido.falso):
        raise HTTPException(status_code=404, detail="Ativação não encontrada")
    return {"ativacoes": ativacoes.listar()}


# ---------------------------------------------------------------- clima (aba Início)
@app.get("/clima", dependencies=[Depends(exigir_token)])
def ver_clima(cidade: str = Query(min_length=1, max_length=80)):
    from .clima import ErroClima, clima

    try:
        return clima(cidade)
    except ErroClima as e:
        raise HTTPException(status_code=404, detail=str(e))
