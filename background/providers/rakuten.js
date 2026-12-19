import {
  extractCandidatesFromJsonLd,
  extractJsonLd,
  fetchHtml,
  fetchJson,
  parseYenPrice,
  pickBestCandidate,
  sanitizeUrl,
} from './utils.js';

const SITE = 'rakuten';
const SITE_NAME = '楽天市場';
const BASE_URL = 'https://search.rakuten.co.jp/';

function buildSearchUrl(term) {
  return `https://search.rakuten.co.jp/search/mall/${encodeURIComponent(term)}/`;
}

export async function fetchPrice({
  query,
  fallbackQuery,
  referenceTitle,
  jan,
  amazonPrice,
  settings,
}) {
  const primaryTerm = jan || query;
  let searchUrl = buildSearchUrl(primaryTerm);

  if (settings?.rakutenAppId) {
    try {
      const apiResult = await fetchFromApi({
        appId: settings.rakutenAppId,
        searchTerm: primaryTerm,
        amazonPrice,
        filterOutliers: settings.filterOutliers ?? true,
        searchUrl,
      });
      if (apiResult) return apiResult;
    } catch {
      // Fall through to live HTML scrape
    }
  }

  try {
    const attempts = [primaryTerm];
    if (fallbackQuery && fallbackQuery !== primaryTerm) {
      attempts.push(fallbackQuery);
    }

    for (const term of attempts) {
      const attemptUrl = buildSearchUrl(term);
      searchUrl = attemptUrl;
      const html = await fetchHtml(attemptUrl);
      const candidates = parseRakutenHtml(html);
      const { best } = pickBestCandidate(
        candidates,
        amazonPrice,
        settings?.filterOutliers ?? true,
        { referenceTitle, query: term, jan }
      );

      if (best) {
        return {
          site: SITE,
          siteName: SITE_NAME,
          status: 'ok',
          source: 'scrape',
          price: best.price,
          title: best.title,
          shopName: best.shopName,
          url: best.url,
          searchUrl: attemptUrl,
          extra: best.extra,
          errorMessage: null,
        };
      }
    }

    return {
      site: SITE,
      siteName: SITE_NAME,
      status: 'fallback',
      source: 'link',
      price: null,
      title: null,
      shopName: null,
      url: searchUrl,
      searchUrl,
      extra: '該当なし・検索ページを開く',
      errorMessage: null,
    };
  } catch (err) {
    return {
      site: SITE,
      siteName: SITE_NAME,
      status: 'error',
      source: 'link',
      price: null,
      title: null,
      shopName: null,
      url: searchUrl,
      searchUrl,
      extra: null,
      errorMessage: err?.message || '取得エラー',
    };
  }
}

async function fetchFromApi({
  appId,
  searchTerm,
  amazonPrice,
  filterOutliers,
  searchUrl,
}) {
  const apiUrl =
    `https://app.rakuten.co.jp/services/api/IchibaItem/Search/20220601` +
    `?applicationId=${encodeURIComponent(appId)}` +
    `&keyword=${encodeURIComponent(searchTerm)}` +
    `&sort=%2BitemPrice&hits=10&availability=1`;

  const data = await fetchJson(apiUrl);
  const items = Array.isArray(data?.Items) ? data.Items : [];
  if (items.length === 0) return null;

  const candidates = items.map((entry) => {
    const item = entry?.Item || entry;
    return {
      price: item?.itemPrice,
      title: item?.itemName || '',
      shopName: item?.shopName || '',
      url: item?.itemUrl || '',
      extra: item?.postageFlag === 0 ? '送料無料' : '',
    };
  });

  const { best } = pickBestCandidate(candidates, amazonPrice, filterOutliers);
  if (!best) return null;

  return {
    site: SITE,
    siteName: SITE_NAME,
    status: 'ok',
    source: 'api',
    price: best.price,
    title: best.title,
    shopName: best.shopName,
    url: best.url,
    searchUrl,
    extra: best.extra,
    errorMessage: null,
  };
}

function parseRakutenHtml(html) {
  const candidates = [];

  // 1. JSON-LD (ItemList -> ListItem.item -> Product)
  const jsonLd = extractJsonLd(html);
  candidates.push(...extractCandidatesFromJsonLd(jsonLd, BASE_URL));

  // 2. Embedded JSON snippets in script tags
  if (candidates.length === 0) {
    const jsonUrlRegex = /"itemUrl"\s*:\s*"(https?:\\?\/\\?\/item\.rakuten\.co\.jp[^"]+)"/gi;
    let match;
    let count = 0;
    while ((match = jsonUrlRegex.exec(html)) !== null && count < 20) {
      const rawUrl = match[1].replace(/\\\//g, '/');
      const url = sanitizeUrl(rawUrl, BASE_URL);
      if (!url) continue;
      const slice = html.slice(Math.max(0, match.index - 400), match.index + 800);
      const priceMatch =
        slice.match(/"itemPrice"\s*:\s*(\d+)/) ||
        slice.match(/"price"\s*:\s*(\d+)/);
      if (!priceMatch) continue;
      const price = parseYenPrice(priceMatch[1]);
      if (!price) continue;
      const titleMatch = slice.match(/"itemName"\s*:\s*"([^"]{2,140})"/);
      candidates.push({
        price,
        title: titleMatch ? titleMatch[1] : '',
        shopName: '',
        url,
      });
      count += 1;
    }
  }

  // 3. HTML anchor + nearby yen price fallback
  if (candidates.length === 0) {
    const linkRegex = /href="(https:\/\/item\.rakuten\.co\.jp\/[^"'\s<>]+)"/gi;
    let match;
    let count = 0;
    while ((match = linkRegex.exec(html)) !== null && count < 25) {
      const url = sanitizeUrl(match[1], BASE_URL);
      if (!url) continue;
      const windowHtml = html.slice(match.index, match.index + 1800);
      const priceMatch =
        windowHtml.match(/([\d,]{2,})\s*円/) ||
        windowHtml.match(/"price"\s*:\s*(\d+)/);
      if (!priceMatch) continue;
      const price = parseYenPrice(priceMatch[1]);
      if (!price) continue;
      const titleMatch =
        windowHtml.match(/title="([^"]{4,140})"/) ||
        windowHtml.match(/alt="([^"]{4,140})"/);
      candidates.push({
        price,
        title: titleMatch ? titleMatch[1] : '',
        shopName: '',
        url,
      });
      count += 1;
    }
  }

  return candidates;
}
