"""Caminhos, porta, token e leitura do devices.json.

Os dados sensíveis (devices.json com local_key/api_secret e o token) ficam
FORA do repositório, em %APPDATA%\\Nexo\\casa. Em desenvolvimento dá para
apontar outra pasta com a variável NEXO_CASA_DIR.
"""
import json
import os
import secrets
from pathlib import Path

HOST = "127.0.0.1"  # nunca 0.0.0.0: o servidor só existe para este PC
PORTA = int(os.environ.get("NEXO_CASA_PORTA", "8765"))
CABECALHO_TOKEN = "X-Nexo-Token"


def pasta_dados() -> Path:
    personalizada = os.environ.get("NEXO_CASA_DIR")
    if personalizada:
        return Path(personalizada)
    base = os.environ.get("APPDATA") or str(Path.home())
    return Path(base) / "Nexo" / "casa"


def arquivo_devices() -> Path:
    return pasta_dados() / "devices.json"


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


class ConfigAusente(Exception):
    """devices.json não existe ou está inválido."""


def carregar_config() -> dict:
    caminho = arquivo_devices()
    if not caminho.exists():
        raise ConfigAusente(
            f"devices.json não encontrado em {caminho}. "
            "Copie o devices.example.json para lá e preencha com os dados reais."
        )
    try:
        with open(caminho, encoding="utf-8") as f:
            config = json.load(f)
    except (OSError, json.JSONDecodeError) as e:
        raise ConfigAusente(f"Não consegui ler {caminho}: {e}") from e
    if not isinstance(config.get("devices"), list):
        raise ConfigAusente(f"{caminho} não tem a lista 'devices'.")
    return config
