/** Shared by the check scripts: serves the built site and opens it in a browser. */
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

export const DIST = path.resolve(process.argv[2] ?? 'dist');
const WORKERS = 4;

const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
};

export async function findPages(dist) {
  const files = await readdir(dist, { recursive: true }).catch(() => []);
  return (
    files
      .map((file) => file.replaceAll('\\', '/'))
      // Starters are downloads for students, not pages of this site.
      .filter((file) => file.endsWith('.html') && !file.startsWith('starters/'))
      .map((file) => `/${file.replace(/(^|\/)index\.html$/, '$1')}`)
      .sort()
  );
}

function serve(dist) {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    let file = path.join(dist, decodeURIComponent(pathname));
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
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** Uses the Chrome or Edge already installed on the machine. */
export async function launch() {
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel });
    } catch (error) {
      if (!/not found|doesn't exist/i.test(error.message)) throw error;
    }
  }
  throw new Error('Install Chrome or Edge to run this check.');
}

/**
 * Calls `visit({ page, pathname, url })` for every built page, a few at a time,
 * or for the ones in `only`.
 * Returns the pages, plus any stylesheets that failed to load: a page without
 * its styles can't be judged.
 */
export async function visitBuiltPages(visit, contextOptions = {}, { dist = DIST, only } = {}) {
  const pages = await findPages(dist);
  if (pages.length === 0) {
    console.error(`No pages in ${dist}. Run "npm run build" first.`);
    process.exit(1);
  }

  const server = await serve(dist);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const problems = new Set();

  async function worker(browser, queue) {
    const context = await browser.newContext({
      viewport: { width: 1200, height: 900 },
      ...contextOptions,
    });
    // Keep the check offline, so it doesn't depend on fonts or other sites.
    await context.route(
      (url) => url.origin !== origin,
      (route) => route.abort()
    );
    const page = await context.newPage();
    page.on('response', (response) => {
      const isStyle = response.request().resourceType() === 'stylesheet';
      if (isStyle && !response.ok()) problems.add(`Stylesheet missing: ${response.url()}`);
    });
    for (let pathname = queue.shift(); pathname; pathname = queue.shift()) {
      await visit({ page, pathname, url: origin + pathname });
    }
    await context.close();
  }

  let browser;
  try {
    browser = await launch();
    const queue = pages.filter((pathname) => !only || only.has(pathname));
    await Promise.all(Array.from({ length: WORKERS }, () => worker(browser, queue)));
  } finally {
    await browser?.close();
    server.close();
  }
  return { pages, problems };
}
