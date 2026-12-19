const languageSelectEl = document.getElementById('language-select');
const siteYahooEl = document.getElementById('site-yahoo');
const siteRakutenEl = document.getElementById('site-rakuten');
const siteKakakuEl = document.getElementById('site-kakaku');
const filterOutliersEl = document.getElementById('filter-outliers');
const yahooClientIdEl = document.getElementById('yahoo-client-id');
const rakutenAppIdEl = document.getElementById('rakuten-app-id');
const saveKeysBtn = document.getElementById('save-keys-btn');
const clearCacheBtn = document.getElementById('clear-cache-btn');
const cacheStatusEl = document.getElementById('cache-status');
const toastEl = document.getElementById('toast');

const POPUP_I18N = {
  en: {
    appTitle: 'Amazon JP Price Compare',
    appSubtitle: 'Show other store prices on Amazon.co.jp',
    languageLabel: 'Language / 言語',
    langAuto: 'Auto (Browser / Amazon)',
    sitesHeading: 'Compare Stores',
    siteYahoo: 'Yahoo! Shopping',
    siteRakuten: 'Rakuten',
    siteKakaku: 'Kakaku.com',
    accuracyHeading: 'Search Accuracy',
    filterOutliers: 'Exclude cheap accessories (<25% of Amazon)',
    apiHeading: 'Official API Keys (Optional)',
    apiHint:
      'Works without keys. Adding a free Yahoo! Client ID or Rakuten Application ID improves JAN matching and point/shipping details.',
    saveKeysBtn: 'Save API Keys',
    clearCacheBtn: 'Clear Cache',
    cacheCount: (n) => `Cache: ${n} items`,
    savedToast: 'Settings saved',
    savedKeysToast: 'API keys saved',
    saveErrorToast: 'Failed to save',
    loadErrorToast: 'Failed to load settings',
    commErrorToast: 'Connection error',
    clearedToast: (n) => `Cleared ${n} cached items`,
    clearErrorToast: 'Failed to clear cache',
  },
  ja: {
    appTitle: 'Amazon JP 価格比較',
    appSubtitle: 'Amazon.co.jp 商品ページに他サイト価格を表示',
    languageLabel: 'Language / 言語',
    langAuto: '自動 (ブラウザ / Amazonに合わせる)',
    sitesHeading: '比較サイト',
    siteYahoo: 'Yahoo!ショッピング',
    siteRakuten: '楽天市場',
    siteKakaku: '価格.com',
    accuracyHeading: '検索精度',
    filterOutliers: '極端に安い付属品を除外 (Amazon価格の25%未満)',
    apiHeading: '公式API設定 (任意・高精度モード)',
    apiHint:
      '未入力でも動作します。Yahoo! Client ID や楽天 Application ID を入力すると、JANコード検索やポイント・送料表示がより正確になります。',
    saveKeysBtn: 'APIキーを保存',
    clearCacheBtn: 'キャッシュ削除',
    cacheCount: (n) => `キャッシュ: ${n} 件`,
    savedToast: '設定を保存しました',
    savedKeysToast: 'APIキーを保存しました',
    saveErrorToast: '保存に失敗しました',
    loadErrorToast: '設定の読み込みに失敗しました',
    commErrorToast: '通信エラー',
    clearedToast: (n) => `キャッシュを削除しました (${n}件)`,
    clearErrorToast: 'キャッシュ削除に失敗しました',
  },
};

let toastTimer = null;
let currentCacheCount = 0;

function resolvePopupLang(pref = languageSelectEl.value) {
  if (pref === 'en' || pref === 'ja') return pref;
  return (navigator.language || '').toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

function applyLanguage(pref = languageSelectEl.value) {
  const lang = resolvePopupLang(pref);
  const t = POPUP_I18N[lang];
  document.documentElement.lang = lang;

  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    if (key && typeof t[key] === 'string') {
      el.textContent = t[key];
    }
  }
  cacheStatusEl.textContent = t.cacheCount(currentCacheCount);
}

function showToast(message, isError = false) {
  toastEl.textContent = message;
  toastEl.style.color = isError ? '#dc2626' : '#059669';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.textContent = '';
  }, 2200);
}

function collectSettings() {
  return {
    language: languageSelectEl.value,
    enabledSites: {
      yahoo: siteYahooEl.checked,
      rakuten: siteRakutenEl.checked,
      kakaku: siteKakakuEl.checked,
    },
    filterOutliers: filterOutliersEl.checked,
    yahooClientId: yahooClientIdEl.value.trim(),
    rakutenAppId: rakutenAppIdEl.value.trim(),
  };
}

async function saveCurrentSettings(toastKey = 'savedToast') {
  const t = POPUP_I18N[resolvePopupLang()];
  const res = await chrome.runtime.sendMessage({
    type: 'SAVE_SETTINGS',
    settings: collectSettings(),
  });
  if (res?.ok) {
    showToast(t[toastKey]);
  } else {
    showToast(res?.error || t.saveErrorToast, true);
  }
}

async function init() {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
    if (!res?.ok) {
      applyLanguage('auto');
      showToast(POPUP_I18N[resolvePopupLang('auto')].loadErrorToast, true);
      return;
    }

    const { settings, cacheCount = 0 } = res;
    currentCacheCount = cacheCount;
    languageSelectEl.value = settings.language || 'auto';
    siteYahooEl.checked = settings.enabledSites?.yahoo !== false;
    siteRakutenEl.checked = settings.enabledSites?.rakuten !== false;
    siteKakakuEl.checked = settings.enabledSites?.kakaku !== false;
    filterOutliersEl.checked = settings.filterOutliers !== false;
    yahooClientIdEl.value = settings.yahooClientId || '';
    rakutenAppIdEl.value = settings.rakutenAppId || '';

    applyLanguage(languageSelectEl.value);
  } catch (err) {
    applyLanguage('auto');
    showToast(err?.message || POPUP_I18N[resolvePopupLang('auto')].commErrorToast, true);
  }
}

languageSelectEl.addEventListener('change', () => {
  applyLanguage(languageSelectEl.value);
  saveCurrentSettings('savedToast');
});

for (const checkbox of [siteYahooEl, siteRakutenEl, siteKakakuEl, filterOutliersEl]) {
  checkbox.addEventListener('change', () => {
    saveCurrentSettings('savedToast');
  });
}

saveKeysBtn.addEventListener('click', () => {
  saveCurrentSettings('savedKeysToast');
});

clearCacheBtn.addEventListener('click', async () => {
  const t = POPUP_I18N[resolvePopupLang()];
  const res = await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
  if (res?.ok) {
    currentCacheCount = 0;
    cacheStatusEl.textContent = t.cacheCount(0);
    showToast(t.clearedToast(res.cleared));
  } else {
    showToast(t.clearErrorToast, true);
  }
});

document.addEventListener('DOMContentLoaded', init);
