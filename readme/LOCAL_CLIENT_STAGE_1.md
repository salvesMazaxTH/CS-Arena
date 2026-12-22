# Card Arena: fase 1 — cliente local

O motor e a IA vivem em shared/. MatchHost é a camada autoritativa que
coordena o motor, as fases de turno e os eventos de apresentação. Uma única
implementação roda tanto no Web Worker do cliente local quanto no servidor
Node da partida online.

## Entradas

- npm run card-client: servidor de arquivos estáticos na porta 3519. Não cria
  partidas, nem importa Socket.IO ou o motor no servidor.
- npm run card-preview: entrada de desenvolvimento na porta 3518, com o
  cliente solo por padrão. A opção multiplayer abre a rota ?online=1 e só
  então carrega Socket.IO.
- npm run lan: mantém a entrada da arena legada na porta 3517.

O cliente solo inicia um Worker por partida; a identidade local, as ações,
as escolhas aleatórias, os turnos e a IA existem exclusivamente nesse Worker.
Os eventos têm a mesma forma do protocolo online e são serializados sem
referências mutáveis. O fim das animações continua sendo confirmado pela UI.
Ao abandonar a sessão, o Worker é encerrado.

## Verificação

- npm run test:local-match — valida dois hosts isolados, Líder, mão privada,
  recurso, seleção de habilidade, execução de turno, IA e rendição.
- npm run test:local-client — abre o cliente em Chrome headless servido apenas
  por HTTP estático. Bloqueia Socket.IO e verifica a rodada completa.
- node scripts/cardBattleSmoke.js — regras e regressões do motor.
- node scripts/botSmoke.js — planejamento do bot legado.

Faltam as etapas 2–4: empacotar bibliotecas, fontes, artes e áudio, criar o
cliente distribuível independente, configurar o endpoint online dedicado e
empacotar/validar o APK Android. A entrega atual ainda exige um servidor
estático para carregar os arquivos inicialmente; a partida solo não exige
servidor de jogo nem autenticação.
