"""O que o Nexo aprendeu com você: preferências, apelidos, atalhos de fala.

Fica só no PC, em %APPDATA%\\Nexo\\assistente\\memoria.json (texto, nunca áudio).
A IA grava com a ferramenta `lembrar` quando você ensina algo ("me chama de
Paulo", "quando eu disser modo estudo, liga a luz e começa o Pomodoro") e
apaga com `esquecer`. Você vê e apaga em Configurações > Assistente.
"""
import json
import secrets
import threading
import time
from pathlib import Path

MAXIMO = 60
TAMANHO_MAX = 240


class Memoria:
    def __init__(self, pasta: Path):
        self.arquivo = pasta / "memoria.json"
        self._trava = threading.Lock()
        self.fatos = self._ler()

    def _ler(self):
        try:
            dados = json.loads(self.arquivo.read_text(encoding="utf-8"))
            return [f for f in dados if isinstance(f, dict) and isinstance(f.get("fato"), str) and f.get("id")][:MAXIMO]
        except (OSError, ValueError):
            return []

    def _salvar(self):
        self.arquivo.parent.mkdir(parents=True, exist_ok=True)
        self.arquivo.write_text(json.dumps(self.fatos, ensure_ascii=False, indent=2), encoding="utf-8")

    def lembrar(self, fato: str):
        fato = " ".join(str(fato).split())[:TAMANHO_MAX]
        if not fato:
            return None
        with self._trava:
            if any(f["fato"].lower() == fato.lower() for f in self.fatos):
                return None
            novo = {"id": secrets.token_hex(4), "fato": fato, "em": int(time.time())}
            self.fatos = ([novo] + self.fatos)[:MAXIMO]
            self._salvar()
            return novo

    def esquecer(self, id_=None, trecho=None):
        """Apaga por id (Configurações) ou pelo trecho do texto (pedido de voz)."""
        with self._trava:
            antes = len(self.fatos)
            if id_:
                self.fatos = [f for f in self.fatos if f["id"] != id_]
            elif trecho:
                t = trecho.lower()
                self.fatos = [f for f in self.fatos if t not in f["fato"].lower()]
            if len(self.fatos) != antes:
                self._salvar()
            return antes - len(self.fatos)

    def limpar(self):
        with self._trava:
            self.fatos = []
            self._salvar()

    def texto(self):
        return "\n".join(f"- {f['fato']}" for f in self.fatos)
