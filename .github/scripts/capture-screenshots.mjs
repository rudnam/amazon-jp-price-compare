import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/tmp/pw/node_modules/playwright');

const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:4322';
const outDir = path.resolve('e2e/test-results');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 380, height: 600 } });
  const page = await context.newPage();

  await page.addInitScript(() => {
    const state = {
      settings: {
        language: 'auto',
        enabledSites: { yahoo: true, rakuten: true, kakaku: true },
        filterOutliers: true,
        yahooClientId: '',
        rakutenAppId: '',
      },
      cacheCount: 12,
    };
    window.chrome = {
      runtime: {
        sendMessage: async (msg) => {
          if (msg?.type === 'GET_SETTINGS') {
            return { ok: true, settings: state.settings, cacheCount: state.cacheCount };
          }
          if (msg?.type === 'SAVE_SETTINGS') {
            state.settings = msg.settings;
            return { ok: true };
          }
          if (msg?.type === 'CLEAR_CACHE') {
            const cleared = state.cacheCount;
            state.cacheCount = 0;
            return { ok: true, cleared };
          }
          return { ok: false };
        },
      },
    };
  });

  await page.goto(`${baseUrl}/popup/popup.html`, { waitUntil: 'networkidle' });
  await page.selectOption('#language-select', 'en');
  await page.screenshot({ path: path.join(outDir, 'popup-en.png'), fullPage: true });

  await page.selectOption('#language-select', 'ja');
  await page.screenshot({ path: path.join(outDir, 'popup-ja.png'), fullPage: true });

  await context.close();
} finally {
  await browser.close();
}
