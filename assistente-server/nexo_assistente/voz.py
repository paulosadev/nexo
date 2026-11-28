"""Escuta da palavra de ativação ("Oi, Nexo"), gravação do pedido e transcrição.

Privacidade:
- Enquanto espera a palavra, o áudio só passa pelo Vosk, aqui no PC. Nada sai.
- Só o trecho do PEDIDO (depois de "Oi, Nexo") vai para o Groq, em memória.
- Nenhum áudio é gravado em disco. Texto só aparece no log em modo dev.
- Mudo FECHA o microfone (o indicador de privacidade do Windows apaga).

Microfone fixo: usa sempre o dispositivo escolhido (pelo nome), nunca o padrão
do Windows. Se ele sumir, fica "indisponível" e espera ele voltar, sem trocar.
"""
import io
import json
import os
import queue
import re
import threading
import time
import unicodedata
import urllib.error
import urllib.request
import wave
import zipfile
from collections import deque
from pathlib import Path

try:
    import numpy as np
    import sounddevice as sd
    import vosk

    vosk.SetLogLevel(-1)
    ERRO_LIBS = None
except Exception as e:  # o servidor sobe mesmo sem as bibliotecas de voz
    np = sd = vosk = None
    ERRO_LIBS = f"Bibliotecas de voz ausentes ({e.__class__.__name__}). Rode o pip install do requirements.txt."

TAXA = 16000
BLOCO = 1600  # 100 ms
MODELO_VOSK = "vosk-model-small-pt-0.3"
URL_MODELO = f"https://alphacephei.com/vosk/models/{MODELO_VOSK}.zip"
GRAMATICA = json.dumps(["oi nexo", "[unk]"])
GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
GROQ_MODELO = "whisper-large-v3-turbo"
CHAVE_VALIDA = re.compile(r"^gsk_[A-Za-z0-9]{20,100}$")
PADRAO = {"microfone": None, "sensibilidade": 50, "mudo": False}
DEV = os.environ.get("NEXO_DEV") == "1"

# pedido: espera a fala começar, termina depois de um silêncio
ESPERA_FALA_S = 4.0
ESPERA_CONTINUA_S = 5.0  # conversa contínua: tempo para começar a falar depois da resposta
SILENCIO_FIM_S = 0.6
MAX_PEDIDO_S = 12.0

# portão de voz (VAD por energia) antes do Vosk: em silêncio o Vosk nem roda
PRE_ROLL = 5  # blocos (0,5 s) guardados antes de abrir, para não cortar o "oi"
FECHAR_APOS = 8  # blocos (0,8 s) sem voz fecham o portão
VOZ_MIN_RMS = 300.0  # abaixo disso é silêncio, qualquer que seja o ruído
VOZ_SOBRE_RUIDO = 2.5  # voz = energia acima de 2,5x o ruído de fundo

# "Oi, Nexo" de verdade: a frase começa depois de um silêncio (não no meio de
# uma conversa) e as DUAS palavras passam da confiança mínima
SILENCIO_ANTES_S = 0.3


def normalizar(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if not unicodedata.combining(c)).lower().replace("�", "")


def mic_preferido(nomes):
    """Sem escolha salva: o microfone embutido (Intel Smart Sound / Grupo de microfones)."""
    for n in nomes:
        if "smart sound" in normalizar(n) or "grupo de microfones" in normalizar(n):
            return n
    return nomes[0] if nomes else None


def wav_em_memoria(pcm16: bytes) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(TAXA)
        w.writeframes(pcm16)
    return buf.getvalue()


# frases que o Whisper "ouve" em ruído, música ou silêncio (vêm das legendas de vídeos)
ALUCINACOES = (
    "obrigado por assistir", "obrigada por assistir", "inscreva-se no canal", "legendas pela comunidade",
    "amara.org", "ate o proximo video", "deixe seu like", "ative o sininho",
)
SO_ISSO = {"musica", "aplausos", "risos", "tchau", "tchau tchau", "e ai", "hum", "ah", "ok", "obrigado", "obrigada"}


def alucinacao(texto: str) -> bool:
    """Texto que não é pedido. "Obrigado" sozinho só conta como pedido dentro da conversa
    (lá ele encerra), por isso fica de fora daqui quando a conversa já está aberta."""
    t = " ".join(normalizar(texto).replace(",", " ").strip(" .!?…[]()♪*").split())
    if len(t) < 2 or not any(c.isalpha() for c in t):
        return True
    return any(f in t for f in ALUCINACOES)


def so_ruido(texto: str) -> bool:
    t = " ".join(normalizar(texto).replace(",", " ").strip(" .!?…[]()♪*").split())
    return t in SO_ISSO


class ErroTranscricao(Exception):
    def __init__(self, mensagem, tipo):
        super().__init__(mensagem)
        self.tipo = tipo  # chave | limite | rede | groq


def transcrever_groq(chave: str, pcm16: bytes) -> str:
    fronteira = "----nexo" + os.urandom(8).hex()
    partes = []
    for nome, valor in (("model", GROQ_MODELO), ("language", "pt"), ("response_format", "json"), ("temperature", "0")):
        partes.append(f'--{fronteira}\r\nContent-Disposition: form-data; name="{nome}"\r\n\r\n{valor}\r\n'.encode())
    partes.append(
        f'--{fronteira}\r\nContent-Disposition: form-data; name="file"; filename="pedido.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode()
        + wav_em_memoria(pcm16)
        + b"\r\n"
    )
    partes.append(f"--{fronteira}--\r\n".encode())
    req = urllib.request.Request(
        GROQ_URL,
        data=b"".join(partes),
        method="POST",
        headers={"Authorization": f"Bearer {chave}", "Content-Type": f"multipart/form-data; boundary={fronteira}", "User-Agent": "Nexo"},
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return (json.loads(r.read().decode("utf-8")).get("text") or "").strip()
    except urllib.error.HTTPError as e:
        if e.code == 401:
            raise ErroTranscricao("A chave do Groq foi recusada.", "chave") from e
        if e.code == 429:
            raise ErroTranscricao("Atingi meu limite por agora, tenta de novo em instantes.", "limite") from e
        raise ErroTranscricao(f"O Groq respondeu {e.code}.", "groq") from e
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise ErroTranscricao("Sem conexão com o Groq.", "rede") from e


def testar_chave_groq(chave: str) -> tuple[bool, str]:
    req = urllib.request.Request("https://api.groq.com/openai/v1/models", headers={"Authorization": f"Bearer {chave}", "User-Agent": "Nexo"})
    try:
        with urllib.request.urlopen(req, timeout=10):
            return True, "Chave aceita pelo Groq."
    except urllib.error.HTTPError as e:
        return False, "Chave recusada pelo Groq." if e.code == 401 else f"O Groq respondeu {e.code}."
    except (urllib.error.URLError, TimeoutError, OSError):
        return False, "Sem conexão com o Groq."


class Voz:
    def __init__(self, pasta: Path, emitir, entendedor=None, ativacoes=None):
        self.pasta = pasta
        self.emitir = emitir  # (tipo, dados) -> None, chamado de qualquer thread
        self.entendedor = entendedor  # etapa (c): texto -> plano de ações
        self.ativacoes = ativacoes  # histórico de "Oi, Nexo" detectados (só horário)
        self.falando = False  # enquanto o Nexo fala, a palavra de ativação fica pausada
        self.arq_config = pasta / "voz.json"
        self.arq_chave = pasta / "groq.key"
        self.config = self._ler_config()
        self.estado = "iniciando"
        self.detalhe = None
        self.ultimo_texto = None
        self._acordar = threading.Event()
        self._ativar_agora = threading.Event()
        self._parar = threading.Event()
        self._fila = queue.Queue(maxsize=200)
        self._continuacao = False
        self._modelo = None
        self._thread = None

    # ------------------------------------------------------------ config
    def _ler_config(self):
        try:
            c = json.loads(self.arq_config.read_text(encoding="utf-8"))
            return {**PADRAO, **{k: v for k, v in c.items() if k in PADRAO}}
        except (OSError, ValueError):
            return dict(PADRAO)

    def _salvar_config(self):
        self.pasta.mkdir(parents=True, exist_ok=True)
        self.arq_config.write_text(json.dumps(self.config, ensure_ascii=False, indent=2), encoding="utf-8")

    def configurar(self, microfone=None, sensibilidade=None, mudo=None):
        if microfone is not None:
            self.config["microfone"] = microfone
        if sensibilidade is not None:
            self.config["sensibilidade"] = int(max(0, min(100, sensibilidade)))
        if mudo is not None:
            self.config["mudo"] = bool(mudo)
        self._salvar_config()
        self._acordar.set()  # reabre o microfone com a configuração nova
        return self.resumo()

    def chave(self):
        try:
            c = self.arq_chave.read_text(encoding="utf-8").strip()
            return c if CHAVE_VALIDA.match(c) else None
        except OSError:
            return None

    def salvar_chave(self, chave: str):
        chave = chave.strip()
        if not CHAVE_VALIDA.match(chave):
            return False, "A chave do Groq começa com gsk_ e tem só letras e números."
        self.pasta.mkdir(parents=True, exist_ok=True)
        self.arq_chave.write_text(chave, encoding="utf-8")
        return testar_chave_groq(chave)

    def resumo(self):
        return {
            "estado": self.estado,
            "detalhe": self.detalhe,
            "microfone": self.config["microfone"],
            "sensibilidade": self.config["sensibilidade"],
            "mudo": self.config["mudo"],
            "temChave": self.chave() is not None,
            "erroBibliotecas": ERRO_LIBS,
            "ultimoTexto": self.ultimo_texto,
        }

    def _set_estado(self, estado, detalhe=None):
        if (estado, detalhe) == (self.estado, self.detalhe):
            return
        self.estado, self.detalhe = estado, detalhe
        self.emitir("estado", self.resumo())

    # ------------------------------------------------------------ microfones
    @staticmethod
    def microfones():
        if sd is None:
            return []
        apis = sd.query_hostapis()
        wasapi = next((i for i, a in enumerate(apis) if "WASAPI" in a["name"]), None)
        return [d["name"] for d in sd.query_devices() if d["max_input_channels"] > 0 and (wasapi is None or d["hostapi"] == wasapi)]

    def _achar_dispositivo(self, nome):
        apis = sd.query_hostapis()
        wasapi = next((i for i, a in enumerate(apis) if "WASAPI" in a["name"]), None)
        for i, d in enumerate(sd.query_devices()):
            if d["max_input_channels"] > 0 and d["hostapi"] == wasapi and normalizar(d["name"]) == normalizar(nome):
                return i
        return None

    @staticmethod
    def _recarregar_lista():
        # o PortAudio só enxerga aparelhos novos/removidos depois de reiniciar
        sd._terminate()
        sd._initialize()

    # ------------------------------------------------------------ modelo
    def _garantir_modelo(self):
        destino = self.pasta / "modelos"
        caminho = destino / MODELO_VOSK
        if caminho.exists():
            return caminho
        self._set_estado("baixando_modelo", "Baixando o modelo de voz (uma vez só, ~50 MB)…")
        destino.mkdir(parents=True, exist_ok=True)
        zip_tmp = destino / f"{MODELO_VOSK}.zip.parcial"
        urllib.request.urlretrieve(URL_MODELO, zip_tmp)
        with zipfile.ZipFile(zip_tmp) as z:
            for membro in z.namelist():  # não deixa o zip escrever fora da pasta
                alvo = (destino / membro).resolve()
                if destino.resolve() not in alvo.parents and alvo != destino.resolve():
                    raise RuntimeError("zip do modelo com caminho inválido")
            z.extractall(destino)
        zip_tmp.unlink(missing_ok=True)
        return caminho

    # ------------------------------------------------------------ ciclo
    def iniciar(self):
        if ERRO_LIBS:
            self._set_estado("erro", ERRO_LIBS)
            return
        self._thread = threading.Thread(target=self._rodar, name="voz", daemon=True)
        self._thread.start()

    def parar(self):
        self._parar.set()
        self._acordar.set()

    def ativar_agora(self, continuacao=False):
        """Como se tivesse ouvido "Oi, Nexo" (botão/atalho): já grava o pedido.
        continuacao: conversa contínua (depois de uma resposta): sem bipe e, se
        ninguém falar, volta a esperar a palavra sem mostrar "não ouvi"."""
        self._continuacao = continuacao
        self._ativar_agora.set()

    def _rodar(self):
        try:
            self._modelo = vosk.Model(str(self._garantir_modelo()))
        except Exception as e:  # noqa: BLE001
            self._set_estado("erro", f"Não consegui carregar o modelo de voz: {e}")
            return
        while not self._parar.is_set():
            self._acordar.clear()
            if self.config["mudo"]:
                self._set_estado("mudo")
                self._acordar.wait()
                continue
            nomes = self.microfones()
            if not self.config["microfone"]:
                self.config["microfone"] = mic_preferido(nomes)
                self._salvar_config()
            nome = self.config["microfone"]
            indice = self._achar_dispositivo(nome) if nome else None
            if indice is None:
                self._set_estado("indisponivel", nome)
                if self._acordar.wait(3):
                    continue
                self._recarregar_lista()
                continue
            try:
                self._escutar(indice)
            except Exception as e:  # noqa: BLE001 - aparelho removido, driver etc.
                self._set_estado("indisponivel", nome)
                if DEV:
                    print("[voz] microfone caiu:", e, flush=True)
                self._acordar.wait(2)
                try:
                    self._recarregar_lista()
                except Exception:  # noqa: BLE001
                    pass

    def _callback(self, dados, _frames, _tempo, _status):
        try:
            self._fila.put_nowait(bytes(dados))
        except queue.Full:
            pass  # processamento atrasado: descarta (melhor que travar o áudio)

    def _limiar(self):
        # sensibilidade 0..100 -> confiança mínima de CADA palavra 0.97..0.60 (50 -> 0.785)
        return 0.97 - self.config["sensibilidade"] * 0.0037

    def _escutar(self, indice):
        reconhecedor = vosk.KaldiRecognizer(self._modelo, TAXA, GRAMATICA)
        reconhecedor.SetWords(True)
        historico = deque(maxlen=int(15 * TAXA / BLOCO))  # últimos 15 s (para pegar o pedido logo após a palavra)
        antes = deque(maxlen=PRE_ROLL)  # com o portão fechado: só os últimos 0,5 s
        estado = {"amostras": 0, "aberto": False, "sem_voz": 0}  # amostras desde o início do reconhecedor
        ruido = 150.0
        while not self._fila.empty():
            self._fila.get_nowait()

        def recomecar():
            reconhecedor.Reset()
            historico.clear()
            antes.clear()
            estado.update(amostras=0, aberto=False, sem_voz=0)

        def alimentar(bloco):
            historico.append((estado["amostras"], bloco))
            estado["amostras"] += len(bloco) // 2
            return reconhecedor.AcceptWaveform(bloco)

        def conferir(resultado):
            fim_nexo = self._achou_palavra(json.loads(resultado))
            if fim_nexo is None:
                return False
            # áudio já captado depois de "nexo" (o pedido pode ter vindo colado)
            corte = int(fim_nexo * TAXA)
            depois = b"".join(b[max(0, (corte - ini)) * 2:] for ini, b in historico if ini + len(b) // 2 > corte)
            self._pedido(depois, origem="palavra")
            recomecar()
            return True

        extra = sd.WasapiSettings(auto_convert=True)
        with sd.RawInputStream(device=indice, samplerate=TAXA, channels=1, dtype="int16", blocksize=BLOCO, callback=self._callback, extra_settings=extra):
            self._set_estado("ouvindo")
            while not self._acordar.is_set() and not self._parar.is_set():
                if self._ativar_agora.is_set():
                    self._ativar_agora.clear()
                    continuacao, self._continuacao = self._continuacao, False
                    self._pedido(b"", continuacao, origem="continuacao" if continuacao else "botao")
                    recomecar()
                    continue
                try:
                    bloco = self._fila.get(timeout=0.5)
                except queue.Empty:
                    continue
                if self.falando:
                    if estado["amostras"] or antes:
                        recomecar()
                    continue
                energia = self._rms(bloco)
                voz = energia > max(VOZ_MIN_RMS, ruido * VOZ_SOBRE_RUIDO)
                if not voz:
                    ruido = 0.95 * ruido + 0.05 * energia  # o ruído de fundo só aprende com o que não é voz
                if not estado["aberto"]:
                    if not voz:
                        antes.append(bloco)
                        continue
                    # abriu: o Vosk recebe o pré-roll e segue a partir daqui
                    estado["aberto"] = True
                    estado["sem_voz"] = 0
                    pendentes = [*antes, bloco]
                    antes.clear()
                    any(alimentar(b) and conferir(reconhecedor.Result()) for b in pendentes)
                    continue
                estado["sem_voz"] = 0 if voz else estado["sem_voz"] + 1
                if alimentar(bloco) and conferir(reconhecedor.Result()):
                    continue
                if estado["sem_voz"] >= FECHAR_APOS:
                    # silêncio: fecha o portão, termina a frase em andamento e zera o Vosk
                    if not conferir(reconhecedor.FinalResult()):
                        recomecar()

    def _achou_palavra(self, resultado):
        palavras = resultado.get("result") or []
        limiar = self._limiar()
        for i in range(len(palavras) - 1):
            a, b = palavras[i], palavras[i + 1]
            if a.get("word") != "oi" or b.get("word") != "nexo":
                continue
            # contra alarme falso: "nexo" colado no "oi", com duração de palavra falada,
            # e a frase começando depois de um silêncio (não no meio de uma conversa)
            intervalo = b.get("start", 0) - a.get("end", 0)
            duracao = b.get("end", 0) - b.get("start", 0)
            silencio_antes = a.get("start", 0) - palavras[i - 1].get("end", 0) if i > 0 else None
            conf = min(a.get("conf", 0), b.get("conf", 0))
            aceita = (
                intervalo <= 0.5
                and 0.25 <= duracao <= 1.2
                and (silencio_antes is None or silencio_antes >= SILENCIO_ANTES_S)
                and conf >= limiar
            )
            if DEV:
                print(
                    f"[voz] 'oi nexo' conf={conf:.2f}/{limiar:.2f} intervalo={intervalo:.2f} "
                    f"dur={duracao:.2f} antes={silencio_antes} -> {'ATIVA' if aceita else 'ignorado'}",
                    flush=True,
                )
            if aceita:
                return b.get("end", 0.0)
        return None

    # ------------------------------------------------------------ pedido
    def _pedido(self, inicio: bytes, continuacao=False, origem="palavra"):
        """origem: palavra ("Oi, Nexo"), botao (botão/atalho) ou continuacao (conversa contínua)."""
        if origem == "palavra" and self.ativacoes:
            try:
                self.ativacoes.registrar()
            except OSError:
                pass  # sem disco, a ativação segue
            self.emitir("ativacoes", {})
        self.emitir("ativado", {"continuacao": continuacao})
        self._set_estado("gravando")
        audio = bytearray(inicio)
        ruido = 250.0
        if continuacao:
            # conversa contínua: mede o ambiente (ex.: música tocando) antes de decidir o que é fala
            amostra = []
            while len(amostra) < 4 and not self._acordar.is_set():
                try:
                    amostra.append(self._fila.get(timeout=0.5))
                except queue.Empty:
                    break
            if amostra:
                ruido = max(ruido, sum(self._rms(b) for b in amostra) / len(amostra))
        falou = self._tem_fala(inicio, ruido)
        silencio = 0.0
        comeco = time.monotonic()
        while True:
            try:
                bloco = self._fila.get(timeout=0.5)
            except queue.Empty:
                bloco = b""
            if self._acordar.is_set() or self._parar.is_set():
                return
            decorrido = time.monotonic() - comeco
            if bloco:
                audio += bloco
                if self._tem_fala(bloco, ruido):
                    falou = True
                    silencio = 0.0
                else:
                    silencio += len(bloco) / 2 / TAXA
                    ruido = 0.9 * ruido + 0.1 * self._rms(bloco)
            if not falou and decorrido > (ESPERA_CONTINUA_S if continuacao else ESPERA_FALA_S):
                if continuacao:
                    self.emitir("fim_conversa", {})
                else:
                    self.emitir("nada", {"mensagem": "Não ouvi nenhum pedido."})
                self._set_estado("ouvindo")
                return
            if (falou and silencio >= SILENCIO_FIM_S) or decorrido > MAX_PEDIDO_S:
                break
        self._set_estado("transcrevendo")
        threading.Thread(target=self._transcrever, args=(bytes(audio), origem), daemon=True).start()
        self._set_estado("ouvindo")  # volta a esperar a palavra enquanto o Groq responde

    @staticmethod
    def _rms(bloco: bytes) -> float:
        if not bloco:
            return 0.0
        a = np.frombuffer(bloco, dtype=np.int16).astype(np.float32)
        return float(np.sqrt(np.mean(a * a)))

    def _tem_fala(self, bloco: bytes, ruido: float) -> bool:
        return self._rms(bloco) > max(500.0, ruido * 3)

    def _transcrever(self, pcm16: bytes, origem="palavra"):
        chave = self.chave()
        if not chave:
            self.emitir("erro", {"tipo": "chave", "mensagem": "Falta a chave do Groq (Configurações > Assistente)."})
            return
        self.emitir("transcrevendo", {})
        try:
            texto = transcrever_groq(chave, pcm16)
        except ErroTranscricao as e:
            self.emitir("erro", {"tipo": e.tipo, "mensagem": str(e)})
            return
        if not texto or alucinacao(texto) or (origem == "palavra" and so_ruido(texto)):
            # ruído/música viram frases-fantasma no Whisper ("Obrigado por assistir"...)
            if origem == "continuacao":
                self.emitir("fim_conversa", {})
            else:
                self.emitir("nada", {"mensagem": "Não entendi o pedido."})
            return
        self.ultimo_texto = texto
        if DEV:
            print(f"[voz] texto: {texto}", flush=True)
        self.emitir("texto", {"texto": texto})
        if self.entendedor:
            plano = self.entendedor.entender(texto, chave)
            if DEV:
                print(f"[voz] plano ({plano.get('origem')}): {plano}", flush=True)
            self.emitir("plano", {"texto": texto, "plano": plano, "origem": origem})
