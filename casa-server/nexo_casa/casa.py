"""Estado da casa e execução de ações.

Ler o estado de um Tuya local pode levar segundos (ou falhar por timeout),
então uma thread atualiza um cache em segundo plano e o GET /devices só lê
o cache. Comandos atualizam o cache na hora.

`Casa.ligar/desligar/alternar/comando_ir` são o ponto único de entrada das
ações: na fase 2, uma rotina ("Modo estudo") é só uma lista dessas chamadas.
"""
import copy
import json
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from .config import pasta_dados
from .tuya import ErroDispositivo, Tuya, descobrir_na_rede

log = logging.getLogger("nexo_casa")

INTERVALO_LOCAL = 20  # s entre leituras dos aparelhos da rede local
INTERVALO_NUVEM = 300  # s entre leituras do ar na nuvem (economiza cota da API Tuya)
INTERVALO_VARREDURA = 120  # s mínimos entre varreduras da rede atrás de IP novo
ARQUIVO_DESCOBERTOS = "descobertos.json"  # ip/versão achados na rede (sem chaves)

TIPOS_LOCAIS = ("switch", "light")

# comandos do ar-condicionado: id na URL -> (código da API, valor ou função)
MODOS_AR = {"frio": 0, "quente": 1, "auto": 2, "ventilar": 3}
VENTOS_AR = {"vento_auto": 0, "vento_baixo": 1, "vento_medio": 2, "vento_alto": 3}
ROTULOS_AR = {
    "ligar": "Ligar",
    "desligar": "Desligar",
    "temp_menos": "Temp −",
    "temp_mais": "Temp +",
    "frio": "Frio",
    "quente": "Quente",
    "auto": "Auto",
    "ventilar": "Ventilar",
    "vento_auto": "Vento auto",
    "vento_baixo": "Vento baixo",
    "vento_medio": "Vento médio",
    "vento_alto": "Vento alto",
}
TEMP_MIN, TEMP_MAX, TEMP_PADRAO = 16, 30, 24

ROTULOS_IR = {
    "PowerOn": "Ligar",
    "PowerOff": "Desligar",
    "Power": "Liga/desliga",
    "Mute": "Mudo",
    "Volume+": "Volume +",
    "Volume-": "Volume −",
    "Home": "Início",
    "Back": "Voltar",
    "Menu": "Menu",
    "OK": "OK",
    "Up": "Cima",
    "Down": "Baixo",
    "Left": "Esquerda",
    "Right": "Direita",
}


TECLAS_POWER = ("Power", "PowerOn", "PowerOff")


def _tecla_power(dev):
    """Tecla que alterna a energia: 'Power' se existir, senão 'PowerOn' (mesmo código IR)."""
    botoes = dev.get("buttons", [])
    return next((t for t in TECLAS_POWER if t in botoes), None)


class NaoEncontrado(Exception):
    pass


class NaoSuportado(Exception):
    pass


def _agora():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Casa:
    def __init__(self, config):
        # cópia: o tuya.py memoriza versão/remote_index no dict sem tocar no arquivo
        self._devices = copy.deepcopy(config.get("devices", []))
        self._tuya = Tuya(config.get("tuya_api"))
        self._lock = threading.Lock()
        self._estado = {
            d["id"]: {"ligado": None, "online": None, "erro": None, "atualizado_em": None}
            for d in self._devices
        }
        self._parar = threading.Event()
        self._ultima_nuvem = 0.0
        self._ultima_varredura = 0.0
        self._pool = ThreadPoolExecutor(max_workers=6, thread_name_prefix="tuya")
        self._aplicar_descobertos(self._ler_descobertos())

    # ------------------------------------------------------------ redescoberta de IP
    def _ler_descobertos(self):
        try:
            with open(pasta_dados() / ARQUIVO_DESCOBERTOS, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def _aplicar_descobertos(self, achados):
        """Atualiza ip/versão em memória. O devices.json do usuário não é alterado."""
        mudou = False
        for dev in self._devices:
            info = achados.get(dev["id"])
            if dev.get("type") not in TIPOS_LOCAIS or not info:
                continue
            if info.get("ip") and info["ip"] != dev.get("ip"):
                dev["ip"] = info["ip"]
                mudou = True
            if info.get("version") and info["version"] != dev.get("version"):
                dev["version"] = info["version"]
                mudou = True
        return mudou

    def redescobrir(self, forcar=False):
        """Varre a rede (no máximo a cada INTERVALO_VARREDURA). True se algum IP/versão mudou."""
        if not forcar and time.monotonic() - self._ultima_varredura < INTERVALO_VARREDURA:
            return False
        self._ultima_varredura = time.monotonic()
        try:
            achados = descobrir_na_rede()
        except Exception as e:  # porta UDP ocupada (ex.: script antigo aberto), sem rede etc.
            log.warning("Varredura da rede falhou: %s", e)
            return False
        locais = {d["id"] for d in self._devices if d.get("type") in TIPOS_LOCAIS}
        achados = {k: v for k, v in achados.items() if k in locais}
        if not achados:
            return False
        salvos = self._ler_descobertos()
        salvos.update(achados)
        try:
            caminho = pasta_dados() / ARQUIVO_DESCOBERTOS
            caminho.write_text(json.dumps(salvos, indent=2), encoding="utf-8")
        except OSError:
            pass
        return self._aplicar_descobertos(achados)

    # ------------------------------------------------------------ consulta
    def listar(self):
        with self._lock:
            return [self._publico(d) for d in self._devices]

    def _publico(self, dev):
        """Só o que a interface precisa. Nunca expõe key, ip nem credenciais."""
        tipo = dev.get("type")
        info = {
            "id": dev["id"],
            "nome": dev.get("name", dev["id"]),
            "tipo": tipo,
            "conexao": "local" if tipo in TIPOS_LOCAIS else "nuvem",
            "liga_desliga": self._tem_liga_desliga(dev),
            "comandos": self._comandos(dev),
        }
        if tipo == "cloud_ac":
            info["temp_min"], info["temp_max"] = TEMP_MIN, TEMP_MAX
        info.update(self._estado[dev["id"]])
        return info

    def _comandos(self, dev):
        tipo = dev.get("type")
        if tipo == "cloud_ac":
            return [{"id": c, "rotulo": r} for c, r in ROTULOS_AR.items()]
        if tipo == "ir_remote":
            botoes = dev.get("buttons", [])
            if dev.get("power_separado"):
                return [{"id": b, "rotulo": ROTULOS_IR.get(b, b)} for b in botoes]
            # um único botão de energia que alterna: mostra só "Liga/desliga"
            tecla = _tecla_power(dev)
            comandos = [{"id": tecla, "rotulo": "Liga/desliga"}] if tecla else []
            return comandos + [
                {"id": b, "rotulo": ROTULOS_IR.get(b, b)} for b in botoes if b not in TECLAS_POWER
            ]
        return []

    def _tem_liga_desliga(self, dev):
        tipo = dev.get("type")
        if tipo == "ir_remote":
            # IR não confirma estado; com um botão só (padrão), "ligar" poderia desligar.
            # Só oferece on/off quando o devices.json diz que são códigos diferentes.
            botoes = dev.get("buttons", [])
            return bool(dev.get("power_separado")) and "PowerOn" in botoes and "PowerOff" in botoes
        return tipo in TIPOS_LOCAIS or tipo == "cloud_ac"

    def _achar(self, dev_id):
        for d in self._devices:
            if d["id"] == dev_id:
                return d
        raise NaoEncontrado(dev_id)

    def _atualizar(self, dev_id, **campos):
        with self._lock:
            self._estado[dev_id].update(campos, atualizado_em=_agora())

    # ------------------------------------------------------------ ações
    def ligar(self, dev_id):
        return self._definir(dev_id, True)

    def desligar(self, dev_id):
        return self._definir(dev_id, False)

    def alternar(self, dev_id):
        with self._lock:
            atual = self._estado[self._achar(dev_id)["id"]]["ligado"]
        return self._definir(dev_id, not atual)

    def _definir(self, dev_id, ligado):
        dev = self._achar(dev_id)
        tipo = dev.get("type")
        if not self._tem_liga_desliga(dev):
            raise NaoSuportado(
                "Este aparelho tem um único botão de energia, sem estado conhecido: "
                "use o comando IR de liga/desliga"
            )
        try:
            if tipo in TIPOS_LOCAIS:
                try:
                    self._tuya.ligar_local(dev, ligado)
                except ErroDispositivo:
                    # talvez o roteador tenha trocado o IP: procura e tenta mais uma vez
                    if not self.redescobrir(forcar=True):
                        raise
                    self._tuya.ligar_local(dev, ligado)
            elif tipo == "cloud_ac":
                self._tuya.comando_ar(dev, "power", "1" if ligado else "0")
            elif tipo == "ir_remote":
                self._tuya.botao_ir(dev, "PowerOn" if ligado else "PowerOff")
        except ErroDispositivo as e:
            self._atualizar(dev["id"], online=False, erro=str(e))
            raise
        self._atualizar(dev["id"], ligado=ligado, online=True, erro=None)
        return self._publico_por_id(dev["id"])

    def comando_ir(self, dev_id, comando):
        dev = self._achar(dev_id)
        tipo = dev.get("type")
        if tipo == "cloud_ac":
            return self._comando_ar(dev, comando)
        if tipo == "ir_remote":
            if comando not in dev.get("buttons", []):
                raise NaoEncontrado(comando)
            try:
                self._tuya.botao_ir(dev, comando)
            except ErroDispositivo as e:
                self._atualizar(dev["id"], online=False, erro=str(e))
                raise
            extra = {}
            if dev.get("power_separado") and comando in ("PowerOn", "PowerOff"):
                extra["ligado"] = comando == "PowerOn"
            self._atualizar(dev["id"], online=True, erro=None, **extra)
            return self._publico_por_id(dev["id"])
        raise NaoSuportado("Este dispositivo não usa comandos IR")

    def _comando_ar(self, dev, comando):
        if comando not in ROTULOS_AR:
            raise NaoEncontrado(comando)
        with self._lock:
            est = dict(self._estado[dev["id"]])

        extra = {}
        if comando in ("ligar", "desligar"):
            codigo, valor = "power", "1" if comando == "ligar" else "0"
            extra["ligado"] = comando == "ligar"
        elif comando in ("temp_mais", "temp_menos"):
            atual = est.get("temperatura") or TEMP_PADRAO
            nova = max(TEMP_MIN, min(TEMP_MAX, atual + (1 if comando == "temp_mais" else -1)))
            codigo, valor = "temp", nova
            extra["temperatura"] = nova
        elif comando in MODOS_AR:
            codigo, valor = "mode", MODOS_AR[comando]
            extra["modo"] = comando
        else:
            codigo, valor = "wind", VENTOS_AR[comando]
            extra["vento"] = comando

        try:
            self._tuya.comando_ar(dev, codigo, valor)
        except ErroDispositivo as e:
            self._atualizar(dev["id"], online=False, erro=str(e))
            raise
        self._atualizar(dev["id"], online=True, erro=None, **extra)
        return self._publico_por_id(dev["id"])

    def temperatura(self, dev_id, graus):
        """Temperatura exata no ar (a API IR da Tuya aceita o número direto).
        Desligado? Liga antes. Fora da faixa do aparelho: recusa sem mandar nada."""
        dev = self._achar(dev_id)
        if dev.get("type") != "cloud_ac":
            raise NaoSuportado("Este aparelho não tem temperatura")
        if not isinstance(graus, int) or not TEMP_MIN <= graus <= TEMP_MAX:
            raise NaoSuportado(f"O ar aceita de {TEMP_MIN} a {TEMP_MAX} graus")
        with self._lock:
            ligado = self._estado[dev["id"]].get("ligado")
        try:
            if not ligado:
                self._tuya.comando_ar(dev, "power", "1")
                self._atualizar(dev["id"], ligado=True, online=True, erro=None)
            self._tuya.comando_ar(dev, "temp", graus)
        except ErroDispositivo as e:
            self._atualizar(dev["id"], online=False, erro=str(e))
            raise
        self._atualizar(dev["id"], temperatura=graus, ligado=True, online=True, erro=None)
        return self._publico_por_id(dev["id"])

    def _publico_por_id(self, dev_id):
        with self._lock:
            return self._publico(self._achar(dev_id))

    # ------------------------------------------------------------ atualização periódica
    def iniciar(self):
        threading.Thread(target=self._laco, name="casa-atualizacao", daemon=True).start()

    def parar(self):
        self._parar.set()
        self._pool.shutdown(wait=False, cancel_futures=True)

    def _laco(self):
        while not self._parar.is_set():
            self.atualizar_tudo()
            self._parar.wait(INTERVALO_LOCAL)

    def atualizar_tudo(self):
        locais = [d for d in self._devices if d.get("type") in TIPOS_LOCAIS]
        tarefas = [self._pool.submit(self._ler_local, d) for d in locais]
        if time.monotonic() - self._ultima_nuvem >= INTERVALO_NUVEM or not self._ultima_nuvem:
            self._ultima_nuvem = time.monotonic()
            tarefas += [self._pool.submit(self._ler_ar, d) for d in self._devices if d.get("type") == "cloud_ac"]
        self._esperar(tarefas)

        # algum aparelho local sumiu? procura na rede e lê de novo só esses
        with self._lock:
            sumidos = [d for d in locais if self._estado[d["id"]]["online"] is False]
        if sumidos and self.redescobrir():
            self._esperar([self._pool.submit(self._ler_local, d) for d in sumidos])

    @staticmethod
    def _esperar(tarefas):
        for t in tarefas:
            try:
                t.result(timeout=60)
            except Exception:
                pass

    def _ler_local(self, dev):
        try:
            dps = self._tuya.status_local(dev)
        except ErroDispositivo as e:
            self._atualizar(dev["id"], online=False, erro=str(e))
            return
        if dps is None:
            self._atualizar(dev["id"], online=False, erro="Sem resposta na rede local")
            return
        dp = dev.get("switch_dp", "1")
        campos = {"online": True, "erro": None}
        if dp in dps:
            campos["ligado"] = bool(dps[dp])
        self._atualizar(dev["id"], **campos)

    def _ler_ar(self, dev):
        try:
            status = self._tuya.status_ar(dev)
        except Exception as e:
            self._atualizar(dev["id"], online=False, erro=str(e))
            return
        if not status:
            self._atualizar(dev["id"], online=False, erro="Sem resposta da nuvem Tuya")
            return
        campos = {"online": True, "erro": None}
        if "power" in status:
            campos["ligado"] = str(status["power"]).lower() in ("1", "true")
        try:
            if "temp" in status:
                campos["temperatura"] = int(float(status["temp"]))
            if "mode" in status:
                campos["modo"] = {v: k for k, v in MODOS_AR.items()}.get(int(status["mode"]))
            if "wind" in status:
                campos["vento"] = {v: k for k, v in VENTOS_AR.items()}.get(int(status["wind"]))
        except (TypeError, ValueError):
            pass
        self._atualizar(dev["id"], **campos)
