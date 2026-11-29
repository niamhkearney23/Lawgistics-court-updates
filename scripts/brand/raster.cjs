// Raster brand assets from the SVGs in public/img/brand: the home-screen icon and the social preview image.
// Usage: node scripts/brand/raster.cjs   (uses the preinstalled Playwright and Chromium)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..', '..');
const brand = (f) => 'file://' + path.join(root, 'public', 'img', 'brand', f);
const font = (f) => 'file://' + path.join(root, 'public', 'fonts', f);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // Pages are written to a temporary file so they can load the local SVGs and fonts.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-'));
  const show = async (html) => {
    const file = path.join(tmp, 'page.html');
    fs.writeFileSync(file, html);
    await page.goto('file://' + file, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
  };

  // Home-screen icon: the mark on white, as the App icon on the brand sheet. iOS rounds the corners itself.
  await page.setViewportSize({ width: 180, height: 180 });
  await show(`<!doctype html><body style="margin:0;width:180px;height:180px;background:#fff;display:grid;place-items:center"><img src="${brand('mark-light.svg')}" style="width:118px;height:118px"></body>`);
  await page.screenshot({ path: path.join(root, 'public', 'img', 'brand', 'apple-touch-icon.png') });

  // Social preview: chalk, the full lockup, the promise. 1200 x 630.
  await page.setViewportSize({ width: 1200, height: 630 });
  await show(`<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: H; src: url('${font('HankenGrotesk.woff2')}'); font-weight: 100 900; }
    @font-face { font-family: C; src: url('${font('LibreCaslonDisplay.woff2')}'); }
    * { box-sizing: border-box; margin: 0; }
    body { width: 1200px; height: 630px; background: #f4f3ef; color: #121212; padding: 54px 64px; display: grid; grid-template-rows: auto 1fr auto; font-family: H; }
    .top { display: flex; justify-content: space-between; font-size: 15px; font-weight: 650; letter-spacing: .16em; text-transform: uppercase; padding-bottom: 16px; border-bottom: 1.5px solid #121212; }
    .mid { align-self: center; }
    .mid img { height: 116px; display: block; }
    .bot { font-family: C; font-size: 40px; line-height: 1.1; }
  </style><p class="top"><span>Court updates, explained</span><span>Kuala Lumpur</span></p>
  <div class="mid"><img src="${brand('lockup-light.svg')}" alt=""></div>
  <p class="bot">Malaysian court cases, explained simply.</p>`);
  await page.screenshot({ path: path.join(root, 'public', 'img', 'og-default.png') });

  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('raster brand assets written');
})();
