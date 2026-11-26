"""python -m nexo_casa  →  sobe a API em 127.0.0.1:8765."""
import uvicorn

from .config import HOST, PORTA


def main():
    # host fixo: não aceita sobrescrever pra 0.0.0.0 por variável/argumento
    uvicorn.run("nexo_casa.app:app", host=HOST, port=PORTA, log_level="warning", access_log=False)


if __name__ == "__main__":
    main()
