import {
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

export async function fetchPrice({ query, jan, amazonPrice, settings }) {
  const searchTerm = jan || query;
  const searchUrl = `https://kakaku.com/search_results/${encodeURIComponent(searchTerm)}/?sort=priceb`;

  try {
    const html = await fetchHtml(searchUrl);
    const candidates = parseKakakuHtml(html);
    const { best } = pickBestCandidate(
      candidates,
      amazonPrice,
      settings?.filterOutliers ?? true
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
        searchUrl,
        extra: best.extra || '最安目安',
        errorMessage: null,
      };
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

  // 1. JSON-LD
  const jsonLd = extractJsonLd(html);
  candidates.push(...extractCandidatesFromJsonLd(jsonLd, BASE_URL));

  // 2. Kakaku item/prdsearch links paired with yen prices
  if (candidates.length === 0) {
    const itemRegex =
      /href="((?:https?:\/\/kakaku\.com)?\/(?:item\/K\d+|prdsearch\/)[^"'\s<>]*)"[^>]*>([\s\S]{0,200}?)<\/a>/gi;
    let match;
    let count = 0;
    while ((match = itemRegex.exec(html)) !== null && count < 25) {
      const url = sanitizeUrl(match[1], BASE_URL);
      if (!url) continue;
      const windowHtml = html.slice(match.index, match.index + 2000);
      const priceMatch =
        windowHtml.match(/(?:¥|￥|&yen;)\s*([\d,]{2,})/) ||
        windowHtml.match(/([\d,]{2,})\s*円/);
      if (!priceMatch) continue;
      const price = parseYenPrice(priceMatch[1]);
      if (!price) continue;

      const rawTitle = match[2] || '';
      const altMatch = rawTitle.match(/(?:alt|title)="([^"]{3,140})"/i);
      const title = altMatch ? altMatch[1] : rawTitle;

      candidates.push({
        price,
        title,
        shopName: '',
        url,
      });
      count += 1;
    }
  }

  return candidates;
}
