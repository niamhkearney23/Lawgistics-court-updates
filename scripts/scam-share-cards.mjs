/**
 * Draws the picture that appears when a link to the scam first aid page is shared, one per language.
 *
 *   node scripts/scam-share-cards.mjs          redraws the cards whose words have changed
 *   node scripts/scam-share-cards.mjs --all    redraws every card
 *
 * Run it whenever the page's label, headline, call button or the name under the number changes. The server will
 * not use a card whose words differ from the page's current text, and a test fails until the cards are redrawn.
 *
 * A picture is part of what a lawyer signs off. A redrawn picture gives its language a new text version, so that
 * page comes down until it is signed off again. For that reason a card whose words have not changed is left alone.
 *
 * It needs Playwright with Chromium on the machine that runs it (`npm install --no-save playwright`, then
 * `npx playwright install chromium`). The site itself does not need either.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)('playwright');
const { LANGS, HTML_LANG, CARD_DIR, cardText } = await import('../src/scamhelp.js');

const font = (file) => `data:font/woff2;base64,${fs.readFileSync(path.join(root, 'public/fonts', file)).toString('base64')}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 1200 by 630. The headline and the number sit in the middle, which is all a square thumbnail keeps. */
function card(lang) {
  const t = cardText(lang);
  const [first, ...rest] = t.title.split('? ');
  const lines = rest.length ? [`${first}?`, rest.join('? ')] : [t.title];
  return `<!doctype html><html lang="${HTML_LANG[lang]}"><meta charset="utf-8"><style>
@font-face { font-family: 'Libre Caslon Display'; src: url('${font('LibreCaslonDisplay.woff2')}') format('woff2'); font-weight: 400; }
@font-face { font-family: 'Hanken Grotesk'; src: url('${font('HankenGrotesk.woff2')}') format('woff2'); font-weight: 100 900; }
:root { --chalk: #f4f3ef; --ink: #121212; --display: 'Libre Caslon Display', Georgia, serif; --sans: 'Hanken Grotesk', Helvetica, sans-serif; }
* { box-sizing: border-box; margin: 0; }
html, body { width: 1200px; height: 630px; }
body { display: grid; grid-template-columns: 336px 1fr; padding: 60px 64px 56px; background: var(--ink); color: var(--chalk); font-family: var(--sans); -webkit-font-smoothing: antialiased; }
.side { display: flex; flex-direction: column; justify-content: space-between; }
.label { display: flex; align-items: center; font-size: 19px; font-weight: 650; letter-spacing: .16em; text-transform: uppercase; line-height: 1.3; }
.sq { flex: none; width: 13px; height: 13px; margin-right: 13px; background: var(--chalk); }
.mark { display: flex; align-items: baseline; }
.mark__name { font-family: var(--display); font-size: 46px; line-height: .9; letter-spacing: -.025em; }
.mark__sq { width: 7px; height: 7px; margin-left: 2px; background: var(--chalk); }
.mark__country { margin-left: 11px; font-size: 11px; font-weight: 650; letter-spacing: .3em; text-transform: uppercase; }
.main { display: flex; flex-direction: column; justify-content: space-between; min-width: 0; }
h1 { align-self: flex-start; margin-top: -10px; font-family: var(--display); font-weight: 400; font-size: 96px; line-height: .95; letter-spacing: -.028em; white-space: nowrap; }
.call { display: grid; padding: 26px 36px 28px; background: var(--chalk); color: var(--ink); }
.call__verb { font-size: 19px; font-weight: 650; letter-spacing: .16em; text-transform: uppercase; }
.call__num { margin-left: -.04em; font-weight: 750; font-size: 188px; line-height: .86; letter-spacing: -.045em; font-variant-numeric: lining-nums tabular-nums; }
.call__who { margin-top: 16px; padding-top: 15px; border-top: 1px solid rgba(18, 18, 18, .35); font-size: 25px; font-weight: 550; line-height: 1.25; }
</style>
<body>
  <div class="side">
    <p class="label"><span class="sq"></span>${esc(t.label)}</p>
    <p class="mark"><span class="mark__name">Lawgistics</span><span class="mark__sq"></span><span class="mark__country">Malaysia</span></p>
  </div>
  <div class="main">
    <h1 id="h">${lines.map(esc).join('<br>')}</h1>
    <div class="call"><span class="call__verb">${esc(t.verb)}</span><span class="call__num">${esc(t.number)}</span><span class="call__who">${esc(t.who)}</span></div>
  </div>
</body></html>`;
}

fs.mkdirSync(CARD_DIR, { recursive: true });
const all = process.argv.includes('--all');
let before = {};
try {
  before = JSON.parse(fs.readFileSync(path.join(CARD_DIR, 'text.json'), 'utf8'));
} catch {
  before = {}; // no cards drawn yet
}
const kept = (lang) => !all && JSON.stringify(before[lang]) === JSON.stringify(cardText(lang)) && fs.existsSync(path.join(CARD_DIR, `${lang}.png`));
const browser = await chromium.launch();
const drawn = {};
for (const lang of LANGS) {
  drawn[lang] = cardText(lang);
  if (kept(lang)) {
    console.log(`${lang}: words unchanged, picture kept`);
    continue;
  }
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(card(lang), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  // A long headline is set smaller until it fits inside the middle of the card.
  const fit = await page.evaluate(() => {
    const h = document.getElementById('h');
    let px = 96;
    while (px > 48 && h.getBoundingClientRect().right > 912) {
      px -= 2;
      h.style.fontSize = `${px}px`;
    }
    return { px, fonts: [...document.fonts].filter((f) => f.status === 'loaded').length };
  });
  if (fit.fonts < 2) throw new Error('The fonts did not load, so the card was not drawn.');
  const file = path.join(CARD_DIR, `${lang}.png`);
  await page.screenshot({ path: file, type: 'png' });
  await page.close();
  console.log(`${lang}: ${path.relative(root, file)} redrawn, headline at ${fit.px}px, ${fs.statSync(file).size} bytes. This language needs a new sign-off.`);
}
await browser.close();
// The words each picture was drawn with. The server compares these with the page before it uses a card.
fs.writeFileSync(path.join(CARD_DIR, 'text.json'), `${JSON.stringify(drawn, null, 2)}\n`);
