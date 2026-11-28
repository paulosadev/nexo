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
_fonemas = None  # backend espeak único (ver _fonemizar)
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
    threading.Thread(target=_limpar_copias_espeak, name="limpeza", daemon=True).start()


def _limpar_copias_espeak():
    """O phonemizer copia a espeak-ng.dll para pastas tmp* em %TEMP% e, no Windows,
    não consegue apagá-las (a DLL fica presa até o processo sair). Na partida,
    apaga as que sobraram de execuções anteriores; as em uso falham e ficam."""
    import shutil
    import tempfile
    import time

    limite = time.time() - 60  # recentes podem ser do Kokoro carregando agora
    for pasta in Path(tempfile.gettempdir()).glob("tmp*"):
        try:
            itens = list(pasta.iterdir()) if pasta.is_dir() else []
            if len(itens) == 1 and itens[0].name == "espeak-ng.dll" and pasta.stat().st_mtime < limite:
                shutil.rmtree(pasta)
        except OSError:
            pass  # em uso por este ou outro processo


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
            _gerar(_kokoro, "Oi.")
        except Exception:  # noqa: BLE001 - sem modelo: a Maria fala
            _kokoro = None
    return _kokoro


def _fonemizar(k, texto: str) -> str:
    """Texto -> fonemas com UM backend espeak reaproveitado.

    O kokoro_onnx chama phonemizer.phonemize(), que cria um backend novo a cada
    frase; cada backend copia a espeak-ng.dll para uma pasta em %TEMP% e a carrega
    de novo, e no Windows nada disso é liberado (memória e disco só cresciam).
    Chamar sempre dentro de _trava.
    """
    global _fonemas
    if _fonemas is None:
        from phonemizer.backend import EspeakBackend

        _fonemas = EspeakBackend("pt-br", preserve_punctuation=True, with_stress=True)
    fonemas = _fonemas.phonemize([texto.strip()])[0]
    return "".join(c for c in fonemas if c in k.tokenizer.vocab).strip()


def _gerar(k, texto: str):
    amostras, _ = k.create(_fonemizar(k, texto), voice=VOZ, speed=VELOCIDADE, is_phonemes=True)
    return amostras


def _pcm_kokoro(texto: str) -> bytes:
    k = _kokoro or _carregar()
    if k is None:
        raise RuntimeError("Kokoro indisponível")
    with _trava:
        amostras = _gerar(k, texto)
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
