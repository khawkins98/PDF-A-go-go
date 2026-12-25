import { PlaywrightTestConfig } from '@playwright/test';

const config: PlaywrightTestConfig = {
  testDir: './src/tests',
  timeout: 30000,
  expect: {
    timeout: 15000
  },
  use: {
    baseURL: 'http://localhost:9000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
      },
    },
    {
      name: 'webkit-reading',
      testMatch: '**/{lazy-loading,reading-position,self-host,viewer-share,zoom-recovery}.spec.ts',
      use: { browserName: 'webkit' },
    },
    {
      name: 'firefox-scrollbar',
      testMatch: '**/scrollbar.spec.ts',
      use: { browserName: 'firefox' },
    },
  ],
};

export default config;