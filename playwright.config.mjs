import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  workers: 1,
  use: {
    browserName: 'chromium',
    viewport: {width:1280,height:960},
    colorScheme: 'dark',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined }
  }
});
