// Non-visual checks of the timeline strips (assets/timeline-*.svg) in headless Chrome, no screenshots.
//
// Each strip, opened on its own:
//   · the animation CSS parsed, the card is hidden during the intro, and after it everything is shown
//     and in place, with the axis fully drawn
//   · the live monospace labels fit the 0.62 em per character the generator budgets for
//   · every glyph it uses is defined in it, it decodes as an <img> at its own size, nothing logs errors
// Seams: every drawn piece, measured where it really ends up, is present in every strip it reaches into,
// so neighbouring strips continue each other exactly.
// Layout, when given GitHub's own rendering of the README:
//     gh api markdown -F text=@README.md -f mode=gfm -f context=<owner>/<owner> > rendered.html
//     node tools/check-timeline.mjs rendered.html
//   the rendered paragraph is put in a page with GitHub's README rules for paragraphs, links and images,
//   at widths from the desktop README column down to a phone; the strips must stay on one line, the
//   same height, edge to edge, inside the column.
//
// Uses the résumé site's own dependency-free Chrome driver (video/tools/cdp.mjs in DESK_RESUME, which
// defaults to a desk-resume folder next to this repo).
import { readFileSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const SITE = resolve(process.env.DESK_RESUME || resolve(REPO, '../desk-resume'));
const { launch } = await import(`${SITE}/video/tools/cdp.mjs`);
const ASSETS = resolve(REPO, 'assets');
const RENDERED = process.argv[2] && resolve(process.argv[2]);

// strip order = README order
const readme = readFileSync(resolve(REPO, 'README.md'), 'utf8');
const names = [...readme.matchAll(/src="assets\/(timeline-[\w-]+\.svg)"/g)].map((m) => m[1]);
const onDisk = readdirSync(ASSETS).filter((f) => /^timeline.*\.svg$/.test(f));

const chrome = await launch({ width: 1400, height: 900, gpu: false });
let failed = false;
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`);
  if (!ok) failed = true;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  check(names.length > 1 && names.every((n) => onDisk.includes(n)) && onDisk.every((f) => names.includes(f)), 'README and assets/ list the same strips', names.join(', '));

  const strips = [];
  for (const name of names) {
    await chrome.goto(pathToFileURL(resolve(ASSETS, name)).href);
    const tag = name.replace(/^timeline-|\.svg$/g, '');

    const early = await chrome.evaluate(`[...document.querySelectorAll('.rise-down')].map((c) => +getComputedStyle(c).opacity)`);
    check(early.length > 0 && early.every((o) => o < 0.05), `${tag}: card hidden at the start of the intro`, early.join(' '));

    const parsed = await chrome.evaluate(`(() => {
      const out = {};
      for (const e of document.querySelectorAll('.a, .draw, .ping')) {
        const n = getComputedStyle(e).animationName;
        out[n] = (out[n] || 0) + 1;
      }
      return out;
    })()`);
    check(!parsed.none, `${tag}: every animated element has keyframes`, JSON.stringify(parsed));

    await wait(3600); // the intro is over by about 2.6 s
    const settled = await chrome.evaluate(`(() => {
      const els = [...document.querySelectorAll('.a, .draw')];
      const bad = els.filter((e) => {
        const s = getComputedStyle(e);
        return +s.opacity < 0.999 || (s.transform !== 'none' && s.transform !== 'matrix(1, 0, 0, 1, 0, 0)');
      }).map((e) => e.getAttribute('class') + ' ' + getComputedStyle(e).opacity + ' ' + getComputedStyle(e).transform);
      const draw = document.querySelector('.draw');
      return { total: els.length, bad, dashoffset: draw ? getComputedStyle(draw).strokeDashoffset : null };
    })()`);
    check(settled.bad.length === 0, `${tag}: all ${settled.total} animated elements end shown and in place`, settled.bad.slice(0, 4).join(' | '));
    if (settled.dashoffset !== null) check(parseFloat(settled.dashoffset) === 0, `${tag}: axis fully drawn`, settled.dashoffset);

    const mono = await chrome.evaluate(`[...document.querySelectorAll('text')].map((t) => +(t.getComputedTextLength() / ([...t.textContent].length * +t.getAttribute('font-size'))).toFixed(3))`);
    if (mono.length) check(Math.max(...mono) <= 0.62, `${tag}: ${mono.length} monospace labels within 0.62 em per character`, `widest ${Math.max(...mono)} em`);

    const refs = await chrome.evaluate(`(() => {
      const uses = [...document.querySelectorAll('use')];
      return { n: uses.length, missing: uses.map((u) => u.href.baseVal).filter((h) => !document.getElementById(h.slice(1))) };
    })()`);
    check(refs.missing.length === 0, `${tag}: all ${refs.n} glyph uses are defined in the file`, refs.missing.slice(0, 5).join(' '));

    const img = await chrome.evaluate(`(async () => {
      const im = document.createElementNS('http://www.w3.org/1999/xhtml', 'img');
      im.src = location.href;
      await im.decode();
      const vb = document.documentElement.viewBox.baseVal;
      return { w: im.naturalWidth, h: im.naturalHeight, vb: [vb.x, vb.y, vb.width, vb.height] };
    })()`);
    check(img.w === img.vb[2] && img.h === img.vb[3], `${tag}: decodes as an <img> at its own size`, `${img.w}×${img.h}`);

    // every piece inside the window: its markup, and where it really ends up in the whole picture's units
    const pieces = await chrome.evaluate(`(() => {
      const root = document.documentElement;
      const toRoot = root.getScreenCTM().inverse();
      const group = root.querySelector('g[clip-path="url(#window)"]');
      return [...group.children].map((el) => {
        const b = el.getBBox();
        const m = toRoot.multiply(el.getScreenCTM());
        const xs = [b.x, b.x + b.width].flatMap((x) => [b.y, b.y + b.height].map((y) => new DOMPoint(x, y).matrixTransform(m).x));
        return { html: el.outerHTML, x0: Math.min(...xs), x1: Math.max(...xs) };
      });
    })()`);
    strips.push({ tag, x0: img.vb[0], x1: img.vb[0] + img.vb[2], h: img.vb[3], pieces });

    const errors = chrome.errors();
    check(errors.length === 0, `${tag}: no console errors`, errors.map((e) => e.text).join(' | '));
  }

  // seams: a piece must be in every strip whose range it reaches (3 units of slack for strokes)
  const all = new Map();
  for (const s of strips) for (const p of s.pieces) if (!all.has(p.html)) all.set(p.html, p);
  const gaps = [];
  for (const p of all.values()) {
    for (const s of strips) {
      const reaches = p.x1 + 3 > s.x0 && p.x0 - 3 < s.x1;
      if (reaches && !s.pieces.some((q) => q.html === p.html)) gaps.push(`${s.tag} lacks a piece at x ${Math.round(p.x0)}–${Math.round(p.x1)}`);
    }
  }
  const crossing = [...all.values()].filter((p) => strips.filter((s) => p.x1 > s.x0 && p.x0 < s.x1).length > 1).length;
  check(gaps.length === 0, `seams: all ${all.size} pieces are in every strip they reach (${crossing} cross a seam)`, gaps.slice(0, 4).join(' | '));
  const follow = strips[0].x0 === 0 && strips.every((s, i) => i === 0 || s.x0 === strips[i - 1].x1) && strips.every((s) => s.h === strips[0].h);
  check(follow, 'strips follow each other with no gap or overlap, all the same height', strips.map((s) => `${s.x0}–${s.x1}`).join(' '));

  // layout in GitHub's README column
  if (!RENDERED) {
    console.log("skip layout: pass GitHub's rendering of the README (see the top of this file)");
  } else {
    const html = readFileSync(RENDERED, 'utf8');
    const at = html.indexOf(names[0]);
    const para = html.slice(html.lastIndexOf('<p', at), html.indexOf('</p>', at) + 4).replace(/src="assets\//g, `src="${pathToFileURL(ASSETS).href}/`);
    check(at > 0 && para.startsWith('<p') && names.every((n) => para.includes(n)), 'found the timeline paragraph in the rendering');
    const widths = [846, 760, 640, 520, 390, 326]; // desktop README column … phone
    const page = `<!doctype html><meta charset="utf-8"><style>
      body { margin: 0; font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; }
      .markdown-body { box-sizing: border-box; margin-bottom: 40px; }
      .markdown-body p { margin-top: 0; margin-bottom: 16px; }
      .markdown-body a { color: #0969da; text-decoration: none; }
      .markdown-body img { max-width: 100%; box-sizing: content-box; background-color: #fff; border-style: none; }
    </style>${widths.map((w) => `<article class="markdown-body" style="width:${w}px">${para}</article>`).join('')}`;
    const dir = mkdtempSync(join(tmpdir(), 'timeline-layout-'));
    writeFileSync(join(dir, 'layout.html'), page);
    await chrome.goto(pathToFileURL(join(dir, 'layout.html')).href);
    const rows = await chrome.evaluate(`(async () => {
      await Promise.all([...document.images].map((i) => i.decode()));
      return [...document.querySelectorAll('article')].map((a) => {
        const box = a.getBoundingClientRect();
        const r = [...a.querySelectorAll('img')].map((i) => i.getBoundingClientRect());
        return {
          w: box.width,
          tops: r.map((x) => x.top - box.top),
          ws: r.map((x) => x.width),
          hs: r.map((x) => x.height),
          gaps: r.slice(1).map((x, k) => x.left - r[k].right),
          right: r[r.length - 1].right - box.left,
        };
      });
    })()`);
    const ratio = strips[0].h / (strips[0].x1 - strips[0].x0);
    for (const r of rows) {
      const oneLine = r.tops.every((t) => Math.abs(t - r.tops[0]) < 0.01);
      const sameSize = r.hs.every((h, k) => Math.abs(h - r.hs[0]) < 0.01 && Math.abs(r.ws[k] - r.ws[0]) < 0.01);
      const inRatio = Math.abs(r.hs[0] - r.ws[0] * ratio) < 0.5;
      const flush = r.gaps.every((g) => Math.abs(g) < 0.01);
      check(oneLine && sameSize && inRatio && flush && r.right <= r.w, `README column ${r.w}px: ${r.ws.length} strips on one line, same size, edge to edge`,
        `each ${r.ws[0].toFixed(2)}×${r.hs[0].toFixed(2)}, last ends ${(r.w - r.right).toFixed(2)}px before the column edge` + (flush ? '' : `; gaps ${r.gaps.map((g) => g.toFixed(3)).join(' ')}`));
    }
    const errors = chrome.errors();
    check(errors.length === 0, 'no console errors on the layout page', errors.map((e) => e.text).join(' | '));
  }
} finally {
  await chrome.close();
}
process.exitCode = failed ? 1 : 0;
