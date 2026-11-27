"""python -m nexo_assistente  →  sobe a API do assistente em 127.0.0.1:8766."""
import uvicorn

from .config import HOST, PORTA


def main():
    # host fixo: não aceita sobrescrever pra 0.0.0.0 por variável/argumento
    uvicorn.run("nexo_assistente.app:app", host=HOST, port=PORTA, log_level="warning", access_log=False)


if __name__ == "__main__":
    main()
