import type { CapacitorConfig } from '@capacitor/cli';

const online = process.env.CSA_ONLINE_SERVER_URL || '';
const config: CapacitorConfig = {
  appId: 'com.csa.rpg.cartas',
  appName: 'CSA RPG com Cartas',
  webDir: 'dist/android-client',
  server: { hostname: 'localhost', androidScheme: 'https' },
  android: { allowMixedContent: online.startsWith('http://'), backgroundColor: '#050507' }
};
export default config;
