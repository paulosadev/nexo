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

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import __version__, volume
from .config import CABECALHO_TOKEN, obter_token, pasta_dados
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
voz = Voz(pasta_dados(), eventos.emitir)


@asynccontextmanager
async def ciclo_de_vida(_app):
    eventos.loop = asyncio.get_running_loop()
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


@app.post("/voz/ativar", dependencies=[Depends(exigir_token)])
def ativar():
    if voz.estado != "ouvindo":
        raise HTTPException(status_code=409, detail="O assistente não está ouvindo agora")
    voz.ativar_agora()
    return {"ok": True}
