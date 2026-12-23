// Browser-level verification for noadsdl-download-button.user.js
// (in-page downloads). Every page and every NoAdsDL API answer is fulfilled
// in-process; no public site or NoAdsDL endpoint is contacted. GM_xmlhttpRequest
// is provided by a small test polyfill on top of the intercepted network.
//
// Run (Playwright for Node installed anywhere outside the repo, e.g. a scratch dir):
//   npm install && CHROME_BIN=/path/to/chrome npm run test:browser
// Optional: SHOT_DIR=<dir> saves three screenshots of the panel there (SHOT_INFO=<file>: a real
// /api/video-info answer to show);
// NOBSDL_USERSCRIPT=<file> points the coexistence test at the NoBsDL userscript
// (default /srv/projects/nobsdl/tools/userscript/nobsdl-download-button.user.js;
// the test is skipped when that file is not there).
'use strict';

const fs = require('fs');
const path = require('path');
const {chromium} = require('playwright');

const ROOT = path.join(__dirname, '..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'noadsdl-download-button.user.js'), 'utf8');
// Polls every 2 s in production; the flows below run with a short interval.
// The interval test uses the real script.
const FAST = SCRIPT.replace('const POLL_INTERVAL_MS = 2000;', 'const POLL_INTERVAL_MS = 40;');
// 1.0.2+ ships with the Greasy Fork id (610011). The "no id" variant checks
// that the rating note stays off whenever LISTING_URL is empty.
const RATED = FAST;
if (!RATED.includes('const LISTING_URL = "https://greasyfork.org/scripts/610011";')) throw new Error('LISTING_URL is not the Greasy Fork id');
const NO_LISTING = FAST.replace('const LISTING_URL = "https://greasyfork.org/scripts/610011";', 'const LISTING_URL = "";');
const NOBSDL_FILE = process.env.NOBSDL_USERSCRIPT || '/srv/projects/nobsdl/tools/userscript/nobsdl-download-button.user.js';
const MB = 1024 * 1024;
let passed = 0;
let failed = 0;

function check(name, condition, detail) {
  if (condition) { console.log('[PASS] ' + name); passed += 1; }
  else { console.log('[FAIL] ' + name + (detail === undefined ? '' : '  (' + JSON.stringify(detail) + ')')); failed += 1; }
}

// Minimal GM_xmlhttpRequest on top of fetch (the userscript itself never calls fetch).
const GM_POLYFILL = `
  window.GM_xmlhttpRequest = function (opts) {
    fetch(opts.url, {method: opts.method || 'GET', headers: opts.headers || {}})
      .then(async (r) => opts.onload({status: r.status, responseText: await r.text()}))
      .catch(() => opts.onerror && opts.onerror({}));
  };
  window.__gmStore = {};
  window.__gmMenu = [];
  window.GM_getValue = (k, d) => (k in window.__gmStore ? window.__gmStore[k] : d);
  window.GM_setValue = (k, v) => { window.__gmStore[k] = v; };
  window.GM_registerMenuCommand = (label) => { window.__gmMenu.push(label); };
`;

const MOCK_PAGE = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main>Mock media page</main></body></html>';

function json(route, body, status) {
  return route.fulfill({status: status || 200, contentType: 'application/json', body: JSON.stringify(body)});
}

function text(page, selector) {
  return page.locator('#noadsdl-download-widget').locator(selector).textContent();
}

function shadow(page, selector) {
  return page.locator('#noadsdl-download-widget').locator(selector);
}

const HOSTS = new Set(['noadsdl.com', 'dl.noadsdl.com', 'nobsdl.com']);

// `calls` holds "<path+query>" for noadsdl.com and "dl:<path>" for dl.noadsdl.com;
// `headers` holds the request headers per call, in the same order.
async function setup(browser, {viewport, gm = true, api, html, contextOptions}) {
  const context = await browser.newContext(Object.assign({viewport: viewport || {width: 1280, height: 800}, acceptDownloads: true}, contextOptions || {}));
  const calls = [];
  const headers = [];
  const all = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (HOSTS.has(url.hostname)) {
      if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers: {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}});
      all.push(url.hostname + url.pathname + url.search);
      if (url.hostname === 'nobsdl.com') return json(route, {title: 'Other script fixture', is_supporter: false, video_formats: {'480p MP4': {format_id: '480', size_mb: 10}}});
      calls.push(url.hostname === 'dl.noadsdl.com' ? 'dl:' + url.pathname : url.pathname + url.search);
      headers.push(request.headers());
      return api(route, url, calls);
    }
    if (request.isNavigationRequest()) return route.fulfill({contentType: 'text/html', body: html || MOCK_PAGE});
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  return {context, page, calls, headers, all, errors, gm};
}

async function inject(page, gm, script) {
  if (gm) await page.addScriptTag({content: GM_POLYFILL});
  await page.addScriptTag({content: script || FAST});
  await page.waitForTimeout(150);
}

// What NoAdsDL's /api/video-info answers: video sizes are text ("~26.9" or "?"),
// audio sizes are numbers, no tier on audio, Supporter qualities listed apart.
const VIDEO_INFO = {
  success: true, platform: 'youtube', title: 'Fixture <b>title</b>', thumbnail: 'https://i.ytimg.com/x.jpg', duration: 212, upload_date: '20050424', uploader: 'jawed',
  video_formats: {
    '480p MP4': {format_id: '480', resolution: '854x480', size_mb: '~26.9', bitrate: 900},
    '720p MP4': {format_id: '720', resolution: '1280x720', size_mb: '?', bitrate: 1800},
    '1080p MP4': {format_id: '1080', resolution: '1920x1080', size_mb: '~214.5', bitrate: 3600},
  },
  supporter_video_formats: {'2160p MP4': {format_id: '2160', resolution: '3840x2160', size_mb: '~900.1', bitrate: 12000}},
  audio_formats: {
    '128 kbps MP3': {format_id: null, bitrate: 128, size_mb: 3.3},
    '256 kbps MP3': {format_id: null, bitrate: 256, size_mb: 6.6},
    '320 kbps MP3': {format_id: null, bitrate: 320, size_mb: 8.2},
  },
  is_supporter: false, free_limit_mb: 500,
};
const CARDS_FREE = [['480p', false], ['720p', false], ['1080p', false], ['2160p', true], ['128 kbps', false], ['256 kbps', false], ['320 kbps', false]];

// A free job: processing without any progress first (a short job may never report any),
// then the integer percent with its phase, then merge, then ready.
const FREE_POLLS = [
  {ok: true, status: 'processing', job_id: 'fixturejob1', message: 'Preparing MP4...'},
  {ok: true, status: 'processing', job_id: 'fixturejob1', message: 'Downloading video... 20 of 80 MB', progress: 42, phase: 'video'},
  {ok: true, status: 'processing', job_id: 'fixturejob1', message: 'Merging video and audio...', progress: 97, phase: 'merge'},
  {ok: true, status: 'ready', job_id: 'fixturejob1', filename: 'fixture.mp4', size_bytes: 1234, direct_url: '/api/free-download/file/fixturejob1'},
];

// `gate` (optional) holds the status answers back: {limit: n} serves polls[0..n] only.
function happyApi(script, videoInfo, gate) {
  const polls = script || FREE_POLLS;
  let poll = 0;
  return (route, url) => {
    if (url.pathname === '/api/video-info') return json(route, videoInfo || VIDEO_INFO);
    if (url.pathname === '/download') return json(route, {ok: true, async: true, free_async: true, job_id: 'fixturejob1', status: 'processing', status_url: '/api/free-download/status/fixturejob1'});
    if (url.pathname === '/api/free-download/status/fixturejob1') return json(route, polls[Math.min(poll++, gate ? gate.limit : polls.length - 1)]);
    // The job is one-shot on NoAdsDL: the file is an attachment answered once.
    if (url.pathname === '/api/free-download/file/fixturejob1') {
      return route.fulfill({status: 200, headers: {'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="fixture.mp4"'}, body: 'mp4-bytes'});
    }
    return route.fulfill({contentType: 'text/html', body: '<h1>NoAdsDL page</h1>'});
  };
}

const READY_ONLY = [{ok: true, status: 'ready', job_id: 'fixturejob1', filename: 'fixture.mp4', size_bytes: 1234, direct_url: '/api/free-download/file/fixturejob1'}];

// A Supporter job: noadsdl.com starts it and answers with absolute dl.noadsdl.com links.
const SUP_ID = '0123456789abcdef0123456789abcdef';
function supporterApi(statuses) {
  let poll = 0;
  return (route, url) => {
    if (url.hostname === 'dl.noadsdl.com') {
      if (url.pathname === '/status/' + SUP_ID) return json(route, statuses[Math.min(poll++, statuses.length - 1)]);
      if (url.pathname === '/file/' + SUP_ID) {
        return route.fulfill({status: 200, headers: {'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="supporter.mp4"'}, body: 'mp4-bytes'});
      }
      return route.fulfill({status: 404, body: ''});
    }
    if (url.pathname === '/api/video-info') return json(route, Object.assign({}, VIDEO_INFO, {is_supporter: true}));
    if (url.pathname === '/download') {
      return json(route, {ok: true, async: true, supporter: true, file_id: SUP_ID, direct_url: 'https://dl.noadsdl.com/file/' + SUP_ID,
        status_url: 'https://dl.noadsdl.com/status/' + SUP_ID, status: 'queued'});
    }
    return route.fulfill({contentType: 'text/html', body: '<h1>NoAdsDL page</h1>'});
  };
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome', args: ['--no-sandbox']});

  // 1. Full in-page flow on a YouTube video (free session).
  {
    const gate = {limit: 0};
    const {context, page, calls, headers, errors} = await setup(browser, {api: happyApi(null, null, gate)});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    check('nothing is requested before the user opens the panel', calls.length === 0, calls);
    check('dock offers one in-page Download button', (await shadow(page, '.dock .btn-primary').textContent()) === 'Download');
    check('the panel has no link to /apps (NoAdsDL has no apps)', (await shadow(page, 'a[href*="/apps"]').count()) === 0);

    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    check('opening lists formats via /api/video-info only, with just the url (no intent, no prefer)', calls.length === 1 && calls[0] === '/api/video-info?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ', calls);
    check('untrusted title is rendered as text, never markup', (await shadow(page, '.title').textContent()) === 'Fixture <b>title</b>' && (await shadow(page, '.title b').count()) === 0);
    const cards = await shadow(page, '.card').evaluateAll((els) => els.map((e) => [e.querySelector('.q').textContent, e.classList.contains('locked')]));
    check('real choices; only the Supporter quality is locked', JSON.stringify(cards) === JSON.stringify(CARDS_FREE), cards);
    const sizes = await shadow(page, '.card .s').allTextContents();
    check('sizes are parsed from "~26.9" text; an unknown size ("?") shows no number, not NaN', JSON.stringify(sizes) === JSON.stringify(['~27 MB', 'MP4', '~215 MB', '~900 MB · 🔒 Supporter', '~3.3 MB', '~6.6 MB', '~8.2 MB']), sizes);
    check('locked choice is explained honestly', (await shadow(page, '.note').textContent()).includes('Locked qualities need a paid NoAdsDL Supporter key'));
    check('locked card keeps its size next to the lock', (await shadow(page, '.card.locked .s').textContent()) === '~900 MB · 🔒 Supporter');
    check('before any 🔒 click, "Already paid? Refresh" is a small inline link, not a full-width button',
      (await shadow(page, '.note .linkbtn').textContent()) === 'Already paid? Refresh' && (await shadow(page, '.body .row .btn-ghost').count()) === 0);

    const popupPromise = context.waitForEvent('page');
    await shadow(page, '.card.locked').click();
    const popup = await popupPromise;
    await popup.waitForURL('https://noadsdl.com/supporter', {timeout: 5000}).catch(() => {});
    check('a locked choice opens the Supporter page and starts no job', popup.url() === 'https://noadsdl.com/supporter' && !calls.some((c) => c.startsWith('/download')), {url: popup.url(), calls});
    await popup.close();

    const downloadPromise = page.waitForEvent('download');
    await shadow(page, '.card:not(.locked)').nth(2).click();
    // First answers report no progress at all: an honest indeterminate bar, no percentage.
    await page.waitForFunction(() => {
      const t = document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line');
      return t && /^Downloading on NoAdsDL…/.test(t.textContent);
    });
    check('no progress reported: indeterminate bar and no percentage', await shadow(page, '.bar').evaluate((n) => n.classList.contains('waiting') && !n.classList.contains('measured'))
      && !/%/.test(await text(page, '.status-line')), await text(page, '.status-line'));
    check('the progress bar has no value while nothing is measured', (await shadow(page, '.track').getAttribute('aria-valuenow')) === null);
    // Measured progress from the integer percent.
    gate.limit = 1;
    await page.waitForFunction(() => {
      const t = document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line');
      return t && t.textContent === 'Downloading on NoAdsDL… 42%';
    });
    const bar42 = await shadow(page, '.bar').evaluate((n) => [n.className, n.style.width]);
    check('the integer progress is shown as a measured percentage', bar42[0].includes('measured') && bar42[1] === '42%', bar42);
    check('the progress bar exposes the real value', (await shadow(page, '.track').getAttribute('aria-valuenow')) === '42');
    // Merge reports no percentage: a working bar, no number.
    gate.limit = 2;
    await page.waitForFunction(() => {
      const t = document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line');
      return t && /^Merging video and audio…/.test(t.textContent);
    });
    check('merging: a working bar and no percentage', await shadow(page, '.bar').evaluate((n) => n.classList.contains('working')) && !/%/.test(await text(page, '.status-line')));
    // Close mid-job: the job keeps going and the dock shows progress.
    await shadow(page, '.head .btn-icon').click();
    gate.limit = 3;
    const download = await downloadPromise;
    check('the finished file is saved as a browser download', download.suggestedFilename() === 'fixture.mp4');
    check('the media page itself stays in place', page.url() === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', page.url());
    const job = calls.find((c) => c.startsWith('/download?'));
    check('job sends the chosen format_id, async, and nothing else', job === '/download?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ&format=mp4&async=1&format_id=1080', job);
    await page.waitForFunction(() => document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.dock .btn-primary').textContent === '✓ Saved');
    check('closing the panel did not cancel the download; dock shows it saved', true);
    await shadow(page, '.dock .btn-primary').click();
    check('reopening keeps the result view', (await shadow(page, '.result-ok').count()) === 1);
    check('no "save again" link: the file is one-shot on NoAdsDL, so only "Download another format" is offered',
      (await shadow(page, '.result-ok ~ .row .btn').count()) === 1 && (await shadow(page, '.row .btn').first().textContent()) === 'Download another format' && (await shadow(page, 'a.btn').count()) === 0);
    check('no rating note while the script has no listing id', (await shadow(page, '.rate').count()) === 0 && await page.evaluate(() => window.__gmStore['noadsdl.savedCount'] === 1));
    check('finished bar is full and plain (no result-box styling)', await shadow(page, '.bar').evaluate((n) => n.className === 'bar done' && getComputedStyle(n).paddingTop === '0px'));
    // "Didn't start?": a NEW job for the same choice (the file is one-shot, never asked for twice).
    check('a small "Didn\'t start? Get the file again" link is shown, as a button and not as a file link', (await shadow(page, '.result-ok ~ .note .linkbtn').textContent()) === 'Didn’t start? Get the file again' && (await shadow(page, 'a[href*="free-download/file"]').count()) === 0);
    const jobsBefore = calls.filter((c) => c.startsWith('/download?')).length;
    const secondDownload = page.waitForEvent('download');
    await shadow(page, '.result-ok ~ .note .linkbtn').click();
    await secondDownload;
    check('it starts a new job with the same format, not a second request for the old file', jobsBefore === 1 && calls.filter((c) => c.startsWith('/download?')).length === 2 && calls.filter((c) => c.startsWith('/download?')).every((c) => c === job), calls);
    await shadow(page, '.result-ok').waitFor();
    // The script's own requests (GM_xmlhttpRequest); the Supporter page and the file are browser navigations.
    const own = headers.filter((h, i) => /^\/(?:api\/(?:video-info|free-download\/status)|download\?)/.test(calls[i]));
    check('every request to noadsdl.com carries X-NoAdsDL-Client: userscript', own.length >= 5 && own.every((h) => h['x-noadsdl-client'] === 'userscript'), own.map((h) => h['x-noadsdl-client']));
    check('the analytics-session header is never sent', own.every((h) => !Object.keys(h).some((k) => /analytics/i.test(k))));
    check('no page errors', errors.length === 0, errors);
    await context.close();
  }

  // 1x. Over-limit and unknown sizes: a free quality over the limit + 10 % is locked (like the site),
  // a small one and an unknown one are not; a long MP3 over 100 MB is locked; a Supporter session locks nothing.
  {
    const info = Object.assign({}, VIDEO_INFO, {
      free_limit_mb: 500,
      video_formats: {
        '480p MP4': {format_id: '480', size_mb: '~120.0'}, '720p MP4': {format_id: '720', size_mb: '?'},
        '1080p MP4': {format_id: '1080', size_mb: '~551.0'}, '1080p alt': {format_id: '1081', size_mb: '~549.9', height: 1080},
      },
      supporter_video_formats: {},
      audio_formats: {'128 kbps MP3': {bitrate: 128, size_mb: 99.9}, '320 kbps MP3': {bitrate: 320, size_mb: 250.4}},
    });
    for (const supporter of [false, true]) {
      const {context, page} = await setup(browser, {api: happyApi(null, Object.assign({}, info, {is_supporter: supporter}))});
      await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await inject(page, true);
      await shadow(page, '.dock .btn-primary').click();
      await shadow(page, '.card').first().waitFor();
      const cards = await shadow(page, '.card').evaluateAll((els) => els.map((e) => [e.querySelector('.q').textContent, e.classList.contains('locked')]));
      const want = supporter
        ? [['480p', false], ['720p', false], ['1080p', false], ['1080p', false], ['128 kbps', false], ['320 kbps', false]]
        : [['480p', false], ['720p', false], ['1080p', false], ['1080p', true], ['128 kbps', false], ['320 kbps', true]];
      // The two 1080p cards sort by order of arrival; compare as a set of (title, locked) pairs.
      const norm = (list) => JSON.stringify(list.map((c) => c.join('|')).sort());
      check('size locks (' + (supporter ? 'Supporter' : 'free') + ' session): over limit x1.10 and over 100 MB MP3 locked, unknown size open', norm(cards) === norm(want), cards);
      await context.close();
    }
  }

  // 1y. Supporter job: noadsdl.com starts it and hands over absolute dl.noadsdl.com links; status and file come from there.
  {
    const statuses = [
      {ok: true, file_id: SUP_ID, status: 'queued', phase: 'queued', progress_percent: 0, queue_position: 2, direct_url: 'https://dl.noadsdl.com/file/' + SUP_ID},
      {ok: true, file_id: SUP_ID, status: 'downloading', phase: 'Downloading on the private Supporter backend', progress_percent: 37.5, downloaded_mb: 75, total_mb: 200, speed_bps: 5 * MB, eta: 25},
      {ok: true, file_id: SUP_ID, status: 'downloading', phase: 'Merging video and audio (large files can take a minute or two)', progress_percent: 99, downloaded_mb: 200, total_mb: 200, speed_bps: 0, eta: null},
      {ok: true, file_id: SUP_ID, status: 'ready', phase: 'ready', progress_percent: 100, direct_url: 'https://dl.noadsdl.com/file/' + SUP_ID, size_mb: 200, filename: 'supporter.mp4'},
    ];
    const {context, page, calls, headers, errors} = await setup(browser, {api: supporterApi(statuses)});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    check('a Supporter session sees nothing locked and the Supporter note', (await shadow(page, '.card.locked').count()) === 0 && (await text(page, '.note')) === '✓ Supporter active on this browser.');
    const downloadPromise = page.waitForEvent('download');
    await shadow(page, '.card', ).nth(3).click();
    await page.waitForFunction(() => {
      const t = document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line');
      return t && t.textContent.startsWith('37% · 75.0 MB of 200 MB · 5.0 MB/s · ~25s left');
    });
    check('Supporter progress shows the measured numbers from dl.noadsdl.com', true);
    const download = await downloadPromise;
    check('the Supporter file is saved from dl.noadsdl.com', download.suggestedFilename() === 'supporter.mp4' && download.url() === 'https://dl.noadsdl.com/file/' + SUP_ID, download.url());
    check('status was polled on dl.noadsdl.com, the job started on noadsdl.com', calls.filter((c) => c === 'dl:/status/' + SUP_ID).length >= 3 && calls.some((c) => c.startsWith('/download?')), calls);
    const dlHeaders = headers.filter((h, i) => calls[i].startsWith('dl:'));
    check('the Supporter download server gets no extra header', dlHeaders.length >= 3 && dlHeaders.every((h) => !h['x-noadsdl-client']));
    check('no page errors in the Supporter flow', errors.length === 0, errors);
    await context.close();
  }

  // 1z. A status link that is not an allowed NoAdsDL link is never followed.
  {
    const api = (route, url) => {
      if (url.pathname === '/api/video-info') return json(route, VIDEO_INFO);
      if (url.pathname === '/download') return json(route, {ok: true, async: true, supporter: true, status_url: 'https://evil.example/status/' + SUP_ID});
      return route.fulfill({status: 404, body: ''});
    };
    const {context, page, all} = await setup(browser, {api});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().click();
    await shadow(page, '.error').waitFor();
    check('an unexpected status link gives an error and no request leaves for it', (await text(page, '.error')).includes('unexpected answer') && !all.some((c) => c.includes('evil')), all);
    await context.close();
  }

  // 1p. Page token: when NoAdsDL answers 403 {error: "page_token"}, the script fetches /api/page-token once and repeats the request once.
  {
    let issued = false;
    let tokenCalls = 0;
    const base = happyApi(READY_ONLY);
    const api = (route, url, calls) => {
      if (url.pathname === '/api/page-token') { issued = true; tokenCalls += 1; return json(route, {ok: true, ttl: 7200}); }
      if ((url.pathname === '/api/video-info' || url.pathname === '/download') && !issued) {
        const msg = 'Please use the website: open noadsdl.com in your browser and try again.';
        return json(route, {status: 'error', error: 'page_token', detail: msg, message: msg, expected: true, supporter_cta: false, suggested_action: 'use_website'}, 403);
      }
      return base(route, url, calls);
    };
    const {context, page, calls, errors} = await setup(browser, {api});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    check('page-token mode "on": the formats still list (token fetched once, request repeated once)', tokenCalls === 1 && calls.filter((c) => c.startsWith('/api/video-info')).length === 2, calls);
    const downloadPromise = page.waitForEvent('download');
    await shadow(page, '.card:not(.locked)').first().click();
    await downloadPromise;
    check('and the download job runs without another token call', tokenCalls === 1 && calls.filter((c) => c.startsWith('/download')).length === 1, calls);
    check('no page errors with page-token mode on', errors.length === 0, errors);
    await context.close();
  }
  {
    const api = (route, url) => {
      if (url.pathname === '/api/page-token') return json(route, {ok: true, ttl: 7200});
      const msg = 'Please use the website: open noadsdl.com in your browser and try again.';
      return json(route, {status: 'error', error: 'page_token', detail: msg, message: msg, expected: true, supporter_cta: false, suggested_action: 'use_website'}, 403);
    };
    const {context, page, calls} = await setup(browser, {api});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.error').waitFor();
    check('a page token that still does not work shows the server message after one retry, no loop', (await text(page, '.error')).includes('open noadsdl.com') && calls.length === 3, calls);
    await context.close();
  }

  // 1q. Polling interval: the shipped script asks for the job status every 2 s (100 requests a minute per IP, polls included).
  {
    const stamps = [];
    const base = happyApi([{ok: true, status: 'processing', job_id: 'fixturejob1'}, {ok: true, status: 'processing', job_id: 'fixturejob1'}, {ok: true, status: 'processing', job_id: 'fixturejob1'}, READY_ONLY[0]]);
    const api = (route, url, calls) => { if (url.pathname.startsWith('/api/free-download/status/')) stamps.push(Date.now()); return base(route, url, calls); };
    const {context, page} = await setup(browser, {api});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true, SCRIPT);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    const downloadPromise = page.waitForEvent('download', {timeout: 15000});
    await shadow(page, '.card:not(.locked)').first().click();
    await downloadPromise;
    const gaps = stamps.slice(1).map((t, i) => t - stamps[i]);
    check('status polls are 2 s apart', stamps.length === 4 && gaps.every((g) => g >= 1900 && g < 3200), gaps);
    await context.close();
  }

  // 1a. A pass bought after a 🔒 click unlocks the panel when the
  // user comes back to the tab, without a page reload.
  {
    let supporter = false;
    const api = (route, url) => {
      if (url.pathname === '/api/video-info') return json(route, Object.assign({}, VIDEO_INFO, {is_supporter: supporter}));
      return route.fulfill({contentType: 'text/html', body: '<h1>NoAdsDL page</h1>'});
    };
    const {context, page, calls, errors} = await setup(browser, {api});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    const infoCalls = () => calls.filter((c) => c.startsWith('/api/video-info')).length;
    const returnToTab = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));

    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    await returnToTab();
    await page.waitForTimeout(200);
    check('coming back to the tab without a 🔒 click sends nothing', infoCalls() === 1, calls);
    check('the lock note offers "Already paid? Refresh" as a small inline link', (await shadow(page, '.note .linkbtn').textContent()) === 'Already paid? Refresh' && (await shadow(page, '.body .row .btn-ghost').count()) === 0);

    const popupPromise = context.waitForEvent('page');
    await shadow(page, '.card.locked').click();
    const popup = await popupPromise;
    await popup.close();
    supporter = true;                       // the pass is bought in that tab
    await page.bringToFront();
    await returnToTab();
    await page.waitForFunction(() => {
      const r = document.getElementById('noadsdl-download-widget').shadowRoot;
      return r.querySelectorAll('.card').length === 7 && !r.querySelector('.card.locked');
    });
    check('back on the tab after paying: formats listed again, nothing locked', infoCalls() === 2, calls);
    check('the panel says Supporter is active', (await shadow(page, '.note').textContent()) === '✓ Supporter active on this browser.');
    await returnToTab();
    await page.waitForTimeout(200);
    check('once Supporter is seen, coming back again sends nothing', infoCalls() === 2, calls);
    await context.close();
    check('no page errors in the Supporter re-check flow', errors.length === 0, errors);
  }

  // 1a2. "Already paid? Refresh" lists the formats again by hand.
  {
    let supporter = false;
    const api = (route, url) => {
      if (url.pathname === '/api/video-info') return json(route, Object.assign({}, VIDEO_INFO, {is_supporter: supporter}));
      return route.fulfill({contentType: 'text/html', body: '<h1>NoAdsDL page</h1>'});
    };
    const {context, page, calls} = await setup(browser, {api});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card.locked').waitFor();
    supporter = true;
    await shadow(page, '.note .linkbtn').click();
    await page.waitForFunction(() => {
      const r = document.getElementById('noadsdl-download-widget').shadowRoot;
      return r.querySelectorAll('.card').length === 7 && !r.querySelector('.card.locked');
    });
    check('"Already paid? Refresh" re-lists and unlocks', calls.filter((c) => c.startsWith('/api/video-info')).length === 2, calls);
    await context.close();
  }

  // 1b. With a Greasy Fork id set, the third saved file asks once for a rating; "Not now" sticks.
  async function rateNoteAfterSave(store, script) {
    const {context, page} = await setup(browser, {api: happyApi(READY_ONLY)});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await page.addScriptTag({content: GM_POLYFILL + 'Object.assign(window.__gmStore, ' + JSON.stringify(store) + ');'});
    await page.addScriptTag({content: script || RATED});
    await page.waitForTimeout(150);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    const downloadPromise = page.waitForEvent('download');
    await shadow(page, '.card:not(.locked)').first().click();
    await downloadPromise;
    await shadow(page, '.result-ok').waitFor();
    return {context, page, count: await shadow(page, '.rate').count()};
  }
  {
    const r = await rateNoteAfterSave({'noadsdl.savedCount': 2});
    check('the third saved file shows one rating note', r.count === 1);
    check('the note links to the Greasy Fork feedback page in a new tab', await shadow(r.page, '.rate a').evaluate((a) => a.href === 'https://greasyfork.org/scripts/610011/feedback' && a.target === '_blank'));
    await shadow(r.page, '.rate .linkbtn').click();
    check('"Not now" removes the note and remembers it', (await shadow(r.page, '.rate').count()) === 0 && await r.page.evaluate(() => window.__gmStore['noadsdl.rateState'] === 'later' && window.__gmStore['noadsdl.savedCount'] === 3));
    await r.context.close();
  }
  // 1c. Following the rating link also ends the note for good.
  {
    const r = await rateNoteAfterSave({'noadsdl.savedCount': 5});
    await shadow(r.page, '.rate a').waitFor();
    const popupPromise = r.context.waitForEvent('page');
    await shadow(r.page, '.rate a').click();
    await (await popupPromise).close();
    check('"Rate it" opens the listing and the note never comes back', (await shadow(r.page, '.rate').count()) === 0 && await r.page.evaluate(() => window.__gmStore['noadsdl.rateState'] === 'done'));
    await r.context.close();
  }
  // 1c2. After "Not now" the note comes back once, after the 15th file; "done" never asks.
  {
    const r = await rateNoteAfterSave({'noadsdl.savedCount': 13, 'noadsdl.rateState': 'later'});
    check('after "Not now" the 14th file shows no note', r.count === 0);
    await r.context.close();
  }
  {
    const r = await rateNoteAfterSave({'noadsdl.savedCount': 14, 'noadsdl.rateState': 'later'});
    check('after "Not now" the 15th file asks once more', r.count === 1);
    await shadow(r.page, '.rate .linkbtn').click();
    check('the second "Not now" ends it for good', (await shadow(r.page, '.rate').count()) === 0 && await r.page.evaluate(() => window.__gmStore['noadsdl.rateState'] === 'done'));
    await r.context.close();
  }
  {
    const r = await rateNoteAfterSave({'noadsdl.savedCount': 40, 'noadsdl.rateState': 'done'});
    check('"done" never shows the note again', r.count === 0);
    await r.context.close();
  }
  // 1c3. The shipped 1.0.0 has no listing id: the note stays off, whatever the count, and links nowhere.
  for (const store of [{'noadsdl.savedCount': 2}, {'noadsdl.savedCount': 14, 'noadsdl.rateState': 'later'}, {'noadsdl.savedCount': 40}]) {
    const r = await rateNoteAfterSave(store, NO_LISTING);
    check('empty LISTING_URL: no rating note after save #' + (store['noadsdl.savedCount'] + 1), r.count === 0 && (await shadow(r.page, 'a[href*="greasyfork"]').count()) === 0);
    await r.context.close();
  }
  // 1d. Buttons on videos: a YouTube thumbnail on the home page (no corner
  // button there) and a video in an X timeline open the panel for exactly
  // that clip; hovering alone sends nothing; avatars and photos get none.
  {
    const html = '<!doctype html><html><body style="margin:0">'
      + '<a id="thumb" href="/watch?v=abcdefghijk&list=PLabcdefghijkl&pp=xyz" style="position:absolute;left:20px;top:20px;width:320px;height:180px;display:block"><img alt="" style="width:320px;height:180px;display:block;background:#333"></a>'
      + '<a id="title" href="/watch?v=zzzzzzzzzzz" style="position:absolute;left:20px;top:220px;width:320px;height:40px;display:block">Title only</a>'
      + '<a id="channel" href="/@someone" style="position:absolute;left:400px;top:20px;width:160px;height:160px;display:block"><img alt="" style="width:160px;height:160px;display:block"></a>'
      + '</body></html>';
    const {context, page, calls, errors} = await setup(browser, {api: happyApi(), html});
    await page.goto('https://www.youtube.com/');
    await inject(page, true);
    const button = page.locator('#noadsdl-video-button');
    check('no corner button on the YouTube home page', (await page.locator('#noadsdl-download-widget').count()) === 0);
    await page.mouse.move(150, 100);
    await button.waitFor({state: 'visible', timeout: 3000}).catch(() => {});
    check('hovering a thumbnail shows the Download button on it', await button.isVisible());
    const box = await button.boundingBox();
    check('the button sits at the thumbnail\'s top-left corner', box && Math.abs(box.x - 28) <= 2 && Math.abs(box.y - 28) <= 2, box);
    await page.mouse.move(150, 240);
    await page.waitForTimeout(500);
    check('a title link without a picture gets no button', !(await button.isVisible()));
    await page.mouse.move(480, 100);
    await page.waitForTimeout(500);
    check('a channel avatar gets no button', !(await button.isVisible()));
    check('hovering sends nothing', calls.length === 0, calls);
    await page.mouse.move(150, 100);
    await button.waitFor({state: 'visible'});
    await button.locator('button').click();
    await shadow(page, '.card').first().waitFor();
    check('the panel lists formats for that bare video only', calls.length === 1 && calls[0].startsWith('/api/video-info?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabcdefghijk'), calls);
    check('the picked video stays open while the page has no video of its own', await (async () => { await page.waitForTimeout(1600); return (await shadow(page, '.panel:not([hidden])').count()) === 1; })());
    check('no page errors on the YouTube home page', errors.length === 0, errors);
    await context.close();
  }
  {
    const html = '<!doctype html><html><body style="margin:0">'
      + '<article style="position:absolute;left:20px;top:20px;width:520px"><a href="/someone"><img alt="" style="width:40px;height:40px"></a> <a href="/someone/status/1790000000000000001">2h</a>'
      + '<div style="width:480px;height:270px"><video muted style="width:480px;height:270px;background:#000"></video></div></article>'
      + '<article style="position:absolute;left:20px;top:380px;width:520px"><a href="/other/status/1790000000000000002">3h</a>'
      + '<a href="/other/status/1790000000000000002/photo/1" style="display:block;width:480px;height:200px"><img alt="" style="width:480px;height:200px;display:block"></a></article>'
      + '</body></html>';
    const {context, page, calls} = await setup(browser, {api: happyApi(), html});
    await page.goto('https://x.com/home');
    await inject(page, true);
    const button = page.locator('#noadsdl-video-button');
    await page.mouse.move(300, 500);
    await page.waitForTimeout(500);
    check('an X photo gets no button', !(await button.isVisible()));
    await page.mouse.move(300, 150);
    await button.waitFor({state: 'visible', timeout: 3000}).catch(() => {});
    check('a video in an X timeline gets the button', await button.isVisible());
    await button.locator('button').click();
    await shadow(page, '.card').first().waitFor();
    check('it opens the post around that video', calls.some((c) => c.startsWith('/api/video-info?url=https%3A%2F%2Fx.com%2Fsomeone%2Fstatus%2F1790000000000000001')), calls);
    await context.close();
  }

  {
    // Live YouTube keeps an unrelated a#thumbnail underneath the main player
    // (seen 2026-10-11); the player on top must win, even before playback.
    const html = '<!doctype html><html><body style="margin:0">'
      + '<a id="thumbnail" href="/watch?v=wrongwrong1" style="position:absolute;left:20px;top:20px;width:640px;height:360px;display:block"><img alt="" style="width:640px;height:360px;display:block"></a>'
      + '<div id="movie_player" style="position:absolute;left:20px;top:20px;width:640px;height:360px;background:#000"><video style="position:absolute;top:-500px;width:640px;height:360px"></video></div>'
      + '</body></html>';
    const {context, page, calls} = await setup(browser, {api: happyApi(), html});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghijkl&t=30s');
    await inject(page, true);
    await page.mouse.move(300, 200);
    const button = page.locator('#noadsdl-video-button');
    await button.waitFor({state: 'visible', timeout: 3000}).catch(() => {});
    check('the main YouTube player gets the button before it plays', await button.isVisible());
    await button.locator('button').click();
    await shadow(page, '.card').first().waitFor();
    check('it is for the page\'s own video, without the playlist, not the thumbnail underneath', calls.some((c) => c === '/api/video-info?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ') && !calls.some((c) => c.includes('wrongwrong1')), calls);
    await context.close();
  }


  // 1e. A Chinese browser gets the panel in Chinese; numbers and sizes stay as measured.
  {
    const {page, context, errors} = await setup(browser, {api: happyApi(), contextOptions: {locale: 'zh-CN'}});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    check('zh-CN: the dock says 下载', (await shadow(page, '.dock .btn-primary').textContent()) === '下载');
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    const headings = await shadow(page, '.section h4').allTextContents();
    check('zh-CN: format groups are translated', JSON.stringify(headings) === JSON.stringify(['视频 · MP4', '音频 · MP3']), headings);
    check('zh-CN: the Supporter note is translated around its link', (await shadow(page, '.note').textContent()) === '🔒 锁定的画质需要付费的NoAdsDL Supporter 密钥。其他全部免费。 已付款？刷新');
    check('zh-CN: the footer link names NoAdsDL', (await shadow(page, '.foot a').first().textContent()).includes('NoAdsDL'));
    const downloadPromise = page.waitForEvent('download');
    await shadow(page, '.card:not(.locked)').first().click();
    await page.waitForFunction(() => {
      const t = document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line');
      return t && t.textContent.includes('42%');
    });
    check('zh-CN: measured progress is translated and keeps its number', (await shadow(page, '.status-line').textContent()) === '正在 NoAdsDL 上下载… 42%');
    check('zh-CN: the steps are translated', JSON.stringify(await shadow(page, '.steps li').allTextContents()) === JSON.stringify(['排队', '下载', '处理', '完成']));
    await downloadPromise;
    await shadow(page, '.result-ok').waitFor();
    check('zh-CN: the result is translated', (await shadow(page, '.result-ok').textContent()).startsWith('✅ 文件已就绪'));
    check('zh-CN: no page errors', errors.length === 0, errors);
    await context.close();
  }
  // 2. Stale format: backend asks to choose again -> Refresh formats, no blind retry.
  {
    const api = (route, url) => {
      if (url.pathname === '/api/video-info') return json(route, VIDEO_INFO);
      if (url.pathname === '/download') return json(route, {error: 'format_unavailable', detail: 'This exact format is not available anymore. Please choose another quality.', suggested_action: 'choose_another_quality', supporter_cta: false}, 409);
      return route.fulfill({status: 404, body: ''});
    };
    const {context, page, calls} = await setup(browser, {api});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().click();
    await shadow(page, '.error').waitFor();
    check('backend error message is shown', (await shadow(page, '.error').textContent()).includes('not available anymore'));
    check('stale format offers Refresh formats', (await shadow(page, '.row .btn-primary').textContent()) === 'Refresh formats');
    check('no Supporter CTA when the backend says supporter_cta=false', (await shadow(page, 'a[href="https://noadsdl.com/supporter"]').count()) === 0);
    await shadow(page, '.row .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    check('refresh re-reads formats instead of resubmitting the same job', calls.filter((c) => c.startsWith('/api/video-info')).length === 2 && calls.filter((c) => c.startsWith('/download')).length === 1, calls);
    await context.close();
  }


  // 3. No GM transport -> plain MP4/MP3 links to NoAdsDL's own page, no requests.
  {
    const {context, page, calls} = await setup(browser, {api: happyApi()});
    await page.goto('https://www.tiktok.com/@user/video/123456789');
    await inject(page, false);
    const links = await shadow(page, 'a.action').evaluateAll((els) => els.map((a) => [a.textContent, a.href, a.rel]));
    check('fallback shows MP4/MP3 links to NoAdsDL\'s TikTok page with only ?url=', links.length === 2
      && links.every((l) => l[1] === 'https://noadsdl.com/tiktok-video-download-no-ads?url=' + encodeURIComponent('https://www.tiktok.com/@user/video/123456789') && l[2] === 'noopener noreferrer'), links);
    check('fallback makes no network requests', calls.length === 0, calls);
    await context.close();
  }

  // 4b. YouTube live links open NoAdsDL's page (live streams are not downloaded in the panel).
  {
    const {context, page, calls} = await setup(browser, {api: happyApi()});
    await page.goto('https://www.youtube.com/live/AbCdEfGhIjK');
    await inject(page, true);
    const links = await shadow(page, 'a.action').evaluateAll((els) => els.map((a) => [a.textContent, new URL(a.href).pathname]));
    check('a /live/ link shows plain MP4/MP3 links to the site page, no in-page download', JSON.stringify(links) === JSON.stringify([['MP4', '/youtube-video-download-no-ads'], ['MP3', '/youtube-to-mp3']]), links);
    check('and sends nothing', calls.length === 0 && (await shadow(page, '.dock .btn-primary').count()) === 0, calls);
    await context.close();
  }
  // 4. Playlist keeps the separate playlist workflow link.
  {
    const {context, page} = await setup(browser, {api: happyApi()});
    await page.goto('https://www.youtube.com/playlist?list=PL1234567890AB');
    await inject(page, true);
    const links = await shadow(page, 'a.action').evaluateAll((els) => els.map((a) => a.textContent));
    check('playlist shows Open playlist, not an in-page single download', JSON.stringify(links) === '["Open playlist"]', links);
    await context.close();
  }

  // 6. Desktop: minimize is remembered.
  {
    const {context, page} = await setup(browser, {api: happyApi()});
    await page.goto('https://www.instagram.com/reel/ABC_123/');
    await inject(page, true);
    await shadow(page, '.dock button[aria-label="Minimize the NoAdsDL button"]').click();
    check('minimize collapses to a small round button and is stored', (await shadow(page, '.collapsed-pill').count()) === 1 && await page.evaluate(() => window.__gmStore['noadsdl.collapsed'] === true));
    await context.close();
  }

  // 7. TikTok For You feed (desktop): the URL never changes while scrolling.
  // The fixture copies the live structure seen on 2026-10-06: each clip is an
  // article with div#xgwrapper-<n>-<videoId> around the <video> and an
  // a[data-e2e=video-author-avatar] link, and no per-clip link at all.
  {
    const clip = (n, id, author) => `<article data-e2e="recommend-list-item-container" style="height:820px"><section data-e2e="feed-video"><div><div id="xgwrapper-0-${id}"><div><video style="display:block;width:460px;height:800px"></video></div></div></div></section>
      <a data-e2e="video-author-avatar" href="/@${author}">avatar</a></article>`;
    const html = `<!doctype html><html><body style="margin:0"><main>${clip(0, '7000000000000000001', 'alice')}${clip(1, '7000000000000000002', 'bob.b')}</main></body></html>`;
    const {context, page, calls} = await setup(browser, {api: happyApi(), html});
    await page.goto('https://www.tiktok.com/foryou');
    await inject(page, true);
    await page.waitForTimeout(900);
    check('feed with a clip on screen shows the button', await page.evaluate(() => document.getElementById('noadsdl-download-widget')?.dataset.workflow === 'feed'));
    check('scrolling a feed sends nothing', calls.length === 0, calls);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    check('click lists the clip on screen, built from its id and author', calls[0] === '/api/video-info?url=' + encodeURIComponent('https://www.tiktok.com/@alice/video/7000000000000000001') + '', calls);
    check('the chosen clip is briefly outlined', await shadow(page, '.hl').evaluate((n) => n.classList.contains('on')));
    await shadow(page, '.head .btn-icon').click();
    await page.evaluate(() => window.scrollTo(0, 820));
    await shadow(page, '.dock .btn-primary').click();
    await page.waitForTimeout(400);
    check('after scrolling, the next clip is used', calls[calls.length - 1] === '/api/video-info?url=' + encodeURIComponent('https://www.tiktok.com/@bob.b/video/7000000000000000002') + '', calls);
    await context.close();
  }

  // 8. TikTok mobile web hides the clip id from isolated userscripts: ask for the link.
  {
    const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div data-e2e="video-slide-active"><video style="display:block;width:360px;height:700px"></video><a href="/@carol">carol</a></div></body></html>';
    const {context, page, calls} = await setup(browser, {viewport: {width: 360, height: 740}, api: happyApi(), html, contextOptions: {hasTouch: true, isMobile: true}});
    await page.goto('https://www.tiktok.com/foryou');
    await inject(page, true);
    await page.waitForTimeout(900);
    await shadow(page, '.fab').click();
    check('unreadable clip asks for its link instead of guessing', (await shadow(page, '.paste input').count()) === 1 && calls.length === 0, calls);
    await shadow(page, '.paste input').fill('https://example.com/not-a-video');
    await shadow(page, '.paste .btn-primary').click();
    check('an unsupported link is refused with a message', (await shadow(page, '.hint[role=status]').textContent()).includes('isn’t a supported') && calls.length === 0);
    await shadow(page, '.paste input').fill('https://vm.tiktok.com/ZM6abc123/');
    await shadow(page, '.paste .btn-primary').click();
    await shadow(page, '.card').first().waitFor();
    check('a pasted link is listed like any other', calls[0] === '/api/video-info?url=' + encodeURIComponent('https://vm.tiktok.com/ZM6abc123/') + '', calls);
    await context.close();
  }

  // 9. X timeline: permalink of the post around the video; ambiguous containers are never guessed.
  {
    const post = (id, extra) => `<article style="display:block;height:600px"><a href="/user${id}/status/${id}"><time>now</time></a><a href="/user${id}/status/${id}/analytics">stats</a>${extra || ''}<div><div><video style="display:block;width:500px;height:300px"></video></div></div></article>`;
    const html = `<!doctype html><html><body style="margin:0">${post('111')}<section><a href="/a/status/1">a</a><a href="/b/status/2">b</a><div><video style="display:block;width:500px;height:300px"></video></div></section><div style="height:900px"></div></body></html>`;
    const {context, page, calls} = await setup(browser, {api: happyApi(), html});
    await page.goto('https://x.com/home');
    await inject(page, true);
    await page.waitForTimeout(900);
    await shadow(page, '.dock .btn-primary').click();
    await page.waitForTimeout(400);
    check('X: the video\'s own post is used (duplicate links to it count once)', calls[0] === '/api/video-info?url=' + encodeURIComponent('https://x.com/user111/status/111') + '', calls);
    await shadow(page, '.head .btn-icon').click();
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.waitForTimeout(3300);
    check('a video whose container links to two posts gets no button', await page.evaluate(() => !document.getElementById('noadsdl-download-widget')));
    await context.close();
  }

  // 10. Reddit: the player is a web component; the post's permalink attribute is used.
  {
    const html = '<!doctype html><html><body style="margin:0"><shreddit-post permalink="/r/videos/comments/abc123/a_title/"><shreddit-player style="display:block;width:640px;height:360px"></shreddit-player></shreddit-post></body></html>';
    const {context, page, calls} = await setup(browser, {api: happyApi(), html});
    await page.goto('https://www.reddit.com/r/videos/');
    await inject(page, true);
    await page.waitForTimeout(900);
    await shadow(page, '.dock .btn-primary').click();
    await page.waitForTimeout(400);
    check('Reddit: shreddit-post permalink is used', calls[0] === '/api/video-info?url=' + encodeURIComponent('https://www.reddit.com/r/videos/comments/abc123/a_title') + '', calls);
    await context.close();
  }


  // 5. Phones (360, 390 and 430 px wide): round button, bottom sheet inside the viewport,
  // tap targets of 44 px, Escape closes.
  for (const width of [360, 390, 430]) {
    const height = 740;
    const gate = {limit: 0};
    const {context, page, errors} = await setup(browser, {viewport: {width, height}, api: happyApi(null, null, gate), contextOptions: {hasTouch: true, isMobile: true}});
    await page.goto('https://www.instagram.com/reel/ABC_123/');
    await inject(page, true);
    const tag = width + ' px: ';
    check(tag + 'phone layout shows one round button', (await shadow(page, '.dock .fab').count()) === 1 && (await shadow(page, '.brand').count()) === 0);
    const fab = await shadow(page, '.fab').boundingBox();
    check(tag + 'round button is a comfortable touch target above the bottom bars', fab.width >= 48 && fab.height >= 48 && height - (fab.y + fab.height) >= 90 && fab.x + fab.width <= width, fab);
    await shadow(page, '.fab').click();
    await shadow(page, '.card').first().waitFor();
    const sheet = await page.evaluate(() => {
      const root = document.getElementById('noadsdl-download-widget').shadowRoot;
      const r = root.querySelector('.panel').getBoundingClientRect();
      const cards = Array.from(root.querySelectorAll('.card')).map((c) => c.getBoundingClientRect());
      return {left: r.left, right: r.right, top: r.top, bottom: r.bottom, scrim: !root.querySelector('.scrim').hidden,
        fabHidden: getComputedStyle(root.querySelector('.dock')).display === 'none', overflow: document.documentElement.scrollWidth > innerWidth + 1,
        cardsInside: cards.every((c) => c.left >= r.left && c.right <= r.right + 0.5), cardCount: cards.length};
    });
    check(tag + 'panel is a full-width bottom sheet inside the viewport', sheet.left === 0 && sheet.right === width && Math.round(sheet.bottom) === height && sheet.top >= 0 && !sheet.overflow, sheet);
    check(tag + 'every format card fits inside the sheet', sheet.cardsInside && sheet.cardCount === 7, sheet);
    check(tag + 'sheet has a backdrop and the round button does not cover it', sheet.scrim && sheet.fabHidden, sheet);
    const small = await page.evaluate(() => {
      const root = document.getElementById('noadsdl-download-widget').shadowRoot;
      return Array.from(root.querySelectorAll('.panel button, .panel .foot a, .panel input')).map((n) => {
        const r = n.getBoundingClientRect();
        return [n.className || n.tagName, Math.round(r.width), Math.round(r.height)];
      }).filter(([, w, h]) => w > 0 && (h < 44 || w < 44));
    });
    check(tag + 'format list: every button and link in the sheet is at least 44 px high and wide', small.length === 0, small);
    // Progress view on the sheet: steps, bar and status line fit; its buttons are tap-sized too.
    await shadow(page, '.card:not(.locked)').first().click();
    await page.waitForFunction(() => document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line'));
    gate.limit = 1;
    await page.waitForFunction(() => document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line').textContent.includes('42%'));
    const progress = await page.evaluate(() => {
      const root = document.getElementById('noadsdl-download-widget').shadowRoot;
      const box = (sel) => { const r = root.querySelector(sel).getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; };
      const panel = box('.panel');
      return {inside: ['.steps', '.track', '.status-line'].every((s) => { const b = box(s); return b[0] >= panel[0] && b[1] <= panel[1] && b[3] <= panel[3]; }), overflow: document.documentElement.scrollWidth > innerWidth + 1};
    });
    check(tag + 'progress view fits the sheet', progress.inside && !progress.overflow, progress);
    gate.limit = 3;
    await shadow(page, '.result-ok').waitFor();
    const small2 = await page.evaluate(() => {
      const root = document.getElementById('noadsdl-download-widget').shadowRoot;
      return Array.from(root.querySelectorAll('.panel button, .panel .foot a')).map((n) => {
        const r = n.getBoundingClientRect();
        return [n.className || n.tagName, Math.round(r.width), Math.round(r.height)];
      }).filter(([, w, h]) => w > 0 && (h < 44 || w < 44));
    });
    check(tag + 'result view: every button and link is at least 44 px', small2.length === 0, small2);
    await shadow(page, '.head .btn-icon').focus();
    await page.keyboard.press('Escape');
    check(tag + 'Escape closes the sheet', await shadow(page, '.panel').evaluate((n) => n.hidden));
    if (width === 360) {
      // Drag the button up and to the left: it moves, is remembered, and does not open the panel.
      await shadow(page, '.dock .fab').waitFor();
      const box = await shadow(page, '.fab').boundingBox();
      await page.mouse.move(box.x + 28, box.y + 28);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + 28 - i * 25, box.y + 28 - i * 20);
      await page.mouse.up();
      const moved = await shadow(page, '.fab').boundingBox();
      const stored = await page.evaluate(() => window.__gmStore['noadsdl.dock'] && window.__gmStore['noadsdl.dock'].compact);
      check('dragging moves the button to the other side and remembers it (noadsdl.dock)', moved.x < 60 && moved.y < box.y - 150 && stored && stored.side === 'left' && stored.bottom > 250, {moved, stored});
      check('a drag is not a tap: the panel stays closed', await shadow(page, '.panel').evaluate((n) => n.hidden));
    }
    check(tag + 'no page errors', errors.length === 0, errors);
    await context.close();
  }

  // 11. Phone: a running download shows real progress on the round button; keyboard works too.
  {
    const gate = {limit: 0};
    const {context, page} = await setup(browser, {viewport: {width: 390, height: 664}, api: happyApi(null, null, gate), contextOptions: {hasTouch: true, isMobile: true}});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.fab').focus();
    await page.keyboard.press('Enter');
    await shadow(page, '.card').first().waitFor();
    check('the round button also opens from the keyboard', !(await shadow(page, '.panel').evaluate((n) => n.hidden)));
    const downloadPromise = page.waitForEvent('download');
    await shadow(page, '.card:not(.locked)').nth(2).click();
    await shadow(page, '.head .btn-icon').click();
    await page.waitForFunction(() => document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.fab').textContent === '…');
    check('closed sheet, nothing measured yet: the round button shows "…" and no ring', await shadow(page, '.fab').evaluate((n) => !n.classList.contains('ring')));
    gate.limit = 1;
    await page.waitForFunction(() => document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.fab').textContent === '42%');
    check('closed sheet: the round button shows the measured percentage as a ring', await shadow(page, '.fab').evaluate((n) => n.classList.contains('ring') && n.style.getPropertyValue('--p') === '0.42'));
    gate.limit = 3;
    await downloadPromise;
    await page.waitForFunction(() => document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.fab').textContent === '✓');
    check('finished download shows a check on the round button', true);
    await context.close();
  }


  // 1a3. Just back from the Supporter page without a pass yet: the full-width button is for this window only.
  {
    const api = (route, url) => (url.pathname === '/api/video-info' ? json(route, VIDEO_INFO) : route.fulfill({contentType: 'text/html', body: '<h1>NoAdsDL page</h1>'}));
    const {context, page} = await setup(browser, {api});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card.locked').waitFor();
    const popupPromise = context.waitForEvent('page');
    await shadow(page, '.card.locked').click();
    (await popupPromise).close();
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await shadow(page, '.body .row .btn-ghost').waitFor();
    check('after a 🔒 click the panel shows the full "Already paid? Refresh" button and no duplicate inline link',
      (await shadow(page, '.body .row .btn-ghost').textContent()) === 'Already paid? Refresh' && (await shadow(page, '.note .linkbtn').count()) === 0);
    await context.close();
  }

  // 1v. A 2xx answer that is not a JSON object is "unexpected answer, try again", never "no formats" and never progress.
  {
    const bad = (route) => route.fulfill({status: 200, contentType: 'text/html', body: '<html>Captive portal</html>'});
    const {context, page, errors} = await setup(browser, {api: (route, url) => (url.pathname === '/api/video-info' ? bad(route) : route.fulfill({contentType: 'text/html', body: '<h1>x</h1>'}))});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.error').waitFor();
    check('formats: an HTML 200 shows "unexpected answer" with Try again, not "No downloadable format"',
      (await shadow(page, '.error').textContent()) === 'NoAdsDL returned an unexpected answer. Try again.' && (await shadow(page, '.row .btn-primary').textContent()) === 'Try again' && (await shadow(page, '.center').count()) === 0);
    await context.close();
    check('formats: no page errors', errors.length === 0, errors);
  }
  {
    let statusCalls = 0;
    const api = (route, url) => {
      if (url.pathname === '/api/video-info') return json(route, VIDEO_INFO);
      if (url.pathname === '/download') return json(route, {ok: true, async: true, free_async: true, job_id: 'fixturejob1', status: 'processing', status_url: '/api/free-download/status/fixturejob1'});
      if (url.pathname === '/api/free-download/status/fixturejob1') { statusCalls += 1; return route.fulfill({status: 200, contentType: 'text/html', body: ''}); }
      return route.fulfill({contentType: 'text/html', body: '<h1>x</h1>'});
    };
    const {context, page} = await setup(browser, {api});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card:not(.locked)').first().click();
    await shadow(page, '.error').waitFor({timeout: 8000});
    check('polling: non-JSON 200 answers count as misses (5, then an error), they never reset the count or show progress',
      statusCalls === 5 && (await shadow(page, '.error').textContent()) === 'NoAdsDL returned an unexpected answer. Try again.', statusCalls);
    await context.close();
  }

  // 1w. The 2 s cache of a clip's link is per page: a single-page app that reuses the player gets the new clip.
  {
    const html = '<!doctype html><html><body style="margin:0"><div id="movie_player" style="position:absolute;left:20px;top:20px;width:640px;height:360px;background:#000"><video style="position:absolute;top:-500px;width:640px;height:360px"></video></div></body></html>';
    const {context, page, calls} = await setup(browser, {api: happyApi(), html});
    await page.goto('https://www.youtube.com/watch?v=aaaaaaaaaaa');
    await inject(page, true);
    await page.mouse.move(300, 200);
    const button = page.locator('#noadsdl-video-button');
    await button.waitFor({state: 'visible', timeout: 3000});
    await page.evaluate(() => history.pushState({}, '', '/watch?v=bbbbbbbbbbb'));   // same player node, new clip, within 2 s
    await page.mouse.move(310, 210);
    await page.waitForTimeout(100);
    await button.locator('button').click();
    await shadow(page, '.card').first().waitFor();
    check('SPA switch within 2 s opens the new clip, not the previous one', calls.some((c) => c.includes('v%3Dbbbbbbbbbbb')) && !calls.some((c) => c.includes('v%3Daaaaaaaaaaa')), calls);
    await context.close();
  }

  // 1x2. Redd.it: short links and v.redd.it only; image hosts get no button.
  {
    const {context, page} = await setup(browser, {api: happyApi()});
    await page.goto('https://i.redd.it/abcdef123456.jpg');
    await inject(page, true);
    check('i.redd.it (an image) gets no button', (await page.locator('#noadsdl-download-widget').count()) === 0);
    await page.goto('https://v.redd.it/abcdef123456');
    await inject(page, true);
    check('v.redd.it (a video) gets the button', (await page.locator('#noadsdl-download-widget').count()) === 1);
    await context.close();
  }

  // 1y2. A stale queue position does not stay on screen once the server stops sending one.
  {
    const statuses = [
      {ok: true, file_id: SUP_ID, status: 'queued', phase: 'queued', queue_position: 3},
      {ok: true, file_id: SUP_ID, status: 'queued', phase: 'queued'},
      {ok: true, file_id: SUP_ID, status: 'queued', phase: 'queued'},
    ];
    const {context, page} = await setup(browser, {api: supporterApi(statuses)});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await inject(page, true);
    await shadow(page, '.dock .btn-primary').click();
    await shadow(page, '.card:not(.locked)').first().click();
    await page.waitForFunction(() => /#3/.test(document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line').textContent));
    await page.waitForFunction(() => !/#3/.test(document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line').textContent), null, {timeout: 6000});
    check('queue position #3 is shown, then cleared when the next status has none', true);
    await context.close();
  }

  // 12. Coexistence: the NoBsDL userscript and this one on the same page (either load order).
  if (!fs.existsSync(NOBSDL_FILE)) {
    console.log('[SKIP] coexistence with the NoBsDL userscript (file not found: ' + NOBSDL_FILE + ')');
  } else {
    const OTHER = fs.readFileSync(NOBSDL_FILE, 'utf8');
    const html = '<!doctype html><html><body style="margin:0"><a id="thumb" href="/watch?v=abcdefghijk" style="position:absolute;left:20px;top:20px;width:320px;height:180px;display:block"><img alt="" style="width:320px;height:180px;display:block;background:#333"></a></body></html>';
    for (const order of ['other first', 'noadsdl first']) {
      const {context, page, calls, all, errors} = await setup(browser, {api: happyApi(), html});
      await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await page.addScriptTag({content: GM_POLYFILL});
      const first = order === 'other first' ? OTHER : FAST;
      const second = order === 'other first' ? FAST : OTHER;
      await page.addScriptTag({content: first});
      await page.waitForTimeout(100);
      await page.addScriptTag({content: second});
      await page.waitForTimeout(1900);
      const tag = 'coexistence (' + order + '): ';
      const ids = await page.evaluate(() => {
        const seen = {}; let dup = 0;
        for (const n of document.querySelectorAll('[id]')) { if (seen[n.id]) dup += 1; seen[n.id] = 1; }
        return {dup, other: !!document.getElementById('nobsdl-download-widget'), ours: !!document.getElementById('noadsdl-download-widget')};
      });
      check(tag + 'both widgets are on the page, ids are unique', ids.dup === 0 && ids.other && ids.ours, ids);
      const rects = await page.evaluate(() => ['nobsdl-download-widget', 'noadsdl-download-widget'].map((id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return {id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height};
      }));
      const [a, b] = rects;
      const overlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      check(tag + 'the two buttons do not overlap on the page', a.w > 0 && b.w > 0 && overlap === 0, rects);
      check(tag + 'both buttons are fully inside the window', rects.every((r) => r.left >= 0 && r.top >= 0 && r.right <= 1280 && r.bottom <= 800), rects);
      const menu = await page.evaluate(() => window.__gmMenu);
      check(tag + 'the userscript-manager menu entries are distinct and ours names NoAdsDL', menu.length >= 3 && new Set(menu).size === menu.length && menu.filter((l) => l.startsWith('NoAdsDL: ')).length === 2, menu);
      // Our button opens our panel only, and only noadsdl.com is asked.
      await shadow(page, '.dock .btn-primary').click();
      await shadow(page, '.card').first().waitFor();
      const otherPanelHidden = await page.evaluate(() => document.getElementById('nobsdl-download-widget').shadowRoot.querySelector('.panel').hidden);
      check(tag + 'opening this panel leaves the other one closed and asks only noadsdl.com', otherPanelHidden && all.length === 1 && all[0].startsWith('noadsdl.com/api/video-info'), all);
      await shadow(page, '.head .btn-icon').click();
      // Minimizing ours is stored under our own key and does not touch the other one.
      await shadow(page, '.dock button[aria-label="Minimize the NoAdsDL button"]').click();
      const store = await page.evaluate(() => Object.assign({}, window.__gmStore));
      check(tag + 'our settings are stored under noadsdl.* keys only', store['noadsdl.collapsed'] === true && Object.keys(store).every((k) => k.startsWith('noadsdl.') || !('noadsdl.' + k in store)) && store.collapsed === undefined, store);
      const otherStillOpenable = await page.evaluate(() => !!document.getElementById('nobsdl-download-widget').shadowRoot.querySelector('.dock .btn-primary'));
      check(tag + 'the other script keeps its own full button', otherStillOpenable);
      check(tag + 'no page errors', errors.length === 0, errors);
      await context.close();
    }
    // Hover buttons: both appear on a thumbnail, side by side.
    {
      const {context, page, errors} = await setup(browser, {api: happyApi(), html});
      await page.goto('https://www.youtube.com/');
      await page.addScriptTag({content: GM_POLYFILL});
      await page.addScriptTag({content: OTHER});
      await page.addScriptTag({content: FAST});
      await page.waitForTimeout(150);
      const ours = page.locator('#noadsdl-video-button');
      const other = page.locator('#nobsdl-video-button');
      await page.mouse.move(150, 100);
      await ours.waitFor({state: 'visible', timeout: 3000}).catch(() => {});
      await other.waitFor({state: 'visible', timeout: 3000}).catch(() => {});
      await page.mouse.move(152, 102);
      await page.waitForTimeout(300);
      const boxes = [await other.locator('button').boundingBox(), await ours.locator('button').boundingBox()];
      check('coexistence: both Download buttons show on a thumbnail', (await ours.isVisible()) && (await other.isVisible()) && boxes[0] && boxes[1], boxes);
      if (boxes[0] && boxes[1]) {
        const [p, q] = boxes;
        const overlap = Math.max(0, Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x)) * Math.max(0, Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y));
        check('coexistence: the two hover buttons sit side by side, not on top of each other', overlap === 0, boxes);
        check('coexistence: both are inside the thumbnail row and the window', boxes.every((x) => x.x >= 0 && x.y >= 0 && x.x + x.width <= 1280), boxes);
      }
      check('coexistence: no page errors with hover buttons', errors.length === 0, errors);
      await context.close();
    }
  }

  // 12b. Coexistence rules: lift only when really overlapping, hidden widgets take no room,
  // two scripts with the same logic settle (no leapfrogging), the right edge is not pushed back.
  {
    const COPY = FAST.split('noadsdl-download-widget').join('aaa-download-widget').split('noadsdl-video-button').join('aaa-video-button');
    const rectOf = (page, id) => page.evaluate((i) => { const n = document.getElementById(i); if (!n) return null; const r = n.getBoundingClientRect(); return {left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom)}; }, id);
    const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    const fake = (id, style, extra) => '<div id="' + id + '" ' + (extra || '') + ' style="position:fixed;' + style + '"></div>';
    const open = async (extraHtml, scripts) => {
      const html = '<!doctype html><html><body style="margin:0">' + (extraHtml || '') + '</body></html>';
      const ctx = await setup(browser, {api: happyApi(), html});
      await ctx.page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await ctx.page.addScriptTag({content: GM_POLYFILL});
      for (const code of scripts) { await ctx.page.addScriptTag({content: code}); await ctx.page.waitForTimeout(80); }
      await ctx.page.waitForTimeout(1700);
      return ctx;
    };
    // Alone: the default corner.
    const alone = await open('', [FAST]);
    const base = await rectOf(alone.page, 'noadsdl-download-widget');
    await alone.context.close();
    // Another widget far away (top right): no lift.
    const far = await open(fake('zzz-download-widget', 'right:16px;top:20px;width:130px;height:46px'), [FAST]);
    const farRect = await rectOf(far.page, 'noadsdl-download-widget');
    check('a widget that does not overlap in the corner does not lift this one', farRect.top === base.top && farRect.bottom === base.bottom, [farRect, base]);
    await far.context.close();
    // A hidden widget (display:none) takes no room.
    const hidden = await open(fake('zzz-download-widget', 'display:none;right:16px;bottom:16px;width:130px;height:46px'), [FAST]);
    const hiddenRect = await rectOf(hidden.page, 'noadsdl-download-widget');
    check('a hidden widget does not lift this one', hiddenRect.top === base.top, [hiddenRect, base]);
    await hidden.context.close();
    // A widget really in the same corner (one that never moves): lifted clear of it.
    const near = await open(fake('zzz-download-widget', 'right:' + (1280 - base.right) + 'px;top:' + base.top + 'px;width:' + (base.right - base.left) + 'px;height:' + (base.bottom - base.top) + 'px'), [FAST]);
    const nearRect = await rectOf(near.page, 'noadsdl-download-widget');
    const nearOther = await rectOf(near.page, 'zzz-download-widget');
    check('a widget on the same spot lifts this one clear of it', inter(nearRect, nearOther) === 0 && nearRect.bottom <= nearOther.top, [nearRect, nearOther]);
    await near.context.close();
    // Two copies of this script (same logic): settle, do not overlap, do not move afterwards.
    const two = await open('', [FAST, COPY]);
    const samples = [];
    for (let i = 0; i < 4; i++) {
      samples.push([await rectOf(two.page, 'noadsdl-download-widget'), await rectOf(two.page, 'aaa-download-widget')]);
      await two.page.waitForTimeout(1600);
    }
    check('two scripts with the same logic do not overlap', inter(samples[0][0], samples[0][1]) === 0, samples[0]);
    check('and they never leapfrog: positions stay put for 6 s', samples.every((x) => JSON.stringify(x) === JSON.stringify(samples[0])), samples);
    check('the script with the greater id is the one that moves; the other stays in the corner', samples[0][1].top === base.top && samples[0][0].bottom <= samples[0][1].top, samples[0]);
    check('both are inside the window', samples[0].every((r) => r.left >= 0 && r.top >= 0 && r.right <= 1280 && r.bottom <= 800), samples[0]);
    await two.context.close();

    // Hover buttons.
    const thumb = (left) => '<a id="thumb" href="/watch?v=abcdefghijk" style="position:absolute;left:' + left + 'px;top:20px;width:180px;height:180px;display:block"><img alt="" style="width:180px;height:180px;display:block;background:#333"></a>';
    const hoverBoxes = async (page, ids, x, y) => {
      for (let i = 0; i < 6; i++) { await page.mouse.move(x + i, y + i); await page.waitForTimeout(60); }
      await page.waitForTimeout(400);
      const out = [];
      for (const id of ids) out.push(await page.locator('#' + id + ' button').boundingBox());
      return out;
    };
    // Two copies: side by side, steady while the mouse keeps moving.
    {
      const {context, page, errors} = await setup(browser, {api: happyApi(), html: '<!doctype html><html><body style="margin:0">' + thumb(20) + '</body></html>'});
      await page.goto('https://www.youtube.com/');
      await page.addScriptTag({content: GM_POLYFILL});
      await page.addScriptTag({content: FAST});
      await page.addScriptTag({content: COPY});
      await page.waitForTimeout(200);
      const first = await hoverBoxes(page, ['noadsdl-video-button', 'aaa-video-button'], 60, 60);
      await page.waitForTimeout(500);
      const later = await hoverBoxes(page, ['noadsdl-video-button', 'aaa-video-button'], 70, 70);
      check('two hover buttons with the same logic sit side by side', first[0] && first[1] && inter({left: first[0].x, right: first[0].x + first[0].width, top: first[0].y, bottom: first[0].y + first[0].height}, {left: first[1].x, right: first[1].x + first[1].width, top: first[1].y, bottom: first[1].y + first[1].height}) === 0, first);
      check('and they stay put while the mouse keeps moving (no leapfrogging)', first.every((b, n) => Math.abs(b.x - later[n].x) <= 1 && Math.abs(b.y - later[n].y) <= 2), [first, later]);
      check('two hover buttons: no page errors', errors.length === 0, errors);
      await context.close();
    }
    // A hidden button of another script does not shift this one.
    {
      const {context, page} = await setup(browser, {api: happyApi(), html: '<!doctype html><html><body style="margin:0">' + thumb(20) + fake('zzz-video-button', 'display:none;left:0;top:0;width:104px;height:38px', 'data-stacks="1"') + '</body></html>'});
      await page.goto('https://www.youtube.com/');
      await page.addScriptTag({content: GM_POLYFILL});
      await page.addScriptTag({content: FAST});
      await page.waitForTimeout(200);
      const [mine] = await hoverBoxes(page, ['noadsdl-video-button'], 60, 60);
      check('a hidden button of another script does not shift this one', mine && Math.round(mine.x) === 28, mine);
      await context.close();
    }
    // The real NoBsDL button at the right edge: both inside the window, not on top of each other.
    if (fs.existsSync(NOBSDL_FILE)) {
      const OTHER = fs.readFileSync(NOBSDL_FILE, 'utf8');
      const {context, page, errors} = await setup(browser, {api: happyApi(), html: '<!doctype html><html><body style="margin:0">' + thumb(1090) + '</body></html>'});
      await page.goto('https://www.youtube.com/');
      await page.addScriptTag({content: GM_POLYFILL});
      await page.addScriptTag({content: OTHER});
      await page.addScriptTag({content: FAST});
      await page.waitForTimeout(200);
      const boxes = await hoverBoxes(page, ['nobsdl-video-button', 'noadsdl-video-button'], 1150, 60);
      const ok = boxes[0] && boxes[1];
      const [p, q] = boxes;
      check('right edge with the NoBsDL button: both inside the window and not on top of each other',
        ok && p.x >= 0 && q.x >= 0 && p.x + p.width <= 1280 && q.x + q.width <= 1280 && inter({left: p.x, right: p.x + p.width, top: p.y, bottom: p.y + p.height}, {left: q.x, right: q.x + q.width, top: q.y, bottom: q.y + q.height}) === 0, boxes);
      check('right edge: no page errors', errors.length === 0, errors);
      await context.close();
    }
  }

  // 13. Screenshots of the panel for the listing (only with SHOT_DIR set).
  if (process.env.SHOT_DIR) {
    const dir = process.env.SHOT_DIR;
    const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#0f0f0f;color:#f1f1f1;font:16px system-ui}.v{margin:24px auto;max-width:880px;aspect-ratio:16/9;background:linear-gradient(135deg,#1b2a49,#3b1f4d);border-radius:12px}h1{max-width:880px;margin:0 auto;padding:0 12px;font-size:20px}</style></head><body><div class="v"></div><h1>Never Gonna Give You Up</h1></body></html>';
    const gate = {limit: 0};
    // SHOT_INFO=<file with a real /api/video-info answer> makes the pictures show real formats and sizes.
    const info = process.env.SHOT_INFO ? JSON.parse(fs.readFileSync(process.env.SHOT_INFO, 'utf8')) : null;
    {
      const {context, page} = await setup(browser, {viewport: {width: 1280, height: 800}, api: happyApi(null, info, gate), html});
      await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await inject(page, true);
      await shadow(page, '.dock .btn-primary').click();
      await shadow(page, '.card').first().waitFor();
      await page.waitForTimeout(300);
      const box = await page.evaluate(() => { const r = document.getElementById('noadsdl-download-widget').getBoundingClientRect(); const p = document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.panel').getBoundingClientRect(); return {x: Math.min(r.left, p.left), y: p.top, right: Math.max(r.right, p.right), bottom: r.bottom}; });
      const clip = {x: Math.max(0, box.x - 24), y: Math.max(0, box.y - 24), width: Math.min(1280, box.right + 24) - Math.max(0, box.x - 24), height: Math.min(800, box.bottom + 24) - Math.max(0, box.y - 24)};
      await page.screenshot({path: path.join(dir, 'panel-desktop-formats.png'), clip});
      await shadow(page, '.card:not(.locked)').nth(2).click();
      gate.limit = 1;
      await page.waitForFunction(() => document.getElementById('noadsdl-download-widget').shadowRoot.querySelector('.status-line').textContent.includes('42%'));
      await page.waitForTimeout(1200);
      await page.screenshot({path: path.join(dir, 'panel-progress.png'), clip});
      gate.limit = 3;
      await context.close();
    }
    {
      const {context, page} = await setup(browser, {viewport: {width: 390, height: 780}, api: happyApi(null, info), html, contextOptions: {hasTouch: true, isMobile: true, deviceScaleFactor: 2}});
      await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await inject(page, true);
      await shadow(page, '.fab').click();
      await shadow(page, '.card').first().waitFor();
      await page.waitForTimeout(300);
      await page.screenshot({path: path.join(dir, 'panel-mobile-sheet-390.png')});
      await context.close();
    }
    check('screenshots saved (desktop formats, progress, mobile sheet 390 px)', ['panel-desktop-formats.png', 'panel-progress.png', 'panel-mobile-sheet-390.png'].every((f) => fs.statSync(path.join(dir, f)).size > 5000));
  }

  // Subtle mode, off by default: a small icon on videos that spells out
  // "Download" when pointed at, and no corner button where the icon works.
  {
    const html = '<!doctype html><html><body style="margin:0">'
      + '<div id="movie_player" style="position:absolute;left:20px;top:20px;width:640px;height:360px;background:#000"><video style="width:640px;height:360px"></video></div>'
      + '</body></html>';
    const {context, page, errors} = await setup(browser, {api: happyApi(), html});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghijkl');
    await page.addScriptTag({content: GM_POLYFILL + 'window.__menuFns = {}; window.GM_registerMenuCommand = (label, fn) => { window.__menuFns[label] = fn; };'});
    await inject(page, false);
    const corner = page.locator('#noadsdl-download-widget');
    const icon = page.locator('#noadsdl-video-button');
    const menu = (label) => page.evaluate((l) => window.__menuFns[l](), label);
    const SUBTLE = 'NoAdsDL: subtle mode on/off (small icon, no corner button)';
    const VIDEOS = 'NoAdsDL: turn the buttons on videos on/off';
    check('the corner button is there by default', (await corner.count()) === 1);
    await page.mouse.move(400, 250);
    await icon.waitFor({state: 'visible'});
    check('the full Download button is the default', (await icon.boundingBox()).width > 80 && await icon.locator('.ico').isVisible() && !(await icon.locator('svg').isVisible()));
    await menu(SUBTLE);
    check('subtle mode hides the corner button, and it is stored', (await corner.count()) === 0 && await page.evaluate(() => window.__gmStore['noadsdl.subtle'] === true));
    const small = await icon.boundingBox();
    check('subtle mode makes the button on a video a small icon', small.width <= 34 && small.height <= 34, small);
    await page.mouse.move(small.x + 10, small.y + 10);
    await page.waitForTimeout(200);
    check('pointing at the icon spells out Download', (await icon.boundingBox()).width > 80 && await icon.locator('.lbl').isVisible());
    await page.waitForTimeout(900);
    check('the corner button stays away', (await corner.count()) === 0);
    await page.mouse.move(400, 250);
    await icon.waitFor({state: 'visible'});
    await icon.locator('button').click();
    await shadow(page, '.card').first().waitFor();
    check('the icon still opens the panel, without the corner button under it', await shadow(page, '.panel').isVisible() && !(await shadow(page, '.dock .btn-primary').isVisible()));
    const downloadPromise = page.waitForEvent('download');
    await shadow(page, '.card:not(.locked)').nth(1).click();
    await shadow(page, '.head .btn-icon').click();
    await page.waitForFunction(() => { const w = document.getElementById('noadsdl-download-widget'); const n = w && w.shadowRoot.querySelector('.dock .btn-primary'); return n && /%$/.test(n.textContent); });
    check('a closed panel still shows the progress of its download', await shadow(page, '.dock .btn-primary').isVisible());
    await downloadPromise;
    await page.waitForTimeout(1000);
    check('the saved file stays reachable for a moment', await shadow(page, '.dock .btn-primary').isVisible());
    await shadow(page, '.dock .btn-primary').click();
    check('opening it shows the result, not a new lookup', await shadow(page, '.panel').isVisible() && (await shadow(page, '.steps').count()) === 1);
    await menu(SUBTLE);
    check('leaving subtle mode with the panel open brings the dock back at once', await shadow(page, '.dock .btn-primary').isVisible());
    await menu(SUBTLE);
    check('and entering it hides the dock at once', !(await shadow(page, '.dock .btn-primary').isVisible()));
    await shadow(page, '.head .btn-icon').click();
    await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 21000; });
    await page.mouse.move(400, 251);
    await page.waitForTimeout(900);
    check('it goes away by itself after that', (await corner.count()) === 0);
    await menu(VIDEOS);
    check('turning the icons off too brings the corner button back', (await corner.count()) === 1);
    await menu(SUBTLE);
    check('subtle mode off: the corner button stays', (await corner.count()) === 1 && await page.evaluate(() => window.__gmStore['noadsdl.subtle'] === false));
    await menu(SUBTLE);
    check('subtle mode on again turns the icons back on', (await corner.count()) === 0 && await page.evaluate(() => window.__gmStore['noadsdl.videoButtons'] === true));
    check('no page errors with the switches', errors.length === 0, errors);
    await context.close();
  }
  await Promise.all([
    ['a playlist page', 'https://www.youtube.com/playlist?list=PLabcdefghijkl', {}],
    ['a SoundCloud track', 'https://soundcloud.com/artist/track-name', {}],
    ['a phone', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', {viewport: {width: 390, height: 664}, contextOptions: {hasTouch: true, isMobile: true}}],
    ['an Instagram login wall', 'https://www.instagram.com/reel/ABC_123/', {}],
    ['a Shorts page without its player', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', {}],
    ['a TikTok clip whose link can\'t be read', 'https://www.tiktok.com/foryou', {html: '<!doctype html><body><div data-e2e="video-slide-active"><video style="display:block;width:460px;height:700px"></video></div></body>'}],
    ['a TikTok clip that can\'t be read next to one off screen', 'https://www.tiktok.com/foryou', {html: '<!doctype html><body style="margin:0"><div data-e2e="video-slide-active" style="height:2000px"><video style="display:block;width:460px;height:700px"></video></div><article><div id="xgwrapper-0-7000000000000000002"><video style="display:block;width:460px;height:700px"></video></div><a data-e2e="video-author-avatar" href="/@bob">b</a></article></body>'}],
    ['an X post with a hidden player', 'https://x.com/someone/status/1790000000000000001', {html: '<!doctype html><body><article><a href="/someone/status/1790000000000000001">1h</a><video style="display:block;width:460px;height:300px;visibility:hidden"></video></article></body>'}],
  ].map(async ([name, url, options]) => {
    const {context, page} = await setup(browser, Object.assign({api: happyApi()}, options));
    await page.goto(url);
    await page.addScriptTag({content: GM_POLYFILL + "window.__gmStore['noadsdl.subtle'] = true;"});
    await inject(page, false);
    const shown = await page.locator('#noadsdl-download-widget').waitFor({state: 'visible', timeout: 9000}).then(() => true, () => false);
    check('subtle mode keeps the corner button on ' + name, shown);
    await context.close();
  }));

  // Subtle mode: a download that finishes after going to a page without a
  // player stays reachable; and the grown icon stays on screen in German.
  await Promise.all([(async () => {
    const html = '<!doctype html><body style="margin:0"><div id="movie_player" style="width:640px;height:360px;background:#000"></div></body>';
    const {context, page} = await setup(browser, {api: happyApi(), html});
    await page.goto('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await page.addScriptTag({content: GM_POLYFILL + "window.__gmStore['noadsdl.subtle'] = true;"});
    await inject(page, false);
    await page.mouse.move(300, 200);
    await page.locator('#noadsdl-video-button button').click();
    await shadow(page, '.card').first().waitFor();
    const saved = page.waitForEvent('download');
    await shadow(page, '.card:not(.locked)').nth(1).click();
    await shadow(page, '.head .btn-icon').click();
    await page.evaluate(() => { document.getElementById('movie_player').remove(); history.pushState({}, '', '/shorts/abcdefghijk'); });
    await saved;
    await page.waitForTimeout(6000);
    await shadow(page, '.dock .btn-primary').click();
    check('subtle mode: the result stays reachable after going to another page', (await shadow(page, '.steps').count()) === 1);
    await context.close();
  })(), (async () => {
    const html = '<!doctype html><body style="margin:0"><a href="/watch?v=abcdefghijk" style="position:absolute;left:1130px;top:20px;width:150px;height:90px;display:block"><img alt="" style="width:150px;height:90px;display:block"></a></body>';
    const {context, page} = await setup(browser, {api: happyApi(), html, contextOptions: {locale: 'de-DE'}});
    await page.goto('https://www.youtube.com/');
    await page.addScriptTag({content: GM_POLYFILL + "window.__gmStore['noadsdl.subtle'] = true;"});
    await inject(page, false);
    await page.mouse.move(1200, 80);
    const icon = page.locator('#noadsdl-video-button');
    await icon.waitFor({state: 'visible'});
    const box = await icon.boundingBox();
    await page.mouse.move(box.x + 8, box.y + 8);
    await page.waitForTimeout(250);
    const grown = await icon.boundingBox();
    check('subtle mode: the icon with its text stays on screen', grown.width > 60 && grown.x + grown.width <= 1280, grown);
    await context.close();
  })()]);

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((error) => { console.error(error); process.exit(1); });
