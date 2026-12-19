import { DEFAULT_SETTINGS } from './providers/utils.js';
import { fetchPrice as fetchYahooPrice } from './providers/yahoo.js';
import { fetchPrice as fetchRakutenPrice } from './providers/rakuten.js';
import { fetchPrice as fetchKakakuPrice } from './providers/kakaku.js';

const CACHE_PREFIX = 'cache_v7:';
const SETTINGS_KEY = 'settings';
const MAX_CACHE_ENTRIES = 80;

const PROVIDERS = [
  { key: 'yahoo', fn: fetchYahooPrice, siteName: 'Yahoo!ショッピング' },
  { key: 'rakuten', fn: fetchRakutenPrice, siteName: '楽天市場' },
  { key: 'kakaku', fn: fetchKakakuPrice, siteName: '価格.com' },
];

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      if (!message || typeof message.type !== 'string') {
        sendResponse({ ok: false, error: 'Invalid message' });
        return;
      }

      if (message.type === 'FETCH_PRICES') {
        const result = await handleFetchPrices(message);
        sendResponse(result);
        return;
      }

      if (message.type === 'GET_SETTINGS') {
        const settings = await loadSettings();
        const cacheCount = await countCacheEntries();
        sendResponse({ ok: true, settings, cacheCount });
        return;
      }

      if (message.type === 'SAVE_SETTINGS') {
        const settings = await saveSettings(message.settings || {});
        sendResponse({ ok: true, settings });
        return;
      }

      if (message.type === 'CLEAR_CACHE') {
        const cleared = await clearCache();
        sendResponse({ ok: true, cleared });
        return;
      }

      sendResponse({ ok: false, error: `Unknown message type: ${message.type}` });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || 'Internal error' });
    }
  })();

  return true;
});

async function loadSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  const raw = stored[SETTINGS_KEY] || {};
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    enabledSites: {
      ...DEFAULT_SETTINGS.enabledSites,
      ...(raw.enabledSites || {}),
    },
  };
}

async function saveSettings(incoming) {
  const current = await loadSettings();
  const next = {
    enabledSites: {
      yahoo: Boolean(incoming.enabledSites?.yahoo ?? current.enabledSites.yahoo),
      rakuten: Boolean(incoming.enabledSites?.rakuten ?? current.enabledSites.rakuten),
      kakaku: Boolean(incoming.enabledSites?.kakaku ?? current.enabledSites.kakaku),
    },
    filterOutliers: Boolean(incoming.filterOutliers ?? current.filterOutliers),
    yahooClientId: String(incoming.yahooClientId ?? current.yahooClientId).trim(),
    rakutenAppId: String(incoming.rakutenAppId ?? current.rakutenAppId).trim(),
    cacheTtlMinutes: Number(incoming.cacheTtlMinutes ?? current.cacheTtlMinutes) || 30,
    language: ['auto', 'en', 'ja'].includes(incoming.language)
      ? incoming.language
      : current.language || 'auto',
  };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

async function handleFetchPrices({
  query,
  fallbackQuery,
  referenceTitle,
  jan,
  amazonPrice,
  forceRefresh = false,
}) {
  const cleanQuery = String(query || '').trim();
  const cleanFallback = String(fallbackQuery || '').trim();
  const cleanJan = String(jan || '').trim();

  if (!cleanQuery && !cleanJan) {
    return { ok: false, error: 'Missing search query' };
  }

  const settings = await loadSettings();
  const enabledProviders = PROVIDERS.filter(
    (p) => settings.enabledSites[p.key] !== false
  );

  if (enabledProviders.length === 0) {
    return {
      ok: true,
      results: [],
      cached: false,
      timestamp: Date.now(),
      language: settings.language || 'auto',
    };
  }

  const cacheKey = `${CACHE_PREFIX}${cleanJan || cleanQuery}`;
  const ttlMs = (settings.cacheTtlMinutes || 30) * 60 * 1000;

  if (!forceRefresh) {
    const cachedObj = await chrome.storage.local.get(cacheKey);
    const entry = cachedObj[cacheKey];
    if (entry && Date.now() - entry.timestamp < ttlMs && Array.isArray(entry.results)) {
      const enabledSet = new Set(enabledProviders.map((p) => p.key));
      const filtered = entry.results.filter((r) => enabledSet.has(r.site));
      if (filtered.length === enabledProviders.length) {
        return {
          ok: true,
          results: filtered,
          cached: true,
          timestamp: entry.timestamp,
          language: settings.language || 'auto',
        };
      }
    }
  }

  const settled = await Promise.allSettled(
    enabledProviders.map((provider) =>
      provider.fn({
        query: cleanQuery,
        fallbackQuery: cleanFallback || null,
        referenceTitle: referenceTitle || null,
        jan: cleanJan || null,
        amazonPrice: amazonPrice || null,
        settings,
      })
    )
  );

  const results = settled.map((item, idx) => {
    if (item.status === 'fulfilled') {
      return item.value;
    }
    const provider = enabledProviders[idx];
    return {
      site: provider.key,
      siteName: provider.siteName,
      status: 'error',
      source: 'link',
      price: null,
      title: null,
      shopName: null,
      url: '',
      searchUrl: '',
      extra: null,
      errorMessage: item.reason?.message || '取得に失敗しました',
    };
  });

  const timestamp = Date.now();
  await chrome.storage.local.set({
    [cacheKey]: { timestamp, results },
  });
  await pruneCacheIfNeeded();

  return {
    ok: true,
    results,
    cached: false,
    timestamp,
    language: settings.language || 'auto',
  };
}

async function countCacheEntries() {
  const all = await chrome.storage.local.get(null);
  return Object.keys(all).filter((k) => k.startsWith(CACHE_PREFIX)).length;
}

async function clearCache() {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith(CACHE_PREFIX));
  if (keys.length > 0) {
    await chrome.storage.local.remove(keys);
  }
  return keys.length;
}

async function pruneCacheIfNeeded() {
  const all = await chrome.storage.local.get(null);
  const cacheEntries = Object.entries(all)
    .filter(([k]) => k.startsWith(CACHE_PREFIX))
    .sort((a, b) => (a[1]?.timestamp || 0) - (b[1]?.timestamp || 0));

  if (cacheEntries.length > MAX_CACHE_ENTRIES) {
    const removeCount = cacheEntries.length - MAX_CACHE_ENTRIES;
    const keysToRemove = cacheEntries.slice(0, removeCount).map(([k]) => k);
    await chrome.storage.local.remove(keysToRemove);
  }
}
