# Nexo

App desktop pessoal para Windows. Uma ilha, no estilo da Dynamic Island, fica colada no topo da tela, sempre por cima das outras janelas, e reúne cinco abas e um assistente de voz:

- **Início**: o resumo do dia. Hora, clima, as tarefas de hoje do Todoist, a música e os aparelhos da Casa.
- **Foco**: estudos. Mostra o Pomodoro e o resumo do dia usando a mesma conta do FocoAprova.
- **Casa**: controle dos aparelhos Tuya da casa (luz, tomada, ar-condicionado e projetor).
- **Música**: o Spotify do PC, com a sua biblioteca, busca e volume do Windows.
- **Sistema**: atalhos para sites e programas, volume, bloquear a tela e print.
- **Assistente de voz**: diga "Oi, Nexo" e peça qualquer coisa dos módulos.

Para abrir o painel, basta clicar na ilha ou usar o atalho `Ctrl+Shift+Espaço`. O resto da janela é transparente e deixa o clique passar para o que está atrás.

<p align="center">
  <img src="docs/pilula-fechada.png" width="420" alt="Ilha fechada no topo da tela com o logo, a hora e o microfone">
  <br>
  <img src="docs/pilula-musica.png" width="420" alt="Ilha com as ondas da música, a hora e a capa do álbum">
  <br>
  <img src="docs/pilula-musica-pomodoro.png" width="420" alt="Ilha com a música e, numa bolha ao lado, o anel do Pomodoro">
  <br>
  <img src="docs/pilula-espiar.png" width="420" alt="Ilha crescida ao passar o mouse, com o mini player da música">
</p>

### A ilha fechada

- **Três zonas:** à esquerda, as ondas da música, o anel do Pomodoro ou o logo; no centro, a hora, o timer, a letra da música ou a voz; à direita, a capa do álbum ou o estado do microfone.
- **Split:** com música e Pomodoro ao mesmo tempo, o Pomodoro vai para uma bolha ao lado da ilha, com o anel de progresso. Clicar na bolha abre o Foco.
- **Espiar:** com o mouse parado sobre a ilha, ela cresce e mostra controles rápidos: o mini player da música, pausar e reiniciar o Pomodoro, ou a data e a próxima tarefa do Todoist.
- **Avisos rápidos:** volume com barrinha quando você usa as teclas (o Windows avisa o Nexo, sem ficar consultando), "Luz da mesa ligada", "Ar-condicionado em 20°", "Adicionada: …".
- **Ondas reais:** as barras acompanham o som do PC (só o nível de cada faixa de frequência, nada é gravado). Dá para trocar por um equalizador animado, que gasta menos.
- **Letra da música:** a linha atual, sincronizada, aparece no centro (letras do [LRCLIB](https://lrclib.net), gratuito e sem cadastro).
- **Cor da capa:** as ondas e o brilho embaixo da ilha pegam a cor do álbum.
- **Movimento:** abrir, fechar e mudar de tamanho usam molas calibradas a partir da Dynamic Island do iPhone, do projeto [islandcn](https://github.com/opencoredev/islandcn) (MIT).

**Início**: hora, clima, a visão Hoje do Todoist, o mini player e os aparelhos da Casa.

![Aba Início com a hora, o clima, as tarefas de hoje do Todoist, o mini player e os aparelhos da Casa](docs/inicio-aberto.png)

**Casa**: aparelhos lado a lado, com o botão de energia alinhado no pé de cada card.

![Painel Casa aberto com luz, ventilador, ar-condicionado e controle do projetor](docs/casa-aberta.png)

**Música**: capa grande com a cor do álbum, controles, volume do Windows em anel e a próxima da fila.

![Painel Música com a capa, a música tocando, o volume em anel e o botão Sua Biblioteca](docs/musica-aberta.png)

**Sistema**: atalhos com o ícone original de cada site e programa e um card de controles.

![Painel Sistema com os atalhos em cards, a pesquisa no topo e o card de Controles](docs/sistema-aberto.png)

**Foco**: Pomodoro, o dia de estudos e os ajustes em três colunas.

![Painel Foco aberto com o timer, as matérias do dia e os ajustes do Pomodoro](docs/foco-aberto.png)

<sub>As imagens usam dados fictícios e são geradas com `npm run capturas`. Nos atalhos, os ícones aparecem como iniciais; no app, são os ícones originais.</sub>

## Módulos

### Início

- Saudação, hora, data e o **clima** da cidade escolhida nas Configurações ([Open-Meteo](https://open-meteo.com), gratuito e sem cadastro).
- **Todoist**, na mesma visão Hoje do app: atrasadas em cima e as de hoje embaixo, com descrição, horário, repetição e o projeto de cada tarefa.
  - Um clique conclui a tarefa, com "Desfazer" por alguns segundos.
  - "Adicionar tarefa" abre o app do Todoist na tela de nova tarefa, com tudo o que ele oferece.
  - Pela voz: "o que tenho pra hoje?", "adiciona pagar a luz amanhã" (cria direto; sem data, entra para hoje) e "concluí pagar a luz" (o Nexo pergunta antes de marcar).
- Mini player da música e os aparelhos da Casa com liga/desliga.

O Todoist usa o token pessoal da sua conta (Configurações > Todoist). Ele fica cifrado no PC, e as tarefas não são gravadas localmente: o Nexo lê do Todoist na hora.

### Foco

- Login com e-mail e senha ou com Google, pela mesma conta do Supabase do FocoAprova.
- Pomodoro com foco e pausa, com o timer e o anel de progresso na ilha fechada.
- Resumo do dia: matérias, revisões e contagem para a prova.
- Os dados sincronizam com o app do celular e com a web.

### Casa

- Liga e desliga a luz e a tomada pela **rede local**, com TinyTuya.
- Controla o ar-condicionado e o projetor por **infravermelho**, usando a Tuya Cloud e o IR blaster.
- Tudo passa por um servidor Python pequeno, que o próprio Nexo inicia e encerra.
- **É só local**: a configuração e as chaves ficam no computador e não sincronizam com o Supabase.
- Nome e ícone de cada aparelho podem ser trocados nas Configurações, sem mexer no `devices.json`.
- Se o Python ou o servidor falharem, o painel Casa mostra "Casa offline". O resto continua funcionando.

### Música

Controla o Spotify do PC pela Web API (precisa de conta Premium).

- Tocar, pausar, próxima, anterior e voltar a um ponto da música (a barra de progresso é arrastável).
- Volume do **Windows** em anel, sincronizado nos dois sentidos com o ícone de som da barra de tarefas, e botão de mudo.
- "A seguir" mostra a próxima da fila.
- **Sua Biblioteca**: Músicas Curtidas, playlists, álbuns, artistas, podcasts e episódios salvos, com filtros, ordem (recentes ou alfabética) e busca. Abrir um item lista as faixas e permite tocar a partir de qualquer uma.
- **Busca**: com o campo vazio, mostra as buscas recentes do Nexo (guardadas só no PC) e as tocadas recentemente.
- Se o app do Spotify não estiver aberto ou não houver dispositivo ativo, o Nexo abre o app e transfere a reprodução para o PC.
- Na ilha fechada: ondas, letra e capa. Clicar na capa pausa ou continua, e o espiar mostra o mini player.

Limites do Spotify para apps pessoais: só aparecem as faixas das **suas** playlists (as de outras pessoas tocam do começo) e o "top músicas" dos artistas não é liberado (o Nexo usa a busca no lugar).

### Sistema

- Abre sites no **Chrome** e programas (inclusive apps da Microsoft Store) a partir de uma **lista liberada**.
- Pesquisa no YouTube ou no Google, já abrindo o Chrome na busca.
- Volume geral do Windows, mudo, bloquear a tela e print.
- **Bloquear** muda a projeção para "Duplicar" antes de bloquear (dá para desligar nas Configurações). Com um monitor só, apenas bloqueia.
- **Print** abre a Ferramenta de Captura no modo recorte (como `Win+Shift+S`). Se ela não existir, salva a tela inteira em `Imagens\Nexo`.
- Cada atalho usa o ícone original: o do `.exe`, o logo do pacote da Store ou o favicon do próprio site. Os ícones ficam em cache em `%APPDATA%\Nexo\icones\`.

A lista liberada fica em `%APPDATA%\Nexo\sistema.json` e é editada pelas **Configurações** (adicionar, remover, reordenar e escolher programa instalado). Na primeira execução ela é criada a partir de [`sistema.example.json`](sistema.example.json).

## Assistente de voz

Diga **"Oi, Nexo"** e faça o pedido: "que horas são?", "toca Djavan", "liga a luz", "abaixa o volume para vinte", "abre o YouTube", "coloca o ar em 20 graus", "qual a temperatura hoje em Recife?", "liga o ar e começa o Pomodoro".

### Como funciona

1. **Palavra de ativação, no PC.** O microfone escolhido nas Configurações passa pelo [Vosk](https://alphacephei.com/vosk/) (reconhecimento offline, modelo pequeno em português), restrito à frase "oi nexo". Em silêncio o Vosk nem roda: um detector de voz por volume só repassa os trechos com fala. Para evitar alarme falso com TV ou conversa de fundo, as duas palavras precisam de confiança alta e a frase precisa começar depois de uma pausa. Enquanto espera a palavra, **nenhum áudio sai do computador**.
2. **Gravação até você parar de falar.** Depois de "Oi, Nexo" (com um bipe, que pode ser desligado), o Nexo grava até perceber o silêncio. Se o pedido vier colado na palavra, ele também é aproveitado.
3. **Transcrição.** Só esse trecho do pedido vai para o [Groq](https://groq.com) (Whisper, em português), em memória. Nenhum áudio é salvo em disco.
4. **Entender e executar.** Comandos comuns (hora, música, volume, abrir, pesquisar, Pomodoro, aparelhos, bloquear, print) são reconhecidos **no próprio PC**, sem gastar a cota. O resto vai para um modelo do Groq, que escolhe as ações a partir do registro de ações dos módulos. Se o pedido for ambíguo, ele pergunta de volta.
5. **Responder.** Ações simples só mostram a confirmação na pílula, sem voz. Quando há algo a dizer (hora, clima, o que está tocando, uma pergunta), a frase é escrita pela IA a partir do resultado real e falada pela voz **Dora** ([Kokoro](https://github.com/thewh1teagle/kokoro-onnx), neural e local). Se a Dora não estiver disponível, fala a voz Maria do Windows.
6. **Conversa contínua.** Depois de responder, o Nexo ouve mais alguns segundos sem precisar de "Oi, Nexo" (até 3 turnos seguidos). "Obrigado" ou "valeu" encerram. Ela só começa depois de uma ativação real (botão, atalho ou um pedido de verdade), e o que não for pedido ao Nexo encerra a conversa em silêncio.

O clima vem do [Open-Meteo](https://open-meteo.com), que é gratuito e não pede cadastro. Só o nome da cidade sai do PC.

### Memória

O Nexo aprende com o que você ensina: "me chama de Ana", "minha cidade é Recife", "quando eu disser modo estudo, liga a luz e começa o Pomodoro". Esses fatos ficam em `%APPDATA%\Nexo\assistente\memoria.json` (só texto) e entram nos pedidos seguintes junto com a conversa recente. Para ver e apagar o que ele aprendeu, use **Configurações > Assistente**.

### Histórico de ativações

Em **Configurações > Assistente**, o Nexo lista cada "Oi, Nexo" detectado nos últimos 7 dias, com o total por dia. Se ele acordou sem você chamar, toque em **Não fui eu** naquele horário: assim dá para medir os alarmes falsos. O arquivo `%APPDATA%\Nexo\assistente\ativacoes.json` guarda só o horário e essa marcação, sem texto nem áudio.

### Groq gratuito

A transcrição e o entendimento usam o plano gratuito do Groq, que não pede cartão:

1. Crie uma conta em [console.groq.com](https://console.groq.com).
2. Em **API Keys**, crie uma chave.
3. Cole a chave em **Configurações > Assistente > Chave do Groq**. Ela é testada na hora e fica só em `%APPDATA%\Nexo\assistente\groq.key`. A interface nunca a lê de volta.

Se o Groq atingir o limite, o Nexo tenta outro modelo. Se todos estiverem no limite, responde que atingiu o limite por agora.

### Privacidade do microfone

- O Nexo usa **sempre o microfone escolhido**, mesmo que o Windows troque o padrão (por exemplo, ao conectar um fone). Se ele for desconectado, a pílula mostra "Microfone indisponível" e a escuta pausa até ele voltar, sem trocar por outro.
- O **mudo fecha o microfone** de verdade (o indicador do Windows apaga). Ele fica no botão de microfone da pílula, no menu da bandeja e nas Configurações, e o estado é salvo.
- A pílula mostra claramente quando está ouvindo o pedido ("Ouvindo…") e quando está falando.
- Nenhum áudio é gravado em disco. Na versão instalada, nem o texto vai para log.
- Se o microfone, o Groq ou a internet falharem, o erro aparece na pílula e o resto do Nexo continua funcionando.

## Configurações

Abrem pela engrenagem da pílula, pelo menu da bandeja ou com `Ctrl+Shift+,`. É uma janela no estilo do Windows 11, e as mudanças valem na hora, sem reiniciar.

| Seção | O que tem |
| --- | --- |
| Geral | Iniciar com o Windows, atalho da pílula (gravável), monitor da pílula, reduzir animações e a cidade do clima |
| Aparência | O que mostrar na ilha fechada, ondas que reagem ao som, letra da música na ilha e a ordem das abas |
| Foco | Conta, tempos do Pomodoro e notificações |
| Casa | Status, reconectar, nome e ícone de cada aparelho |
| Música | Conta do Spotify, Client ID e Redirect URI |
| Sistema | Editor da lista liberada e "Ao bloquear: duplicar telas" |
| Todoist | Token pessoal (cifrado no PC) e desconectar |
| Assistente | Microfone, sensibilidade, conversa contínua, som ao ativar, mudo, histórico de ativações dos últimos 7 dias (com "Não fui eu"), chave do Groq, o que o Nexo aprendeu e um campo para testar digitando |
| Sobre | Versão, GitHub, pasta de dados e reiniciar servidores |

"Fechar o Nexo" fica no menu da bandeja.

## Stack

| Parte | Tecnologia |
| --- | --- |
| App desktop | Electron 39 |
| Interface | React 19 + Vite 7 |
| Conta e dados do Foco | Supabase (`@supabase/supabase-js`) |
| Música | Spotify Web API com OAuth PKCE; letras do LRCLIB |
| Tarefas | Todoist API v1 |
| Clima | Open-Meteo |
| Servidor da Casa | Python 3.10+ com FastAPI, Uvicorn e TinyTuya |
| Servidor do assistente | Python 3.10+ com FastAPI, Uvicorn, sounddevice, Vosk, Kokoro e pycaw |
| Transcrição e entendimento | Groq (Whisper e modelos com ferramentas) |
| Instalador | electron-builder (NSIS) |

## Estrutura

```
electron/               processo principal: janelas, bandeja, atalhos, IPC
  main.js
  preload.js            ponte segura (window.nexo) para a interface
  servidor-python.js    inicia, monitora e encerra os servidores Python (Casa e assistente)
  assistente-eventos.js eventos da voz (SSE) para as janelas
  musica.js             Spotify: login PKCE, tokens cifrados, biblioteca
  sistema.js            sites, programas, bloquear e print (só a lista liberada)
  sistema-lista.js      validação da lista liberada
  icones.js             ícones originais dos atalhos (com cache)
  configuracoes.js      janela de Configurações
  preferencias.js       preferências validadas
  login-google.js       login Google via servidor local temporário
src/
  core/                 notch, ícones, registro de ações, voz e conversa
  modules/foco|casa|musica|sistema/
  configuracoes/        janela de Configurações
  styles/
  demo/                 cena com dados fictícios usada nas capturas do README
casa-server/            servidor da Casa (porta 8765)
assistente-server/      servidor do assistente (porta 8766): voz, entender, falar, clima, memória, volume
  testes/               bateria do reconhecedor local e da validação dos planos
sistema.example.json    exemplo da lista liberada
scripts/
  gerar-icones.js       ícones do app e da bandeja
  capturas.js           gera as imagens de docs/
docs/                   capturas do README
```

Cada módulo exporta `{ id, nome, Icone, usarEstado, Indicador, indicadorAtivo, Progresso, Painel }` e é registrado em `src/core/modulos.js`. As ações dos módulos (por exemplo `casa.ligar` ou `musica.tocar`) ficam em `src/core/acoes.js`, com descrição e parâmetros. É desse registro que saem as ferramentas do assistente de voz.

## Como rodar em desenvolvimento

Pré-requisitos: Node.js 20+, npm e Python 3.10+ no PATH (`py -3`, `python` ou `python3`).

1. Instale as dependências do app:

   ```bash
   npm install
   ```

2. Instale as dependências dos servidores Python:

   ```bash
   py -3 -m pip install -r casa-server/requirements.txt
   py -3 -m pip install -r assistente-server/requirements.txt
   ```

3. Copie `.env.example` para `.env` e preencha com a URL e a anon key do Supabase. São os mesmos valores do FocoAprova:

   ```
   VITE_SUPABASE_URL=
   VITE_SUPABASE_ANON_KEY=
   ```

4. Configure a Casa (veja [Configuração da Casa](#configuração-da-casa)), o Spotify (veja [Configuração da Música](#configuração-da-música)) e a chave do Groq (veja [Groq gratuito](#groq-gratuito)).

5. Rode:

   ```bash
   npm run dev
   ```

   O Vite sobe na porta 5174 e o Electron abre em seguida. Na primeira execução, o assistente baixa o modelo do Vosk (~50 MB) e a voz Dora (~115 MB) para `%APPDATA%\Nexo\assistente\modelos\`.

Outros scripts:

| Script | O que faz |
| --- | --- |
| `npm run build` | Gera a interface em `dist/` |
| `npm start` | Gera a interface e abre o Electron sem o Vite |
| `npm run test:casa` | Testa o ciclo de vida do servidor da Casa (porta 18765) |
| `npm run test:assistente` | Testa o ciclo de vida do servidor do assistente (porta 18766) |
| `npm run test:modulos` | Testa a lista liberada, o bloqueio, as preferências e o cliente do Spotify (com uma API falsa) |
| `py -3 assistente-server/testes/teste_entender.py` | Testa o reconhecedor local e a validação dos planos |
| `npm run capturas` | Gera as imagens do README em `docs/` a partir da cena de demonstração |
| `npm run dist` | Gera o instalador do Windows |

Para usar um Python específico, defina `NEXO_PYTHON` com o caminho do executável.

## Como gerar o instalador

```bash
npm run dist
```

O instalador sai em `release/Nexo Setup <versão>.exe`. Ele instala só para o usuário atual, em `%LOCALAPPDATA%\Programs\Nexo`, e cria atalhos no Menu Iniciar e na Área de Trabalho.

O pacote leva apenas o código dos servidores (`*.py`, `requirements.txt` e os exemplos). Nenhum `devices.json`, token, chave, login do Spotify ou memória entra no instalador. O Python e as dependências continuam vindo do sistema.

A opção **Iniciar com o Windows** fica nas Configurações e no menu da bandeja e só funciona na versão instalada.

## Configuração da Música

1. Em [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard), crie um app e marque **Web API**.
2. Em **Redirect URIs**, cadastre exatamente `http://127.0.0.1:8767/callback`.
3. Copie o **Client ID** (o Client Secret não é usado) e cole no painel Música ou em Configurações > Música.
4. Clique em **Conectar** e autorize no navegador.

O login fica em `%APPDATA%\Nexo\musica\tokens.bin`, cifrado com a proteção de dados do Windows (DPAPI): só este usuário, neste PC, consegue ler. O token é renovado sozinho.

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

O `cloud_ac` usa os comandos de ar-condicionado da Tuya: ligar, desligar, temperatura de 16 a 30 °C (a exata vai num comando só; pela voz, "ar em 20", "vinte graus" ou "deixa o ar em vinte", e se o ar estiver desligado ele liga antes), modos frio, quente, automático e ventilar, e vento automático, baixo, médio e alto.

#### De onde tirar os IDs e as chaves

Rode o assistente do TinyTuya com as credenciais do projeto da Tuya IoT Platform:

```bash
py -3 -m tinytuya wizard
```

Ele lista os aparelhos da conta com `id`, `key` e IP. Copie só os campos necessários para o `devices.json` em `%APPDATA%\Nexo\casa\`. Não coloque essas informações em nenhum arquivo do repositório.

## Dados locais

Tudo o que é pessoal fica fora do repositório, em `%APPDATA%\Nexo\`:

```
%APPDATA%\Nexo\
  casa\              devices.json, token e cache de IPs
  assistente\        token, chave do Groq, microfone escolhido, memória, modelos de voz
  musica\            Client ID, login (cifrado), cache da biblioteca e buscas recentes
  todoist\           token pessoal (cifrado)
  icones\            cache dos ícones dos atalhos
  sistema.json       lista liberada de sites e programas
  preferencias.json  preferências das Configurações
```

## Segurança

- Chaves, tokens, logins e a memória do assistente só existem em `%APPDATA%\Nexo\`, fora do repositório, e nunca vão para o Supabase.
- Os servidores locais aceitam conexões apenas de `127.0.0.1` e exigem um token em todas as rotas de controle. Só o processo principal conhece os tokens.
- A interface roda com `contextIsolation` e `sandbox`. Ela só acessa o sistema pelas funções expostas em `preload.js`, e o processo principal valida cada pedido.
- O Sistema só abre o que está na lista liberada, sem shell: a interface, o reconhecedor de voz e a IA só escolhem um **id** da lista; o caminho ou a URL real vem do `sistema.json`. Texto falado só entra como termo de pesquisa, codificado num modelo fixo de URL.
- Os planos de ação da IA são validados contra o esquema de cada ação (tipos, faixas e valores permitidos). No infravermelho, só são aceitos comandos que o aparelho tem.
- Excluir algo (itens da lista liberada, buscas recentes, o que o assistente aprendeu) e desconectar contas sempre pedem confirmação.
- As ondas da música usam o áudio do sistema pelo loopback do Windows: o processo principal libera **só áudio** e só para a ilha (pedidos com imagem da tela são recusados), e apenas o nível de cada faixa vira altura de barra.
- Saem do PC só os nomes necessários: a cidade (Open-Meteo), o nome da música e do artista (LRCLIB) e as tarefas que você cria ou conclui (Todoist).

## Próximos passos

- **Resumo da manhã:** "Oi, Nexo, bom dia" fala a hora, o clima e as tarefas do dia, e um agendador roda isso sozinho no horário escolhido.
- **Rotinas:** combinar ações dos módulos (por exemplo, "ao começar o foco, ligar a luz da mesa"), usando o registro de `src/core/acoes.js`. Pela voz, já dá para ensinar atalhos assim ao assistente.
- **Palavra de ativação treinada:** se o Vosk der alarme falso ou não ouvir bem, treinar um modelo do openWakeWord com amostras de voz, localmente.
