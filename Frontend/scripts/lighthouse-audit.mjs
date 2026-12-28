import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import lighthouse, { defaultConfig, desktopConfig, generateReport } from 'lighthouse';
import { launch as launchChrome } from 'chrome-launcher';

const FRONTEND_ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_BASE_URL = 'http://127.0.0.1:4173';
const DEFAULT_OUT_DIR = path.join(FRONTEND_ROOT, 'lighthouse-reports');

const ROUTE_GROUPS = {
  public: [
    '/',
    '/about',
    '/login',
    '/register',
    '/forgot-password',
  ],
  farmer: [
    '/dashboard',
    '/farms',
    '/intelligence',
    '/intelligence?tab=crop-switching',
    '/disease-diagnosis',
    '/reports',
    '/soil',
    '/irrigation',
    '/crop-health',
    '/live-market',
    '/equipment-rental',
    '/knowledge',
    '/subsidies',
    '/book-consultation',
    '/operations',
    '/finance',
    '/schedules',
    '/settings',
    '/about',
  ],
  agronomist: [
    '/agronomist',
    '/agronomist?tab=consultations',
    '/agronomist?tab=fieldDecisions',
    '/agronomist?tab=soilReports',
    '/yield',
    '/climate',
    '/simulator',
    '/sustainability',
    '/knowledge',
    '/schedules',
    '/settings',
    '/about',
  ],
  admin: [
    '/admin',
    '/admin?tab=users',
    '/admin?tab=blockchain',
    '/admin?tab=system',
    '/admin?tab=actuators',
    '/admin?tab=activity',
    '/settings',
  ],
};

function parseArgs(argv) {
  const opts = {
    baseUrl: process.env.LH_BASE_URL || process.env.PW_BASE_URL || DEFAULT_BASE_URL,
    mode: 'both',
    group: 'all',
    theme: 'light',
    routes: null,
    outDir: DEFAULT_OUT_DIR,
    serve: false,
    html: false,
    strict: false,
    minPerf: 85,
    minA11y: 95,
    minBp: 95,
    minSeo: 95,
    minAgentic: 100,
    noBackendWarning: false,
  };

  for (const arg of argv) {
    if (arg === '--serve') opts.serve = true;
    else if (arg === '--html') opts.html = true;
    else if (arg === '--strict') opts.strict = true;
    else if (arg.startsWith('--base-url=')) opts.baseUrl = arg.slice('--base-url='.length).replace(/\/+$/, '');
    else if (arg.startsWith('--mode=')) opts.mode = arg.slice('--mode='.length);
    else if (arg.startsWith('--group=')) opts.group = arg.slice('--group='.length);
    else if (arg.startsWith('--theme=')) opts.theme = arg.slice('--theme='.length);
    else if (arg.startsWith('--routes=')) {
      opts.routes = arg
        .slice('--routes='.length)
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean);
    } else if (arg.startsWith('--out=')) opts.outDir = path.resolve(FRONTEND_ROOT, arg.slice('--out='.length));
    else if (arg.startsWith('--min-perf=')) opts.minPerf = Number(arg.slice('--min-perf='.length));
    else if (arg.startsWith('--min-a11y=')) opts.minA11y = Number(arg.slice('--min-a11y='.length));
    else if (arg.startsWith('--min-bp=')) opts.minBp = Number(arg.slice('--min-bp='.length));
    else if (arg.startsWith('--min-seo=')) opts.minSeo = Number(arg.slice('--min-seo='.length));
    else if (arg.startsWith('--min-agentic=')) opts.minAgentic = Number(arg.slice('--min-agentic='.length));
  }

  if (!['both', 'mobile', 'desktop'].includes(opts.mode)) {
    throw new Error(`Invalid --mode=${opts.mode}. Use mobile, desktop, or both.`);
  }
  if (!['light', 'dark', 'both'].includes(opts.theme)) {
    throw new Error(`Invalid --theme=${opts.theme}. Use light, dark, or both.`);
  }
  if (!['all', 'public', 'farmer', 'agronomist', 'admin'].includes(opts.group)) {
    throw new Error(`Invalid --group=${opts.group}. Use public, farmer, agronomist, admin, or all.`);
  }
  return opts;
}

function readRobotsDisallows() {
  const robotsPath = path.join(FRONTEND_ROOT, 'public', 'robots.txt');
  if (!fs.existsSync(robotsPath)) return [];
  return fs
    .readFileSync(robotsPath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.toLowerCase().startsWith('disallow:'))
    .map((l) => l.slice('disallow:'.length).trim())
    .filter(Boolean);
}

function isDisallowedByRobots(route, disallows) {
  const pathname = route.split('?')[0];
  return disallows.some((rule) => pathname === rule || pathname.startsWith(rule.endsWith('/') ? rule : `${rule}`));
}

function findChromeExecutable() {
  const envCandidates = [process.env.CHROME_PATH, process.env.PW_EXECUTABLE_PATH].filter(Boolean);
  for (const c of envCandidates) {
    if (fs.existsSync(c)) return c;
  }

  try {
    const pwPath = chromium.executablePath();
    if (pwPath && fs.existsSync(pwPath)) return pwPath;
  } catch {
    // ignore
  }

  const localAppData = process.env.LOCALAPPDATA || '';
  const msPlaywrightDir = path.join(localAppData, 'ms-playwright');
  if (fs.existsSync(msPlaywrightDir)) {
    const dirs = fs
      .readdirSync(msPlaywrightDir)
      .filter((d) => /^chromium-\d+$/.test(d))
      .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
    for (const d of dirs) {
      for (const rel of [
        ['chrome-win64', 'chrome.exe'],
        ['chrome-win', 'chrome.exe'],
        ['chrome-linux', 'chrome'],
        ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
      ]) {
        const full = path.join(msPlaywrightDir, d, ...rel);
        if (fs.existsSync(full)) return full;
      }
    }
  }

  const systemCandidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  for (const c of systemCandidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return undefined;
}

function isServerReachable(urlStr) {
  return new Promise((resolve) => {
    try {
      const req = http.get(urlStr, { timeout: 2500 }, (res) => {
        res.resume();
        resolve(res.statusCode >= 200 && res.statusCode < 500);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    } catch {
      resolve(false);
    }
  });
}

async function waitForServer(urlStr, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerReachable(urlStr)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function startPreviewServer(port) {
  const viteBin = path.join(FRONTEND_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: FRONTEND_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return child;
}

function sanitizeSlug(value) {
  return value
    .replace(/^\//, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'home';
}

function pct(score) {
  return typeof score === 'number' ? Math.round(score * 100) : null;
}

async function setThemeInPage(page, theme) {
  await page.evaluate((t) => {
    try {
      localStorage.setItem('agriflux-theme', t);
      localStorage.setItem('theme', t);
    } catch {
      // ignore storage restrictions
    }
    const root = document.documentElement;
    if (t === 'dark') {
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
    } else {
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
    }
  }, theme);
}

async function runFunctionalDomChecks(page, route, mode) {
  const issues = [];
  const state = await page.evaluate(() => {
    const pathname = window.location.pathname;
    const bodyText = document.body?.innerText || '';
    const notFound =
      /\/404(?:[/?#]|$)/.test(pathname) ||
      Boolean(document.querySelector('[data-testid="not-found-page"]')) ||
      /Page Not Found/i.test(bodyText);

    const overflow = {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };

    const brokenImages = [...document.querySelectorAll('img')]
      .filter((img) => {
        const style = window.getComputedStyle(img);
        const rect = img.getBoundingClientRect();
        if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0) return false;
        // Skip below-the-fold native lazy images that the browser intentionally hasn't fetched yet.
        if (img.getAttribute('loading') === 'lazy' && rect.top >= window.innerHeight) return false;
        return true;
      })
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute('src') || '(no src)');

    const unlabeledControls = [];
    for (const el of document.querySelectorAll('input, select, textarea')) {
      const type = (el.getAttribute('type') || '').toLowerCase();
      if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset') continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const id = el.getAttribute('id');
      const hasLabel =
        Boolean(el.getAttribute('aria-label')?.trim()) ||
        Boolean(el.getAttribute('aria-labelledby')?.trim()) ||
        Boolean(el.getAttribute('title')?.trim()) ||
        Boolean(el.closest('label')) ||
        Boolean(id && document.querySelector(`label[for="${CSS.escape(id)}"]`));
      if (!hasLabel) {
        unlabeledControls.push(`${el.tagName.toLowerCase()}[name=${el.getAttribute('name') || ''},id=${id || ''},type=${type}]`);
      }
    }

    const unlabeledButtons = [];
    for (const btn of document.querySelectorAll('button')) {
      const style = window.getComputedStyle(btn);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const text = (btn.innerText || btn.textContent || '').trim();
      const hasName =
        Boolean(text) ||
        Boolean(btn.getAttribute('aria-label')?.trim()) ||
        Boolean(btn.getAttribute('aria-labelledby')?.trim()) ||
        Boolean(btn.getAttribute('title')?.trim());
      if (!hasName) {
        unlabeledButtons.push(btn.className?.toString().slice(0, 60) || '(button)');
      }
    }

    const idCounts = new Map();
    for (const el of document.querySelectorAll('[id]')) {
      const id = el.id;
      if (!id) continue;
      idCounts.set(id, (idCounts.get(id) || 0) + 1);
    }
    const duplicateIds = [...idCounts.entries()].filter(([, n]) => n > 1).map(([id, n]) => `${id}(${n})`);

    const h1Count = document.querySelectorAll('h1').length;

    return {
      notFound,
      overflow,
      brokenImages,
      unlabeledControls,
      unlabeledButtons,
      duplicateIds,
      h1Count,
      title: document.title,
    };
  });

  if (state.notFound) issues.push(`404 / NotFound rendered on ${route}`);
  if (state.overflow.scrollWidth > state.overflow.clientWidth + 1) {
    issues.push(
      `Horizontal overflow (${mode}): ${state.overflow.scrollWidth}px > ${state.overflow.clientWidth}px`
    );
  }
  if (state.brokenImages.length > 0) {
    issues.push(`Broken images: ${state.brokenImages.join(', ')}`);
  }
  if (state.unlabeledControls.length > 0) {
    issues.push(`Unlabeled form controls: ${state.unlabeledControls.slice(0, 6).join(', ')}`);
  }
  if (state.unlabeledButtons.length > 0) {
    issues.push(`Unlabeled buttons: ${state.unlabeledButtons.length} (${state.unlabeledButtons.slice(0, 3).join('; ')})`);
  }
  if (state.duplicateIds.length > 0) {
    issues.push(`Duplicate IDs: ${state.duplicateIds.slice(0, 6).join(', ')}`);
  }
  if (state.h1Count === 0) {
    issues.push('Missing <h1> landmark');
  }
  return { issues, meta: { title: state.title, h1Count: state.h1Count, overflow: state.overflow } };
}

async function runInteractiveSmokeChecks(page, route) {
  const notes = [];
  if (route === '/login') {
    const emailVal = await page.locator('#identifier-input').inputValue().catch(() => null);
    const demoBtn = await page.locator('#login-try-demo').isVisible().catch(() => false);
    if (emailVal !== '') notes.push('Login email input was not empty on load');
    if (!demoBtn) notes.push('Demo sign-in button not visible on /login');
  } else if (route === '/forgot-password') {
    const hasIdentifier = await page.locator('#forgot-identifier-input').isVisible().catch(() => false);
    const hasCode = await page.locator('#forgot-code-input').isVisible().catch(() => false);
    if (!hasIdentifier || !hasCode) notes.push('Forgot-password recovery inputs missing');
  } else if (route === '/live-market') {
    const search = page.locator('input[type="search"], input[placeholder*="Search" i]').first();
    if ((await search.count()) > 0 && (await search.isVisible().catch(() => false))) {
      await search.fill('Paddy');
      await page.waitForTimeout(200);
      await search.fill('');
    }
  }
  return notes;
}

async function loginAsDemo(page, baseUrl, role) {
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.locator(role === 'farmer' ? '#login-role-farmer' : '#login-role-agronomist').click();
  await page.locator('#login-try-demo').click();
  const expected = role === 'farmer' ? /\/dashboard/ : /\/agronomist/;
  await page.waitForURL(expected, { timeout: 30_000 });
  await page.waitForSelector('main', { timeout: 15_000 });
}

async function loginAsAdmin(page, baseUrl) {
  const email = process.env.PW_ADMIN_EMAIL || process.env.LH_ADMIN_EMAIL;
  const password = process.env.PW_ADMIN_PASSWORD || process.env.LH_ADMIN_PASSWORD;
  if (!email || !password) return false;
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.fill('#identifier-input', email);
  await page.fill('#password-input', password);
  await page.click('#login-submit');
  await page.waitForURL(/\/admin/, { timeout: 30_000 });
  await page.waitForSelector('main', { timeout: 15_000 });
  return true;
}

async function logoutViaApiOrStorage(page, baseUrl) {
  await page.evaluate(async (url) => {
    try {
      await fetch(`${url}/api/auth/logout`, { method: 'POST', credentials: 'include' });
    } catch {
      // ignore
    }
    try {
      localStorage.removeItem('agriflux_user');
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      sessionStorage.clear();
    } catch {
      // ignore
    }
  }, baseUrl);
  const context = page.context();
  await context.clearCookies();
}

function extractFailingAudits(lhr, routeIsDisallowed) {
  const failing = [];
  const seen = new Set();
  for (const [catId, cat] of Object.entries(lhr.categories || {})) {
    for (const ref of cat.auditRefs || []) {
      const audit = lhr.audits?.[ref.id];
      if (!audit || seen.has(ref.id)) continue;
      if (audit.score === null || audit.score === 1) continue;
      if (audit.scoreDisplayMode === 'informative' || audit.scoreDisplayMode === 'notApplicable' || audit.scoreDisplayMode === 'manual') {
        continue;
      }
      if (ref.id === 'is-crawlable' && routeIsDisallowed) {
        continue;
      }
      if (catId === 'performance' && ref.weight === 0) continue;
      seen.add(ref.id);
      const itemCount = Array.isArray(audit.details?.items) ? audit.details.items.length : 0;
      const sampleTargets = Array.isArray(audit.details?.items)
        ? audit.details.items
            .slice(0, 3)
            .map((it) => it?.node?.selector || it?.url || it?.source?.url || it?.description || '')
            .filter(Boolean)
        : [];
      failing.push({
        category: catId,
        id: ref.id,
        title: audit.title,
        score: audit.score,
        displayValue: audit.displayValue || '',
        itemCount,
        sampleTargets,
      });
    }
  }
  return failing;
}

async function runLighthouseOnce(url, port, mode, saveHtmlPath) {
  const config = mode === 'desktop' ? desktopConfig : defaultConfig;
  const result = await lighthouse(
    url,
    {
      port,
      logLevel: 'error',
      output: saveHtmlPath ? ['json', 'html'] : ['json'],
      disableStorageReset: true,
      onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo', 'agentic-browsing'],
    },
    config
  );
  if (!result || !result.lhr) {
    throw new Error('Lighthouse did not return an LHR result.');
  }
  if (saveHtmlPath && Array.isArray(result.report)) {
    fs.writeFileSync(saveHtmlPath, result.report[1], 'utf8');
  } else if (saveHtmlPath) {
    fs.writeFileSync(saveHtmlPath, generateReport(result.lhr, 'html'), 'utf8');
  }
  return result.lhr;
}

function buildMarkdownSummary(summary) {
  const lines = [
    '# AgriFlux Lighthouse & Functional Audit Report',
    '',
    `- **Base URL:** \`${summary.baseUrl}\``,
    `- **Generated:** ${summary.generatedAt}`,
    `- **Modes:** ${summary.modes.join(', ')}`,
    `- **Themes:** ${summary.themes.join(', ')}`,
    `- **Total Runs:** ${summary.results.length}`,
    `- **Failed/Errored Runs:** ${summary.errorCount}`,
    '',
    '| Group | Route | Mode | Theme | Perf | A11y | BP | SEO | Agentic | Console | DOM Issues |',
    '|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|',
  ];

  for (const r of summary.results) {
    const seoText = r.intentionalRobotsDisallow ? `${r.scores.seo ?? '—'} (robots)` : `${r.scores.seo ?? '—'}`;
    lines.push(
      `| ${r.group} | \`${r.route}\` | ${r.mode} | ${r.theme} | ${r.scores.performance ?? '—'} | ${r.scores.accessibility ?? '—'} | ${r.scores.bestPractices ?? '—'} | ${seoText} | ${r.scores.agenticBrowsing ?? '—'} | ${r.consoleErrors.length} | ${r.domIssues.length} |`
    );
  }

  const withFindings = summary.results.filter(
    (r) => r.runtimeError || r.consoleErrors.length || r.domIssues.length || r.failingAudits.length
  );
  if (withFindings.length > 0) {
    lines.push('', '## Detailed Findings', '');
    for (const r of withFindings) {
      lines.push(`### ${r.group} \`${r.route}\` (${r.mode}, ${r.theme})`);
      if (r.runtimeError) lines.push(`- **Runtime Error:** ${r.runtimeError}`);
      for (const e of r.consoleErrors) lines.push(`- **Console:** ${e}`);
      for (const d of r.domIssues) lines.push(`- **DOM:** ${d}`);
      for (const f of r.failingAudits) {
        const extra = f.sampleTargets.length ? ` — e.g. \`${f.sampleTargets.join('`, `')}\`` : '';
        lines.push(`- **[${f.category}] \`${f.id}\`** (${f.displayValue || `score ${f.score}`}): ${f.title}${extra}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(opts.outDir, { recursive: true });

  const disallows = readRobotsDisallows();
  const parsedBase = new URL(opts.baseUrl);
  const portNum = Number(parsedBase.port || (parsedBase.protocol === 'https:' ? 443 : 80));

  let previewProc = null;
  if (opts.serve && !(await isServerReachable(opts.baseUrl))) {
    console.log(`Starting Vite preview server on port ${portNum}...`);
    previewProc = startPreviewServer(portNum);
    const ready = await waitForServer(opts.baseUrl, 25_000);
    if (!ready) {
      previewProc.kill();
      throw new Error(`Preview server did not become reachable at ${opts.baseUrl}`);
    }
  }

  const modes = opts.mode === 'both' ? ['mobile', 'desktop'] : [opts.mode];
  const themes = opts.theme === 'both' ? ['light', 'dark'] : [opts.theme];
  const groupsToRun = opts.routes
    ? [{ group: opts.group === 'all' ? 'custom' : opts.group, routes: opts.routes }]
    : opts.group === 'all'
      ? Object.entries(ROUTE_GROUPS).map(([group, routes]) => ({ group, routes }))
      : [{ group: opts.group, routes: ROUTE_GROUPS[opts.group] }];

  const chromePath = findChromeExecutable();
  if (!chromePath) {
    throw new Error('Could not find Chrome or Playwright Chromium executable. Set CHROME_PATH.');
  }
  console.log(`Using Chromium: ${chromePath}`);

  const chrome = await launchChrome({
    chromePath,
    chromeFlags: [
      '--headless=new',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-extensions',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${chrome.port}`);
  const context = browser.contexts()[0] || (await browser.newContext());
  const page = context.pages()[0] || (await context.newPage());

  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!text.includes('favicon')) consoleErrors.push(text);
    }
  });

  const results = [];
  const skippedGroups = [];

  try {
    for (const { group, routes } of groupsToRun) {
      if (group === 'farmer' || group === 'agronomist') {
        await logoutViaApiOrStorage(page, opts.baseUrl);
        try {
          console.log(`\nAuthenticating as demo ${group}...`);
          await loginAsDemo(page, opts.baseUrl, group);
        } catch (err) {
          console.warn(`SKIPPED group "${group}": demo sign-in failed (${err.message})`);
          skippedGroups.push({ group, reason: err.message });
          continue;
        }
      } else if (group === 'admin') {
        await logoutViaApiOrStorage(page, opts.baseUrl);
        try {
          const ok = await loginAsAdmin(page, opts.baseUrl);
          if (!ok) {
            console.warn('SKIPPED group "admin": set PW_ADMIN_EMAIL and PW_ADMIN_PASSWORD to audit admin routes.');
            skippedGroups.push({ group, reason: 'PW_ADMIN_EMAIL / PW_ADMIN_PASSWORD not set' });
            continue;
          }
        } catch (err) {
          console.warn(`SKIPPED group "admin": admin sign-in failed (${err.message})`);
          skippedGroups.push({ group, reason: err.message });
          continue;
        }
      } else if (group === 'public') {
        await logoutViaApiOrStorage(page, opts.baseUrl);
      }

      for (const theme of themes) {
        for (const mode of modes) {
          const viewport =
            mode === 'mobile'
              ? { width: 412, height: 823 }
              : { width: 1350, height: 940 };
          await page.setViewportSize(viewport);

          for (const route of routes) {
            const url = `${opts.baseUrl}${route}`;
            const routeIsDisallowed = isDisallowedByRobots(route, disallows);
            consoleErrors.length = 0;

            let domIssues = [];
            let failingAudits = [];
            let runtimeError = null;
            let scores = {
              performance: null,
              accessibility: null,
              bestPractices: null,
              seo: null,
              agenticBrowsing: null,
            };
            let metrics = {};

            try {
              await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 }).catch(() =>
                page.goto(url, { waitUntil: 'load', timeout: 30_000 })
              );
              await setThemeInPage(page, theme);
              await page.waitForTimeout(350);

              const dom = await runFunctionalDomChecks(page, route, mode);
              const smokeNotes = await runInteractiveSmokeChecks(page, route);
              domIssues = [...dom.issues, ...smokeNotes];

              const htmlPath = opts.html
                ? path.join(opts.outDir, `${group}_${sanitizeSlug(route)}_${mode}_${theme}.html`)
                : null;

              let lhr = null;
              let lastErr = null;
              for (let attempt = 1; attempt <= 2; attempt++) {
                try {
                  lhr = await runLighthouseOnce(url, chrome.port, mode, htmlPath);
                  if (lhr.runtimeError && /NO_FCP/i.test(lhr.runtimeError.code || lhr.runtimeError.message || '')) {
                    lastErr = new Error(lhr.runtimeError.message || lhr.runtimeError.code);
                    continue;
                  }
                  break;
                } catch (err) {
                  lastErr = err;
                }
              }

              if (!lhr) {
                throw lastErr || new Error('Lighthouse failed after retry');
              }
              if (lhr.runtimeError) {
                runtimeError = `${lhr.runtimeError.code}: ${lhr.runtimeError.message}`;
              }

              scores = {
                performance: pct(lhr.categories?.performance?.score),
                accessibility: pct(lhr.categories?.accessibility?.score),
                bestPractices: pct(lhr.categories?.['best-practices']?.score),
                seo: pct(lhr.categories?.seo?.score),
                agenticBrowsing: pct(lhr.categories?.['agentic-browsing']?.score),
              };
              metrics = {
                fcpMs: Math.round(lhr.audits?.['first-contentful-paint']?.numericValue || 0),
                lcpMs: Math.round(lhr.audits?.['largest-contentful-paint']?.numericValue || 0),
                tbtMs: Math.round(lhr.audits?.['total-blocking-time']?.numericValue || 0),
                cls: Number((lhr.audits?.['cumulative-layout-shift']?.numericValue || 0).toFixed(4)),
              };
              failingAudits = extractFailingAudits(lhr, routeIsDisallowed);
            } catch (err) {
              runtimeError = err.message || String(err);
            }

            const filteredConsole = consoleErrors.filter((e) =>
              route === '/forgot-password' ? !e.includes('501') : true
            );
            const row = {
              group,
              route,
              mode,
              theme,
              intentionalRobotsDisallow: routeIsDisallowed,
              scores,
              metrics,
              consoleErrors: [...filteredConsole],
              domIssues,
              failingAudits,
              runtimeError,
            };
            results.push(row);

            const seoDisplay = routeIsDisallowed ? `${scores.seo ?? '—'}*` : `${scores.seo ?? '—'}`;
            console.log(
              `[${group}] ${route} (${mode}/${theme}) => P:${scores.performance ?? 'ERR'} A:${scores.accessibility ?? 'ERR'} BP:${scores.bestPractices ?? 'ERR'} SEO:${seoDisplay} AG:${scores.agenticBrowsing ?? 'ERR'} | dom:${domIssues.length} console:${filteredConsole.length} audits:${failingAudits.length}${runtimeError ? ` ERR:${runtimeError}` : ''}`
            );
          }
        }
      }
    }
  } finally {
    await browser.close().catch(() => {});
    try {
      await Promise.resolve(chrome.kill());
    } catch {
      // ignore cleanup error
    }
    if (previewProc) {
      previewProc.kill('SIGTERM');
    }
  }

  const errorCount = results.filter(
    (r) => r.runtimeError || r.consoleErrors.length > 0 || r.domIssues.length > 0
  ).length;
  const summary = {
    baseUrl: opts.baseUrl,
    generatedAt: new Date().toISOString(),
    modes,
    themes,
    skippedGroups,
    errorCount,
    results,
  };

  fs.writeFileSync(path.join(opts.outDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
  fs.writeFileSync(path.join(opts.outDir, 'summary.md'), buildMarkdownSummary(summary), 'utf8');
  console.log(`\nSaved reports to ${path.relative(FRONTEND_ROOT, opts.outDir)}/summary.{json,md}`);

  if (opts.strict) {
    const thresholdFailures = [];
    for (const r of results) {
      if (r.runtimeError) thresholdFailures.push(`${r.route} (${r.mode}): runtime error ${r.runtimeError}`);
      if (r.consoleErrors.length) thresholdFailures.push(`${r.route} (${r.mode}): ${r.consoleErrors.length} console error(s)`);
      if (r.domIssues.length) thresholdFailures.push(`${r.route} (${r.mode}): ${r.domIssues.join('; ')}`);
      if (r.scores.performance !== null && r.scores.performance < opts.minPerf) {
        thresholdFailures.push(`${r.route} (${r.mode}): Perf ${r.scores.performance} < ${opts.minPerf}`);
      }
      if (r.scores.accessibility !== null && r.scores.accessibility < opts.minA11y) {
        thresholdFailures.push(`${r.route} (${r.mode}): A11y ${r.scores.accessibility} < ${opts.minA11y}`);
      }
      if (r.scores.bestPractices !== null && r.scores.bestPractices < opts.minBp) {
        thresholdFailures.push(`${r.route} (${r.mode}): BP ${r.scores.bestPractices} < ${opts.minBp}`);
      }
      if (!r.intentionalRobotsDisallow && r.scores.seo !== null && r.scores.seo < opts.minSeo) {
        thresholdFailures.push(`${r.route} (${r.mode}): SEO ${r.scores.seo} < ${opts.minSeo}`);
      }
      if (r.scores.agenticBrowsing !== null && r.scores.agenticBrowsing < opts.minAgentic) {
        thresholdFailures.push(`${r.route} (${r.mode}): Agentic ${r.scores.agenticBrowsing} < ${opts.minAgentic}`);
      }
    }
    if (thresholdFailures.length > 0) {
      console.error(`\nSTRICT AUDIT FAILED (${thresholdFailures.length}):`);
      for (const f of thresholdFailures.slice(0, 40)) console.error(`  - ${f}`);
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error('Lighthouse audit failed:', err);
  process.exit(1);
});
