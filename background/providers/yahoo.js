import {
  extractCandidatesFromJsonLd,
  extractJsonLd,
  extractNextData,
  fetchHtml,
  fetchJson,
  parseYenPrice,
  pickBestCandidate,
  sanitizeUrl,
} from './utils.js';

const SITE = 'yahoo';
const SITE_NAME = 'Yahoo!ショッピング';
const BASE_URL = 'https://shopping.yahoo.co.jp/';

function buildSearchUrl(term) {
  return `https://shopping.yahoo.co.jp/search?p=${encodeURIComponent(term)}`;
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

  if (settings?.yahooClientId) {
    try {
      const apiResult = await fetchFromApi({
        clientId: settings.yahooClientId,
        query,
        jan,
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
      const candidates = parseYahooHtml(html);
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
  clientId,
  query,
  jan,
  amazonPrice,
  filterOutliers,
  searchUrl,
}) {
  const param = jan
    ? `jan_code=${encodeURIComponent(jan)}`
    : `query=${encodeURIComponent(query)}`;
  const apiUrl =
    `https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch` +
    `?appid=${encodeURIComponent(clientId)}&${param}&sort=%2Bprice&results=10&in_stock=true`;

  const data = await fetchJson(apiUrl);
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  if (hits.length === 0) return null;

  const candidates = hits.map((hit) => {
    const parts = [];
    if (hit?.point?.amount > 0) parts.push(`+${hit.point.amount}pt`);
    if (hit?.shipping?.name) parts.push(hit.shipping.name);
    return {
      price: hit?.price,
      title: hit?.name || '',
      shopName: hit?.seller?.name || '',
      url: hit?.url || '',
      extra: parts.join(' / '),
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

function parseYahooHtml(html) {
  const candidates = [];

  // 1. __NEXT_DATA__ (searchResults first, then full tree)
  const nextData = extractNextData(html);
  if (nextData) {
    const sr = nextData?.props?.initialState?.bff?.searchResults;
    if (sr) {
      walkNextData(sr, candidates);
    }
    if (candidates.length === 0) {
      walkNextData(nextData, candidates);
    }
  }

  // 2. JSON-LD
  if (candidates.length === 0) {
    const jsonLd = extractJsonLd(html);
    candidates.push(...extractCandidatesFromJsonLd(jsonLd, BASE_URL));
  }

  // 3. HTML regex fallback
  if (candidates.length === 0) {
    const linkRegex = /href="(https:\/\/store\.shopping\.yahoo\.co\.jp\/[^"'\s<>]+\.html[^"]*)"/gi;
    let match;
    let count = 0;
    while ((match = linkRegex.exec(html)) !== null && count < 20) {
      const url = sanitizeUrl(match[1], BASE_URL);
      if (!url) continue;
      const windowHtml = html.slice(match.index, match.index + 1600);
      const priceMatch =
        windowHtml.match(/"price"\s*:\s*(\d+)/) ||
        windowHtml.match(/([\d,]{2,})\s*円/);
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

function walkNextData(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) walkNextData(item, out);
    return;
  }

  const rawPrice = typeof node.price === 'number' ? node.price : node.actualPrice;
  if (
    typeof rawPrice === 'number' &&
    rawPrice > 0 &&
    typeof node.name === 'string' &&
    typeof node.url === 'string' &&
    node.url.includes('shopping.yahoo.co.jp')
  ) {
    const parts = [];
    if (node.point?.amount > 0) parts.push(`+${node.point.amount}pt`);
    if (node.shipping?.name) parts.push(node.shipping.name);
    out.push({
      price: rawPrice,
      title: node.name,
      shopName: node.seller?.name || node.store?.name || '',
      url: node.url,
      extra: parts.join(' / '),
    });
  }

  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      walkNextData(val, out);
    }
  }
}
