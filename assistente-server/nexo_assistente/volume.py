"""Volume geral do Windows (alto-falante padrão) pela API Core Audio, via pycaw.

Só recebe números já validados: nenhum texto vindo da fala chega aqui.
"""
import threading

try:
    import comtypes
    from pycaw.pycaw import AudioUtilities
except ImportError:  # o servidor sobe mesmo sem a biblioteca; /volume responde 503
    comtypes = None
    AudioUtilities = None

_trava = threading.Lock()


class VolumeIndisponivel(Exception):
    pass


def disponivel() -> bool:
    return AudioUtilities is not None


def _com_endpoint(fn):
    """Roda fn(endpoint) com o COM inicializado nesta thread (o FastAPI usa várias)."""
    if not disponivel():
        raise VolumeIndisponivel("Biblioteca 'pycaw' não instalada")
    with _trava:
        comtypes.CoInitialize()
        try:
            dispositivo = AudioUtilities.GetSpeakers()
            if dispositivo is None:
                raise VolumeIndisponivel("Nenhuma saída de áudio encontrada")
            return fn(dispositivo.EndpointVolume)
        except VolumeIndisponivel:
            raise
        except Exception as e:  # noqa: BLE001 - erro de COM vira mensagem legível
            raise VolumeIndisponivel(f"Não consegui acessar o volume: {e}") from e
        finally:
            comtypes.CoUninitialize()


def _estado(ep) -> dict:
    return {"nivel": round(ep.GetMasterVolumeLevelScalar() * 100), "mudo": bool(ep.GetMute())}


def limitar(nivel) -> int:
    return max(0, min(100, int(round(nivel))))


def ler() -> dict:
    return _com_endpoint(_estado)


def definir(nivel: int) -> dict:
    def fn(ep):
        ep.SetMasterVolumeLevelScalar(limitar(nivel) / 100, None)
        if nivel > 0 and ep.GetMute():
            ep.SetMute(0, None)  # pedir um volume é querer ouvir
        return _estado(ep)

    return _com_endpoint(fn)


def ajustar(delta: int) -> dict:
    def fn(ep):
        atual = ep.GetMasterVolumeLevelScalar() * 100
        ep.SetMasterVolumeLevelScalar(limitar(atual + delta) / 100, None)
        if delta > 0 and ep.GetMute():
            ep.SetMute(0, None)
        return _estado(ep)

    return _com_endpoint(fn)


def mutar(mudo: bool) -> dict:
    def fn(ep):
        ep.SetMute(1 if mudo else 0, None)
        return _estado(ep)

    return _com_endpoint(fn)


# ---------------------------------------------------------------- aviso de mudança
_vigia = None  # o callback precisa continuar vivo (referência) enquanto o servidor roda


def vigiar(emitir):
    """Avisa a pílula quando o volume ou o mudo mudam (teclas, Windows, outro app).
    É evento do próprio Windows (Core Audio), sem ficar consultando."""
    if not disponivel():
        return
    try:
        from pycaw.callbacks import AudioEndpointVolumeCallback
    except ImportError:
        return

    class Monitor(AudioEndpointVolumeCallback):
        def on_notify(self, new_volume, new_mute, *_):
            emitir("volume", {"nivel": round(new_volume * 100), "mudo": bool(new_mute)})

    def rodar():
        global _vigia
        comtypes.CoInitializeEx(comtypes.COINIT_MULTITHREADED)
        try:
            ep = AudioUtilities.GetSpeakers().EndpointVolume
            _vigia = Monitor()
            ep.RegisterControlChangeNotify(_vigia)
            threading.Event().wait()  # o callback chega em threads do próprio Windows
        except Exception:  # noqa: BLE001 - sem aviso de volume, o resto segue
            pass

    threading.Thread(target=rodar, name="volume-vigia", daemon=True).start()
