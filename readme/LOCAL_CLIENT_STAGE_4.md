# Etapa 4 — Android (Capacitor)

O aplicativo Android é um shell nativo independente do desktop e do servidor de partidas. O WebView abre https://localhost usando todos os arquivos do jogo embarcados no APK; não há URL remota de inicialização. A IA, o deckbuilder, os decks locais e as partidas solo funcionam sem conexão. Identificador: com.csa.rpg.cartas (diferente do UCLA 1). Orientação horizontal, tela cheia, confirmação nativa de saída.

## Build (Windows)
- Node.js 22+; SDK Android API 36; JDK 21 (JAVA_HOME). O script também reconhece o SDK e o JDK locais de desenvolvimento deste PC.
- `npm install`
- `npm run build:android` cria um APK debug assinado para testes locais em dist/CSA-RPG-com-Cartas-0.1.0.apk.
- Para habilitar multiplayer LAN, configure antes `$env:CSA_ONLINE_SERVER_URL='http://192.168.0.200:3521'` usando o IP real do servidor. O build libera HTTP apenas para este IP na variante debug; use HTTPS para produção. Sem origem configurada, o app é exclusivamente offline.
- O servidor online continua separado: `npm run match-server:lan`, porta 3521. O PC só precisa estar ligado para partidas online locais ou download do arquivo, não para jogar contra IA.
- `npm run serve:android` disponibiliza exclusivamente o APK na rede privada (porta 8072).
- `python scripts/verifyAndroidApk.py` valida o manifesto e o hash de todos os arquivos empacotados.
- `$env:CSA_TEST_ANDROID_ASSETS='1'; npm run test:local-client` testa os ativos copiados pelo Capacitor em navegador mobile emulado, bloqueando qualquer conexão externa.

O APK inicial é um build de teste debug, sem publicação em loja. Uma versão de distribuição e OAuth em aplicativo nativo exigem configuração de assinatura e um servidor HTTPS hospedado. O teste em dispositivo físico deve ser feito após instalar o APK; o computador não possui um dispositivo conectado via ADB.
