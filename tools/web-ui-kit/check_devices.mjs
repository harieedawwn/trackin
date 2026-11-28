#!/usr/bin/env node
/* check_devices.mjs — render a page on 7 device profiles and report layout problems.
 *
 *   node check_devices.mjs <file.html|url> [--out shots] [--wait 1200] [--scroll-ok] [--click "#btn-settings"]
 *
 * Checks per device: uncaught errors from our code, fatal overlay shown, horizontal overflow,
 * vertical page scroll (app/game screens should fit one screen; pass --scroll-ok for documents),
 * interactive elements cut off by the screen edge, overlapping controls, touch targets under 40px,
 * text under 11px. The "zalo-iphone" profile uses Zalo's iOS user agent and injects the kind of
 * script Zalo injects, to prove the page ignores it.
 * Writes <out>/<device>.png, <out>/contact.png (all screenshots on one sheet) and <out>/report.json.
 * Exit code 1 when any device has a problem. Needs Playwright (Chromium); if missing it says so and exits 2.
 */
import { createRequire } from 'module';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

async function loadPlaywright() {
  try { return await import('playwright'); } catch (e) {}
  try {
    const root = execSync('npm root -g').toString().trim();
    const req = createRequire(path.join(root, 'noop.js'));
    return req('playwright');
  } catch (e) { return null; }
}

const args = process.argv.slice(2);
if (!args[0]) { console.error('usage: node check_devices.mjs <file.html|url> [--out dir] [--wait ms] [--scroll-ok] [--click selector]'); process.exit(2); }
const opt = (name, def) => { const i = args.indexOf(name); return i > -1 ? args[i + 1] : def; };
const target = /^https?:|^file:/.test(args[0]) ? args[0] : pathToFileURL(path.resolve(args[0])).href;
const outDir = path.resolve(opt('--out', 'device-shots'));
const waitMs = +opt('--wait', 1200);
const scrollOk = args.includes('--scroll-ok');
const clickSel = opt('--click', null);
fs.mkdirSync(outDir, { recursive: true });

const UA = {
  zalo: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/261002802 ZaloTheme/light ZaloLanguage/vn',
  android: 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1'
};
const DEVICES = [
  { name: 'android-phone', viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA.android },
  { name: 'zalo-iphone', viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA.zalo, zalo: true },
  { name: 'phone-landscape', viewport: { width: 740, height: 360 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA.android },
  { name: 'tablet-portrait', viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA.ipad },
  { name: 'tablet-landscape', viewport: { width: 1024, height: 768 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA.ipad },
  { name: 'laptop', viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
  { name: 'desktop', viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }
];

function inspect({ scrollOk, touch }) {
  const W = innerWidth, H = innerHeight, issues = [];
  const se = document.scrollingElement || document.documentElement;
  if (se.scrollWidth > W + 1) issues.push(`horizontal overflow: content ${se.scrollWidth}px wide on ${W}px screen`);
  if (!scrollOk && se.scrollHeight > H + 1) issues.push(`page scrolls vertically: ${se.scrollHeight}px on ${H}px screen`);
  const visible = el => {
    if (el.closest('[hidden],[aria-hidden="true"]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false;
    const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  };
  const ctrls = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], .vbtn, .vstick')].filter(visible)
    .filter(el => !el.closest('.switch') || el.tagName === 'INPUT');
  // keep only controls that are actually on top at their centre; a control hidden under a modal (sheet, dialog, overlay) is intended
  const MODAL = '[role=dialog],[role=alertdialog],.sheet,.overlay,.scrim,dialog';
  const onTop = el => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) return true;            // off-screen (scrolling page): nothing to hit-test
    const hit = document.elementFromPoint(cx, cy);
    if (!hit || el === hit || el.contains(hit) || hit.contains(el)) return true;
    if (hit.closest(MODAL) && !el.closest(MODAL)) return false;           // covered by an open modal: fine, skip
    if (getComputedStyle(hit).pointerEvents === 'none') return true;
    issues.push(`control covered by another element: ${label(el)} under ${hit.tagName.toLowerCase()}${hit.id ? '#' + hit.id : ''}`);
    return false;
  };
  const label = el => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : '')) + (el.textContent.trim() ? ` "${el.textContent.trim().slice(0, 20)}"` : '');
  for (const el of ctrls) {
    const r = el.getBoundingClientRect();
    if (r.left < -1 || r.right > W + 1 || (!scrollOk && (r.top < -1 || r.bottom > H + 1))) issues.push(`cut off by screen edge: ${label(el)} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]`);
    const small = el.matches('input[type=range]') ? r.height < 32 : el.matches('input[type=checkbox]') ? Math.min(r.width, r.height) < 24 : Math.min(r.width, r.height) < 40;
    if (touch && small) issues.push(`touch target too small: ${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const top = ctrls.filter(onTop);
  for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
    const a = top[i], b = top[j];
    if (a.contains(b) || b.contains(a)) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const ix = Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left));
    const iy = Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top));
    const area = ix * iy, minA = Math.min(ra.width * ra.height, rb.width * rb.height);
    if (area > 0.2 * minA) issues.push(`controls overlap: ${label(a)} and ${label(b)}`);
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const n = walker.currentNode, el = n.parentElement;
    if (!n.textContent.trim() || !el || seen.has(el) || !visible(el)) continue;
    seen.add(el);
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 11) issues.push(`text too small (${fs}px): "${n.textContent.trim().slice(0, 24)}"`);
  }
  if (document.querySelector('[role=alertdialog]')) issues.push('fatal error overlay is showing');
  // ui-kit placeholder theme shipped unchanged = template look
  const rs = getComputedStyle(document.documentElement);
  if (rs.getPropertyValue('--accent').trim().toLowerCase() === '#f0a63a' && rs.getPropertyValue('--bg').trim().toLowerCase() === '#12151a')
    issues.push('default ui-kit theme not re-themed: give the project its own palette and fonts');
  return issues;
}

/* Vietnamese glyph coverage: for each font family used on Vietnamese text, compare widths with two different
   fallbacks; equal widths mean the font itself draws the glyphs. */
function fontCheck() {
  const VI = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i, out = [], fams = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const el = w.currentNode.parentElement; if (el && VI.test(w.currentNode.textContent)) fams.add(getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/["']/g, '')); }
  const generic = /^(serif|sans-serif|monospace|system-ui|cursive|fantasy|ui-\w+|-apple-system)$/i;
  const c = document.createElement('canvas').getContext('2d'), sample = 'Tiếng Việt ệặỗữờĩ';
  for (const f of fams) {
    if (generic.test(f)) continue;
    const loaded = [...document.fonts].some(ff => ff.family.replace(/["']/g, '') === f && ff.status === 'loaded');
    if (!loaded) { out.push(`font "${f}" did not load here (CDN blocked or missing @font-face): self-host it with @fontsource so it also works offline and in Zalo`); continue; }
    c.font = `40px "${f}", monospace`; const a = c.measureText(sample).width;
    c.font = `40px "${f}", serif`; const b = c.measureText(sample).width;
    if (Math.abs(a - b) > 0.5) out.push(`font "${f}" lacks Vietnamese glyphs: pick a font from the skill's Vietnamese list`);
  }
  return out;
}

const pw = await loadPlaywright();
if (!pw) { console.log('SKIPPED: Playwright not available. Install with: npm i -g playwright && npx playwright install chromium'); process.exit(2); }
let browser;
for (const o of [{}, { channel: 'chrome' }, { executablePath: '/usr/bin/google-chrome' }]) {
  try { browser = await pw.chromium.launch({ ...o, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }); break; } catch (e) {}
}
if (!browser) { console.log('SKIPPED: no Chromium could start. Run: npx playwright install chromium'); process.exit(2); }

const report = {};
for (const dev of DEVICES) {
  const { name, zalo, ...ctxOpts } = dev;
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  let issues = [];
  try {
    await page.goto(target, { waitUntil: 'load', timeout: 30000 });
    if (zalo) {
      // what Zalo does: call its bridge from injected global code, plus a bridge we do not stub
      await page.addScriptTag({ content: 'zaloJSV2.zalo_h5_event_handler(1, "onShow", "{}");' }).catch(() => {});
      await page.addScriptTag({ content: 'ZaloJavaScriptInterface.postMessage("x");' }).catch(() => {});
    }
    await page.waitForTimeout(waitMs);
    if (clickSel) { await page.click(clickSel).catch(e => issues.push('could not click ' + clickSel)); await page.waitForTimeout(400); }
    issues = issues.concat(await page.evaluate(inspect, { scrollOk, touch: !!ctxOpts.hasTouch }));
    await page.evaluate(() => document.fonts.ready);
    if (name === 'android-phone') issues = issues.concat(await page.evaluate(fontCheck));
    const ours = await page.evaluate(errs => errs.filter(m => !(window.Boot && window.Boot.isForeign(m)) && !/fonts\.(googleapis|gstatic)|net::ERR_|Failed to load resource/.test(m)), errors);
    ours.forEach(m => issues.push('error: ' + m));
  } catch (e) { issues.push('page failed: ' + e.message); }
  await page.screenshot({ path: path.join(outDir, name + '.png') }).catch(() => {});
  report[name] = { size: `${ctxOpts.viewport.width}x${ctxOpts.viewport.height}`, issues: [...new Set(issues)] };
  await ctx.close();
}

// contact sheet: all screenshots on one image
const sheet = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
const cells = DEVICES.map(d => {
  const src = 'data:image/png;base64,' + fs.readFileSync(path.join(outDir, d.name + '.png')).toString('base64');
  const bad = report[d.name].issues.length;
  return `<figure><img src="${src}"><figcaption style="color:${bad ? '#ff7b6b' : '#7ddc9f'}">${d.name} ${report[d.name].size} — ${bad ? bad + ' issue(s)' : 'OK'}</figcaption></figure>`;
}).join('');
await sheet.setContent(`<body style="margin:0;background:#0b0d10;font:14px system-ui;color:#ddd"><div style="display:flex;flex-wrap:wrap;gap:16px;padding:16px;align-items:flex-start">${cells}</div>
<style>figure{margin:0}img{display:block;height:300px;width:auto;border:1px solid #333;border-radius:6px}figcaption{margin-top:4px}</style></body>`);
await sheet.screenshot({ path: path.join(outDir, 'contact.png'), fullPage: true });
await browser.close();

fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
let failed = 0;
for (const [name, r] of Object.entries(report)) {
  console.log(`${r.issues.length ? 'FAIL' : 'PASS'}  ${name} ${r.size}`);
  r.issues.slice(0, 12).forEach(i => console.log('      - ' + i));
  if (r.issues.length) failed++;
}
console.log(`\n${failed ? failed + ' device(s) with problems' : 'all devices OK'} — screenshots in ${outDir} (contact.png = overview)`);
process.exit(failed ? 1 : 0);
