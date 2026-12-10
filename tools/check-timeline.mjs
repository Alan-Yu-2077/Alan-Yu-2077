// Non-visual checks of assets/timeline.svg in headless Chrome (no screenshots):
//   · the animation CSS parsed: every animated element has its keyframes name
//   · during the intro the cards are hidden; after it everything is fully shown and in place
//   · the live monospace labels fit the 0.62 em per character the generator budgets for
//   · the file decodes as an <img> at its full size, and the page logs no errors
// Uses the résumé site's own dependency-free Chrome driver (video/tools/cdp.mjs in DESK_RESUME,
// which defaults to a desk-resume folder next to this repo).
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = resolve(process.env.DESK_RESUME || resolve(HERE, '../../desk-resume'));
const { launch } = await import(`${SITE}/video/tools/cdp.mjs`);
const SVG = pathToFileURL(resolve(HERE, '../assets/timeline.svg')).href;

const chrome = await launch({ width: 1700, height: 800, gpu: false });
let failed = false;
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`);
  if (!ok) failed = true;
};
try {
  await chrome.goto(SVG);
  const early = await chrome.evaluate(`(() => {
    const cards = [...document.querySelectorAll('.rise-up, .rise-down')];
    return { opacities: cards.map((c) => +getComputedStyle(c).opacity) };
  })()`);
  check(early.opacities.every((o) => o < 0.05), 'cards hidden at the start of the intro', early.opacities.join(' '));

  const parsed = await chrome.evaluate(`(() => {
    const out = {};
    for (const e of document.querySelectorAll('.a, .draw, .ping')) {
      const n = getComputedStyle(e).animationName;
      out[n] = (out[n] || 0) + 1;
    }
    return out;
  })()`);
  check(!parsed.none, 'every animated element has keyframes', JSON.stringify(parsed));

  await new Promise((r) => setTimeout(r, 3600)); // intro is over by about 2.4 s
  const settled = await chrome.evaluate(`(() => {
    const els = [...document.querySelectorAll('.a, .draw')];
    const bad = els.filter((e) => {
      const s = getComputedStyle(e);
      return +s.opacity < 0.999 || (s.transform !== 'none' && s.transform !== 'matrix(1, 0, 0, 1, 0, 0)');
    }).map((e) => e.getAttribute('class') + ' ' + getComputedStyle(e).opacity + ' ' + getComputedStyle(e).transform);
    const draw = document.querySelector('.draw');
    return { total: els.length, bad, dashoffset: getComputedStyle(draw).strokeDashoffset };
  })()`);
  check(settled.bad.length === 0, `all ${settled.total} animated elements end fully shown and in place`, settled.bad.slice(0, 4).join(' | '));
  check(parseFloat(settled.dashoffset) === 0, 'axis line fully drawn', settled.dashoffset);

  const mono = await chrome.evaluate(`(() => [...document.querySelectorAll('text')].map((t) => {
    const chars = [...t.textContent].length, size = +t.getAttribute('font-size');
    const w = t.getComputedTextLength();
    return { s: t.textContent, perEm: +(w / (chars * size)).toFixed(3) };
  }))()`);
  const worst = Math.max(...mono.map((m) => m.perEm));
  check(worst <= 0.62, `monospace labels within 0.62 em per character (${mono.length} labels)`, `widest ${worst} em`);

  const img = await chrome.evaluate(`(async () => {
    const im = document.createElementNS('http://www.w3.org/1999/xhtml', 'img');
    im.src = location.href;
    await im.decode();
    return { w: im.naturalWidth, h: im.naturalHeight };
  })()`);
  check(img.w === 1600 && img.h > 0, 'decodes as an <img>', `${img.w}×${img.h}`);

  const errors = chrome.errors();
  check(errors.length === 0, 'no console errors', errors.map((e) => e.text).join(' | '));
} finally {
  await chrome.close();
}
process.exitCode = failed ? 1 : 0;
