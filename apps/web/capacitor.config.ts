import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.poketto.app',
  appName: 'Poketto',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
