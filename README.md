# Nexo

App desktop pessoal para Windows. Uma pílula fica colada no topo da tela, sempre por cima das outras janelas, e reúne dois módulos:

- **Foco**: estudos. Mostra o Pomodoro e o resumo do dia usando a mesma conta do FocoAprova.
- **Casa**: controle dos aparelhos Tuya da casa (luz, tomada, ar-condicionado e projetor).

Fechada, a pílula mostra só a marca e, se houver um Pomodoro rodando, o timer. Para abrir o painel do módulo, basta clicar nela ou usar o atalho `Ctrl+Shift+Espaço`. O resto da janela é transparente e deixa o clique passar para o que está atrás.

<p align="center">
  <img src="docs/pilula-fechada.png" width="420" alt="Pílula fechada no topo da tela, com a marca Nexo e o timer do Pomodoro em 14:47">
</p>

**Casa aberta**: aparelhos lado a lado, com o botão de energia alinhado no pé de cada card.

![Painel Casa aberto com luz, ventilador, ar-condicionado e controle do projetor](docs/casa-aberta.png)

**Foco aberto**: Pomodoro, o dia de estudos e os ajustes em três colunas.

![Painel Foco aberto com o timer, as matérias do dia e os ajustes do Pomodoro](docs/foco-aberto.png)

<sub>As imagens usam dados fictícios e são geradas com `npm run capturas`.</sub>

## Módulos

### Foco

- Login com e-mail e senha ou com Google, pela mesma conta do Supabase do FocoAprova.
- Pomodoro com foco e pausa, com o timer e uma barrinha de progresso na pílula fechada.
- Resumo do dia: matérias, revisões e contagem para a prova.
- Os dados sincronizam com o app do celular e com a web.

### Casa

- Liga e desliga a luz e a tomada pela **rede local**, com TinyTuya.
- Controla o ar-condicionado e o projetor por **infravermelho**, usando a Tuya Cloud e o IR blaster.
- Tudo passa por um servidor Python pequeno, que o próprio Nexo inicia e encerra.
- **É só local**: a configuração e as chaves ficam no computador e não sincronizam com o Supabase.
- Se o Python ou o servidor falharem, o painel Casa mostra "Casa offline". O Foco continua funcionando normalmente.

## Stack

| Parte | Tecnologia |
| --- | --- |
| App desktop | Electron 39 |
| Interface | React 19 + Vite 7 |
| Conta e dados do Foco | Supabase (`@supabase/supabase-js`) |
| Servidor da Casa | Python 3.10+ com FastAPI, Uvicorn e TinyTuya |
| Instalador | electron-builder (NSIS) |

## Estrutura

```
electron/            processo principal: janela, bandeja, atalho, IPC
  main.js
  preload.js         ponte segura (window.nexo) para a interface
  casa-servidor.js   inicia, monitora e encerra o servidor Python
  login-google.js    login Google via servidor local temporário
src/
  core/              notch, ícones, registro de ações
  modules/foco/      módulo Foco
  modules/casa/      módulo Casa
  styles/
  demo/              cena com dados fictícios usada nas capturas do README
casa-server/
  nexo_casa/         servidor FastAPI (config, tuya, casa, app)
  requirements.txt
  devices.example.json
scripts/
  gerar-icones.js    ícones do app e da bandeja
  capturas.js        gera as imagens de docs/
docs/                capturas do README
```

Cada módulo exporta `{ id, nome, Icone, usarEstado, Indicador, Progresso, Painel }` e é registrado em `src/core/modulos.js`. As ações dos módulos (por exemplo `casa.ligar`) ficam em `src/core/acoes.js`, que é a base para as Rotinas da fase 2.

## Como rodar em desenvolvimento

Pré-requisitos: Node.js 20+, npm e Python 3.10+ no PATH (`py -3`, `python` ou `python3`).

1. Instale as dependências do app:

   ```bash
   npm install
   ```

2. Instale as dependências do servidor da Casa:

   ```bash
   py -3 -m pip install -r casa-server/requirements.txt
   ```

3. Copie `.env.example` para `.env` e preencha com a URL e a anon key do Supabase. São os mesmos valores do FocoAprova:

   ```
   VITE_SUPABASE_URL=
   VITE_SUPABASE_ANON_KEY=
   ```

4. Configure a Casa (veja [Configuração da Casa](#configuração-da-casa)).

5. Rode:

   ```bash
   npm run dev
   ```

   O Vite sobe na porta 5174 e o Electron abre em seguida.

Outros scripts:

| Script | O que faz |
| --- | --- |
| `npm run build` | Gera a interface em `dist/` |
| `npm start` | Gera a interface e abre o Electron sem o Vite |
| `npm run test:casa` | Testa o ciclo de vida do servidor da Casa (porta 18765) |
| `npm run capturas` | Gera as imagens do README em `docs/` a partir da cena de demonstração |
| `npm run dist` | Gera o instalador do Windows |

Para usar um Python específico, defina `NEXO_PYTHON` com o caminho do executável.

## Como gerar o instalador

```bash
npm run dist
```

O instalador sai em `release/Nexo Setup <versão>.exe`. Ele instala só para o usuário atual, em `%LOCALAPPDATA%\Programs\Nexo`, e cria atalhos no Menu Iniciar e na Área de Trabalho.

O pacote leva apenas o código do servidor da Casa (`nexo_casa/*.py`, `requirements.txt` e `devices.example.json`). Nenhum `devices.json` nem token entra no instalador. O Python e as dependências da Casa continuam vindo do sistema.

A opção **Iniciar com o Windows** fica no menu da bandeja e só aparece habilitada na versão instalada.

## Configuração da Casa

Os arquivos da Casa ficam em:

```
%APPDATA%\Nexo\casa\
  devices.json       aparelhos e credenciais da Tuya (você cria)
  token              gerado na primeira execução do servidor
  descobertos.json   cache de IP e versão encontrados na rede
```

- **`devices.json`**: crie a partir de `casa-server/devices.example.json`. Sem ele, a Casa aparece como offline com uma mensagem explicando o que falta.
- **`token`**: segredo aleatório que o Nexo envia no cabeçalho `X-Nexo-Token` em toda chamada.
- **`descobertos.json`**: atualizado sozinho quando um aparelho muda de IP. Pode ser apagado sem problema.

Esses três arquivos estão no `.gitignore` e nunca devem ser versionados.

### Servidor local

O servidor escuta **somente em `127.0.0.1:8765`** e não tem CORS nem página de documentação.

| Método e rota | Token | Descrição |
| --- | --- | --- |
| `GET /health` | não | Estado do servidor e da configuração |
| `GET /devices` | sim | Lista de aparelhos e estado (sem chaves nem IPs) |
| `POST /devices/{id}/on` | sim | Liga |
| `POST /devices/{id}/off` | sim | Desliga |
| `POST /devices/{id}/toggle` | sim | Alterna |
| `POST /ir/{id}/{comando}` | sim | Envia um comando infravermelho |

Para mudar a pasta ou a porta (útil em testes), use as variáveis `NEXO_CASA_DIR` e `NEXO_CASA_PORTA`.

### `devices.example.json` explicado

```json
{
  "tuya_api": {
    "api_key": "SEU_ACCESS_ID",
    "api_secret": "SEU_ACCESS_SECRET",
    "api_region": "us"
  },
  "devices": [
    {
      "name": "Luz da mesa",
      "type": "light",
      "id": "ID_DO_DISPOSITIVO",
      "ip": "192.168.0.10",
      "key": "LOCAL_KEY",
      "version": 3.3,
      "switch_dp": "20",
      "bright_dp": "22",
      "mode_dp": "21",
      "color_dp": "24"
    },
    {
      "name": "Tomada",
      "type": "switch",
      "id": "ID_DO_DISPOSITIVO",
      "ip": "192.168.0.11",
      "key": "LOCAL_KEY",
      "version": 3.3,
      "switch_dp": "1"
    },
    {
      "name": "Ar Condicionado",
      "type": "cloud_ac",
      "id": "ID_DO_CONTROLE_DO_AR",
      "infrared_id": "ID_DO_BLASTER_IR"
    },
    {
      "name": "Projetor",
      "type": "ir_remote",
      "id": "ID_DO_CONTROLE",
      "infrared_id": "ID_DO_BLASTER_IR",
      "buttons": ["PowerOn", "PowerOff", "Mute", "Volume+", "Volume-"],
      "power_separado": false
    }
  ]
}
```

**`tuya_api`**: credenciais do projeto na Tuya IoT Platform. Só são usadas pelos aparelhos de nuvem (`cloud_ac` e `ir_remote`).

| Campo | O que é |
| --- | --- |
| `api_key` | Access ID do projeto |
| `api_secret` | Access Secret do projeto |
| `api_region` | Região do data center: `us`, `eu`, `cn` ou `in` |

**`devices`**: um item por aparelho. Campos comuns:

| Campo | O que é |
| --- | --- |
| `name` | Nome mostrado no painel |
| `type` | `light`, `switch`, `cloud_ac` ou `ir_remote` |
| `id` | ID do aparelho na Tuya |

Campos dos aparelhos da **rede local** (`light` e `switch`):

| Campo | O que é |
| --- | --- |
| `ip` | IP na rede. Se mudar, o servidor redescobre sozinho. |
| `key` | Local key do aparelho. Muda quando ele é pareado de novo no app. |
| `version` | Versão do protocolo (3.1 a 3.5). Se não funcionar, o servidor tenta as outras. |
| `switch_dp` | DP de liga/desliga (normalmente `20` em lâmpadas e `1` em tomadas) |
| `bright_dp`, `mode_dp`, `color_dp` | DPs de brilho, modo e cor da lâmpada (reservados para a fase 2) |

Campos dos aparelhos **infravermelhos**:

| Campo | O que é |
| --- | --- |
| `infrared_id` | ID do IR blaster que envia o sinal |
| `buttons` | (`ir_remote`) teclas aprendidas no controle, por exemplo `PowerOn`, `Mute`, `Volume+`, `Up`, `Home`, `Back` |
| `power_separado` | (`ir_remote`) `true` se o controle tem teclas diferentes para ligar e desligar. Com `false`, o painel mostra um único botão "Liga/desliga" e o servidor não tenta adivinhar se o aparelho está ligado. |

O `cloud_ac` usa os comandos de ar-condicionado da Tuya: ligar, desligar, temperatura de 16 a 30 °C, modos frio, quente, automático e ventilar, e vento automático, baixo, médio e alto.

#### De onde tirar os IDs e as chaves

Rode o assistente do TinyTuya com as credenciais do projeto da Tuya IoT Platform:

```bash
py -3 -m tinytuya wizard
```

Ele lista os aparelhos da conta com `id`, `key` e IP. Copie só os campos necessários para o `devices.json` em `%APPDATA%\Nexo\casa\`. Não coloque essas informações em nenhum arquivo do repositório.

## Segurança

- Chaves da Tuya e o token só existem em `%APPDATA%\Nexo\casa\`, fora do repositório, e nunca vão para o Supabase.
- O servidor da Casa aceita conexões apenas de `127.0.0.1` e exige o token em todas as rotas de controle.
- A lista de aparelhos enviada para a interface não inclui chaves nem IPs.
- A interface roda com `contextIsolation` e `sandbox`. Ela só acessa o sistema pelas funções expostas em `preload.js`, e o processo principal valida os IDs e comandos antes de repassar à Casa.

## Próximos passos

- **Rotinas (fase 2):** combinar ações dos módulos (por exemplo, "ao começar o foco, ligar a luz da mesa"), usando o registro de `src/core/acoes.js`.
