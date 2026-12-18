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

let toastTimer = null;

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

async function saveCurrentSettings(label = '設定を保存しました') {
  const res = await chrome.runtime.sendMessage({
    type: 'SAVE_SETTINGS',
    settings: collectSettings(),
  });
  if (res?.ok) {
    showToast(label);
  } else {
    showToast(res?.error || '保存に失敗しました', true);
  }
}

async function init() {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
    if (!res?.ok) {
      showToast('設定の読み込みに失敗しました', true);
      return;
    }

    const { settings, cacheCount = 0 } = res;
    siteYahooEl.checked = settings.enabledSites?.yahoo !== false;
    siteRakutenEl.checked = settings.enabledSites?.rakuten !== false;
    siteKakakuEl.checked = settings.enabledSites?.kakaku !== false;
    filterOutliersEl.checked = settings.filterOutliers !== false;
    yahooClientIdEl.value = settings.yahooClientId || '';
    rakutenAppIdEl.value = settings.rakutenAppId || '';
    cacheStatusEl.textContent = `キャッシュ: ${cacheCount} 件`;
  } catch (err) {
    showToast(err?.message || '通信エラー', true);
  }
}

for (const checkbox of [siteYahooEl, siteRakutenEl, siteKakakuEl, filterOutliersEl]) {
  checkbox.addEventListener('change', () => {
    saveCurrentSettings();
  });
}

saveKeysBtn.addEventListener('click', () => {
  saveCurrentSettings('APIキーを保存しました');
});

clearCacheBtn.addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
  if (res?.ok) {
    cacheStatusEl.textContent = 'キャッシュ: 0 件';
    showToast(`キャッシュを削除しました (${res.cleared}件)`);
  } else {
    showToast('キャッシュ削除に失敗しました', true);
  }
});

document.addEventListener('DOMContentLoaded', init);
