# Amazon JP Price Compare (Chrome Extension)

Compare prices on **Amazon.co.jp** product pages with **Yahoo!ショッピング**, **楽天市場**, and **価格.com** in real time.

## Features
- **Zero-setup live comparison**: Automatically extracts the product's JAN code, model number, or cleaned title on `amazon.co.jp` and shows an inline Shadow DOM price comparison card right below the Amazon price.
- **Price difference indicator**: Highlights cheaper offers in green with the yen difference vs. Amazon.
- **Inline query editor**: Click **検索語** on the card to refine the search keyword on the fly.
- **Optional official API mode**: Add a free Yahoo! Shopping Client ID or Rakuten Application ID in the extension popup for even higher accuracy and point/shipping details.

## Install (Load Unpacked in Chrome)
1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder:
   `/home/francis/.gemini/antigravity/scratch/amazon-jp-price-compare`
4. Visit any product page on `https://www.amazon.co.jp/`.

## CI/CD Auto-Publish to Chrome Web Store
Pushing a version tag (e.g. `git tag v1.0.10 && git push origin v1.0.10`) triggers `.github/workflows/publish-cws.yml` to package and submit the extension to the Chrome Web Store automatically. See `CHROMEWEBSTORE.md` for the one-time Google OAuth secret setup.
