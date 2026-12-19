(() => {
  const HOST_ID = 'ajpc-host';
  let currentAsin = null;
  let currentProduct = null;
  let shadowRoot = null;
  let observer = null;
  let debounceTimer = null;
  let isFetching = false;

  const SITE_META = {
    yahoo: { color: '#ff0033', short: 'Y!' },
    rakuten: { color: '#bf0000', short: 'R' },
    kakaku: { color: '#0055aa', short: '価' },
  };

  const I18N = {
    en: {
      cardTitle: 'Price Compare',
      queryBtn: 'Query',
      refreshBtn: 'Refresh',
      searching: 'Searching...',
      searchBtn: 'Search',
      queryPlaceholder: 'Enter search keywords...',
      matchProduct: 'Product',
      matchModel: 'Model',
      matchCustom: 'Custom',
      sites: {
        yahoo: 'Yahoo! Shopping',
        rakuten: 'Rakuten',
        kakaku: 'Kakaku.com',
      },
      cheaperSuffix: 'cheaper',
      sameAsAmazon: 'Same as Amazon',
      viewSearch: 'View search →',
      openSearchResults: 'Open search results',
      noEnabledStores: 'No enabled stores (check extension settings)',
      fetchErrorPrefix: 'Could not fetch prices',
      commError: 'Connection error',
      footerCached: 'Cached (30m)',
      footerFresh: 'Updated just now',
      footerTip: 'Check shipping & points on store page',
    },
    ja: {
      cardTitle: '他サイト価格比較',
      queryBtn: '検索語',
      refreshBtn: '更新',
      searching: '検索中...',
      searchBtn: '再検索',
      queryPlaceholder: '検索キーワードを入力...',
      matchProduct: '商品名',
      matchModel: '型番',
      matchCustom: '手動検索',
      sites: {
        yahoo: 'Yahoo!ショッピング',
        rakuten: '楽天市場',
        kakaku: '価格.com',
      },
      cheaperSuffix: '安い',
      sameAsAmazon: 'Amazonと同額',
      viewSearch: '検索を見る →',
      openSearchResults: '検索結果ページを開く',
      noEnabledStores: '有効な比較サイトがありません（拡張機能アイコンから設定できます）',
      fetchErrorPrefix: '価格を取得できませんでした',
      commError: '通信エラー',
      footerCached: 'キャッシュ表示 (30分有効)',
      footerFresh: '最新価格を取得しました',
      footerTip: '送料・ポイント等はリンク先で確認',
    },
  };

  let activeLanguagePref = 'auto';

  function resolveLang(pref = activeLanguagePref) {
    if (pref === 'en' || pref === 'ja') return pref;
    const docLang = (
      document.documentElement?.lang ||
      navigator.language ||
      ''
    ).toLowerCase();
    return docLang.startsWith('ja') ? 'ja' : 'en';
  }

  function isProductPage() {
    const path = window.location.pathname;
    return (
      /\/(?:dp|gp\/product)\/[A-Z0-9]{10}/i.test(path) ||
      Boolean(document.getElementById('productTitle'))
    );
  }

  function extractAsin() {
    const urlMatch = window.location.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
    if (urlMatch) return urlMatch[1].toUpperCase();
    const input = document.querySelector('input[name="ASIN"]');
    return input?.value ? input.value.trim().toUpperCase() : null;
  }

  function extractAmazonPrice() {
    const selectors = [
      '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
      '#corePrice_feature_div .a-price .a-offscreen',
      '#apex_desktop .a-price .a-offscreen',
      '#priceblock_ourprice',
      '#priceblock_dealprice',
      '#priceblock_saleprice',
      '#corePriceDisplay_desktop_feature_div .a-price-whole',
      '#corePrice_feature_div .a-price-whole',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const text = (el.textContent || '').replace(/[¥￥,円\s]/g, '');
      const match = text.match(/\d+/);
      if (match) {
        const val = Number.parseInt(match[0], 10);
        if (Number.isFinite(val) && val > 0) return val;
      }
    }
    return null;
  }

  function extractBrand() {
    const byline = document.getElementById('bylineInfo');
    if (!byline) return '';
    return byline.textContent
      .replace(/^(?:ブランド|Brand)\s*[:：]\s*/i, '')
      .replace(/のストアを表示$/g, '')
      .replace(/^Visit the\s+/i, '')
      .replace(/\s+Store$/i, '')
      .trim();
  }

  function extractSpecs() {
    let jan = null;
    let modelNumber = null;

    const rows = document.querySelectorAll(
      '#productDetails_techSpec_section_1 tr, ' +
        '#productDetails_detailBullets_sections1 tr, ' +
        '#prodDetails tr'
    );

    for (const row of rows) {
      const th = (row.querySelector('th')?.textContent || '').trim();
      const td = (row.querySelector('td')?.textContent || '').trim();
      if (!th || !td) continue;

      if (!jan && /\b(JAN|EAN|GTIN|ISBN-13)\b/i.test(th)) {
        const digits = td.replace(/[^\d]/g, '');
        if (digits.length === 8 || digits.length === 13) {
          jan = digits;
        }
      }

      if (
        !modelNumber &&
        /(型番|商品モデル番号|メーカー型番|item model number|model number|part number|manufacturer part number)/i.test(
          th
        )
      ) {
        const cleaned = td.replace(/[\u200E\u200F]/g, '').trim();
        if (
          cleaned &&
          cleaned.length >= 3 &&
          cleaned.length <= 40 &&
          !/^B0[A-Z0-9]{8}$/i.test(cleaned)
        ) {
          modelNumber = cleaned;
        }
      }
    }

    if (!jan || !modelNumber) {
      const bullets = document.querySelectorAll(
        '#detailBullets_feature_div li, #detailBulletsWrapper_feature_div li'
      );
      for (const li of bullets) {
        const text = (li.textContent || '').replace(/[\u200E\u200F\s]+/g, ' ').trim();
        if (!jan && /\b(JAN|EAN|GTIN|ISBN-13)\b/i.test(text)) {
          const m = text.match(/(\d{13}|\d{8})/);
          if (m) jan = m[1];
        }
        if (
          !modelNumber &&
          /(型番|商品モデル番号|メーカー型番|item model number|model number|part number|manufacturer part number)/i.test(
            text
          )
        ) {
          const parts = text.split(/[:：]/);
          if (parts[1]) {
            const val = parts[1].trim();
            if (
              val.length >= 3 &&
              val.length <= 40 &&
              !/^B0[A-Z0-9]{8}$/i.test(val)
            ) {
              modelNumber = val;
            }
          }
        }
      }
    }

    return { jan, modelNumber };
  }

  function cleanProductTitle(rawTitle) {
    if (!rawTitle) return '';
    const stripped = rawTitle
      .replace(/【[^】]*】/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/（[^）]*）/g, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .replace(
        /(?:Amazon\.co\.jp\s*Exclusive|Amazon\s*Exclusive|Free\s*Shipping|Amazon\.co\.jp限定|Amazon限定|国内正規品|正規品|新品|送料無料|メーカー保証[^\s]*)/gi,
        ' '
      )
      .split(/\s*[:：\/／|｜—]\s*|\s+-\s+/)[0]
      .replace(/\s+/g, ' ')
      .trim();

    const tokens = stripped.split(' ').filter(Boolean);
    const kept = [];
    let len = 0;
    for (const tok of tokens) {
      if (kept.length >= 4) break;
      const nextLen = len + (kept.length > 0 ? 1 : 0) + tok.length;
      if (kept.length > 0 && nextLen > 35) break;
      kept.push(tok);
      len = nextLen;
    }
    return kept.join(' ').trim() || rawTitle.slice(0, 35).trim();
  }

  function buildShortFallback(cleanedTitle) {
    const tokens = cleanedTitle.split(' ').filter(Boolean);
    const kept = [];
    let len = 0;
    for (const tok of tokens) {
      if (kept.length >= 2) break;
      const nextLen = len + (kept.length > 0 ? 1 : 0) + tok.length;
      if (kept.length > 0 && nextLen > 22) break;
      kept.push(tok);
      len = nextLen;
    }
    return kept.join(' ').trim();
  }

  function extractProductInfo() {
    const titleEl = document.getElementById('productTitle');
    const rawTitle = titleEl ? titleEl.textContent.trim() : '';
    if (!rawTitle) return null;

    const asin = extractAsin();
    const amazonPrice = extractAmazonPrice();
    const brand = extractBrand();
    const { jan, modelNumber } = extractSpecs();
    const cleanedTitle = cleanProductTitle(rawTitle);

    let matchTypeKey = 'matchProduct';
    let query = cleanedTitle;
    let fallbackQuery = buildShortFallback(cleanedTitle);

    if (modelNumber && modelNumber.length >= 4) {
      const modelQuery =
        brand && !modelNumber.toLowerCase().includes(brand.toLowerCase())
          ? `${brand} ${modelNumber}`
          : modelNumber;
      query = modelQuery;
      fallbackQuery = cleanedTitle;
      matchTypeKey = jan ? 'JAN' : 'matchModel';
    } else if (jan) {
      matchTypeKey = 'JAN';
    }

    return {
      asin,
      rawTitle,
      query: query || rawTitle.slice(0, 35).trim(),
      fallbackQuery: fallbackQuery || cleanedTitle,
      jan,
      modelNumber,
      matchTypeKey,
      amazonPrice,
    };
  }

  function findMountTarget() {
    const candidates = [
      '#corePriceDisplay_desktop_feature_div',
      '#corePrice_feature_div',
      '#unifiedPrice_feature_div',
      '#apex_desktop',
      '#title_feature_div',
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (el && el.parentElement) return el;
    }
    return null;
  }

  function ensureCardMounted() {
    let host = document.getElementById(HOST_ID);
    if (host && host.isConnected && shadowRoot) {
      return shadowRoot;
    }

    const anchor = findMountTarget();
    if (!anchor) return null;

    host = document.createElement('div');
    host.id = HOST_ID;
    host.style.margin = '10px 0 12px 0';
    host.style.display = 'block';

    shadowRoot = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = getCardStyles();
    shadowRoot.appendChild(style);

    const card = document.createElement('div');
    card.className = 'ajpc-card';
    card.id = 'ajpc-card';
    shadowRoot.appendChild(card);

    anchor.insertAdjacentElement('afterend', host);
    return shadowRoot;
  }

  function getCardStyles() {
    return `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Hiragino Sans", Meiryo, sans-serif;
        color: #111827;
      }
      .ajpc-card {
        border: 1px solid #e5e7eb;
        border-radius: 10px;
        background: #ffffff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
        padding: 12px 14px;
        font-size: 13px;
        line-height: 1.45;
      }
      .ajpc-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 8px;
      }
      .ajpc-title-wrap {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .ajpc-title {
        font-weight: 700;
        font-size: 13px;
        color: #111827;
      }
      .ajpc-pill {
        font-size: 10px;
        font-weight: 600;
        padding: 2px 6px;
        border-radius: 999px;
        background: #eff6ff;
        color: #1d4ed8;
        border: 1px solid #bfdbfe;
        white-space: nowrap;
      }
      .ajpc-actions {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .ajpc-btn {
        appearance: none;
        border: 1px solid #d1d5db;
        background: #f9fafb;
        color: #374151;
        border-radius: 6px;
        padding: 3px 8px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.15s ease;
      }
      .ajpc-btn:hover {
        background: #f3f4f6;
      }
      .ajpc-btn:disabled {
        opacity: 0.55;
        cursor: default;
      }
      .ajpc-query-bar {
        display: none;
        gap: 6px;
        margin-bottom: 10px;
      }
      .ajpc-query-bar.open {
        display: flex;
      }
      .ajpc-query-input {
        flex: 1;
        min-width: 0;
        border: 1px solid #d1d5db;
        border-radius: 6px;
        padding: 5px 8px;
        font-size: 12px;
        color: #111827;
      }
      .ajpc-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .ajpc-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 7px 9px;
        border-radius: 8px;
        background: #f9fafb;
        border: 1px solid #f3f4f6;
        text-decoration: none;
        color: inherit;
        transition: border-color 0.15s ease, background 0.15s ease;
      }
      .ajpc-row:hover {
        border-color: #cbd5e1;
        background: #f3f4f6;
      }
      .ajpc-row-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
      }
      .ajpc-badge {
        width: 22px;
        height: 22px;
        border-radius: 6px;
        color: #ffffff;
        font-weight: 700;
        font-size: 11px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .ajpc-site-info {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .ajpc-site-name {
        font-weight: 600;
        font-size: 12px;
        color: #111827;
      }
      .ajpc-sub {
        font-size: 11px;
        color: #6b7280;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ajpc-row-right {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        flex-shrink: 0;
      }
      .ajpc-price {
        font-weight: 700;
        font-size: 14px;
        color: #111827;
      }
      .ajpc-price-cheaper {
        color: #059669;
      }
      .ajpc-diff {
        font-size: 11px;
        font-weight: 600;
      }
      .ajpc-diff-cheaper {
        color: #059669;
      }
      .ajpc-diff-higher {
        color: #6b7280;
      }
      .ajpc-fallback-link {
        font-size: 12px;
        font-weight: 600;
        color: #2563eb;
      }
      .ajpc-skeleton {
        height: 36px;
        border-radius: 8px;
        background: linear-gradient(90deg, #f3f4f6 25%, #e5e7eb 50%, #f3f4f6 75%);
        background-size: 200% 100%;
        animation: ajpc-shimmer 1.2s infinite;
      }
      @keyframes ajpc-shimmer {
        0% { background-position: 200% 0; }
        100% { background-position: -200% 0; }
      }
      .ajpc-footer {
        margin-top: 8px;
        font-size: 11px;
        color: #6b7280;
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
    `;
  }

  function formatYen(amount) {
    return `¥${Number(amount).toLocaleString('ja-JP')}`;
  }

  function isSafeHttpUrl(url) {
    if (!url || typeof url !== 'string') return false;
    return url.startsWith('https://') || url.startsWith('http://');
  }

  function renderCard({
    product,
    loading,
    results,
    error,
    cached,
    queryOpen = false,
    language = activeLanguagePref,
  }) {
    const root = ensureCardMounted();
    if (!root) return;

    const card = root.getElementById('ajpc-card');
    if (!card) return;
    card.replaceChildren();

    const lang = resolveLang(language);
    const t = I18N[lang];

    // Header
    const header = document.createElement('div');
    header.className = 'ajpc-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'ajpc-title-wrap';

    const title = document.createElement('span');
    title.className = 'ajpc-title';
    title.textContent = t.cardTitle;

    const pill = document.createElement('span');
    pill.className = 'ajpc-pill';
    const matchLabel =
      product.matchTypeKey === 'JAN'
        ? `JAN: ${product.jan}`
        : `${t[product.matchTypeKey] || t.matchProduct}: ${product.query.slice(0, 18)}`;
    pill.textContent = matchLabel;

    titleWrap.append(title, pill);

    const actions = document.createElement('div');
    actions.className = 'ajpc-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'ajpc-btn';
    editBtn.textContent = t.queryBtn;

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'ajpc-btn';
    refreshBtn.textContent = loading ? t.searching : t.refreshBtn;
    refreshBtn.disabled = loading;

    actions.append(editBtn, refreshBtn);
    header.append(titleWrap, actions);
    card.appendChild(header);

    // Collapsible query editor
    const queryBar = document.createElement('form');
    queryBar.className = queryOpen ? 'ajpc-query-bar open' : 'ajpc-query-bar';

    const queryInput = document.createElement('input');
    queryInput.type = 'text';
    queryInput.className = 'ajpc-query-input';
    queryInput.value = product.query;
    queryInput.placeholder = t.queryPlaceholder;

    const applyBtn = document.createElement('button');
    applyBtn.type = 'submit';
    applyBtn.className = 'ajpc-btn';
    applyBtn.textContent = t.searchBtn;

    queryBar.append(queryInput, applyBtn);
    card.appendChild(queryBar);

    editBtn.addEventListener('click', () => {
      queryBar.classList.toggle('open');
      if (queryBar.classList.contains('open')) {
        queryInput.focus();
      }
    });

    queryBar.addEventListener('submit', (e) => {
      e.preventDefault();
      const nextQuery = queryInput.value.trim();
      if (!nextQuery) return;
      currentProduct = {
        ...currentProduct,
        query: nextQuery,
        fallbackQuery: null,
        jan: null,
        matchTypeKey: 'matchCustom',
      };
      runLookup(currentProduct, { forceRefresh: true, queryOpen: true });
    });

    refreshBtn.addEventListener('click', () => {
      runLookup(currentProduct, {
        forceRefresh: true,
        queryOpen: queryBar.classList.contains('open'),
      });
    });

    // Body
    const list = document.createElement('div');
    list.className = 'ajpc-list';

    if (loading) {
      for (let i = 0; i < 3; i += 1) {
        const sk = document.createElement('div');
        sk.className = 'ajpc-skeleton';
        list.appendChild(sk);
      }
      card.appendChild(list);
      return;
    }

    if (error) {
      const errEl = document.createElement('div');
      errEl.className = 'ajpc-sub';
      errEl.textContent = `${t.fetchErrorPrefix}: ${error}`;
      list.appendChild(errEl);
      card.appendChild(list);
      return;
    }

    if (!results || results.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'ajpc-sub';
      emptyEl.textContent = t.noEnabledStores;
      list.appendChild(emptyEl);
      card.appendChild(list);
      return;
    }

    for (const item of results) {
      const linkUrl = isSafeHttpUrl(item.url)
        ? item.url
        : isSafeHttpUrl(item.searchUrl)
          ? item.searchUrl
          : '#';

      const row = document.createElement('a');
      row.className = 'ajpc-row';
      row.href = linkUrl;
      row.target = '_blank';
      row.rel = 'noopener noreferrer';

      const left = document.createElement('div');
      left.className = 'ajpc-row-left';

      const meta = SITE_META[item.site] || { color: '#4b5563', short: '?' };
      const badge = document.createElement('span');
      badge.className = 'ajpc-badge';
      badge.style.backgroundColor = meta.color;
      badge.textContent = meta.short;

      const info = document.createElement('div');
      info.className = 'ajpc-site-info';

      const siteName = document.createElement('span');
      siteName.className = 'ajpc-site-name';
      siteName.textContent = t.sites[item.site] || item.siteName;

      const sub = document.createElement('span');
      sub.className = 'ajpc-sub';
      if (item.status === 'ok') {
        const subParts = [item.shopName, item.extra, item.title].filter(Boolean);
        sub.textContent = subParts.join(' · ') || t.openSearchResults;
      } else {
        sub.textContent = t.openSearchResults;
      }

      info.append(siteName, sub);
      left.append(badge, info);

      const right = document.createElement('div');
      right.className = 'ajpc-row-right';

      if (item.status === 'ok' && typeof item.price === 'number') {
        const priceEl = document.createElement('span');
        const isCheaper =
          typeof product.amazonPrice === 'number' && item.price < product.amazonPrice;
        priceEl.className = isCheaper ? 'ajpc-price ajpc-price-cheaper' : 'ajpc-price';
        priceEl.textContent = formatYen(item.price);
        right.appendChild(priceEl);

        if (typeof product.amazonPrice === 'number') {
          const diff = item.price - product.amazonPrice;
          const diffEl = document.createElement('span');
          if (diff < 0) {
            diffEl.className = 'ajpc-diff ajpc-diff-cheaper';
            diffEl.textContent = `${formatYen(Math.abs(diff))} ${t.cheaperSuffix}`;
          } else if (diff > 0) {
            diffEl.className = 'ajpc-diff ajpc-diff-higher';
            diffEl.textContent = `+${formatYen(diff)}`;
          } else {
            diffEl.className = 'ajpc-diff ajpc-diff-higher';
            diffEl.textContent = t.sameAsAmazon;
          }
          right.appendChild(diffEl);
        }
      } else {
        const fallback = document.createElement('span');
        fallback.className = 'ajpc-fallback-link';
        fallback.textContent = t.viewSearch;
        right.appendChild(fallback);
      }

      row.append(left, right);
      list.appendChild(row);
    }

    card.appendChild(list);

    const footer = document.createElement('div');
    footer.className = 'ajpc-footer';
    const note = document.createElement('span');
    note.textContent = cached ? t.footerCached : t.footerFresh;
    const tip = document.createElement('span');
    tip.textContent = t.footerTip;
    footer.append(note, tip);
    card.appendChild(footer);
  }

  async function runLookup(product, { forceRefresh = false, queryOpen = false } = {}) {
    if (!product || isFetching) return;
    isFetching = true;

    requestAnimationFrame(() => {
      renderCard({ product, loading: true, queryOpen });
    });

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'FETCH_PRICES',
        query: product.query,
        fallbackQuery: product.fallbackQuery,
        jan: product.jan,
        amazonPrice: product.amazonPrice,
        forceRefresh,
      });

      if (response?.language) {
        activeLanguagePref = response.language;
      }

      requestAnimationFrame(() => {
        if (!response || !response.ok) {
          renderCard({
            product,
            loading: false,
            error: response?.error || I18N[resolveLang()].commError,
            queryOpen,
          });
          return;
        }
        renderCard({
          product,
          loading: false,
          results: response.results,
          cached: response.cached,
          queryOpen,
          language: response.language,
        });
      });
    } catch (err) {
      requestAnimationFrame(() => {
        renderCard({
          product,
          loading: false,
          error: err?.message || I18N[resolveLang()].commError,
          queryOpen,
        });
      });
    } finally {
      isFetching = false;
    }
  }

  function handlePageCheck() {
    if (!isProductPage()) return;
    const asin = extractAsin();
    if (asin && asin === currentAsin && document.getElementById(HOST_ID)) {
      return;
    }

    const product = extractProductInfo();
    if (!product) return;

    currentAsin = asin || product.rawTitle;
    currentProduct = product;
    runLookup(product);
  }

  function startObserver() {
    if (observer) return;
    const target = document.getElementById('dp-container') || document.body;
    if (!target) return;

    observer = new MutationObserver(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        handlePageCheck();
      }, 400);
    });

    observer.observe(target, { childList: true, subtree: true });
  }

  handlePageCheck();
  startObserver();
})();
