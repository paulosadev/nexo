"""Clima pelo Open-Meteo (gratuito, sem cadastro, sem chave).

Só o nome da cidade sai do PC (para achar as coordenadas) e as coordenadas vão
para a previsão. Resultado em cache por 10 min.
"""
import json
import time
import urllib.parse
import urllib.request

GEO = "https://geocoding-api.open-meteo.com/v1/search"
PREVISAO = "https://api.open-meteo.com/v1/forecast"
CODIGOS = {
    0: "céu limpo", 1: "quase limpo", 2: "parcialmente nublado", 3: "nublado", 45: "neblina", 48: "neblina",
    51: "garoa fraca", 53: "garoa", 55: "garoa forte", 61: "chuva fraca", 63: "chuva", 65: "chuva forte",
    66: "chuva congelante", 67: "chuva congelante", 71: "neve fraca", 73: "neve", 75: "neve forte",
    80: "pancadas de chuva", 81: "pancadas de chuva", 82: "pancadas fortes de chuva", 95: "trovoadas",
    96: "trovoadas com granizo", 99: "trovoadas com granizo",
}
_cache = {}


class ErroClima(Exception):
    pass


def _get(url, params):
    req = urllib.request.Request(f"{url}?{urllib.parse.urlencode(params)}", headers={"User-Agent": "Nexo"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:  # noqa: BLE001
        raise ErroClima("Não consegui consultar o clima agora.") from e


def clima(cidade: str) -> dict:
    cidade = " ".join(str(cidade).split())[:80]
    if not cidade:
        raise ErroClima("Qual cidade?")
    chave = cidade.lower()
    if chave in _cache and time.time() - _cache[chave][0] < 600:
        return _cache[chave][1]
    # "Imperatriz, Maranhão" -> procura "Imperatriz" e prefere o resultado do estado citado
    nome, _, regiao = cidade.partition(",")
    achados = _get(GEO, {"name": nome.strip(), "count": 10, "language": "pt", "format": "json"}).get("results") or []
    if not achados:
        raise ErroClima(f"Não achei a cidade {cidade}.")
    regiao = regiao.strip().lower()
    lugar = next((a for a in achados if regiao and regiao in (a.get("admin1") or "").lower()), None) or next(
        (a for a in achados if a.get("country_code") == "BR"), achados[0]
    )
    p = _get(
        PREVISAO,
        {
            "latitude": lugar["latitude"],
            "longitude": lugar["longitude"],
            "current": "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
            "timezone": "auto",
            "forecast_days": 2,
        },
    )
    atual, dia = p.get("current", {}), p.get("daily", {})

    def dia_n(i):
        return {
            "maxima": round(dia["temperature_2m_max"][i]),
            "minima": round(dia["temperature_2m_min"][i]),
            "chance_chuva_pct": dia["precipitation_probability_max"][i],
            "condicao": CODIGOS.get(dia["weather_code"][i], "variável"),
        }

    r = {
        "cidade": f"{lugar['name']}, {lugar.get('admin1', '')}".strip(", "),
        "agora": {
            "temperatura": round(atual.get("temperature_2m", 0)),
            "sensacao": round(atual.get("apparent_temperature", 0)),
            "umidade_pct": atual.get("relative_humidity_2m"),
            "condicao": CODIGOS.get(atual.get("weather_code"), "variável"),
        },
        "hoje": dia_n(0),
        "amanha": dia_n(1),
    }
    _cache[chave] = (time.time(), r)
    return r
