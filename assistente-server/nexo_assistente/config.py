r"""Caminhos, porta e token do assistente.

Os dados ficam FORA do repositório, em %APPDATA%\Nexo\assistente. Em
desenvolvimento dá para apontar outra pasta com NEXO_ASSISTENTE_DIR.
"""
import os
import secrets
from pathlib import Path

HOST = "127.0.0.1"  # nunca 0.0.0.0: o servidor só existe para este PC
PORTA = int(os.environ.get("NEXO_ASSISTENTE_PORTA", "8766"))
CABECALHO_TOKEN = "X-Nexo-Token"


def pasta_dados() -> Path:
    personalizada = os.environ.get("NEXO_ASSISTENTE_DIR")
    if personalizada:
        return Path(personalizada)
    base = os.environ.get("APPDATA") or str(Path.home())
    return Path(base) / "Nexo" / "assistente"


def obter_token() -> str:
    """Lê o token; na primeira execução gera um novo e salva."""
    caminho = pasta_dados() / "token"
    if caminho.exists():
        token = caminho.read_text(encoding="utf-8").strip()
        if token:
            return token
    caminho.parent.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(32)
    caminho.write_text(token, encoding="utf-8")
    return token
