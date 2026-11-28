"""API HTTP da casa. Só escuta em 127.0.0.1 e exige o token no header X-Nexo-Token.

Sem CORS de propósito: uma página no navegador não consegue mandar o header
customizado para cá (o preflight falha), então só o Nexo conversa com a API.
"""
import os
import secrets
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException

from . import __version__
from .casa import Casa, NaoEncontrado, NaoSuportado
from .config import CABECALHO_TOKEN, ConfigAusente, carregar_config, obter_token
from .tuya import ErroDispositivo, tinytuya

TOKEN = obter_token()

estado = {"casa": None, "erro_config": None}


@asynccontextmanager
async def ciclo_de_vida(_app):
    try:
        casa = Casa(carregar_config())
        casa.iniciar()
        estado["casa"] = casa
    except ConfigAusente as e:
        estado["erro_config"] = str(e)
    yield
    if estado["casa"]:
        estado["casa"].parar()


app = FastAPI(
    title="Nexo Casa",
    version=__version__,
    lifespan=ciclo_de_vida,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


def exigir_token(x_nexo_token: str | None = Header(default=None, alias=CABECALHO_TOKEN)):
    if not x_nexo_token or not secrets.compare_digest(x_nexo_token, TOKEN):
        raise HTTPException(status_code=401, detail="Token inválido")


def casa() -> Casa:
    if tinytuya is None:
        raise HTTPException(status_code=503, detail="Biblioteca 'tinytuya' não instalada")
    if estado["casa"] is None:
        raise HTTPException(status_code=503, detail=estado["erro_config"] or "Casa não configurada")
    return estado["casa"]


def executar(acao, *args):
    try:
        return acao(*args)
    except NaoEncontrado as e:
        raise HTTPException(status_code=404, detail=f"Não encontrado: {e}")
    except NaoSuportado as e:
        raise HTTPException(status_code=400, detail=str(e))
    except ErroDispositivo as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/health")
def health():
    # sem token: o Nexo usa isso pra saber se o servidor (e se é o nosso) está de pé
    # pid: se o Nexo reaproveitar um servidor que sobrou (app fechado à força), consegue encerrá-lo ao sair
    return {
        "ok": True,
        "app": "nexo-casa",
        "versao": __version__,
        "pid": os.getpid(),
        "configurado": estado["casa"] is not None,
        "erro_config": estado["erro_config"],
    }


# Rotas síncronas (def): o FastAPI roda cada uma numa thread, então um comando
# lento para um aparelho não trava os outros.
@app.get("/devices", dependencies=[Depends(exigir_token)])
def listar():
    return {"devices": casa().listar()}


@app.post("/devices/{dev_id}/on", dependencies=[Depends(exigir_token)])
def ligar(dev_id: str):
    return executar(casa().ligar, dev_id)


@app.post("/devices/{dev_id}/off", dependencies=[Depends(exigir_token)])
def desligar(dev_id: str):
    return executar(casa().desligar, dev_id)


@app.post("/devices/{dev_id}/toggle", dependencies=[Depends(exigir_token)])
def alternar(dev_id: str):
    return executar(casa().alternar, dev_id)


@app.post("/devices/{dev_id}/temperatura/{graus}", dependencies=[Depends(exigir_token)])
def temperatura(dev_id: str, graus: int):
    return executar(casa().temperatura, dev_id, graus)


@app.post("/ir/{dev_id}/{comando}", dependencies=[Depends(exigir_token)])
def comando_ir(dev_id: str, comando: str):
    return executar(casa().comando_ir, dev_id, comando)
