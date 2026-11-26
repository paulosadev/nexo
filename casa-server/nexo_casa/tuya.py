"""Comunicação com os dispositivos Tuya (portado do controle_tuya.py, sem Tkinter).

- switch / light: rede local (TinyTuya), protocolo 3.1–3.5.
- cloud_ac / ir_remote: IR blaster via Tuya Cloud API (precisa de internet).

Nada aqui imprime chaves: o set_debug(True) do script antigo foi removido.
"""
import json
import threading
import time

try:
    import tinytuya
except ImportError:  # o servidor sobe mesmo assim e avisa na API
    tinytuya = None

VERSOES = [3.3, 3.4, 3.1, 3.2, 3.5]
ERRO_CHAVE = "914"  # TinyTuya: "Check device key or version"


class ErroDispositivo(Exception):
    pass


def _versoes_para(dev):
    preferida = dev.get("version")
    ordem = ([float(preferida)] if preferida else []) + VERSOES
    vistas = []
    for v in ordem:
        if v not in vistas:
            vistas.append(v)
    return vistas


class Tuya:
    def __init__(self, api_cfg):
        self._api_cfg = api_cfg or {}
        self._cloud = None
        self._lock_cloud = threading.Lock()
        # um socket por vez em cada aparelho: Tuya local aceita poucas conexões
        self._locks = {}
        self._lock_locks = threading.Lock()

    def _lock_de(self, dev):
        with self._lock_locks:
            return self._locks.setdefault(dev["id"], threading.Lock())

    # ------------------------------------------------------------ local
    def _abrir(self, dev, versao, timeout):
        # o padrão do TinyTuya é 5 tentativas com 5s de espera cada: um aparelho
        # fora do ar travaria a leitura por quase um minuto. Quem repete somos nós.
        return tinytuya.Device(
            dev["id"],
            dev["ip"],
            dev["key"],
            version=versao,
            persist=False,
            connection_timeout=timeout,
            connection_retry_limit=1,
            connection_retry_delay=0.3,
        )

    def enviar_local(self, dev, dps, tentativas=2, timeout=5):
        """Envia DPS; tenta a versão conhecida primeiro e memoriza a que funcionar."""
        _exigir_tinytuya()
        ultimo_erro = None
        with self._lock_de(dev):
            for v in _versoes_para(dev):
                for tentativa in range(tentativas):
                    try:
                        d = self._abrir(dev, v, timeout)
                        if len(dps) == 1:
                            (k, val), = dps.items()
                            resultado = d.set_value(k, val)
                        else:
                            resultado = d.set_multiple_values(dps)
                    except Exception as e:
                        ultimo_erro = str(e)
                        time.sleep(0.5)
                        continue
                    if isinstance(resultado, dict) and resultado.get("Error"):
                        ultimo_erro = str(resultado.get("Error"))
                        time.sleep(0.5)
                        continue
                    if resultado is None:
                        ultimo_erro = "Sem resposta do dispositivo"
                        time.sleep(0.5)
                        continue
                    dev["version"] = v
                    return
        raise ErroDispositivo(ultimo_erro or "Falha ao enviar comando")

    def status_local(self, dev, tentativas=1, timeout=3):
        """Dict de DPS ou None. Na leitura periódica usa timeout curto pra não travar."""
        _exigir_tinytuya()
        chave_recusada = False
        with self._lock_de(dev):
            for v in _versoes_para(dev):
                for _ in range(tentativas):
                    try:
                        resultado = self._abrir(dev, v, timeout).status()
                    except Exception:
                        continue
                    if isinstance(resultado, dict) and isinstance(resultado.get("dps"), dict) and resultado["dps"]:
                        dev["version"] = v
                        return resultado["dps"]
                    if isinstance(resultado, dict) and str(resultado.get("Err")) == ERRO_CHAVE:
                        chave_recusada = True
        if chave_recusada:
            raise ErroDispositivo(
                "O aparelho recusou a local_key (foi pareado de novo?). "
                "Atualize a chave no devices.json com 'python -m tinytuya wizard'."
            )
        return None

    def ligar_local(self, dev, ligado):
        self.enviar_local(dev, {dev.get("switch_dp", "1"): bool(ligado)})

    # Reservados para fase 2 (rotinas/cenas); não expostos na API ainda.
    def brilho(self, dev, percentual):
        dp = dev.get("bright_dp")
        if not dp:
            raise ErroDispositivo("Dispositivo sem 'bright_dp'")
        dps = {dp: max(10, min(1000, int(percentual) * 10))}
        if dev.get("mode_dp"):
            dps[dev["mode_dp"]] = "white"
        self.enviar_local(dev, dps)

    def cor(self, dev, h, s, v):
        if not dev.get("color_dp") or not dev.get("mode_dp"):
            raise ErroDispositivo("Dispositivo sem 'color_dp'/'mode_dp'")
        self.enviar_local(dev, {dev["mode_dp"]: "colour", dev["color_dp"]: json.dumps({"h": h, "s": s, "v": v})})

    # ------------------------------------------------------------ nuvem (IR)
    def _nuvem(self):
        _exigir_tinytuya()
        cfg = self._api_cfg
        if not all(cfg.get(k) for k in ("api_key", "api_secret", "api_region")):
            raise ErroDispositivo("Credenciais 'tuya_api' ausentes no devices.json")
        with self._lock_cloud:
            if self._cloud is None:
                self._cloud = tinytuya.Cloud(
                    apiRegion=cfg["api_region"], apiKey=cfg["api_key"], apiSecret=cfg["api_secret"]
                )
            return self._cloud

    def comando_ar(self, dev, codigo, valor):
        url = "/v2.0/infrareds/%s/air-conditioners/%s/command" % (dev["infrared_id"], dev["id"])
        resultado = self._nuvem().cloudrequest(url, post={"code": codigo, "value": str(valor)})
        if not isinstance(resultado, dict) or "success" not in resultado:
            raise ErroDispositivo("Resposta inesperada da nuvem Tuya")
        if not resultado["success"]:
            raise ErroDispositivo(resultado.get("msg") or "A nuvem Tuya recusou o comando")

    def status_ar(self, dev):
        """Último estado conhecido na nuvem. IR não confirma nada: reflete o último comando."""
        # o script antigo usava .../air-conditioners/{id}/status, que a Tuya responde "uri path invalid"
        url = "/v2.0/infrareds/%s/remotes/%s/ac/status" % (dev["infrared_id"], dev["id"])
        resultado = self._nuvem().cloudrequest(url)
        if not isinstance(resultado, dict):
            return None
        if not resultado.get("success"):
            raise ErroDispositivo(resultado.get("msg") or "A nuvem Tuya não respondeu")
        dados = resultado.get("result")
        status = {}
        if isinstance(dados, list):
            for item in dados:
                if isinstance(item, dict) and "code" in item:
                    status[item["code"]] = item.get("value")
        elif isinstance(dados, dict):
            status = dados
        return status or None

    def botao_ir(self, dev, tecla):
        nuvem = self._nuvem()
        if "category_id" not in dev or "remote_index" not in dev:
            controles = nuvem.cloudrequest("/v2.0/infrareds/%s/remotes" % dev["infrared_id"])
            if not isinstance(controles, dict) or not controles.get("success"):
                raise ErroDispositivo("Não consegui listar os controles do blaster")
            achado = next((r for r in controles.get("result", []) if r.get("remote_id") == dev["id"]), None)
            if not achado:
                raise ErroDispositivo("Controle não encontrado no blaster (confira o id no devices.json)")
            dev["category_id"] = achado["category_id"]
            dev["remote_index"] = achado["remote_index"]

        url = "/v2.0/infrareds/%s/remotes/%s/command" % (dev["infrared_id"], dev["id"])
        corpo = {"categoryId": dev["category_id"], "remoteIndex": dev["remote_index"], "key": tecla}
        resultado = nuvem.cloudrequest(url, post=corpo)
        if not isinstance(resultado, dict) or not resultado.get("success"):
            msg = resultado.get("msg") if isinstance(resultado, dict) else None
            raise ErroDispositivo(msg or "A nuvem Tuya recusou o comando")


_lock_varredura = threading.Lock()


def descobrir_na_rede(segundos=8):
    """Escuta os anúncios UDP dos aparelhos Tuya na rede (não envia comandos).

    Retorna {id: {"ip": ..., "version": ...}}. O roteador troca IP por DHCP e
    o devices.json fica desatualizado; isso permite achar o aparelho de novo.
    """
    _exigir_tinytuya()
    import contextlib
    import io

    with _lock_varredura, contextlib.redirect_stdout(io.StringIO()):
        achados = tinytuya.deviceScan(verbose=False, maxretry=segundos, poll=False, byID=True)
    resultado = {}
    for dev_id, info in (achados or {}).items():
        ip = info.get("ip")
        if not ip:
            continue
        try:
            versao = float(info.get("version"))
        except (TypeError, ValueError):
            versao = None
        resultado[dev_id] = {"ip": ip, "version": versao}
    return resultado


def _exigir_tinytuya():
    if tinytuya is None:
        raise ErroDispositivo("Biblioteca 'tinytuya' não instalada (pip install tinytuya)")
