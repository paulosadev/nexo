"""Voz das respostas (etapa d).

Principal: Dora (Kokoro, pt-BR), neural e LOCAL: roda no PC, sem internet e sem
custo. O texto é gerado trecho a trecho (vírgulas e pontos) e enviado em
streaming: a pílula começa a tocar o primeiro trecho enquanto os outros ficam
prontos. Reserva: Maria, a voz do Windows (SAPI), se o Kokoro não estiver
disponível. Nada é salvo em disco.
"""
import asyncio
import re
import struct
import threading
import urllib.request
from pathlib import Path

VOZ = "pf_dora"
VELOCIDADE = 1.08
TAXA_KOKORO = 24000
ARQUIVOS = {
    "kokoro-v1.0.int8.onnx": "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx",
    "voices-v1.0.bin": "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin",
}

try:
    import numpy as np
    from kokoro_onnx import Kokoro
except ImportError:
    Kokoro = None

_kokoro = None
_trava = threading.Lock()  # o Kokoro gera uma fala por vez
_pasta = None


# ---------------------------------------------------------------- texto -> fala
def para_falar(texto: str) -> str:
    """Escreve números e símbolos do jeito que se fala ("21h05" -> "21 horas e 05")."""
    t = " ".join(str(texto).split())
    t = re.sub(r"\b(\d{1,2})h(\d{2})\b", lambda m: f"{int(m.group(1))} horas" + (f" e {int(m.group(2))}" if int(m.group(2)) else ""), t)
    t = re.sub(r"\b(\d{1,2})h\b", lambda m: f"{int(m.group(1))} horas", t)
    t = re.sub(r"(\d+)\s*°\s*C\b", r"\1 graus", t)
    t = re.sub(r"(\d+)\s*°", r"\1 graus", t)
    t = re.sub(r"(\d+)\s*%", r"\1 por cento", t)
    t = re.sub(r"(\d+)\s*km/h", r"\1 quilômetros por hora", t)
    return t.replace(" ", " ").strip()


def trechos(texto: str):
    """Divide em trechos curtos (vírgula, ponto, ponto e vírgula) para tocar o primeiro logo."""
    partes = [p.strip() for p in re.split(r"(?<=[,.;:!?])\s+", texto) if p.strip()]
    # junta pedacinhos muito curtos ao seguinte (soa mais natural)
    juntos = []
    for p in partes:
        if juntos and len(juntos[-1]) < 12:
            juntos[-1] = f"{juntos[-1]} {p}"
        else:
            juntos.append(p)
    return juntos or [texto]


# ---------------------------------------------------------------- Kokoro
def preparar(pasta: Path):
    """Baixa (uma vez) e carrega o modelo em segundo plano, para a 1ª fala já ser rápida."""
    global _pasta
    _pasta = pasta / "modelos" / "kokoro"
    threading.Thread(target=_carregar, name="kokoro", daemon=True).start()


def _carregar():
    global _kokoro
    if Kokoro is None or _pasta is None:
        return None
    with _trava:
        if _kokoro is not None:
            return _kokoro
        try:
            _pasta.mkdir(parents=True, exist_ok=True)
            for nome, url in ARQUIVOS.items():
                destino = _pasta / nome
                if not destino.exists():
                    parcial = destino.with_suffix(destino.suffix + ".parcial")
                    urllib.request.urlretrieve(url, parcial)
                    parcial.replace(destino)
            _kokoro = Kokoro(str(_pasta / "kokoro-v1.0.int8.onnx"), str(_pasta / "voices-v1.0.bin"))
            # aquece: a primeira inferência é bem mais lenta; melhor pagar isso agora, em silêncio
            _kokoro.create("Oi.", voice=VOZ, speed=VELOCIDADE, lang="pt-br")
        except Exception:  # noqa: BLE001 - sem modelo: a Maria fala
            _kokoro = None
    return _kokoro


def _pcm_kokoro(texto: str) -> bytes:
    k = _kokoro or _carregar()
    if k is None:
        raise RuntimeError("Kokoro indisponível")
    with _trava:
        amostras, _ = k.create(texto, voice=VOZ, speed=VELOCIDADE, lang="pt-br")
    return (np.clip(amostras, -1, 1) * 32767).astype(np.int16).tobytes()


def cabecalho_wav(taxa: int, tamanho: int | None = None) -> bytes:
    """Cabeçalho WAV; sem tamanho (streaming), usa o máximo e o navegador toca até o fim."""
    dados = 0x7FFFFFF0 if tamanho is None else tamanho
    return b"RIFF" + struct.pack("<I", 36 + dados) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, taxa, taxa * 2, 2, 16) + b"data" + struct.pack("<I", dados)


# ---------------------------------------------------------------- Maria (reserva)
def _maria(texto: str) -> bytes:
    """SAPI do Windows (offline). Roda numa thread própria por causa do COM."""
    import comtypes
    import comtypes.client

    comtypes.CoInitialize()
    try:
        voz = comtypes.client.CreateObject("SAPI.SpVoice")
        for i in range(voz.GetVoices().Count):
            v = voz.GetVoices().Item(i)
            if "Maria" in v.GetDescription():
                voz.Voice = v
                break
        fluxo = comtypes.client.CreateObject("SAPI.SpMemoryStream")
        formato = comtypes.client.CreateObject("SAPI.SpAudioFormat")
        formato.Type = 22  # SAFT22kHz16BitMono
        fluxo.Format = formato
        voz.AudioOutputStream = fluxo
        voz.Speak(texto, 0)
        pcm = bytes(fluxo.GetData())
        return cabecalho_wav(22050, len(pcm)) + pcm
    finally:
        comtypes.CoUninitialize()


# ---------------------------------------------------------------- saída
async def em_partes(texto: str):
    """WAV em streaming: cabeçalho e o primeiro trecho logo, os outros em seguida."""
    texto = para_falar(texto)[:400]
    partes = trechos(texto)
    try:
        primeiro = await asyncio.to_thread(_pcm_kokoro, partes[0])
    except Exception:  # noqa: BLE001
        yield "audio/wav", await asyncio.to_thread(_maria, texto)
        return
    yield "audio/wav", cabecalho_wav(TAXA_KOKORO) + primeiro
    for p in partes[1:]:
        try:
            yield "audio/wav", await asyncio.to_thread(_pcm_kokoro, p)
        except Exception:  # noqa: BLE001 - falhou no meio: termina aqui
            return


def sintetizar(texto: str) -> tuple[bytes, str, str]:
    """(áudio, mime, voz) de uma vez (rota /voz/falar)."""
    texto = para_falar(texto)[:400]
    try:
        pcm = b"".join(_pcm_kokoro(p) for p in trechos(texto))
        return cabecalho_wav(TAXA_KOKORO, len(pcm)) + pcm, "audio/wav", "Dora"
    except Exception:  # noqa: BLE001
        return _maria(texto), "audio/wav", "Maria (offline)"
