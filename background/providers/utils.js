export const DEFAULT_SETTINGS = {
  enabledSites: {
    yahoo: true,
    rakuten: true,
    kakaku: true,
  },
  filterOutliers: true,
  yahooClientId: '',
  rakutenAppId: '',
  cacheTtlMinutes: 30,
  language: 'auto',
};

/**
 * Fetch a remote URL and decode the HTML body using the response's charset
 * (supports UTF-8, Shift_JIS, and EUC-JP).
 */
export async function fetchHtml(url, { timeoutMs = 10000 } = {}) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    const buffer = await response.arrayBuffer();
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    let encoding = detectCharset(contentType);

    if (!encoding) {
      const headAscii = new TextDecoder('ascii', { fatal: false }).decode(
        buffer.slice(0, 2048)
      );
      encoding = detectCharset(headAscii.toLowerCase()) || 'utf-8';
    }

    try {
      return new TextDecoder(encoding).decode(buffer);
    } catch {
      return new TextDecoder('utf-8').decode(buffer);
    }
  } finally {
    clearTimeout(timerId);
  }
}

function detectCharset(text) {
  if (/shift[_-]?jis|sjis|x-sjis|windows-31j|ms932/.test(text)) {
    return 'shift_jis';
  }
  if (/euc[_-]?jp/.test(text)) {
    return 'euc-jp';
  }
  if (/utf-8|utf8/.test(text)) {
    return 'utf-8';
  }
  return null;
}

/**
 * Fetch a JSON endpoint with timeout.
 */
export async function fetchJson(url, { timeoutMs = 10000 } = {}) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * Extract all valid JSON-LD payloads from an HTML string.
 */
export function extractJsonLd(html) {
  const results = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    const raw = match[1].trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      results.push(parsed);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return results;
}

/**
 * Extract Next.js __NEXT_DATA__ JSON payload if present.
 */
export function extractNextData(html) {
  const regex = /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i;
  const match = regex.exec(html);
  if (!match || !match[1]) return null;
  try {
    return JSON.parse(match[1].trim());
  } catch {
    return null;
  }
}

/**
 * Decode common HTML entities in a service-worker-safe way.
 */
export function decodeHtmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&yen;/g, '¥')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resolve and validate a URL so only http/https URLs are returned.
 */
export function sanitizeUrl(url, baseUrl) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Parse an integer yen price from a number or string like "¥12,800" / "12,800円".
 */
export function parseYenPrice(val) {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? Math.round(val) : null;
  }
  if (typeof val !== 'string') return null;
  const cleaned = val.replace(/[¥￥,円\s]/g, '');
  const match = cleaned.match(/\d+/);
  if (!match) return null;
  const num = Number.parseInt(match[0], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function normalizeText(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/【[^】]*】/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[()（）「」『』/／,:：・\-－—|｜]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTokens(str) {
  const norm = normalizeText(str);
  if (!norm) return new Set();
  const tokens = new Set();
  for (const part of norm.split(' ')) {
    if (!part) continue;
    if (part.length >= 2) {
      tokens.add(part);
    }
    if (/[\u3040-\u30ff\u3400-\u9fff]{3,}/.test(part)) {
      for (let i = 0; i < part.length - 1; i += 1) {
        tokens.add(part.slice(i, i + 2));
      }
    }
  }
  return tokens;
}

function extractPackInfo(str) {
  const norm = normalizeText(str);
  const counts = new Set();
  const multipliers = new Set();

  for (const m of String(str || '').normalize('NFKC').matchAll(/[×xX\*]\s*(\d+)/g)) {
    const n = Number.parseInt(m[1], 10);
    if (n >= 2 && n <= 100) {
      counts.add(n);
      multipliers.add(n);
    }
  }
  for (const m of norm.matchAll(/(\d+)\s*(?:袋|箱|セット|本|個|缶|パック|足|枚|ケース|食)/g)) {
    const n = Number.parseInt(m[1], 10);
    if (n >= 1 && n <= 100) {
      counts.add(n);
      if (n >= 2) multipliers.add(n);
    }
  }
  return { counts, multipliers };
}

function scoreCandidate(candidate, { referenceTitle, query, amazonPrice }) {
  const refText = referenceTitle || query || '';
  const candTitle = candidate?.title || '';
  if (!refText || !candTitle) return 0;

  const refTokens = extractTokens(refText);
  const queryTokens = extractTokens(query || '');
  const candTokens = extractTokens(candTitle);

  if (refTokens.size === 0 || candTokens.size === 0) return 0;

  let refOverlap = 0;
  for (const tok of refTokens) {
    if (candTokens.has(tok)) refOverlap += 1;
  }
  let score = refOverlap / refTokens.size;

  if (queryTokens.size > 0) {
    let qOverlap = 0;
    for (const tok of queryTokens) {
      if (candTokens.has(tok)) qOverlap += 1;
    }
    score = Math.max(score, (score + qOverlap / queryTokens.size) / 2);
  }

  // Pack-count matching
  const refPack = extractPackInfo(refText);
  const candPack = extractPackInfo(candTitle);
  const refHasMulti = [...refPack.multipliers].some((n) => n >= 2);
  const candHasMulti = [...candPack.multipliers].some((n) => n >= 2);

  if (refHasMulti) {
    const refExplicitMult = [...String(refText).normalize('NFKC').matchAll(/[×xX\*]\s*(\d+)/g)]
      .map((m) => Number.parseInt(m[1], 10))
      .filter((n) => n >= 2);

    const sharedMult = [...refPack.multipliers].some((n) => candPack.counts.has(n));
    if (sharedMult) {
      score += 0.35;
    } else if (refExplicitMult.length > 0 && !refExplicitMult.some((n) => candPack.counts.has(n))) {
      score -= 0.35;
    }
  } else if (!refHasMulti && candHasMulti && amazonPrice > 0 && candidate.price > amazonPrice * 2.2) {
    score -= 0.35;
  }

  // Accessory / replacement-part / refill / used mismatch penalty
  const mismatchTerms = [
    '詰替',
    '詰め替え',
    '互換',
    'カバー',
    'ケース',
    '保護フィルム',
    'イヤーパッド',
    '替え',
    'パッキン',
    'せんカバー',
    'パーツ',
    '中古',
  ];
  const normRef = normalizeText(refText);
  const normCand = normalizeText(candTitle);
  for (const term of mismatchTerms) {
    if (!normRef.includes(term) && normCand.includes(term)) {
      score -= 0.40;
      break;
    }
  }

  // Price proximity bonus
  if (amazonPrice > 0) {
    if (candidate.price >= amazonPrice * 0.45 && candidate.price <= amazonPrice * 1.8) {
      score += 0.15;
    }
  }

  return score;
}

/**
 * Deduplicate candidates, optionally filter out low-price accessories/outliers,
 * score relevance against referenceTitle/query, and sort ascending by price.
 */
export function pickBestCandidate(
  candidates,
  amazonPrice,
  filterOutliers = true,
  matchContext = {}
) {
  const seen = new Set();
  const valid = [];

  for (const item of candidates) {
    if (!item) continue;
    const price = parseYenPrice(item.price);
    const url = sanitizeUrl(item.url);
    if (!price || !url) continue;
    if (seen.has(url)) continue;
    seen.add(url);

    valid.push({
      price,
      title: decodeHtmlEntities(item.title || '').slice(0, 140) || null,
      shopName: decodeHtmlEntities(item.shopName || '').slice(0, 80) || null,
      url,
      extra: item.extra ? decodeHtmlEntities(item.extra).slice(0, 60) : null,
    });
  }

  if (valid.length === 0) {
    return { best: null, alternatives: [] };
  }

  let pool = valid;
  if (filterOutliers && amazonPrice && amazonPrice > 0) {
    const threshold = amazonPrice * 0.30;
    const filtered = valid.filter((c) => c.price >= threshold);
    if (filtered.length > 0) {
      pool = filtered;
    }
  }

  const { referenceTitle, query, jan } = matchContext || {};
  if ((referenceTitle || query) && !jan) {
    const scored = pool.map((c) => ({
      candidate: c,
      score: scoreCandidate(c, { referenceTitle, query, amazonPrice }),
    }));
    const maxScore = Math.max(...scored.map((s) => s.score));
    if (maxScore < 0.18) {
      return { best: null, alternatives: [] };
    }
    if (maxScore >= 0.25) {
      const cutoff = Math.max(0.25, maxScore - 0.15);
      const topTier = scored.filter((s) => s.score >= cutoff).map((s) => s.candidate);
      if (topTier.length > 0) {
        pool = topTier;
      }
    }
  }

  pool.sort((a, b) => a.price - b.price);
  return {
    best: pool[0] || null,
    alternatives: pool.slice(1, 3),
  };
}

/**
 * Build a lazy Unicode -> Shift_JIS byte-array lookup map using TextDecoder('shift_jis').
 */
let sjisReverseMap = null;

function getSjisReverseMap() {
  if (sjisReverseMap) return sjisReverseMap;
  const map = new Map();
  const decoder = new TextDecoder('shift_jis', { fatal: false });

  // Single-byte ASCII (0x00..0x7F) and half-width katakana (0xA1..0xDF)
  for (let b = 0; b <= 0x7f; b += 1) {
    const ch = decoder.decode(new Uint8Array([b]));
    if (ch && ch !== '\ufffd' && !map.has(ch)) map.set(ch, [b]);
  }
  for (let b = 0xa1; b <= 0xdf; b += 1) {
    const ch = decoder.decode(new Uint8Array([b]));
    if (ch && ch !== '\ufffd' && !map.has(ch)) map.set(ch, [b]);
  }

  // Two-byte Shift_JIS characters
  const leadRanges = [
    [0x81, 0x9f],
    [0xe0, 0xfc],
  ];
  const trailRanges = [
    [0x40, 0x7e],
    [0x80, 0xfc],
  ];
  const pair = new Uint8Array(2);
  for (const [lStart, lEnd] of leadRanges) {
    for (let lead = lStart; lead <= lEnd; lead += 1) {
      pair[0] = lead;
      for (const [tStart, tEnd] of trailRanges) {
        for (let trail = tStart; trail <= tEnd; trail += 1) {
          pair[1] = trail;
          const ch = decoder.decode(pair);
          if (ch && ch !== '\ufffd' && !map.has(ch)) {
            map.set(ch, [lead, trail]);
          }
        }
      }
    }
  }

  sjisReverseMap = map;
  return map;
}

/**
 * Percent-encode a string in Shift_JIS for Kakaku.com search URLs.
 */
export function encodeShiftJisPercent(str) {
  if (!str) return '';
  const map = getSjisReverseMap();
  const out = [];

  for (const ch of String(str)) {
    if (/^[A-Za-z0-9\-_.~]$/.test(ch)) {
      out.push(ch);
      continue;
    }
    if (ch === ' ') {
      out.push('%20');
      continue;
    }
    const bytes = map.get(ch);
    if (bytes) {
      for (const b of bytes) {
        out.push(`%${b.toString(16).toUpperCase().padStart(2, '0')}`);
      }
    } else {
      out.push(encodeURIComponent(ch));
    }
  }
  return out.join('');
}

/**
 * Extract candidates from JSON-LD objects (ItemList, Product, Offer).
 */
export function extractCandidatesFromJsonLd(jsonLdList, baseUrl) {
  const candidates = [];

  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }

    if (node['@type'] === 'ItemList' && Array.isArray(node.itemListElement)) {
      for (const el of node.itemListElement) {
        visit(el?.item || el);
      }
    }

    if (node['@type'] === 'Product' || node.offers) {
      const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
      for (const offer of offers) {
        if (!offer) continue;
        const price = parseYenPrice(offer.price ?? offer.lowPrice);
        const url = sanitizeUrl(offer.url || node.url, baseUrl);
        if (price && url) {
          candidates.push({
            price,
            title: node.name || '',
            shopName: offer.seller?.name || '',
            url,
          });
        }
      }
    }

    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') {
        visit(value);
      }
    }
  }

  for (const block of jsonLdList) {
    visit(block);
  }
  return candidates;
}
