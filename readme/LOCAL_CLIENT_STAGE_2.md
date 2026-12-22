# CSA RPG com Cartas — etapa 2: cliente autocontido

## Jogar no Windows

Dê dois cliques em **Jogar.exe**. O executável portátil inclui o Chromium do Electron, abre uma janela própria e serve o conteúdo embarcado pelo protocolo interno csa://game/. Não depende do Chrome instalado, de um servidor HTTP, de conta ou de Socket.IO para PvE.

O cliente também pode ser iniciado por **npm run card-client**, que entrega
a build por HTTP na rede local. A entrada 3518 continua disponível para o
playtest do modo de cartas e para multiplayer durante o desenvolvimento.

## Build

- npm ci — instala as dependências declaradas no lockfile e prepara os vendors.
- npm run vendor:client — cria o diretório public/vendor a partir dos pacotes locais.
- npm run build:desktop — gera o Jogar.exe portátil (Windows x64) a partir do cliente local.
- npm run test:desktop — executa a IA em uma janela invisível do próprio Jogar.exe e confirma que não há tráfego HTTP externo.
- npm run build:client — gera dist/client/index.html, config.js, bibliotecas,
  dados, artes, sons, Web Worker e um manifesto SHA-256 de todos os arquivos.
- npm run test:local-client — inicializa essa build com toda a internet externa
  bloqueada; verifica fontes, módulos gráficos, coleção, salvamento do deck,
  Líder, partida contra IA e transição de turno.

A versão de Three.js permanece r160, com apenas os addons alcançáveis.
Boxicons, Montserrat, Chakra Petch, o cliente Socket.IO e a biblioteca Supabase
são embarcados localmente. A última só é inicializada em modo online.

O pacote é uma aplicação estática compartilhada pelo executável Electron e pelo futuro APK. A etapa 3 conecta o endpoint multiplayer separado. Na etapa 4,
Capacitor empacotará dist/client dentro do APK.
