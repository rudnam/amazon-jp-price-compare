# Chrome Web Store Listing — Amazon JP Price Compare

> Last Updated: 2026-12-19

## Store Listing

**Extension Name**
Amazon JP Price Compare

**Short Description**
Compare Amazon.co.jp product prices with Yahoo! Shopping, Rakuten, and Kakaku.com right on the product page.

**Detailed Description**
See prices from Yahoo! Shopping, Rakuten, and Kakaku.com automatically while you browse Amazon.co.jp.

Key features:
Automatic price comparison right below the Amazon price so you can spot lower prices at a glance
Shows how much you save compared to Amazon with direct links to each store's listing
Matches products by JAN code, model number, or product title, including pack and set quantities
Supports both English and Japanese Amazon.co.jp pages, with an Auto / English / Japanese language setting in the popup
Optional support for your own free Yahoo! Shopping Client ID or Rakuten Application ID for even more accurate matching

How to use:
1. Install the extension and open any product page on Amazon.co.jp
2. View Yahoo! Shopping, Rakuten, and Kakaku.com prices directly below the Amazon price
3. Click any store row to open that listing in a new tab, or click the extension icon to toggle stores and language

Privacy:
Your settings and temporary price cache stay locally on your device. The extension never collects personal data, browsing history, or analytics.

Support:
https://github.com/rudnam/amazon-jp-price-compare/issues

**Category**
Shopping

**Single Purpose**
Displays live price comparisons from Yahoo! Shopping, Rakuten, and Kakaku.com on Amazon.co.jp product pages.

**Primary Language**
English (also localized in Japanese)

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon | 128×128 PNG | ✅ Ready | `icons/icon-128.png` |
| Screenshot 1 | 1280×800 or 640×400 | ⬜ Capture before submit | — |

### Screenshot Notes
Take a 1280×800 screenshot of an Amazon.co.jp product page showing the "Other Stores" price comparison card below the Amazon price.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `storage` | permissions | Stores user preferences (enabled comparison stores, language choice, accessory filter, optional user-entered API keys) and a 30-minute local price cache on the user's device. |
| `https://www.amazon.co.jp/*` | content_scripts | Reads the current product's title, price, model number, and JAN code on Amazon.co.jp product pages and displays the inline price comparison card. |
| `https://*.shopping.yahoo.co.jp/*` | host_permissions | Fetches public Yahoo! Shopping search results so the extension can display the matching product price and link. |
| `https://shopping.yahooapis.jp/*` | host_permissions | Calls the official Yahoo! Shopping Web API when the user optionally provides their own Client ID in settings. |
| `https://*.rakuten.co.jp/*` | host_permissions | Fetches public Rakuten search results (and calls the official Rakuten Ichiba API if the user provides an Application ID) to display matching prices and links. |
| `https://*.kakaku.com/*` | host_permissions | Fetches public Kakaku.com search results (including `search.kakaku.com` redirects) to display matching lowest prices and catalog links. |

## Privacy & Data Use

### Data Collection
**Does the extension collect user data?** No (only product search queries/identifiers are sent directly from the user's browser to the selected shopping sites to retrieve public prices; no personal data is collected or transmitted to the developer).

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL**
https://github.com/rudnam/amazon-jp-price-compare/blob/main/PRIVACY.md

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Support URL**
https://github.com/rudnam/amazon-jp-price-compare/issues

**Homepage URL**
https://github.com/rudnam/amazon-jp-price-compare

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.0.9 | 2026-12-19 | Added CI/CD auto-publish workflow and hardened 9-category product matching. | Ready |
| 1.0.7 | 2026-12-19 | Initial Chrome Web Store submission package; includes English/Japanese UI, pack-size matching, and Kakaku color-suffix fix. | Ready |

## CI/CD Auto-Publish Setup (GitHub Actions)

The workflow [`.github/workflows/publish-cws.yml`](.github/workflows/publish-cws.yml) automatically builds the extension ZIP, uploads it to the Chrome Web Store, and submits it for review whenever you push a `v*` tag (or trigger **Run workflow** manually).

### Required GitHub Secrets (`Settings → Secrets and variables → Actions`)
- `CWS_EXTENSION_ID` — already set to `ojebfnpkpjgmgibilmghkoclaccahjba`
- `CWS_CLIENT_ID` — Google Cloud OAuth 2.0 Client ID
- `CWS_CLIENT_SECRET` — Google Cloud OAuth 2.0 Client Secret
- `CWS_REFRESH_TOKEN` — Google Cloud OAuth 2.0 Refresh Token with `https://www.googleapis.com/auth/chromewebstore` scope

### One-Time Google Cloud Setup
1. In [Google Cloud Console](https://console.cloud.google.com/), enable **Chrome Web Store API**.
2. Create an OAuth 2.0 Client ID (Desktop or Web with `https://developers.google.com/oauthplayground` redirect URI).
3. Use [OAuth 2.0 Playground](https://developers.google.com/oauthplayground) (with your Client ID/Secret) to authorize `https://www.googleapis.com/auth/chromewebstore` and exchange for a Refresh Token.
4. Add `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, and `CWS_REFRESH_TOKEN` to your GitHub repo secrets.

### Releasing an Update
1. Bump `"version"` in `manifest.json` and commit.
2. Push a tag: `git tag v1.0.10 && git push origin v1.0.10`
