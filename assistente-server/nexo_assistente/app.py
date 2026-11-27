"""API HTTP do assistente. Só escuta em 127.0.0.1 e exige o token no header X-Nexo-Token.

Processo separado do servidor da Casa: se o áudio (driver, onnxruntime) travar
ou derrubar este processo, Casa e Foco continuam funcionando.
Sem CORS de propósito, como na Casa.
"""
import os
import secrets

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from . import __version__, volume
from .config import CABECALHO_TOKEN, obter_token

TOKEN = obter_token()

app = FastAPI(title="Nexo Assistente", version=__version__, docs_url=None, redoc_url=None, openapi_url=None)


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
