// Read-only verification of an explicitly selected public deployment.
// Never accept a matching project name as evidence of the requested revision.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
const [baseInput, expected, output, repeatsInput = '1'] = process.argv.slice(2);
assert(
  baseInput && /^[0-9a-f]{40}$/.test(expected ?? ''),
  'Usage: node scripts/verify-deployed.mjs https://deployment 40-character-commit-sha'
);
const base = new URL(baseInput);
assert(
  base.protocol === 'https:' && !base.username && !base.password && !base.port,
  'Use a public HTTPS deployment URL without credentials'
);
assert(
  base.hostname === 'davidpapp.dev' || base.hostname.endsWith('.vercel.app'),
  'Use davidpapp.dev or the actual Vercel deployment hostname'
);
assert(
  base.pathname === '/' && !base.search && !base.hash,
  'Use the deployment origin only'
);
async function get(path, redirect = 'follow') {
  const response = await fetch(new URL(path, base), {
    redirect,
    signal: AbortSignal.timeout(30000)
  });
  return response;
}
const home = await get('/');
assert.equal(home.status, 200, 'Homepage must be publicly available');
const html = await home.text();
assert(
  html.includes(`<meta name="portfolio:commit" content="${expected}"`),
  'Deployed source revision is absent or differs from the requested commit'
);
for (const path of [
  '/projects',
  '/brand',
  '/security',
  '/privacy-policy',
  '/terms-of-service'
]) {
  const response = await get(path);
  assert.equal(response.status, 200, `${path}: expected 200`);
  const text = await response.text();
  assert(
    !/Application error|Internal Server Error/.test(text),
    `${path}: application error`
  );
  console.log(`${path}: 200`);
}
for (const path of [
  '/saas-projects',
  '/mcp',
  '/training',
  '/chat',
  '/projects/mcp-sentinel',
  '/projects/rag-chat',
  '/projects/training',
  '/projects/portfolio',
  '/about'
]) {
  const response = await get(path, 'manual');
  assert(
    [307, 308].includes(response.status),
    `${path}: retired route must redirect`
  );
  const target = new URL(response.headers.get('location'), base);
  assert.equal(
    target.origin,
    base.origin,
    `${path}: redirect must stay on site`
  );
  assert.equal(
    target.pathname,
    path === '/about' ? '/' : '/projects',
    `${path}: wrong redirect`
  );
  console.log(`${path}: ${response.status} -> ${target.pathname}`);
}
const pdf = await get('/cv.pdf');
assert.equal(pdf.status, 200, 'CV must load');
assert(
  pdf.headers.get('content-type')?.includes('application/pdf'),
  'CV content type'
);
const bytes = new Uint8Array(await pdf.arrayBuffer());
assert(
  bytes.length > 20000 &&
    new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-',
  'CV must contain a valid generated PDF'
);
assert(html.includes('contact@davidpapp.dev'), 'Contact email missing');
console.log(
  `Verified ${base.origin} at ${expected}; CV ${bytes.length} bytes.`
);

// Shell fetches do not reproduce the browser-only development handshake.
const require = createRequire(import.meta.url);
const { chromium, devices } = require(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const repeats = Number(repeatsInput);
assert(Number.isInteger(repeats) && repeats > 0, 'Use a positive repeat count');
if (output) await mkdir(output, { recursive: true });
const routes = [
  ['/', '/', 'home'],
  ['/projects', '/projects', 'projects'],
  ['/cv.pdf', '/cv.pdf', 'cv'],
  ['/faultline', '/faultline/index.html', 'faultline'],
  ['/contact', '/#contact', 'contact'],
  ['/skills', '/#skills', 'skills']
];
const extras = [
  ['/about', '/#skills', 'about'],
  ['/brand', '/brand', 'brand'],
  ['/security', '/security', 'security'],
  ['/privacy-policy', '/privacy-policy', 'privacy-policy'],
  ['/terms-of-service', '/terms-of-service', 'terms-of-service'],
  ['/saas-projects', '/projects', 'saas-projects'],
  ...[
    '/mcp',
    '/training',
    '/chat',
    '/projects/mcp-sentinel',
    '/projects/rag-chat',
    '/projects/training',
    '/projects/portfolio',
    '/notes/legacy'
  ].map((path) => [path, '/projects', path.slice(1).replaceAll('/', '-')]),
  ...['mercury', 'self-interview', 'rolefit-quiz', 'task-to-flow'].map(
    (slug) => [`/demos/${slug}`, `/demos/${slug}/index.html`, slug]
  )
];
const receipt = [];
async function verify([path, target, name], device, options, round) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const documents = [];
  const row = { path, device, round, utc: new Date().toISOString(), documents };
  receipt.push(row);
  const mainNavigation = (request) =>
    request.isNavigationRequest() && request.frame() === page.mainFrame();
  const offsite = [];
  page.on('request', (request) => {
    if (!request.isNavigationRequest()) return;
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== base.origin)
      offsite.push(url.hostname);
  });
  page.on('response', (response) => {
    if (!mainNavigation(response.request())) return;
    const url = new URL(response.url());
    documents.push([response.status(), url.origin + url.pathname]);
  });
  try {
    const response = await page.goto(new URL(path, base).href, {
      waitUntil: 'domcontentloaded',
      timeout: 20000
    });
    assert.equal(
      response?.status(),
      200,
      'Expected a successful browser navigation'
    );
    assert.equal(
      page.url(),
      new URL(target, base).href,
      'Unexpected destination'
    );
    if (name === 'cv') {
      assert.match(
        response.headers()['content-type'] ?? '',
        /application\/pdf/
      );
      await page.waitForTimeout(500);
    } else {
      await page
        .locator('h1')
        .first()
        .waitFor({ state: 'visible', timeout: 10000 });
      assert.doesNotMatch(
        await page.title(),
        /application error|internal server error/i
      );
      if (target.startsWith('/#')) {
        await page
          .locator(target.slice(1))
          .waitFor({ state: 'visible', timeout: 10000 });
      }
    }
    if (output) {
      row.screenshot = `${device}-${name}-${round}.png`;
      await page.screenshot({
        path: join(output, row.screenshot),
        scale: 'css',
        animations: 'disabled',
        timeout: 10000
      });
    }
    assert.deepEqual(offsite, [], 'Browser navigation left the site');
  } catch (error) {
    row.error = error.message.split('\n')[0];
  } finally {
    await context.close();
  }
  console.log(`${device} ${path} #${round}: ${row.error || 'pass'}`);
}
try {
  for (const [device, options] of [
    ['desktop', { viewport: { width: 1280, height: 800 } }],
    [
      'mobile',
      {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1
      }
    ]
  ]) {
    for (let round = 1; round <= repeats; round++) {
      for (const route of round === 1 ? [...routes, ...extras] : routes)
        await verify(route, device, options, round);
    }
  }
} finally {
  await browser.close();
  if (output)
    await writeFile(
      join(output, 'routes.json'),
      JSON.stringify(receipt, null, 2) + '\n'
    );
}
assert.equal(
  receipt.filter((row) => row.error).length,
  0,
  'Signed-out browser smoke checks failed'
);
