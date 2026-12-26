/**
 * Compares every page of two builds and shows what looks different: usually this
 * branch against master. It reports, and never fails because something changed,
 * since most design changes are on purpose.
 *
 *   npm run check:visual -- ../before/dist
 *
 * Pages whose files are the same in both builds are skipped; add --all to capture
 * them too. The rest are captured at desktop and phone widths, in light and dark
 * mode. Tiny differences are captured again, because browsers don't draw scaled
 * images and edges identically every time, and only reported if they stay. The
 * images in visual-diff/ show before, after, and the changed pixels in red.
 *
 * It captures pages as they load, so it can't see hover, menus that open or demos
 * that change after a click. Other sites are blocked, so web fonts and embeds
 * don't appear.
 */
import { appendFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DIST, findPages, launch, visitBuiltPages } from './built-site.mjs';

const [beforeArg, ...flags] = process.argv.slice(3);
const BEFORE = beforeArg && path.resolve(beforeArg);
const ALL = flags.includes('--all');
const OUT = path.resolve('visual-diff');
const WIDTHS = [1200, 375];
const THEMES = ['light', 'dark'];
// A shared style can change every page. Past this many, the list says enough.
const MAX_IMAGES = 20;
// Percent of a page. Differences this small get captured again.
const TINY = 0.2;
const RECHECKS = 2;
// With this many clear differences, a shared style changed, so tiny ones are real too.
const SHARED_CHANGE = 10;

if (!BEFORE) {
  console.error('Say which build to compare with: npm run check:visual -- <path to its dist folder>');
  process.exit(1);
}

/** Every file in a build, except pages. */
async function readAssets(dist) {
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile() && !entry.name.endsWith('.html'));
  return new Map(
    await Promise.all(
      files.map(async (entry) => {
        const file = path.join(entry.parentPath, entry.name);
        return [path.relative(dist, file), await readFile(file)];
      })
    )
  );
}

/**
 * Pages that could look different. Astro puts a hash of the contents in the names
 * of styles and scripts, so a page's HTML changes when they do. Files from public/
 * keep their names, so if one of those changed, any page could be affected.
 */
async function pagesToCapture(pathnames) {
  if (ALL) return new Set(pathnames);
  const [before, after] = [await readAssets(BEFORE), await readAssets(DIST)];
  // The sitemap and feeds aren't part of how a page looks.
  const changed = [...before].some(
    ([name, body]) => !name.endsWith('.xml') && after.has(name) && !after.get(name).equals(body)
  );
  const removed = [...before.keys()].some((name) => !name.startsWith('_astro') && !after.has(name));
  if (changed || removed) return new Set(pathnames);

  const html = (dist, pathname) =>
    readFile(path.join(dist, pathname.endsWith('/') ? `${pathname}index.html` : pathname)).catch(
      () => Buffer.alloc(0)
    );
  const differs = await Promise.all(
    pathnames.map(async (name) => !(await html(BEFORE, name)).equals(await html(DIST, name)))
  );
  return new Set(pathnames.filter((_, i) => differs[i]));
}

/** Returns a screenshot of each page, width and theme in a build. */
async function capture(dist, only) {
  const shots = new Map();
  const { problems } = await visitBuiltPages(
    async ({ page, pathname, url }) => {
      for (const theme of THEMES) {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          // Load again at each width: resizing a loaded page can leave a different layout.
          await page.goto(url);
          await page.evaluate(async () => {
            for (const image of document.images) image.loading = 'eager';
            await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
          });
          const shot = await page.screenshot({ fullPage: true, animations: 'disabled' });
          shots.set(`${pathname}|${width}|${theme}`, shot);
        }
      }
    },
    {},
    { dist, only }
  );
  if (problems.size > 0) {
    console.error([...problems].join('\n'));
    process.exit(1);
  }
  return shots;
}

/** Runs in the browser: counts changed pixels and draws before, after and difference. */
async function compareInBrowser([before, after, draw]) {
  const load = async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    return image;
  };
  const images = [await load(before), await load(after)];
  const width = Math.max(...images.map((image) => image.width));
  const height = Math.max(...images.map((image) => image.height));
  const [a, b] = images.map((image) => {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, width, height);
  });

  const difference = new ImageData(width, height);
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const delta = Math.max(
      ...[0, 1, 2, 3].map((channel) => Math.abs(a.data[i + channel] - b.data[i + channel]))
    );
    // Ignore differences too small to see.
    const isChanged = delta > 8;
    if (isChanged) changed += 1;
    const faded = 200 + (b.data[i] + b.data[i + 1] + b.data[i + 2]) / 14;
    difference.data.set(isChanged ? [220, 0, 60, 255] : [faded, faded, faded, 255], i);
  }
  const percent = (changed / (width * height)) * 100;
  if (changed === 0 || !draw) return { percent };

  const gap = 20;
  const sheet = document.createElement('canvas');
  sheet.width = width * 3 + gap * 2;
  sheet.height = height;
  const context = sheet.getContext('2d');
  context.fillStyle = '#777';
  context.fillRect(0, 0, sheet.width, sheet.height);
  context.drawImage(images[0], 0, 0);
  context.drawImage(images[1], width + gap, 0);
  context.putImageData(difference, (width + gap) * 2, 0);
  return {
    percent,
    sheet: sheet.toDataURL('image/png').split(',')[1],
  };
}

const beforePages = await findPages(BEFORE);
const afterPages = await findPages(DIST);
if (beforePages.length === 0 || afterPages.length === 0) {
  console.error(`No pages in ${beforePages.length === 0 ? BEFORE : DIST}. Run "npm run build" there first.`);
  process.exit(1);
}
const everyPage = [...new Set([...beforePages, ...afterPages])].sort();
const inBoth = beforePages.filter((pathname) => afterPages.includes(pathname));

const browser = await launch();
const comparePage = await browser.newPage();

/** Captures pages in both builds and returns the ones that look different. */
async function findDifferences(only) {
  const found = new Map();
  if (only.size === 0) return found;
  const [before, after] = await Promise.all([capture(BEFORE, only), capture(DIST, only)]);
  for (const [key, shot] of before) {
    const other = after.get(key);
    if (shot.equals(other)) continue;
    const draw = [...found.values()].filter(({ sheet }) => sheet).length < MAX_IMAGES;
    const images = [shot.toString('base64'), other.toString('base64'), draw];
    const result = await comparePage.evaluate(compareInBrowser, images);
    if (result.percent > 0) found.set(key, result);
  }
  return found;
}

const captured = await pagesToCapture(inBoth);
const differences = await findDifferences(captured);
for (let i = 0; i < RECHECKS; i += 1) {
  const tiny = [...differences.keys()].filter((key) => differences.get(key).percent < TINY);
  if (tiny.length === 0 || differences.size - tiny.length >= SHARED_CHANGE) break;
  const again = await findDifferences(new Set(tiny.map((key) => key.split('|')[0])));
  for (const key of tiny) if (!again.has(key)) differences.delete(key);
}
await browser.close();

await rm(OUT, { recursive: true, force: true });
const pages = new Map();
const note = (pathname, text) => pages.set(pathname, [...(pages.get(pathname) ?? []), text]);
for (const pathname of everyPage) {
  if (!beforePages.includes(pathname)) note(pathname, 'new page');
  if (!afterPages.includes(pathname)) note(pathname, 'removed');
}
let images = 0;
for (const [key, { percent, sheet }] of [...differences].sort(([a], [b]) => a.localeCompare(b))) {
  const [pathname, width, theme] = key.split('|');
  note(pathname, `${width}px ${theme} ${percent < 0.1 ? '<0.1' : percent.toFixed(1)}%`);
  if (!sheet) continue;
  await mkdir(OUT, { recursive: true });
  const name = pathname.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home';
  await writeFile(path.join(OUT, `${name}-${width}-${theme}.png`), Buffer.from(sheet, 'base64'));
  images += 1;
}

const report = [
  `${pages.size} of ${everyPage.length} pages look different. ${captured.size} compared${ALL ? '' : '; the rest have identical files'}.`,
  ...[...pages].map(([pathname, notes]) => `- ${pathname}: ${notes.join(', ')}`),
];
if (images > 0) {
  report.push(
    '',
    `${images} image(s) in visual-diff/${images === MAX_IMAGES ? ', the most it saves' : ''}: before, after, and changes in red.`
  );
}
console.log(report.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `## Visual comparison\n\n${report.join('\n')}\n`);
}
