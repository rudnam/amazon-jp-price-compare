import {
  encodeShiftJisPercent,
  extractCandidatesFromJsonLd,
  extractJsonLd,
  fetchHtml,
  parseYenPrice,
  pickBestCandidate,
  sanitizeUrl,
} from './utils.js';

const SITE = 'kakaku';
const SITE_NAME = '価格.com';
const BASE_URL = 'https://kakaku.com/';

function buildSearchUrl(term) {
  const sanitized = String(term || '')
    .replace(/[\/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `https://kakaku.com/search_results/${encodeShiftJisPercent(sanitized)}/`;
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

  try {
    const attempts = [primaryTerm];
    if (fallbackQuery && fallbackQuery !== primaryTerm) {
      attempts.push(fallbackQuery);
    }

    for (const term of attempts) {
      const attemptUrl = buildSearchUrl(term);
      searchUrl = attemptUrl;
      try {
        const html = await fetchHtml(attemptUrl);
        const candidates = parseKakakuHtml(html);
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
            extra: best.extra || '最安目安',
            errorMessage: null,
          };
        }
      } catch {
        // Try next fallback term if this attempt returned 404 or network error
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

function parseKakakuHtml(html) {
  const candidates = [];

  // 1. Parse Kakaku result cards (c-list1_cell p-resultItem)
  const cards = html.split('c-list1_cell p-resultItem');
  for (let i = 1; i < cards.length && candidates.length < 25; i += 1) {
    const card = cards[i];

    const linkMatch = card.match(
      /href="((?:https?:\/\/kakaku\.com)?\/item\/[A-Z]\d+\/?)"/i
    );
    if (!linkMatch) continue;
    const url = sanitizeUrl(linkMatch[1], BASE_URL);
    if (!url) continue;

    let price = null;
    const ptMatch = card.match(/p-item_priceNum[^>]*>[^0-9]*([\d,]+)/);
    if (ptMatch) {
      price = parseYenPrice(ptMatch[1]);
    }
    if (!price) {
      const yenMatch =
        card.match(/(?:¥|￥|&yen;|&#165;)\s*([\d,]{2,})/) ||
        card.match(/([\d,]{3,})\s*円/);
      if (yenMatch) price = parseYenPrice(yenMatch[1]);
    }
    if (!price) continue;

    const nameMatch =
      card.match(/<p class="p-item_name"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i) ||
      card.match(/alt="([^"]{2,140})"/i);
    const title = nameMatch ? nameMatch[1] : '';

    candidates.push({
      price,
      title,
      shopName: '',
      url,
    });
  }

  // 2. JSON-LD fallback
  if (candidates.length === 0) {
    const jsonLd = extractJsonLd(html);
    candidates.push(...extractCandidatesFromJsonLd(jsonLd, BASE_URL));
  }

  return candidates;
}
