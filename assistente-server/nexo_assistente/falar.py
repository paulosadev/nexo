"""Voz das respostas (etapa d).

Principal: Thalita (pt-BR-ThalitaMultilingualNeural, edge-tts). Só o TEXTO da
resposta vai para o serviço de leitura em voz alta; nunca áudio do microfone.
Reserva offline: Maria, a voz do Windows (SAPI), quando a internet falhar.
O áudio volta em memória para a pílula tocar (nada é salvo em disco).
"""
import asyncio
import io
import struct

VOZ_PRINCIPAL = "pt-BR-ThalitaMultilingualNeural"
TEMPO_MAX_S = 8

try:
    import edge_tts
except ImportError:
    edge_tts = None


async def _edge(texto: str) -> bytes:
    comunicar = edge_tts.Communicate(texto, VOZ_PRINCIPAL, rate="+4%")
    partes = []
    async for parte in comunicar.stream():
        if parte["type"] == "audio":
            partes.append(parte["data"])
    return b"".join(partes)


def _wav(pcm: bytes, taxa=22050, bits=16, canais=1) -> bytes:
    bloco = canais * bits // 8
    cabecalho = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, canais, taxa, taxa * bloco, bloco, bits)
    return cabecalho + b"data" + struct.pack("<I", len(pcm)) + pcm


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
        return _wav(bytes(fluxo.GetData()))
    finally:
        comtypes.CoUninitialize()


async def em_partes(texto: str):
    """Gera o MP3 da Thalita em pedaços, à medida que o serviço manda (a pílula
    começa a tocar no primeiro). Sem internet antes do primeiro pedaço: Maria (WAV inteiro)."""
    texto = texto.strip()[:400]
    if edge_tts is not None:
        try:
            comunicar = edge_tts.Communicate(texto, VOZ_PRINCIPAL, rate="+4%")
            iterador = comunicar.stream().__aiter__()
            primeiro = None
            while primeiro is None:
                parte = await asyncio.wait_for(iterador.__anext__(), TEMPO_MAX_S)
                if parte["type"] == "audio":
                    primeiro = parte["data"]
        except Exception:  # noqa: BLE001 - nada saiu ainda: cai na Maria
            primeiro = None
        if primeiro is not None:
            yield "audio/mpeg", primeiro
            try:
                async for parte in iterador:
                    if parte["type"] == "audio":
                        yield "audio/mpeg", parte["data"]
            except Exception:  # noqa: BLE001 - caiu no meio: a fala termina aqui (não dá para emendar WAV no MP3)
                pass
            return
    yield "audio/wav", await asyncio.to_thread(_maria, texto)


def sintetizar(texto: str) -> tuple[bytes, str, str]:
    """(áudio, mime, nome da voz). Tenta a Thalita; sem internet, a Maria."""
    texto = texto.strip()[:400]
    if edge_tts is not None:
        try:
            audio = asyncio.run(asyncio.wait_for(_edge(texto), TEMPO_MAX_S))
            if audio:
                return audio, "audio/mpeg", "Thalita"
        except Exception:  # noqa: BLE001 - sem internet, serviço fora: cai na Maria
            pass
    return _maria(texto), "audio/wav", "Maria (offline)"
