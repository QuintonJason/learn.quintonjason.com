/**
 * Checks text contrast on every built page against WCAG AA, in light and dark
 * mode, first as loaded and then with every :hover style applied.
 *
 *   npm run build && npm run check:contrast
 *
 * Uses the Chrome or Edge already installed on the machine.
 *
 * It can't judge text over images or gradients (counted as "skipped"), text that
 * only appears after a click, or elements faded with `opacity`.
 */
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const DIST = path.resolve(process.argv[2] ?? 'dist');
const THEMES = ['light', 'dark'];
const WORKERS = 4;

// Decorative icons on the theme toggle: they sit on a sliding ::before circle,
// so the background measured behind them isn't the one people see.
const IGNORE = '.theme-toggle__sun, .theme-toggle__moon';

const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
};

/** Runs in the page. Returns the text that fails, plus how much was measured. */
function measure({ theme, hover, ignore }) {
  document.documentElement.dataset.theme = theme;

  const still = document.createElement('style');
  still.textContent =
    '*, *::before, *::after { transition: none !important; animation: none !important; }';
  document.head.append(still);

  if (hover) {
    // Make every :hover rule match, keeping its specificity.
    const apply = (rules) => {
      for (const rule of rules) {
        if (rule.selectorText?.includes(':hover')) {
          rule.selectorText = rule.selectorText.replaceAll(':hover', ':not(.never-matches)');
        }
        if (rule.cssRules?.length) apply(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) apply(sheet.cssRules);
  }

  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const blend = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
  const luminance = (color) => {
    const [r, g, b] = color.map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };

  /** The solid color behind an element, or null when an image or gradient is. */
  const backgroundOf = (element, pseudo) => {
    const layers = [];
    const styles = pseudo ? [getComputedStyle(element, pseudo)] : [];
    for (let el = element; el; el = el.parentElement) styles.push(getComputedStyle(el));
    for (const style of styles) {
      if (style.backgroundImage !== 'none') return null;
      const color = rgba(style.backgroundColor);
      if (color[3] > 0) layers.push(color);
      if (color[3] === 1) break;
    }
    return layers.reverse().reduce((under, layer) => blend(layer, under), [255, 255, 255]);
  };

  const failures = [];
  let measured = 0;
  let skipped = 0;

  const check = (element, pseudo) => {
    const style = getComputedStyle(element, pseudo);
    const background = backgroundOf(element, pseudo);
    if (!background) {
      skipped++;
      return;
    }
    measured++;
    const ratio = contrast(blend(rgba(style.color), background), background);
    const size = parseFloat(style.fontSize);
    const isLarge = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const needed = isLarge ? 3 : 4.5;
    if (ratio >= needed) return;

    const named = element.closest('[class]');
    const name = named ? `.${[...named.classList].join('.')}` : '';
    failures.push({
      where: `${name} <${element.tagName.toLowerCase()}>${pseudo ?? ''}`.trim(),
      colors: `${style.color} on rgb(${background.map(Math.round).join(', ')})`,
      ratio,
      needed,
    });
  };

  for (const element of document.querySelectorAll('body *')) {
    if (!element.checkVisibility() || element.closest(ignore)) continue;
    const hasText = [...element.childNodes].some(
      (node) => node.nodeType === Node.TEXT_NODE && node.data.trim()
    );
    if (hasText) check(element);
    for (const pseudo of ['::before', '::after']) {
      if (/^"\s*[^\s"]/.test(getComputedStyle(element, pseudo).content)) check(element, pseudo);
    }
  }
  return { failures, measured, skipped };
}

async function findPages() {
  const files = await readdir(DIST, { recursive: true }).catch(() => []);
  return (
    files
      .map((file) => file.replaceAll('\\', '/'))
      // Starters are downloads for students, not pages of this site.
      .filter((file) => file.endsWith('.html') && !file.startsWith('starters/'))
      .map((file) => `/${file.replace(/(^|\/)index\.html$/, '$1')}`)
      .sort()
  );
}

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  let file = path.join(DIST, decodeURIComponent(pathname));
  if (pathname.endsWith('/')) file = path.join(file, 'index.html');
  try {
    const body = await readFile(file);
    response.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    response.end(body);
  } catch {
    response.statusCode = 404;
    response.end();
  }
});

async function launch() {
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel });
    } catch (error) {
      if (!/not found|doesn't exist/i.test(error.message)) throw error;
    }
  }
  throw new Error('Install Chrome or Edge to run the contrast check.');
}

const pages = await findPages();
if (pages.length === 0) {
  console.error(`No pages in ${DIST}. Run "npm run build" first.`);
  process.exit(1);
}

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await launch();

const failures = new Map();
const problems = [];
let measured = 0;
let skipped = 0;

async function worker(queue) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  // Keep the check offline, so it doesn't depend on fonts or other sites.
  await context.route(
    (url) => url.origin !== origin,
    (route) => route.abort()
  );
  const page = await context.newPage();
  page.on('response', (response) => {
    const isStyle = response.request().resourceType() === 'stylesheet';
    if (isStyle && !response.ok()) problems.push(`Stylesheet missing: ${response.url()}`);
  });

  for (let pathname = queue.shift(); pathname; pathname = queue.shift()) {
    for (const theme of THEMES) {
      await page.goto(origin + pathname);
      for (const hover of [false, true]) {
        const result = await page.evaluate(measure, { theme, hover, ignore: IGNORE });
        measured += result.measured;
        skipped += result.skipped;
        if (result.measured === 0) problems.push(`No text measured: ${pathname} (${theme})`);
        for (const failure of result.failures) {
          const key = [theme, failure.where, failure.colors].join('|');
          const entry = failures.get(key) ?? { ...failure, theme, hoverOnly: hover, on: new Set() };
          if (!hover) entry.hoverOnly = false;
          entry.on.add(pathname);
          failures.set(key, entry);
        }
      }
    }
  }
  await context.close();
}

try {
  const queue = [...pages];
  await Promise.all(Array.from({ length: WORKERS }, () => worker(queue)));
} finally {
  await browser.close();
  server.close();
}

console.log(
  `Checked ${pages.length} pages in light and dark mode, with and without hover: ` +
    `${measured} text measurements, ${skipped} skipped over images or gradients.`
);

for (const problem of new Set(problems)) console.error(problem);

const sorted = [...failures.values()].sort((a, b) => a.ratio - b.ratio);
for (const { theme, hoverOnly, where, colors, ratio, needed, on } of sorted) {
  // Rounded down, so 4.496 never prints as a passing 4.50.
  const shown = (Math.floor(ratio * 100) / 100).toFixed(2);
  const [first] = on;
  const pagesText = on.size === 1 ? first : `${on.size} pages, e.g. ${first}`;
  console.error(
    `${shown}:1 (needs ${needed}:1) ${theme}${hoverOnly ? ', hover' : ''}: ${where}\n` +
      `    ${colors} | ${pagesText}`
  );
}

if (sorted.length > 0 || problems.length > 0) {
  console.error(`\nContrast check failed: ${sorted.length + problems.length} problem(s).`);
  process.exitCode = 1;
} else {
  console.log('All text passes WCAG AA contrast.');
}
