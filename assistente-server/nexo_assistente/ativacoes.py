"""Histórico de ativações pela palavra "Oi, Nexo" (últimos 7 dias).

Serve para conferir alarmes falsos: guarda SÓ o horário de cada detecção e se
você marcou "não fui eu". Nada de texto, áudio ou confiança. Fica em
%APPDATA%\\Nexo\\assistente\\ativacoes.json.
"""
import json
import secrets
import threading
import time
from pathlib import Path

DIAS = 7
MAXIMO = 2000  # trava de segurança (alarme falso em loop não enche o disco)


class Ativacoes:
    def __init__(self, pasta: Path):
        self.arquivo = pasta / "ativacoes.json"
        self._trava = threading.Lock()
        self.itens = self._podar(self._ler())

    def _ler(self):
        try:
            dados = json.loads(self.arquivo.read_text(encoding="utf-8"))
            return [
                {"id": i["id"], "em": int(i["em"]), "falso": bool(i.get("falso"))}
                for i in dados
                if isinstance(i, dict) and isinstance(i.get("id"), str) and isinstance(i.get("em"), (int, float))
            ]
        except (OSError, ValueError, TypeError, KeyError):
            return []

    @staticmethod
    def _podar(itens):
        limite = time.time() - DIAS * 86400
        return [i for i in itens if i["em"] >= limite][-MAXIMO:]

    def _salvar(self):
        self.arquivo.parent.mkdir(parents=True, exist_ok=True)
        self.arquivo.write_text(json.dumps(self.itens), encoding="utf-8")

    def registrar(self):
        with self._trava:
            self.itens = self._podar([*self.itens, {"id": secrets.token_hex(4), "em": int(time.time()), "falso": False}])
            self._salvar()

    def listar(self):
        with self._trava:
            self.itens = self._podar(self.itens)
            return list(reversed(self.itens))  # mais recente primeiro

    def marcar(self, id_: str, falso: bool):
        with self._trava:
            for i in self.itens:
                if i["id"] == id_:
                    i["falso"] = bool(falso)
                    self._salvar()
                    return True
            return False
