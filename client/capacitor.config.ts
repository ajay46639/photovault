import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.photovault.app',
  appName: 'PhotoVault',
  webDir: 'dist',
  server: {
    url: 'https://photovault-lake.vercel.app',
    cleartext: true,
  },
};

export default config;

